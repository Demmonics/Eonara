"""Headless map/continuity regressions and matched transition sheets. No native input."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from visual_fixtures import build_fixture_url, make_contact_sheet

STYLES = ["ship", "fisheye", "visual", "fisheye-visual", "ship-visual", "codestyle",
          "codestyle-visual", "ink", "book-writing", "handwriting-pen", "branches", "web", "constellation", "orbit-360", "message-thread",
          "payments", "map-journey", "notifications", "traumatizing-spider"]


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default="http://127.0.0.1:1445")
    ap.add_argument("--out", type=Path, default=Path("artifacts/cartography/regression"))
    args = ap.parse_args()
    assert urlsplit(args.url).hostname in ("localhost", "127.0.0.1")
    args.out.mkdir(parents=True, exist_ok=True)
    results, errors = [], []
    lines = [
        {"text": "Blue hours open slowly", "startMs": 100, "endMs": 1100,
         "words": [{"text": "Blue", "startMs": 100, "endMs": 300},
                   {"text": "hours", "startMs": 300, "endMs": 500},
                   {"text": "open", "startMs": 500, "endMs": 800},
                   {"text": "slowly", "startMs": 800, "endMs": 1100}]},
        {"text": "The windows take the light", "startMs": 2100, "endMs": 3100},
        {"text": "After a deliberate rest", "startMs": 6000, "endMs": 7100},
        {"text": "Trace a line around the moon", "startMs": 7400, "endMs": 9500},
    ]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1182, "height": 741}, device_scale_factor=1)
        page.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc == urlsplit(args.url).netloc else r.abort())
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        page.goto(build_fixture_url(args.url))
        page.evaluate("() => window.__lyricFixture.waitFonts()")

        def render(t, **patch):
            data = page.evaluate("([t,p]) => window.__lyricFixture.renderAt(t,p)",
                                 [t, {"customLines": lines, "durationMs": 12000, "stageOnly": True,
                                      "grain": 0, "bgTimeMs": 0, "dpr": 1, **patch}])
            return data["inspection"]

        styles = page.evaluate("() => window.__lyricFixture.styles?.()") or STYLES
        for style in styles:
            for t in [1100, 1350, 1800, 2099]:
                state = render(t, styleId=style)
                assert state["cueIndex"] == 0, (style, t, state["cueIndex"])
                assert state.get("activeTokenText") is None, (style, t)
                assert state["glyphs"], (style, t, "retained scene empty")
                assert not any("windows" in g.get("text", "") for g in state["glyphs"]), (style, t, "future lyric")
            assert render(2100, styleId=style)["cueIndex"] == 1
            for t in [0, 3100, 4300, 5999, 9500, 10000]:
                state = render(t, styleId=style)
                assert state["cueIndex"] == -1, (style, t, "rest not clear")
                assert not state["glyphs"] and not state["cards"] and not state["surfaces"]
            state = render(1400, styleId=style, customLines=[])
            assert state["cueIndex"] == -1 and not state["glyphs"]
            results.append({"style": style, "shortGap": True, "longRest": True, "trackClear": True})

        for viewport in [(1182, 741), (760, 530)]:
            page.set_viewport_size(dict(zip(("width", "height"), viewport)))
            for style in ["map-journey", "message-thread"]:
                direct = render(850, styleId=style, reducedMotion=False)
                render(8000); render(200)
                replay = render(850)
                for state in [direct, replay]:
                    state.pop("atlasRevision", None)
                assert direct == replay, (style, "seek mismatch")
                assert direct["surfaces"], (style, "map absent")
                if style == "map-journey":
                    before = render(2099.99)["surfaces"][0]
                    after = render(2100)["surfaces"][0]
                    for field in ["camera", "journey"]:
                        assert max(abs(a-b) for a, b in zip(before[field], after[field])) < .001
                    for field in ["nx", "ny", "nw", "nh"]:
                        assert abs(before[field] - after[field]) < .00001
                    quiet_a = render(400, reducedMotion=True)["surfaces"][0]
                    quiet_b = render(850, reducedMotion=True)["surfaces"][0]
                    assert quiet_a["camera"] == quiet_b["camera"]
                strip = []
                for t in [2050, 2099, 2100, 2117, 2133, 2167, 2200, 2267, 2400, 7800]:
                    render(t, styleId=style, reducedMotion=False)
                    image = args.out / f"{style}-{viewport[0]}-{t}.jpg"
                    page.locator(".stage").screenshot(path=image, type="jpeg", quality=92)
                    strip.append((f"{style} / {t} ms", image))
                make_contact_sheet(strip, args.out / f"transitions-{style}-{viewport[0]}.jpg", cols=5, tile_w=360)
        browser.close()
    assert not errors, errors
    (args.out / "checks.json").write_text(json.dumps({"checks": results, "consoleErrors": errors,
        "scope": "Headless WebGL fixtures, not native playback"}, indent=2), encoding="utf-8")
    print("13-style gap/rest/track clearing; map seek/camera/reduced-motion; transition sheets passed")


if __name__ == "__main__":
    main()
