"""Serial decoded playback using the proven isolated local-video harness.
Avoid multi-video presentation throttling; never qualify native FPS from this.
"""
import argparse
import json
from pathlib import Path
import subprocess
import sys

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("--out", type=Path, default=Path("artifacts/priority-motion"))
ap.add_argument("--styles", default="constellation,web,message-thread,map-journey")
ap.add_argument("--versions", default="before,after")
args = ap.parse_args()
records = []
for version in args.versions.split(","):
    for style in args.styles.split(","):
        folder = args.out / "playback" / f"serial-{version}-{style}"
        subprocess.run([sys.executable, str(Path(__file__).with_name("local_video_review.py")),
                        str(args.out / version / f"{style}.mp4"), "--rates", "1,0.25",
                        "--out", str(folder)], check=True)
        records.append({"version": version, "style": style,
                        "playback": json.loads((folder / "playback.json").read_text(encoding="utf-8"))})
target = args.out / "playback" / f"serial-{'-'.join(args.versions.split(','))}-checks.json"
target.write_text(json.dumps(records, indent=2), encoding="utf-8")
print("Completed isolated normal/quarter playback:", len(records), "clips")
