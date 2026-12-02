"""Matched weight sheets using the real atlas and scene-specific font roles."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from visual_fixtures import build_fixture_url, make_contact_sheet


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default="http://127.0.0.1:1438")
    ap.add_argument("--out", type=Path, default=Path("artifacts/motion-review/typography"))
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    records, sheet = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1182, "height": 741}, device_scale_factor=1)
        page.goto(build_fixture_url(args.url))
        page.evaluate("() => window.__lyricFixture.waitFonts()")
        for style, role in [("ship", 590), ("fisheye", 560), ("message-thread", 400)]:
            for weight in [400, 500, 600]:
                patch = {"styleId": style, "fixtureId": "three-word", "stageOnly": True,
                         "weight": 600 + weight - role, "grain": 0, "mode": "minimal", "dpr": 1}
                result = page.evaluate("p => window.__lyricFixture.renderAt(1500,p)", patch)
                page.evaluate("() => new Promise(requestAnimationFrame)")
                path = args.out / f"{style}-{weight}.jpg"
                page.locator(".stage").screenshot(path=path, type="jpeg", quality=95)
                sheet.append((f"{style} / primary role {weight}", path))
                records.append({"style": style, "primaryRoleWeight": weight, "dial": patch["weight"],
                                "inspection": result["inspection"]})
        fonts = page.evaluate("""() => ({registered:[...document.fonts].map(f=>({family:f.family,weight:f.weight,status:f.status})),
          interReady:document.fonts.check('500 32px "Inter Variable"')})""")
        browser.close()
    make_contact_sheet(sheet, args.out / "weights.jpg", cols=3, tile_w=450)
    (args.out / "measurements.json").write_text(json.dumps({"fonts": fonts, "samples": records}, indent=2), encoding="utf-8")
    print(args.out / "weights.jpg")


if __name__ == "__main__":
    main()
