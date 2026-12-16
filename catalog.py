"""Normalize public exercise metadata. UUID identifies a movement, integer IDs stay stable in plans."""
import csv
import html
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen
from uuid import UUID

ROOT = Path(__file__).resolve().parent
CATEGORIES = {8:"手臂", 9:"腿部", 10:"腹部", 11:"胸部", 12:"背部", 13:"肩部", 14:"小腿", 15:"有氧"}
EQUIPMENT = {1:"杠铃", 2:"曲杆", 3:"哑铃", 4:"瑜伽垫", 5:"健身球", 6:"单杠", 7:"自重",
             8:"训练凳", 9:"上斜凳", 10:"壶铃", 11:"弹力带", 12:"绳索"}
SOURCE_DIR = ROOT / "third_party"
PROVIDER = json.loads((SOURCE_DIR / "sources.json").read_text())
SOURCES = {k: PROVIDER[k] for k in ("local", "official")}
EXERCISES = SOURCE_DIR / "exercises.json"
VIDEOS = SOURCE_DIR / "videos.json"


def download(base):
    rows = []
    while True:
        url = f"{base}/api/v2/exerciseinfo/?limit=1500&offset={len(rows)}"
        with urlopen(url, timeout=40) as response:
            page = json.loads(response.read(32*1024*1024))
        rows.extend(page["results"])
        if not page["next"]:
            if len(rows) != page["count"] or not rows:
                raise ValueError("Incomplete exercise catalog")
            return rows
        if not page["results"] or len(rows) > 50000:
            raise ValueError("Invalid pagination")


def online():
    with ThreadPoolExecutor(2) as pool:
        requests = {k:pool.submit(download, host) for k,host in SOURCES.items()}
    result = {}
    for key, request in requests.items():
        try:
            result[key] = request.result()
        except (OSError, ValueError, KeyError) as exc:
            print("Sync unavailable:", key, str(exc)[:140], flush=True)
    if not result:
        raise ValueError("Both sources unavailable")
    return result


def plain(value):
    text = re.sub(r"</(?:li|p|div|h[1-6])>|<br\s*/?>", "\n", value or "", flags=re.I)
    text = html.unescape(re.sub(r"<[^>]*>", "", text))
    return "\n".join(x.strip() for x in text.splitlines() if x.strip())


def credit(item):
    names = list(dict.fromkeys([item.get("license_author"), *(item.get("author_history") or [])]))
    return {"by": ", ".join(x for x in names if x) or PROVIDER["provider"], "terms": item["license"]}


