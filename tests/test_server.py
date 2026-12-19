import base64
import json
import struct
import tempfile
import threading
import unittest
import zlib
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from contextlib import closing
import server


def cover_fixture():
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    header = struct.pack(">IIBBBBB", 1500, 500, 8, 2, 0, 0, 0)
    rows = bytes((1 + 3 * 1500) * 500)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


class ServiceTest(unittest.TestCase):
    def test_empty_plan_list_allows_profile_but_not_dangling_schedules(self):
        state = dict(name="新用户", plans=[], logs=[], dates={}, active=None)
        server.validate(state, set())
        server.validate(dict(state, theme="classic"), set())
        with self.assertRaises(ValueError):
            server.validate(dict(state, theme="unknown"), set())
        with self.assertRaises(ValueError):
            server.validate(dict(state, theme="women", cover="unknown"), set())
        server.validate(dict(state, theme="custom", customCover="ball", themeColor="#FFab01"), set())
        for field, value in [("palette", "unknown"), ("menCover", "dance"), ("dopamineCover", "row"),
                             ("themeColor", "red"), ("themeColor", "#12xy12"), ("customCover", "unknown")]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                server.validate({**state, field: value}, set())
        state["dates"]["2026-12-15"] = 1
        with self.assertRaises(ValueError):
            server.validate(state, set())

    def test_optional_end_and_missing_historical_measurements(self):
        plan = dict(id=1, days=[5], name="训练", start="2026-01-01", end="2026-01-10", minutes=30,
                    items=[dict(id=2, sets=1, reps=10)])
        log = dict(plan, date="2026-01-03", minutes=None, since=None, elapsed=None, index=0,
                   items=[dict(id=2, sets=1, reps=10, rows=[dict(reps=10, kg=None, done=True)])])
        state = dict(name="用户", plans=[plan], logs=[log], dates={}, active=None)
        server.validate(state, {2})
        with self.assertRaises(ValueError):
            server.validate(dict(state, active=log), {2})
        with self.assertRaises(ValueError):
            server.validate(dict(state, active=dict(log, minutes=30, elapsed=100)), {2})
        with self.assertRaises(ValueError):
            server.validate(dict(state, plans=[dict(plan, end="2025-12-31")]), {2})

    def test_range(self):
        self.assertEqual(server.byte_range("bytes=4-", 10), (4, 9))
        self.assertEqual(server.byte_range("bytes=-3", 10), (7, 9))
        self.assertEqual(server.byte_range("bytes=2-12", 10), (2, 9))
        for invalid in ["bytes=12-13", "bytes=-0", "bytes=2-1", "bytes=-"]:
            with self.assertRaises(ValueError):
                server.byte_range(invalid, 10)

    def test_save_restart_and_stale_update(self):
        original = server.DB
        self.addCleanup(setattr, server, "DB", original)
        with tempfile.TemporaryDirectory() as folder:
            server.DB = str(Path(folder) / "test.db")
            server.initialize()
            with server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler) as http:
                thread = threading.Thread(target=http.serve_forever, daemon=True)
                thread.start()
                try:
                    url = f"http://127.0.0.1:{http.server_port}/api/data"
                    exercises = json.load(urlopen(url.replace("/data", "/exercises")))["exercises"]
                    self.assertNotIn(server.catalog.PROVIDER["provider"].lower(), json.dumps(exercises).lower())
                    for item in exercises:
                        self.assertEqual(item["credits"], f"/credits/{item['id']}")
                    for key, label in [(73, "视频原片"), (50, "图解 1"), (139, "视频原片")]:
                        notice = urlopen(url.replace("/api/data", f"/credits/{key}")).read().decode()
                        self.assertIn("动作原文", notice)
                        self.assertIn(label, notice)
                    with self.assertRaises(HTTPError) as missing_source:
                        urlopen(url.replace("/api/data", "/credits/9999999"))
                    self.assertEqual(missing_source.exception.code, 404)
                    credentials = dict(username="训练者A", password="test password")
                    def auth(action, data, headers=None):
                        auth_headers = {"X-Total-Fitness":"1", "Content-Type":"application/json", **(headers or {})}
                        return urlopen(Request(url.replace("/data", "/" + action),
                                               json.dumps(data).encode(), auth_headers))

                    cookie = auth("register", credentials).headers["Set-Cookie"].split(";")[0]
                    headers = {"Cookie":cookie, "X-TF-Account":"1", "X-Total-Fitness":"1"}
                    def get(path=url, auth_headers=headers):
                        return urlopen(Request(path, headers=auth_headers))

                    def write(data):
                        req = Request(url, json.dumps(data).encode(), method="PUT",
                                      headers={**headers, "Content-Type": "application/json"})
                        return json.load(urlopen(req))

                    item = dict(id=73, sets=1, reps=8)
                    plan = dict(id=1, start="2026-12-14", days=[0], name="力量", en="Strength",
                                minutes=20, items=[item])
                    journal = dict(plans=[plan], name="用户", dates={}, active=None, logs=[])
                    # A 256 x 256 RGB PNG, the profile editor's output size.
                    avatar = (
                        "iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAIAAADTED8xAAAACXBIWXMAAAABAAAAAQBPJcTWAAAA1UlEQVR42u3B"
                        "MQEAAADCoPVP7WULoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
                        "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
                        "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
                        "AAAAAACAGwEtAAGey8LtAAAAAElFTkSuQmCC"
                    )
                    endpoint = url.replace("/data", "/avatar")
                    cover_url = url.replace("/data", "/cover")
                    cover = cover_fixture()
                    first = dict(version=0, state=journal, avatar=avatar, cover=base64.b64encode(cover).decode())
                    self.assertEqual(write(first)["version"], 1)
                    with self.assertRaises(HTTPError) as conflict:
                        write(dict(first, avatar=None, cover=None))
                    self.assertEqual(conflict.exception.code, 409)
                    self.assertEqual(conflict.exception.headers["Cache-Control"], "no-store")
                    self.assertEqual(json.load(conflict.exception)["current"],
                                     dict(version=1, state=journal, hasAvatar=True, hasCover=True))
                    with self.assertRaises(HTTPError) as invalid_avatar:
                        write(dict(first, version=1, avatar=avatar[:-8]))
                    self.assertEqual(invalid_avatar.exception.code, 400)
                    with self.assertRaises(HTTPError) as invalid_cover:
                        write(dict(first, version=1, cover=avatar, avatar=None))
                    self.assertEqual(invalid_cover.exception.code, 400)
                    # Existing plans can retain their old subtitle alongside single-name plans.
                    journal["plans"].append(dict(plan, id=2))
                    del plan["en"]
                    row = dict(reps=8, done=True, kg=12.5)
                    session = dict(plan, index=0, date=plan["start"], since=None, elapsed=32000,
                                   items=[dict(item, rows=[row])])
                    journal["active"] = session
                    journal["theme"] = "women"
                    journal["cover"] = "stretch"
                    write(dict(version=1, state=journal))
                    journal["active"] = None
                    journal.update(palette="dopamine", menCover="boxing", dopamineCover="tennis")
                    journal["logs"].append(session)
                    write(dict(version=2, state=journal))
                    server.initialize()
                    self.assertEqual(json.load(get())["state"], journal)
                    self.assertTrue(json.load(get())["hasAvatar"])
                    self.assertTrue(json.load(get())["hasCover"])
                    response = get(cover_url)
                    self.assertEqual(response.headers["Cache-Control"], "no-store")
                    self.assertEqual(response.read(), cover)
                    response = get(endpoint)
                    self.assertEqual(response.headers["Cache-Control"], "no-store")
                    self.assertEqual(response.read(), base64.b64decode(avatar))
                    clip=(server.ROOT/"media/73.mp4").read_bytes()
                    target=url.replace("/api/data","/api/video/9")
                    headers["Content-Type"]="video/mp4"
                    with self.assertRaises(HTTPError):
                        urlopen(Request(target,b'bad',headers,method="PUT"))
                    urlopen(Request(target,clip,headers,method="PUT"))
                    server.initialize()
                    self.assertEqual(get(target + ".mp4").read(),clip)
                    self.assertEqual(get(target + ".mp4", {**headers,"Range":"bytes=5-12"}).read(),clip[5:13])
                    other = auth("register", dict(credentials, username="训练者B"))
                    second = {"Cookie":other.headers["Set-Cookie"].split(";")[0], "X-TF-Account":"2"}
                    data = json.load(get(url, second))
                    self.assertIsNone(data["state"])
                    self.assertFalse(data["hasAvatar"])
                    self.assertFalse(data["hasCover"])
                    with self.assertRaises(HTTPError) as hidden_cover:
                        get(cover_url, second)
                    self.assertEqual(hidden_cover.exception.code, 404)
                    with self.assertRaises(HTTPError) as missing:
                        get(endpoint, second)
                    self.assertEqual(missing.exception.code, 404)
                    self.assertFalse(any(x.get("custom") for x in data["exercises"]))
                    with self.assertRaises(HTTPError) as private:
                        get(target + ".mp4", second)
                    self.assertEqual(private.exception.code, 404)
                    with self.assertRaises(HTTPError) as stale_tab:
                        urlopen(Request(url, json.dumps(first).encode(), method="PUT",
                                        headers={**second, "X-TF-Account":"1", "Content-Type":"application/json"}))
                    self.assertEqual(stale_tab.exception.code, 401)
                    self.assertNotIn("current", json.load(stale_tab.exception))
                    self.assertIsNone(json.load(get(url,second))["state"])
                    urlopen(Request(target,headers=headers,method="DELETE"))
                    self.assertEqual(json.load(get())["state"],journal)
                    item["id"] = -1
                    with self.assertRaises(HTTPError) as invalid:
                        write(dict(version=3, state=journal))
                    self.assertEqual(invalid.exception.code, 400)
                    item["id"] = 73
                    write(dict(state=journal, version=3, avatar=None))
                    self.assertFalse(json.load(get())["hasAvatar"])
                    with self.assertRaises(HTTPError) as removed:
                        get(endpoint)
                    self.assertEqual(removed.exception.code, 404)
                    self.assertEqual(get(cover_url).read(), cover)
                    write(dict(state=journal, version=4, cover=None))
                    self.assertFalse(json.load(get())["hasCover"])
                    with self.assertRaises(HTTPError) as removed_cover:
                        get(cover_url)
                    self.assertEqual(removed_cover.exception.code, 404)
                finally:
                    http.shutdown()
                    thread.join()

    def test_authentication(self):
        with tempfile.TemporaryDirectory() as folder:
            original = server.DB
            self.addCleanup(setattr, server, "DB", original)
            server.DB = str(Path(folder) / "auth.db")
            with closing(server.connect()) as db, db:
                db.execute("CREATE TABLE journal(id INTEGER, state TEXT)")
                db.execute("INSERT INTO journal VALUES(1, 'old journal')")
                server.accounts.initialize(db)
            with server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler) as http:
                thread = threading.Thread(target=http.serve_forever, daemon=True)
                thread.start()
                try:
                    base = f"http://127.0.0.1:{http.server_port}/api/"
                    def post(action, user="小龙A", password="test password", cookie=""):
                        headers = {"Content-Type":"application/json", "X-Total-Fitness":"1",
                                   "Cookie":cookie, "X-TF-Account":"1"}
                        return urlopen(Request(base + action,
                                              json.dumps(dict(username=user,password=password)).encode(), headers))

                    def session(cookie):
                        return json.load(urlopen(Request(base + "session", headers={"Cookie":cookie})))["account"]

                    for endpoint in ["data", "video/9.mp4", "avatar", "cover"]:
                        with self.assertRaises(HTTPError) as denied:
                            urlopen(base + endpoint)
                        self.assertEqual(denied.exception.code, 401)
                    for action in ["sync", "logout"]:
                        with self.assertRaises(HTTPError) as denied:
                            post(action)
                        self.assertEqual(denied.exception.code, 401)
                    with self.assertRaises(HTTPError) as invalid:
                        post("register", password="short")
                    self.assertEqual(invalid.exception.code, 400)
                    result = post("register")
                    header = result.headers["Set-Cookie"]
                    self.assertIn("HttpOnly", header)
                    self.assertIn("SameSite=Strict", header)
                    cookie = header.split(";")[0]
                    self.assertEqual(session(cookie), 1)
                    with closing(server.connect()) as db:
                        self.assertEqual(db.execute("SELECT state FROM journal").fetchone()[0], "old journal")
                        self.assertEqual(db.execute("SELECT state FROM accounts").fetchone()[0], "null")
                    with self.assertRaises(HTTPError) as duplicate:
                        post("register", user="小龙a")
                    self.assertEqual(duplicate.exception.code, 409)
                    with self.assertRaises(HTTPError) as wrong:
                        post("login", password="incorrect")
                    self.assertEqual(wrong.exception.code, 401)
                    post("logout", cookie=cookie)
                    self.assertIsNone(session(cookie))
                    new = post("login", user="小龙a").headers["Set-Cookie"].split(";")[0]
                    self.assertNotEqual(cookie, new)
                    self.assertEqual(session(new), 1)
                    with closing(server.connect()) as db, db:
                        db.execute("UPDATE sessions SET expires=0")
                    self.assertIsNone(session(new))
                finally:
                    http.shutdown()
                    thread.join()

    def test_incremental_catalog(self):
        import catalog
        first = json.loads(catalog.EXERCISES.read_text())
        sample = first[0]
        source = dict(uuid=sample["uuid"],id=sample["id"],equipment=[],muscles=[],muscles_secondary=[],
                      translations=[dict(language=2,name="Example",description="<p>Example</p>",license=2),
                                    dict(language=24,name="中文名称",description="",license=2)],
                      category={"id":10})
        rows = catalog.normalize({"local":[source]}, first)
        self.assertEqual(len(rows),len(first))
        self.assertEqual(rows[0]["name"], "中文名称")
        self.assertEqual(rows[1:],first[1:])
        self.assertEqual(rows, catalog.normalize({"local":[source]},rows))
        source["uuid"]="4f8cdb78-eca4-4f97-8048-27d61997de25"
        more = catalog.normalize({"official":[source]},rows)
        self.assertEqual(len(more),len(first)+1)
        self.assertEqual(len({r["id"] for r in more}),len(more))
