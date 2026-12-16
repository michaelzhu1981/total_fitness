"""Read-only integration check. Uses the HTTP endpoints a browser uses."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.request import Request, urlopen
from urllib.error import HTTPError

base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8090"
root = Path(__file__).resolve().parents[1]
media = root / 'media'
items = json.load(urlopen(base + '/api/exercises'))['exercises']
catalog = {x["uuid"]:x for x in items}
bundled = json.loads((root/'third_party/exercises.json').read_text())
assert len(items) == len(catalog)
assert all(x['uuid'] in catalog and x['id'] == catalog[x['uuid']]['id'] for x in bundled)
assert all(x['name'] and x['en'] for x in items)
clips = [item for item in items if item['hasVideo'] and not item.get('custom')]
pictures = {i['file'] for x in items for i in x['images']}

def check_clip(item):
    key = str(item["id"])
    url = base + "/media/" + key
    asset = str(item.get("videoRef",key))
    assert urlopen(url + ".jpg").read() == (media / (asset + ".jpg")).read_bytes(), key
    response = urlopen(Request(url + ".mp4", headers={"Range": "bytes=1024-2047"}))
    with (media / (asset + '.mp4')).open("rb") as f:
        f.seek(1024)
        assert response.status == 206 and response.read() == f.read(1024), key
    clip = urlopen(url + ".mp4").read()
    assert hashlib.sha256(clip).hexdigest() == item['sha256'], key
    if not item.get("videoRef"):
        subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-threads", "2", "-i", "pipe:0", "-f", "null", "-"],
                       input=clip, check=True)

def check_image(name):
    assert urlopen(base+"/illustrations/"+name).read()==(root/"static/illustrations"/name).read_bytes(), name

with concurrent.futures.ThreadPoolExecutor(4) as pool:
    list(pool.map(check_clip,clips))
    list(pool.map(check_image,pictures))
for ext in ("mp4","jpg"):
    key = next(x["id"] for x in items if not x['hasVideo'])
    try:
        urlopen(f"{base}/media/{key}.{ext}")
    except HTTPError as e:
        assert e.code == 404
    else:
        raise AssertionError("Missing assets must not be served as empty files")
print(len(items), "exercises,",len(clips), "bundled or shared video mappings,",len(pictures),"images verified")
print("Local coverage:",sum(bool(i['localId']) for i in items), "Official coverage:",sum(bool(i['officialId']) for i in items))
