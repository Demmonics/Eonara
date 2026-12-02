"""Matched original Demo/gallery grades; fixed-palette geometry and Live pixel guard."""
import argparse
import io
import json
from pathlib import Path
from urllib.parse import urlsplit
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from illustration_review import render, geometry
from visual_fixtures import make_contact_sheet
from color_grain_audit import analyze_image, srgb_to_linear, linear_to_oklab
from browser_v03 import IPC, fixture_art


def pixels(data):
    return np.array(Image.open(io.BytesIO(data)).convert("RGB"), dtype=np.float32)

def role_contrast(ink, ground):
    def lum(color):
        rgb = np.array([int(color[i:i+2], 16) / 255 for i in [1, 3, 5]])
        return float(srgb_to_linear(rgb) @ np.array([.2126, .7152, .0722]))
    a, b = lum(ink), lum(ground)
    return (max(a, b) + .05) / (min(a, b) + .05)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--before", default="http://127.0.0.1:1471/")
    ap.add_argument("--url", default="http://127.0.0.1:1472/")
    ap.add_argument("--out", type=Path, default=Path("artifacts/identity-edition/grading"))
    args = ap.parse_args()
    assert all(urlsplit(u).hostname == "127.0.0.1" for u in [args.before, args.url])
    args.out.mkdir(parents=True, exist_ok=True)
    identity = {s["id"]: s for s in json.loads(Path("public/style-identity.json").read_text())["styles"]}
    records, errors, pages, tiles = [], [], [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        for version, url in [("before", args.before), ("after", args.url)]:
            page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(url + "?fixture=demo&style=ship&time=8200")
            page.evaluate("window.__lyricFixture.waitFonts()")
            render(page, 8200, {"bgTimeMs": 0})
            page.get_by_role("button", name="Expand", exact=True).click()
            for tile in page.locator(".tile").all():
                tile.scroll_into_view_if_needed()
                page.wait_for_timeout(220)
            page.evaluate("scrollTo(0,0)")
            page.screenshot(path=args.out / f"gallery-{version}.png", full_page=True, animations="disabled")
            for tile in page.locator(".tile").all():
                tile.scroll_into_view_if_needed()
                page.wait_for_timeout(80)
                path = args.out / f"tile-{version}-{tile.get_attribute('data-style')}.png"
                tile.screenshot(path=path, animations="disabled")
                if version == "after": tiles.append((identity[tile.get_attribute("data-style")]["name"], path))
            pages.append(page)
        make_contact_sheet(tiles, args.out / "gallery-19-styles.jpg", cols=4, tile_w=360)
        styles = pages[0].evaluate("window.__lyricFixture.styles()")
        assert len(styles) == 19 and styles == pages[1].evaluate("window.__lyricFixture.styles()")
        sheets = {"before": [], "after": []}
        for style in styles:
            pair = []
            for version, page in zip(["before", "after"], pages):
                result = render(page, 8200, {"styleId": style, "fixtureId": "demo", "stageOnly": True, "bgTimeMs": 0})
                path = args.out / f"{version}-{style}.png"
                page.locator(".stage").screenshot(path=path, animations="disabled")
                metric = analyze_image(path)
                rgb = np.array(Image.open(path).convert("RGB")) / 255.
                linear = srgb_to_linear(rgb)
                luminance = linear @ np.array([.2126, .7152, .0722])
                lab = linear_to_oklab(linear[::8, ::8])
                metric.update(
                    backgroundLuminanceP90=float(np.percentile(luminance, 90)),
                    # Bright foreground is excluded from harsh channel-clipping count.
                    chromaticClippedFraction=float(np.mean((rgb.max(2) >= 1) & (rgb.min(2) < .8))),
                    spatialColorSeparation=float(np.linalg.norm(lab[:lab.shape[0]//2, :lab.shape[1]//3].mean((0, 1)) -
                        lab[:lab.shape[0]//2, -lab.shape[1]//3:].mean((0, 1)))),
                    whiteContrastAtP90=float(1.05 / (.05 + np.percentile(luminance, 90))),
                    foregroundRoleContrast=role_contrast(result["palette"]["foreground"], result["palette"]["background"]),
                    mutedRoleContrast=role_contrast(result["palette"]["mutedForeground"], result["palette"]["surface"]),
                )
                assert metric["foregroundRoleContrast"] >= 7
                assert metric["mutedRoleContrast"] >= 4.5
                pair.append(dict(version=version, metrics=metric, inspection=result["inspection"]))
                sheets[version].append((identity[style]["previousName" if version == "before" else "name"], path))
            # Default demo colors may change ink, never its measured placement or camera.
            def spatial(inspection):
                return {kind: [{k: v for k, v in item.items() if not k.endswith("Color")}
                               for item in items] for kind, items in geometry(inspection).items()}
            assert spatial(pair[0]["inspection"]) == spatial(pair[1]["inspection"]), style
            assert pair[0]["inspection"]["rootPosition"] == pair[1]["inspection"]["rootPosition"], style
            assert pair[0]["inspection"]["rootRotation"] == pair[1]["inspection"]["rootRotation"], style
            records.append(dict(style=style, before=pair[0]["metrics"], after=pair[1]["metrics"]))
        for version in sheets:
            make_contact_sheet(sheets[version], args.out / f"19-styles-{version}.jpg", cols=4, tile_w=360)

        # Explicit user colors are never lifted. Repeated onsets/holds/seeks for all styles.
        fixed = dict(palette=dict(primary="#245073", secondary="#46274c", accent="#d9ab78"), bgTimeMs=0)
        identical = 0
        for style in styles:
            for t in [120, 8200, 14100]:
                outputs, inspections = [], []
                for page in pages:
                    r = render(page, t, {**fixed, "styleId": style})
                    inspections.append(r["inspection"])
                    outputs.append(pixels(page.locator(".stage").screenshot()))
                assert inspections[0] == inspections[1], (style, t, "fixed-palette geometry")
                assert np.abs(outputs[0]-outputs[1]).mean() < .05, (style, t, "fixed-palette pixels")
                identical += 1
        for page in pages: page.close()

        live = []
        for url in [args.before, args.url]:
            ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, reduced_motion="reduce")
            ctx.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).hostname == "127.0.0.1" else r.abort())
            ctx.add_init_script(f"({IPC})({json.dumps(dict(artwork=fixture_art(),nextArtwork=fixture_art(warm=True)))})")
            page = ctx.new_page()
            page.goto(url)
            page.evaluate("document.fonts.ready")
            page.get_by_role("button", name="Live", exact=True).click()
            page.evaluate("__fixtureUpdate({playing:false,positionMs:43125})")
            page.wait_for_timeout(1300)
            # The identity edition intentionally changes the hero's DOM title/
            # description, which overlays this crop. Compare Live rendering,
            # not the deliberately renamed metadata.
            page.add_style_tag(content=".hero-footer{visibility:hidden!important}")
            live.append(pixels(page.locator(".stage").screenshot()))
            assert not page.evaluate("document.documentElement.classList.contains('curated-demo')")
            ctx.close()
        live_mae = float(np.abs(live[0]-live[1]).mean())
        assert live_mae < .05, ("Live changed", live_mae)
        browser.close()
    assert not errors, errors
    report = dict(conditions=dict(viewport=[1440, 1000], dpr=1, demoTimeMs=8200, backgroundTimeMs=0,
        fixture="original built-in demo", selectedStyle="ship", mode="atmospheric"),
        records=records, fixedPaletteSamples=identical, livePixelMAE=live_mae, errors=errors,
        metricLimits="Global whiteContrastAtP90 includes white pages/receipts and is not a local glyph contrast guarantee. Ink roles are independently contrast-verified; screenshots inspected. Color separation is spatial OKLab distance, not a requirement that every style scalar increase.")
    (args.out / "checks.json").write_text(json.dumps(report, indent=2), encoding="utf8")
    print(f"PASS 19 paired demo grades, matched gallery, {identical} exact fixed-palette samples, Live pixel MAE {live_mae}")


if __name__ == "__main__":
    main()
