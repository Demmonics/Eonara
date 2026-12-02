"""Exercise local review playback, frame stepping, style coverage and mobile layout."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--page", type=Path, default=Path("artifacts/motion-review/index.html"))
    args = ap.parse_args()
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(args.page.resolve().as_uri())
        assert page.locator("#style option").count() == 13
        for style in page.locator("#style option").evaluate_all("(xs)=>xs.map(x=>x.value)"):
            page.select_option("#style", style)
            page.wait_for_function("() => [...document.querySelectorAll('video')].every(v=>v.readyState>=2)")
            expected = 2 if style in ("payments", "map-journey", "notifications") else 3
            assert page.locator("video").count() == expected, style
        page.select_option("#style", "fisheye")
        page.wait_for_function("() => [...document.querySelectorAll('video')].every(v=>v.readyState>=2)")
        page.select_option("#speed", ".25")
        page.click("#play")
        page.wait_for_function("() => document.querySelector('#now video').currentTime > .15")
        page.click("#play")
        assert page.locator("video").evaluate_all("(xs)=>xs.every(v=>v.paused&&v.playbackRate===.25)")
        page.evaluate("() => {const s=document.querySelector('#scrub');s.value=1;s.dispatchEvent(new Event('input'))}")
        page.click("#next")
        assert abs(float(page.locator("#scrub").input_value()) - (1 + 1 / 30)) < .001
        page.click("#prev")
        assert abs(float(page.locator("#scrub").input_value()) - 1) < .001
        page.select_option("#baseline", "original")
        page.wait_for_function("() => [...document.querySelectorAll('video')].every(v=>v.readyState>=2)")
        page.screenshot(path=args.page.parent / "review-desktop.jpg", type="jpeg", quality=90)
        page.set_viewport_size({"width": 390, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Horizontal overflow"
        page.screenshot(path=args.page.parent / "review-mobile.jpg", type="jpeg", quality=90)
        browser.close()
    assert not errors, errors
    (args.page.parent / "review-smoke.json").write_text(json.dumps({
        "styles": 13, "quarterSpeedPlayback": True, "frameStep": True,
        "originalSourceSwitch": True, "mobileOverflow": False, "pageErrors": errors,
    }, indent=2), encoding="utf-8")
    print("PASS: review playback, 13 styles, stepping, source switch, mobile layout")


if __name__ == "__main__":
    main()
