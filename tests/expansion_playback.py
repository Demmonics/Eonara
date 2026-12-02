"""Resume-safe serial normal/quarter decoded review; no native-FPS claim."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

ap=argparse.ArgumentParser()
ap.add_argument("--clips",type=Path,default=Path("artifacts/final-motion"))
ap.add_argument("--out",type=Path,default=Path("artifacts/final-playback"))
args=ap.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
manifest=json.loads((args.clips/"manifest.json").read_text(encoding="utf-8"))
records=[]
for case in manifest["cases"]:
    key=case["key"]
    target=args.out/key
    if not (target/"playback.json").exists():
        subprocess.run([sys.executable,str(Path(__file__).with_name("local_video_review.py")),
            str(args.clips/f"{key}.mp4"),"--out",str(target),"--rates","1,0.25"],check=True)
    result=json.loads((target/"playback.json").read_text(encoding="utf-8"))
    assert len(result)==2 and {r["rate"] for r in result}=={1,.25}
    assert all(r["decodedFrames"]>=case["frames"]*.95 for r in result)
    records.append(dict(key=key,playback=result))
    (args.out/"checks.json").write_text(json.dumps(dict(records=records,scope="Decoded local original-fixture movies; not native FPS."),indent=2),encoding="utf-8")
print(f"PASS {len(records)} clips at normal and quarter speed")
