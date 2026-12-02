"""Loopback-only approval-page controls and missing-pack fallback smoke test."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from illustration_review import line, render
from visual_fixtures import build_fixture_url


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default="http://127.0.0.1:1466/")
    ap.add_argument("--out", type=Path, default=Path("artifacts/illustration-review-final/preview"))
    args = ap.parse_args()
    assert urlsplit(args.url).hostname in ("localhost", "127.0.0.1")
    args.out.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1182, "height": 741})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(args.url.rstrip("/") + "/illustration-review.html")
        page.wait_for_function("document.querySelector('#status').textContent.includes('GPU')")
        page.click("#play")
        for control, values in {
            "style": ["visual", "fisheye-visual", "ship-visual", "codestyle-visual"],
            "foreground": ["automatic", "fluent-3d", "color-emoji", "doodle", "filled", "outline", "duotone", "procedural"],
            "ambient": ["outline", "filled"], "placement": ["left", "right", "both", "auto"],
        }.items():
            for value in values:
                page.select_option("#" + control, value)
                page.wait_for_timeout(35)
                key = {"style": "styleId", "foreground": "illustrationMode",
                       "ambient": "ambientIllustrationMode", "placement": "illustrationPlacement"}[control]
                assert page.evaluate("patch()")[key] == value
        for control, key, value in [
            ("density", "illustrationDensity", 75), ("size", "illustrationSize", 120),
            ("opacity", "illustrationOpacity", 80), ("ambientOpacity", "silhouetteOpacity", 90),
            ("ambientSize", "silhouetteSize", 150),
        ]:
            page.locator("#" + control).fill(str(value))
            assert page.evaluate("patch()")[key] == value
        page.check("#reduced")
        assert page.evaluate("patch().reducedMotion")
        page.uncheck("#ambientVisible")
        assert not page.evaluate("patch().ambientSilhouettes")
        page.locator("#seek").fill("1200")
        page.wait_for_function("document.querySelector('#time').value==='1.20 s'")
        page.wait_for_timeout(150)
        # input_value retargets the output's enclosing label to its seek input.
        assert page.evaluate("document.querySelector('#time').value") == "1.20 s"
        for button, rate in [("#quarter", "0.25×"), ("#normal", "1×")]:
            page.click(button)
            page.wait_for_function("(r)=>document.querySelector('#status').textContent.includes(r)", arg=rate)
        page.click("#play")
        page.wait_for_function("parseFloat(document.querySelector('#seek').value)>1300")
        page.click("#play")
        page.set_viewport_size({"width": 760, "height": 530})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.screenshot(path=args.out / "minimum-viewport.png", full_page=True)
        page.close()

        page = browser.new_page(viewport={"width": 1182, "height": 741})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route("**/illustrations/fluent/**", lambda route: route.abort())
        page.goto(build_fixture_url(args.url))
        page.evaluate("()=>window.__lyricFixture.waitFonts()")
        result = render(page, 1200, dict(customLines=[line("Sun")], styleId="visual",
            illustrationMode="automatic", ambientSilhouettes=False, illustrationDensity=150))
        icons = result["inspection"]["icons"]
        assert icons and any("@noto-" in icon["id"] for icon in icons), icons
        assert not any("@fluent-" in icon["id"] for icon in icons), icons
        page.locator(".stage").screenshot(path=args.out / "missing-pack-fallback.png")
        cache = page.evaluate("window.__lyricFixture.illustrationCache()")
        assert cache["failures"] > 0
        browser.close()
    assert not errors, errors
    (args.out / "checks.json").write_text(json.dumps(dict(
        controls="passed", pauseSeekRates="passed", minimumViewport="760x530",
        blockedFluentFallback=icons, cache=cache, errors=errors), indent=2), encoding="utf-8")
    print("PASS approval controls, transport, minimum viewport and blocked-pack fallback")


if __name__ == "__main__":
    main()
