"""Local training journals and offline clips."""
import accounts
import base64
import catalog
import credits
import hashlib
import threading
import json
import mimetypes
import os
import re
import sqlite3
import zlib
from contextlib import closing
from datetime import date
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DB = os.getenv("DB_PATH", str(ROOT / "fitness.db"))


def connect():
    return sqlite3.connect(DB, timeout=10)


SYNC_LOCK = threading.Lock()
SHARED = json.loads((ROOT / "media/shared.json").read_text())
CLIPS = {m["id"]:m for m in json.loads(catalog.VIDEOS.read_text())}



def install(db, items):
    """Upsert the changed rows only. Keep media overrides independent from upstream data."""
    existing = {key: json.loads(raw) for key, raw in db.execute("SELECT id, info FROM exercise")}
    added = updated = 0
    for item in items:
        key = item["id"]
        old = existing.get(key, {})
        if old.get("uuid", item["uuid"]) != item["uuid"]:
            raise ValueError("Conflicting exercise ID")
        clip = CLIPS.get(key, {})
        row = {**item, **clip, "hasVideo": bool(clip)}
        if old == row:
            continue
        packed = json.dumps(row, ensure_ascii=False)
        if old and old.get("sha256") == row.get("sha256"):
            db.execute("UPDATE exercise SET info=? WHERE id=?", (packed, key))
        else:
            media = ROOT / "media" / str(key)
            video = media.with_suffix(".mp4").read_bytes() if clip else b""
            poster = media.with_suffix(".jpg").read_bytes() if clip else b""
            if clip and hashlib.sha256(video).hexdigest() != clip["sha256"]:
                raise ValueError(f"Corrupt media file: {key}")
            db.execute("REPLACE INTO exercise VALUES(?,?,?,?)", (key,packed,video,poster))
        if old:
            updated += 1
        else:
            added += 1
    return {"added":added, "updated":updated}