def normalize(sources, previous=()):
    """Merge by UUID with stable IDs. Never drop a missing source or reuse an old ID."""
    previous = {item["uuid"]: item for item in previous}
    taken = {item["id"] for item in previous.values()}
    nxt = max(taken | {1000000}) + 1
    with (ROOT/"exercises.tsv").open() as f:
        favorite = {int(x["id"]):x for x in csv.DictReader(f,delimiter="\t")}
    zh = {int(i):s for i,s in (line.split(" ",1) for line in (ROOT/"scripts/zh.tsv").read_text().splitlines())}
    hints = {int(i):s for i,s in (line.split(" ",1) for line in (ROOT/"scripts/cues.tsv").read_text().splitlines())}
    files = {p.stem:p.name for p in (ROOT/"static/illustrations").glob("*") if p.suffix!=".part"}
    lookup = {key:{str(UUID(x["uuid"])):x for x in rows} for key,rows in sources.items()}
    entries = previous.copy()
    for uid in dict.fromkeys(uid for index in lookup.values() for uid in index):
        old = previous.get(uid,{})
        local = lookup.get("local",{}).get(uid)
        official = lookup.get("official",{}).get(uid)
        ex = local or official
        local_id = local["id"] if local else old.get("localId")
        remote_id = official["id"] if official else old.get("officialId")
        key = old.get("id",ex["id"])
        if not old and key in taken:
            key = nxt
            nxt += 1
        taken.add(key)
        custom = favorite.get(key,{})
        trans = {t["language"]:t for t in ex["translations"]}
        remote = {t["language"]:t for t in (official or {}).get("translations",[])}
        english = trans.get(2) or remote.get(2)
        if not english:
            continue
        en = english["name"].strip()
        translated = trans.get(24,{})
        name = translated.get("name") or zh.get(remote_id) or old.get("name") or en
        if en.endswith("(Custom)") and not name.endswith("（自定义）"):
            name += "（自定义）"
        primary = [m["id"] for m in (ex["muscles"] or (official or {}).get("muscles",[]))]
        secondary = [m["id"] for m in ex["muscles_secondary"]]
        equipment = [EQUIPMENT.get(t["id"],t["name"]) for t in (ex["equipment"] or (official or {}).get("equipment",[]))]
        if custom.get("gear") and custom["gear"] not in equipment:
            equipment.insert(0,custom["gear"])
        defaults = {"器械":(12,301,366,367,374,590,1414,2623,1494,2708,2749,2717,2699,1672,1654,1655,1883,2718),
                    "杠铃":(268,630,1757), "绳索":(512,1806), "自重":(376,909,910,1956,320,1669)}
        for kind, keys in defaults.items():
            if key in keys:
                equipment = [kind]
                break
        if not equipment:
            for term, gear in [("哑铃","哑铃"),("杠铃","杠铃"),("绳索","绳索"),("壶铃","壶铃"),
                               ("弹力带","弹力带"),("史密斯","器械"),("器械","器械"),("机","器械"),
                               ("吊环","吊环"),("泡沫轴","泡沫轴")]:
                if term in name:
                    equipment.append(gear)
                    break
        if not english.get("description") and remote.get(2,{}).get("description"):
            english = remote[2]
        desc = plain(english.get("description"))
        cn = next((t for t in (translated,remote.get(24,{})) if re.search("[一-龥]",t.get("description") or "")),None)
        images = [{**credit(i),"file":files[i["uuid"]],"url":i["image"]} for i in
                  sorted((official or {}).get("images",[]), key=lambda i:not i["is_main"])
                  if i["uuid"] in files and i["image"].startswith(SOURCES["official"] + "/")]
        if "哑铃" in name and "哑铃" in equipment:
            equipment = ["哑铃"]+[g for g in equipment if g!="哑铃"]
        aliases = list(dict.fromkeys(s for s in [name,en,translated.get("name"),remote.get(2,{}).get("name"),
                       *[a["alias"] for a in english.get("aliases",[]) if a.get("alias")]] if s))
        entry = dict(id=key,uuid=uid,localId=local_id,officialId=remote_id,
                     name=custom.get("name", name),en=custom.get("en",en),aliases=aliases,
                     part=CATEGORIES.get(ex["category"]["id"],"其他"),
                     equipment=equipment,gear=equipment[0] if equipment else "未标注",
                     muscles=primary,secondary=secondary,images=images or old.get("images",[]),
                     cue=custom.get("cue",hints.get(key,"")),description=desc,credit=credit(english),
                     zhText=plain(cn["description"]) if cn else old.get("zhText",""),
                     zhCredit=credit(cn) if cn else old.get("zhCredit"))
        # A remote-only refresh must not replace local translations or local IDs.
        if local_id and not local and old:
            entry = {**old, **{k:entry[k] for k in ("images","zhText","zhCredit","officialId")}}
        entries[uid] = entry
    return sorted(entries.values(),key=lambda x:x["id"])


if __name__=="__main__":
    import argparse
    import subprocess
    import sys
    parser=argparse.ArgumentParser(description="Refresh offline Total Fitness data on the host")
    parser.add_argument("--local",default=PROVIDER["localBrowser"])
    parser.add_argument("--official",default=SOURCES["official"])
    parser.add_argument("--media",action="store_true")
    args=parser.parse_args()
    def load(source):
        if source.startswith(("http://","https://")):
            import tempfile
            with tempfile.TemporaryDirectory() as tmp:
                path=Path(tmp)/"page.json"
                subprocess.run(["curl","-fsSL","--retry","2",source+"/api/v2/exerciseinfo/?limit=5000","-o",path],check=True)
                return load(str(path))
        page=json.loads(Path(source).read_text())
        if page["next"] or len(page["results"])!=page["count"]:
            raise ValueError("Incomplete snapshot")
        return page["results"]
    data={"local":load(args.local),"official":load(args.official)}
    if args.media:
        from scripts.media import prepare
        from scripts.illustrations import prepare_images
        prepare(data["official"])
        prepare_images(data["official"])
    out=EXERCISES
    rows=normalize(data,json.loads(out.read_text()) if out.exists() else [])
    tmp=out.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows,ensure_ascii=False,indent=2)+"\n")
    tmp.replace(out)
    print("Local",len(data["local"]),"Official",len(data["official"]),"Union",len(rows))
