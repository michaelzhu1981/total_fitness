"""Incrementally bundle licensed clips. Keep existing selections, try alternatives on failure."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess as sp
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / "media"
MANIFEST = ROOT / "third_party/videos.json"
PROVIDER = json.loads((ROOT / "third_party/sources.json").read_text())

def probe(path):
    return float(sp.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                  "-of", "default=noprint_wrappers=1:nokey=1", path], timeout=25))

def encode(item, raw, output):
    # Some DVIDS reels have two simultaneous angles or letterboxed 4:3 video.
    filters = {
        "upper": "crop=510:280:272:8,eq=gamma=1.22,",
        "lower": "crop=510:280:272:294,eq=gamma=1.16,",
        "wide": "crop=640:352:0:64,",
    }
    view = filters[item["view"]] if "view" in item else ""
    trim = []
    if "segment" in item:
        start, end = item["segment"]
        if not 0 <= start < end <= probe(raw) + 0.05:
            raise ValueError("invalid video segment")
        trim = ["-ss", str(start), "-t", str(end - start)]
    sp.run(["ffmpeg", "-v", "error", "-nostdin", "-protocol_whitelist", "file", "-i", raw,
            *trim, "-map", "0:v:0", "-an", "-vf", view + "scale=960:960:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=25",
            "-c:v", "libx264", "-threads", "2", "-crf", "24", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", output], check=True, timeout=220)

def fetch(item):
    target = MEDIA / str(item["id"])
    clip, still = target.with_suffix(".mp4"), target.with_suffix(".jpg")
    with tempfile.TemporaryDirectory(dir=MEDIA) as work:
        raw = Path(work) / "original.mp4"
        output = Path(work) / "encoded.mp4"
        jpg = Path(work) / "poster.jpg"
        if not clip.exists():
            sp.run(["curl", "--proto", "=https", "--retry", "2", "--max-time", "170", "--max-filesize",
                    "180000000", "-fsSL", item["source"], "-o", raw], check=True)
            encode(item, raw, output)
        else:
            output = clip
        seconds = probe(output)
        if seconds < 0.5:
            raise ValueError("empty video")
        frame = min(item.get("frame", seconds * 0.42), seconds-0.3)
        if not still.exists() or output != clip:
            sp.run(["ffmpeg", "-v", "error", "-ss", str(frame), "-i", output, "-frames:v", "1",
                    "-vf", "scale=600:-2", "-q:v", "2", jpg], check=True, timeout=30)
            jpg.replace(still)
        if output != clip:
            output.replace(clip)
        return dict(item, seconds=round(seconds, 2), frame=round(frame, 2),
                    sha256=hashlib.sha256(clip.read_bytes()).hexdigest())

def prepare(catalog):
    selections = {x["id"]:[x] for x in json.loads(MANIFEST.read_text())}
    for ex in catalog:
        if ex["id"] in selections:
            continue
        candidates = []
        for v in sorted(ex["videos"], key=lambda v:(not v["is_main"], -v["width"], v["size"])):
            if v["license"] != 2 or not re.fullmatch(re.escape(PROVIDER["official"]) + r"/media/exercise-video/\d+/[\w.-]+",v["video"]):
                continue
            candidates.append(dict(id=ex["id"],source=v["video"],author=v["license_author"] or PROVIDER["provider"],
                                   license="CC BY-SA 4.0",licenseUrl="https://creativecommons.org/licenses/by-sa/4.0/"))
        if candidates:
            selections[ex["id"]] = candidates
    extra = ROOT / "scripts" / "extra.json"
    if extra.exists():
        for item in json.loads(extra.read_text()):
            selections.setdefault(item["id"], []).append(item)
    def attempt(options):
        for item in options:
            try:
                result = fetch(item)
                print(item["id"],result["seconds"],flush=True)
                return result
            except (sp.SubprocessError, OSError, ValueError) as exc:
                print("failed",item["id"],exc,flush=True)
        return None
    with ThreadPoolExecutor(5) as pool:
        ready = [x for x in pool.map(attempt,selections.values()) if x]
    if not {i["id"] for i in json.loads(MANIFEST.read_text())} <= {i["id"] for i in ready}:
        raise RuntimeError("Some previously installed videos were unavailable. Manifest unchanged.")
    tmp = MANIFEST.with_suffix(".tmp")
    tmp.write_text(json.dumps(sorted(ready,key=lambda i:i["id"]),ensure_ascii=False,indent=2)+"\n")
    tmp.replace(MANIFEST)
    print("Ready",len(ready),"of",len(selections))

if __name__=="__main__":
    import sys
    prepare(json.loads(Path(sys.argv[1]).read_text())["results"] if len(sys.argv)>1 else [])