def initialize():
    with closing(connect()) as db, db:
        db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS exercise(
                id INTEGER PRIMARY KEY, info TEXT NOT NULL,
                video BLOB NOT NULL, poster BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
        """)
        accounts.initialize(db)
        raw = catalog.EXERCISES.read_bytes()
        seed = hashlib.sha256(raw + catalog.VIDEOS.read_bytes()).hexdigest()
        if not db.execute("SELECT 1 FROM settings WHERE key='seed' AND value=?", (seed,)).fetchone():
            bundled = json.loads(raw)
            prior = {r["uuid"]:r for (info,) in db.execute("SELECT info FROM exercise")
                     if (r:=json.loads(info)).get("uuid")}
            ids = {r["id"] for r in prior.values()}
            for item in bundled:
                if item["uuid"] in prior:
                    item["id"] = prior[item["uuid"]]["id"]
                elif item["id"] in ids:
                    raise ValueError("Unresolved exercise ID conflict")
            install(db, bundled)
            db.execute("REPLACE INTO settings VALUES('seed',?)", (seed,))


def bundled_item(data):
    item = json.loads(data)
    ref = SHARED.get(item["uuid"])
    if not item.get("hasVideo") and ref in CLIPS:
        item.update(CLIPS[ref], id=item["id"], videoRef=ref, hasVideo=True)
    return item


def listing(db, account=None):
    personal = dict(db.execute("SELECT id,revision FROM account_video WHERE account=?", (account,)))
    for key, data in db.execute("SELECT id,info FROM exercise ORDER BY id"):
        item = bundled_item(data)
        # Keep detailed provenance on the individual credits page.
        item["credits"] = f"/credits/{key}"
        if item.get("dvids"):
            item["dvids"] = True
        for field in ("credit", "zhCredit", "author", "license", "licenseUrl", "segment", "view"):
            item.pop(field, None)
        item["images"] = [{"file": i["file"]} for i in item["images"]]
        if item.get("source"):
            item["source"] = f"/media/{key}.mp4"
        if item["description"].startswith("Custom description created by the Integrated Conditioning routine importer"):
            item["description"] = ""
        if key in personal:
            item.update(custom=personal[key], hasVideo=True)
        yield item


def refresh():
    sources = catalog.online()
    with closing(connect()) as db, db:
        before = [json.loads(r[0]) for r in db.execute("SELECT info FROM exercise")]
        records = catalog.normalize(sources, before)
        result = install(db,records)
        result["sources"] = list(sources)
        result["total"] = len(records)
        ready = {i["uuid"] for i in listing(db) if i["hasVideo"]}
        result["pending"] = sum(bool(x["videos"]) and x["uuid"] not in ready
                                for x in sources.get("official",[]))
        return result



def byte_range(value, length):
    if not value:
        return 0, length - 1
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", value)
    if not match or not any(match.groups()):
        raise ValueError
    start, end = match.groups()
    if not start:
        lo, hi = max(0, length - int(end)), length - 1
    else:
        lo, hi = int(start), min(int(end), length - 1) if end else length - 1
    if lo > hi:
        raise ValueError
    return lo, hi


def require(test):
    if not test:
        raise ValueError("Invalid journal")


def integer(value, low, high=2**53-1):
    require(type(value) is int and low <= value <= high)


def decode_photo(value, width, height):
    """Accept only the fixed-size PNG produced by the corresponding profile canvas."""
    if value is None:
        return None
    require(isinstance(value, str) and len(value) <= 6 * width * height + 128 * 1024)
    png = base64.b64decode(value, validate=True)
    require(png.startswith(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR"))
    require(png[16:24] == width.to_bytes(4, "big") + height.to_bytes(4, "big"))
    require(png[24:29] in (b"\x08\x06\0\0\0", b"\x08\x02\0\0\0"))
    # Check chunk lengths and checksums before bounded decompression of RGB(A) rows.
    offset = 8
    compressed = bytearray()
    while offset < len(png):
        end = offset + 8 + int.from_bytes(png[offset:offset+4], "big")
        require(end + 4 <= len(png))
        kind = png[offset+4:offset+8]
        require(zlib.crc32(png[offset+4:end]) == int.from_bytes(png[end:end+4], "big"))
        if kind == b"IDAT":
            compressed.extend(png[offset+8:end])
        elif kind == b"IEND":
            require(end == offset + 8 and end + 4 == len(png))
            break
        else:
            require(offset == 8 or (kind[0] & 32 and kind != b"acTL"))
        offset = end + 4
    else:
        raise ValueError("Missing PNG end")
    stride = 1 + width * (4 if png[25] == 6 else 3)
    stream = zlib.decompressobj()
    try:
        pixels = stream.decompress(compressed, stride * height + 1)
    except zlib.error as exc:
        raise ValueError("Invalid PNG") from exc
    require(stream.eof and not stream.unused_data and len(pixels) == stride * height)
    require(all(f <= 4 for f in pixels[::stride]))
    return png


def validate(state, ids):
    def routine(p, session=False, historical=False):
        integer(p["id"], 1)
        require(p["name"].strip())
        require(isinstance(p["items"], list) and p["items"])
        if not historical or p["minutes"] is not None:
            integer(p["minutes"], 1, 1440 if session else 600)
        require(isinstance(p["days"], list))
        for day in p["days"]:
            integer(day, 0, 6)
        start = date.fromisoformat(p["start"])
        if p.get("end") is not None:
            require(date.fromisoformat(p["end"]) >= start)
        if session:
            date.fromisoformat(p["date"])
            if "startTime" in p:
                require(re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d", p["startTime"]))
            integer(p["index"], 0, len(p["items"]) - 1)
            if historical and p["minutes"] is None:
                require(p["elapsed"] is None and p["since"] is None)
            else:
                integer(p["elapsed"], 0)
            if p["since"] is not None:
                integer(p["since"], 0)
        for item in p["items"]:
            require(item["id"] in ids)
            integer(item["sets"], 1, 20)
            integer(item["reps"], 1, 200)
            if session:
                require(isinstance(item["rows"], list) and len(item["rows"]) == item["sets"])
                for row in item["rows"]:
                    require(type(row["done"]) is bool)
                    if not historical or row["kg"] is not None:
                        require(type(row["kg"]) in (int, float) and 0 <= row["kg"] <= 1500)
                    integer(row["reps"], 1, 200)

    require(isinstance(state, dict) and state["name"].strip())
    require(state.get("theme", "classic") in ("classic", "women", "custom"))
    require(re.fullmatch(r"#[0-9a-fA-F]{6}", state.get("themeColor", "#147a70")))
    require(state.get("customCover", "row") in (
        "row", "sprint", "boxing", "ropes", "warrior", "stretch", "twist", "pilates",
        "dance", "yoga", "ball", "tennis"))
    require(state.get("palette", "maillard") in ("maillard", "dopamine"))
    require(state.get("menCover", "row") in ("row", "sprint", "boxing", "ropes"))
    require(state.get("cover", "warrior") in ("warrior", "stretch", "twist", "pilates"))
    require(state.get("dopamineCover", "dance") in ("dance", "yoga", "ball", "tennis"))
    require(all(isinstance(state[k], list) for k in ("plans", "logs")))
    plan_ids = {p["id"] for p in state["plans"]}
    require(len(plan_ids) == len(state["plans"]))
    for plan in state["plans"]:
        routine(plan)
    for day, plan_id in state["dates"].items():
        date.fromisoformat(day)
        require(plan_id == 0 or plan_id in plan_ids)
    for log in state["logs"]:
        routine(log, session=True, historical=True)
    if state["active"] is not None:
        routine(state["active"], session=True)
        require(state["active"]["id"] in plan_ids)


def journal_snapshot(db, account):
    version, data, avatar, cover = db.execute("""
        SELECT version,state,EXISTS(SELECT 1 FROM account_avatar WHERE account=accounts.id),
            EXISTS(SELECT 1 FROM account_cover WHERE account=accounts.id)
        FROM accounts WHERE id=?""", (account,)).fetchone()
    return dict(version=version, state=json.loads(data), hasAvatar=bool(avatar), hasCover=bool(cover))


class Handler(BaseHTTPRequestHandler):
    def respond(self, content, mime="application/json", status=200, headers=None):
        if mime == "application/json":
            content = json.dumps(content, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        cache = "private, max-age=86400" if mime in ("video/mp4", "image/jpeg") else "no-cache"
        self.send_header("Cache-Control", "no-store" if self.path.startswith('/api/') else cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(content)
            except (ConnectionResetError, BrokenPipeError):
                pass

    def do_HEAD(self):
        self.do_GET()

    def account(self, db):
        user = accounts.current(db, self.headers.get("Cookie"))
        # A stale tab must not save one person's state into another account.
        if user and (self.command in ("GET", "HEAD") or self.headers.get("X-TF-Account") == str(user[0])):
            return user
        self.respond({"error": "请重新登录"}, status=401)
        return None

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            path = "/index.html"
        if (re.fullmatch(r"/trophies/[a-z]+\.png", path)
            or re.fullmatch(r"/muscles/(?:(?:main|secondary)/muscle-\d+|muscular_system_(?:front|back))\.svg", path)
            or re.fullmatch(r"/illustrations/[a-f0-9-]+\.(?:png|jpe?g|jfif|webp|avif|gif)",path)
            or re.fullmatch(r"/[a-z0-9-]+\.(html|js|css|svg|jpg|png|woff2)", path)):
            file = ROOT / "static" / path[1:]
            if file.is_file():
                return self.respond(file.read_bytes(), mimetypes.guess_type(file)[0] or "image/jpeg")
        with closing(connect()) as db:
            if path == "/credits":
                return self.respond(credits.page(), "text/html; charset=utf-8")
            match = re.fullmatch(r"/credits/(\d{1,7})", path)
            if match:
                row = db.execute("SELECT info FROM exercise WHERE id=?", (match[1],)).fetchone()
                if not row:
                    return self.send_error(404)
                return self.respond(credits.page(bundled_item(row[0])), "text/html; charset=utf-8")
            if path == "/api/health":
                return self.respond({"exercises": db.execute("SELECT count(*) FROM exercise").fetchone()[0]})
            if path == "/api/session":
                user = accounts.current(db, self.headers.get("Cookie"))
                return self.respond({"account": user[0] if user else None})
            if path == "/api/exercises":
                return self.respond({"exercises": list(listing(db))})
            if path in ("/api/avatar", "/api/cover"):
                user = self.account(db)
                if not user:
                    return
                table = "account_avatar" if path == "/api/avatar" else "account_cover"
                row = db.execute(f"SELECT png FROM {table} WHERE account=?", (user[0],)).fetchone()
                if not row:
                    return self.respond({}, status=404)
                return self.respond(row[0], "image/png")
            if path == "/api/data":
                user = self.account(db)
                if not user:
                    return
                return self.respond(dict(**journal_snapshot(db, user[0]), exercises=list(listing(db,user[0])),
                                         account=user[0], username=user[1]))
            match = re.fullmatch(r"/(media|api/video)/(\d{1,7})\.(mp4|jpg)", path)
            if match:
                source, ident, ext = match.groups()
                column = "video" if ext == "mp4" else "poster"
                if source == "api/video":
                    db.execute("BEGIN")
                    user = self.account(db)
                    if not user:
                        return
                    table = "account_video"
                    row = db.execute("SELECT length(video),rowid FROM account_video WHERE account=? AND id=?",
                                     (user[0],ident)).fetchone() if ext == "mp4" else None
                else:
                    table = "exercise"
                    meta = db.execute("SELECT info FROM exercise WHERE id=?", (ident,)).fetchone()
                    if meta:
                        item = json.loads(meta[0])
                        if not item["hasVideo"]:
                            ident = SHARED.get(item["uuid"], ident)
                    row = db.execute(f"SELECT length({column}),rowid FROM exercise WHERE id=?", (ident,)).fetchone()
                if row and row[0]:
                    size = row[0]
                    requested = self.headers.get("Range")
                    headers = {"Accept-Ranges": "bytes"}
                    try:
                        lo, hi = byte_range(requested, size)
                    except ValueError:
                        return self.respond({}, status=416, headers={"Content-Range": f"bytes */{size}"})
                    if requested:
                        headers["Content-Range"] = f"bytes {lo}-{hi}/{size}"
                    with db.blobopen(table, column, row[1], readonly=True) as blob:
                        blob.seek(lo)
                        return self.respond(blob.read(hi-lo+1), mimetypes.guess_type(path)[0],
                                            206 if requested else 200, headers)
        self.send_error(HTTPStatus.NOT_FOUND)

    def trusted(self):
        origin = self.headers.get("Origin")
        return (not origin or urlsplit(origin).netloc == self.headers.get("Host")) and (
            self.headers.get("Sec-Fetch-Site", "same-origin") in ("none","same-origin"))

    def do_POST(self):
        if not self.trusted() or self.headers.get("X-Total-Fitness") != "1":
            return self.send_error(403)
        if self.path in ("/api/login", "/api/register", "/api/logout"):
            return self.auth()
        if self.path != "/api/sync":
            return self.send_error(404)
        with closing(connect()) as db:
            if not self.account(db):
                return
        if not SYNC_LOCK.acquire(blocking=False):
            return self.respond({"error":"同步正在进行"}, status=409)
        try:
            self.respond(refresh())
        except (ValueError, KeyError, TypeError, OSError, sqlite3.Error) as exc:
            print("Sync error", exc)
            self.respond({"error":"同步失败，已保留原动作库"},status=502)
        finally:
            SYNC_LOCK.release()

    def auth(self):
        cookie = self.headers.get("Cookie")
        try:
            with closing(connect()) as db, db:
                if self.path == "/api/logout":
                    if not self.account(db):
                        return
                    accounts.revoke(db, cookie)
                    header = accounts.cookie_header()
                else:
                    length = int(self.headers.get("Content-Length", "0"))
                    if self.headers.get_content_type() != "application/json" or not 0 < length <= 4096:
                        raise ValueError
                    header = accounts.authenticate(db, self.path.split("/")[-1],
                                                   json.loads(self.rfile.read(length)), cookie)
        except accounts.AuthError as exc:
            return self.respond({"error": str(exc)}, status=exc.status)
        except (ValueError, RecursionError):
            return self.respond({"error": "账号信息格式不正确"}, status=400)
        self.respond({"ok": True}, headers={"Set-Cookie": header})

    def do_DELETE(self):
        self.personal(remove=True)

    def personal(self, remove=False):
        if not self.trusted() or self.headers.get("X-Total-Fitness") != "1":
            return self.send_error(403)
        match = re.fullmatch(r"/api/video/(\d{1,7})",self.path)
        if not match:
            return self.send_error(404)
        key = int(match[1])
        with closing(connect()) as db, db:
            user = self.account(db)
            if not user:
                return
            if not db.execute("SELECT 1 FROM exercise WHERE id=?", (key,)).fetchone():
                return self.send_error(404)
            if remove:
                db.execute("DELETE FROM account_video WHERE account=? AND id=?", (user[0],key))
            else:
                size = self.headers.get("Content-Length","")
                if not size.isdecimal() or not 32 <= int(size) <= 64*1024*1024:
                    return self.respond({"error":"文件大小须在 64 MB 以内"},status=413)
                if self.headers.get_content_type() != "video/mp4":
                    return self.send_error(415)
                video = self.rfile.read(int(size))
                if (len(video)!=int(size) or video[4:8]!=b"ftyp" or b"moov" not in video
                        or b"mdat" not in video or b"vide" not in video):
                    return self.respond({"error":"无法识别 MP4 视频"},status=400)
                db.execute("REPLACE INTO account_video VALUES(?,?,?,?)",
                           (user[0],key,video,hashlib.sha256(video).hexdigest()[:16]))
        self.respond({"ok":True})


    def do_PUT(self):
        if self.path.startswith("/api/video/"):
            return self.personal()

        if self.path != "/api/data" or self.headers.get_content_type() != "application/json":
            return self.send_error(400)
        if not self.trusted():
            return self.send_error(403)
        try:
            length = int(self.headers["Content-Length"])
            if not 0 < length <= 16 * 1024 * 1024:
                return self.send_error(413)
            data = json.loads(self.rfile.read(length))
            state = data["state"]
            with closing(connect()) as db, db:
                user = self.account(db)
                if not user:
                    return
                validate(state, {r[0] for r in db.execute("SELECT id FROM exercise")})
                photos = {}
                for key, dimensions in (("avatar", (256, 256)), ("cover", (1500, 500))):
                    if key in data:
                        photos[key] = decode_photo(data[key], *dimensions)
                changed = db.execute("UPDATE accounts SET version=version+1,state=? WHERE id=? AND version=?",
                                     (json.dumps(state, ensure_ascii=False, allow_nan=False), user[0], int(data["version"])))
                if not changed.rowcount:
                    # No rows changed. Release the write lock before sending the current journal.
                    db.rollback()
                    current = journal_snapshot(db, user[0])
                    return self.respond({"error": "版本冲突", "current": current}, status=409)
                for key, photo in photos.items():
                    if photo is None:
                        db.execute(f"DELETE FROM account_{key} WHERE account=?", (user[0],))
                    else:
                        db.execute(f"REPLACE INTO account_{key}(account,png) VALUES(?,?)", (user[0], photo))
                version = db.execute("SELECT version FROM accounts WHERE id=?", (user[0],)).fetchone()[0]
        except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
            return self.respond({"error": "训练数据格式不正确"}, status=400)
        self.respond({"version": version})


if __name__ == "__main__":
    initialize()
    ThreadingHTTPServer((os.getenv("HOST", "0.0.0.0"), int(os.getenv("PORT", "8000"))), Handler).serve_forever()
