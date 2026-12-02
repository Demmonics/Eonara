"""Decode local app-only before/after clips into matched review sheets.
Capture-relative samples, not exact source-PTS alignment or native FPS.
"""
import json
from pathlib import Path
import subprocess
from visual_fixtures import make_contact_sheet

root = Path("artifacts/live-repair")
out = root / "native-comparison"
out.mkdir(exist_ok=True)
records = []
for style in ["ship","fisheye","constellation"]:
    frames = {}
    for label, path in [
        ("before",root/"native-before"/f"{style}-native-before.mp4"),
        ("after",root/"native-final"/f"{style}-native-live.mp4"),
    ]:
        folder = out / f"{style}-{label}"
        folder.mkdir(exist_ok=True)
        subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-threads","2",
                        "-i",str(path),"-vf","fps=4,scale=480:-2","-threads","2",
                        str(folder/"%03d.jpg")],check=True)
        frames[label] = sorted(folder.glob("*.jpg"))
    n = min(len(v) for v in frames.values())
    samples = sorted(set(min(n-1,i) for i in [0,4,8,12,16,20,24,27]))
    tiles = []
    for i in samples:
        for label in ["before","after"]:
            tiles.append((f"{style} {label} / capture {i/4:.2f}s",frames[label][i]))
    make_contact_sheet(tiles,out/f"{style}.jpg",cols=4,tile_w=480)
    records.append({"style":style,"decodedSamples":n,"note":"4Hz decode of actual native 12Hz PrintWindow videos; not source-PTS matched or presented FPS."})
(out/"manifest.json").write_text(json.dumps(records,indent=2),encoding="utf-8")
print(out)
