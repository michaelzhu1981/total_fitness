"""Fetch existing non-AI illustrations for entries without a bundled clip."""
import json
import subprocess
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
import sys

root = Path(__file__).resolve().parents[1]
folder = root / "static" / "illustrations"
official = json.loads((root / "third_party/sources.json").read_text())["official"]

def retrieve(image):
    source = image["image"]
    if not source.startswith(official + "/media/exercise-images/"):
        return
    if image["uuid"] in ("b8c34e3a-7474-41ea-99e3-8d7fdb1e12d6","9a4704d3-1b25-43e3-b244-3885f4d3db87"):
        source = source+".400x400_q85.png"
    suffix = Path(urlsplit(source).path).suffix.lower()
    if suffix not in (".jpeg", ".jpg", ".png", ".webp", ".gif", ".avif", ".jfif"):
        return
    target = folder / (str(image["uuid"]) + suffix)
    if target.exists():
        return
    tmp = target.with_suffix(".part")
    try:
        subprocess.run(["curl", "-fsSL", "--proto", "=https", "--max-filesize", "8000000",
                        "--max-time", "60", "--retry", "1", source, "-o", tmp],check=True)
        subprocess.run(["ffprobe","-v","error","-protocol_whitelist","file","-show_entries","stream=width",
                        str(tmp)],stdout=subprocess.DEVNULL,check=True,timeout=8)
        tmp.replace(target)
    except (subprocess.SubprocessError,OSError):
        tmp.unlink(missing_ok=True)
        print("skipped",source,flush=True)

def prepare_images(entries):
    folder.mkdir(exist_ok=True)
    clips={x['id'] for x in json.loads((root/"third_party/videos.json").read_text())}

    images=[i for ex in entries if ex["id"] not in clips for i in ex["images"]
            if not i.get("is_ai_generated") and i["license"] in (1,2,3,4)]
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(retrieve,images))
    print("Ready",len(list(folder.iterdir())),"of",len(images))

if __name__ == "__main__":
    prepare_images(json.loads(Path(sys.argv[1]).read_text())["results"])
