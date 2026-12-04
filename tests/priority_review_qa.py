"""Verify the private three-way player and inspect matched phase frames."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from visual_fixtures import make_contact_sheet

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("--review", type=Path, default=Path("artifacts/priority-motion/review.html"))
args = ap.parse_args()
out = args.review.parent / "matched"
out.mkdir(exist_ok=True)
records, entries, errors = [], [], []
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1600, "height": 1000})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(args.review.resolve().as_uri())
    def seek(phase):
        page.locator("#time").evaluate("(el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input'))}",phase)
    for style in ["message-thread", "map-journey", "constellation", "web"]:
        page.select_option("#style", style)
        page.wait_for_function("Array.from(document.querySelectorAll('video')).every(v=>v.readyState>=2)")
        for phase in [-.1, 0, .05, .1, .15, .25, .4, .7, 1.2]:
            seek(phase)
            page.wait_for_function("Array.from(document.querySelectorAll('video')).every(v=>!v.seeking && v.readyState>=2)")
            # Await decoded presentation, not a timer: each video has seeked.
            page.locator("video").evaluate_all("vs=>vs.forEach(v=>v.controls=false)")
            page.evaluate("() => new Promise(requestAnimationFrame)")
            image = out / f"{style}-{phase:+.2f}.jpg"
            page.locator("main").screenshot(path=image, type="jpeg", quality=90)
            entries.append((f"{style} event {phase:+.2f}s", image))
            page.locator("video").evaluate_all("vs=>vs.forEach(v=>v.controls=true)")
        for rate in ["1", ".25"]:
            page.select_option("#rate", rate)
            seek(0)
            page.click("#play")
            # Progress is media-driven; there is no polling of background jobs.
            page.wait_for_function("document.querySelector('#after').currentTime> +document.querySelector('#appOffset').value+.20")
            page.click("#pause")
            records.append({"style": style, "rate": float(rate),
                            "times": page.locator("video").evaluate_all("(vs)=>vs.map(v=>v.currentTime)")})
        seek(0)
        page.click("#next")
        assert float(page.locator("#time").input_value()) > 0
        page.click("#back")
        assert abs(float(page.locator("#time").input_value())) < .001
    page.click("#attachment")
    for phase in [0,.05,.1,.15,.25,.4,.7]:
        seek(phase)
        page.wait_for_function("Array.from(document.querySelectorAll('video')).every(v=>!v.seeking && v.readyState>=2)")
        page.locator("video").evaluate_all("vs=>vs.forEach(v=>v.controls=false)")
        page.locator("main").screenshot(path=out/f"radar-attachment-{phase:+.2f}.jpg",type="jpeg",quality=90)
    browser.close()
assert not errors, errors
for style in ["message-thread", "map-journey", "constellation", "web"]:
    make_contact_sheet([e for e in entries if e[0].startswith(style)], out / f"{style}.jpg", cols=1, tile_w=1440)
(out / "player-checks.json").write_text(json.dumps(records, indent=2), encoding="utf-8")
print("Four three-way phase strips; playback rates and frame controls passed")
