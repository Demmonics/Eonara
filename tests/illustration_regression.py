"""Paired geometry/pixel checks for styles outside the illustrated family."""
import argparse
import io
import json
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from visual_fixtures import build_fixture_url

STYLES = ["ship", "fisheye", "codestyle", "branches", "constellation", "map-journey",
          "message-thread", "payments", "notifications", "ink", "book-writing",
          "handwriting-pen", "orbit-360", "traumatizing-spider"]


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--before", default="http://127.0.0.1:1468/")
    ap.add_argument("--url", default="http://127.0.0.1:1466/")
    ap.add_argument("--out", type=Path, default=Path("artifacts/illustration-review-final/unaffected"))
    args = ap.parse_args()
    assert all(urlsplit(u).hostname in ("localhost", "127.0.0.1") for u in [args.before, args.url])
    args.out.mkdir(parents=True, exist_ok=True)
    errors, records = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        pages = []
        for url in [args.before, args.url]:
            p = browser.new_page(viewport={"width": 1182, "height": 741}, device_scale_factor=1)
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.goto(build_fixture_url(url))
            p.evaluate("()=>window.__lyricFixture.waitFonts()")
            assert p.evaluate('document.fonts.check(\'16px "Inter Variable"\')')
            pages.append(p)
        for style in STYLES:
            for t in [50, 650, 1250, 2450]:
                inspections, images = [], []
                for p in pages:
                    result = p.evaluate("""([styleId,t])=>window.__lyricFixture.renderAt(t,{
                      styleId,fixtureId:'six-word',stageOnly:true,bgTimeMs:0,reducedMotion:false,
                      palette:{primary:'#254873',secondary:'#302039',accent:'#e6ae78'}
                    })""", [style, t])
                    insp = result["inspection"]
                    inspections.append({k: insp[k] for k in [
                        "glyphs", "cards", "icons", "strokeCount", "rootPosition", "rootRotation"]})
                    images.append(p.locator(".stage").screenshot(type="png", animations="disabled"))
                assert inspections[0] == inspections[1], (style, t, "geometry changed")
                a, b = [np.array(Image.open(io.BytesIO(im)).convert("RGB"), dtype=np.float32) for im in images]
                mae = float(np.abs(a-b).mean())
                # Same browser/GPU; tiny tolerance for Canvas/driver antialiasing.
                assert mae < .5, (style, t, "pixel difference", mae)
                records.append(dict(style=style, timeMs=t, geometryIdentical=True, pixelMae=mae))
                if t == 1250:
                    for version, image in zip(["before", "after"], images):
                        (args.out / f"{style}-{version}.png").write_bytes(image)
        browser.close()
    assert not errors, errors
    (args.out / "checks.json").write_text(json.dumps(dict(
        before="c0ff49a recovered Visual lane; Web separately protected against 393def5 by source hash",
        records=records, errors=errors, scope="Browser geometry/pixels; not native qualification"), indent=2), encoding="utf-8")
    print(f"PASS {len(records)} unaffected-style paired geometry/pixel samples")


if __name__ == "__main__":
    main()
