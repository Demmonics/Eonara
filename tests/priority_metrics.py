"""Measure retained rendered poses; no browser or reference media required."""
import argparse
import json
from pathlib import Path

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("--out", type=Path, default=Path("artifacts/priority-motion"))
args = ap.parse_args()
report = {"caution": "Projected AABBs include rotation/width changes, not rigid-body pose. 20 Hz samples are offline media-time frames, not measured FPS.",
          "events": {}}
for style, onset in [("message-thread",3250), ("map-journey",13600), ("constellation",6500), ("web",3250)]:
    comparison = {}
    for version in ["before", "after"]:
        samples = json.loads((args.out / version / style / "samples.json").read_text(encoding="utf-8"))
        records = []
        for offset in [0,50,100,150,200,300,400,600]:
            sample = min(samples,key=lambda s:abs(s["timeMs"]-onset-offset))
            state = sample["inspection"]
            body = [c for c in state["cards"] if c["fillColor"] in ["#1d69ee","#262934","#1e222d"]
                    and c["pxWidth"]>150 and c.get("fill",0)>.9]
            glyph = next((g for g in state["glyphs"] if g.get("text")==state.get("activeTokenText")),None)
            records.append({"offsetMs":sample["timeMs"]-onset, "body":body[-1] if body else None, "activeGlyph":glyph,
                            "strokeCount":state["strokeCount"]})
        trajectory = []
        bodies = [(r["offsetMs"],r["body"]) for r in records if r["body"]]
        for (ta,a),(tb,b) in zip(bodies,bodies[1:]):
            if tb==ta: continue
            trajectory.append({"midpointMs":(ta+tb)/2,
                               "projectedVelocityPxS":(b["cy"]-a["cy"])*741000/(tb-ta)})
        comparison[version] = {"poses":records,"bodyVelocities":trajectory}
    report["events"][style] = comparison
(args.out / "rendered-measurements.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
print(args.out / "rendered-measurements.json")
