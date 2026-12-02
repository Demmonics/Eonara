"""Verify official labels against legacy stored IDs/pins/presets in the real UI."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--before", default="http://127.0.0.1:1471/")
    ap.add_argument("--url", default="http://127.0.0.1:1472/")
    ap.add_argument("--out", type=Path, default=Path("artifacts/identity-edition/compatibility"))
    args = ap.parse_args()
    assert all(urlsplit(u).hostname == "127.0.0.1" for u in [args.before, args.url])
    manifest = json.loads(Path("public/style-identity.json").read_text(encoding="utf8"))
    args.out.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        old = browser.new_page()
        old.goto(args.before)
        old.locator('[data-action="select"]').click()
        seed = old.evaluate("JSON.parse(localStorage.getItem('lyricmotion.settings.v1'))")
        assert seed and "font" in seed
        seed.update(activeStyle="ship-visual", pins=[s["id"] for s in manifest["styles"]],
                    visualFont="", visualWeight=650, constellationMode="procedural",
                    paymentVariant="receipt", notificationVariant="stack")
        old.close()
        context = browser.new_context(viewport={"width": 1440, "height": 1000}, reduced_motion="reduce")
        context.add_init_script("""s=>{
          localStorage.setItem('lyricmotion.settings.v1', JSON.stringify(s));
          localStorage.setItem('lyricmotion.palette.fixture-old-name',JSON.stringify({name:'Ship favorites',primary:'#123456',secondary:'#654321',accent:'#cdefab'}));
        }""".replace("s=>", f"(s=>").rstrip() + f")({json.dumps(seed)})")
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(args.url + "?fixture=demo&time=8200")
        page.evaluate("window.__lyricFixture.waitFonts()")
        assert page.locator(".style-meta .title").inner_text() == "Odyssey Illustrated"
        ids = page.evaluate("window.__lyricFixture.styles()")
        assert ids == [s["id"] for s in manifest["styles"]]
        for s in manifest["styles"]:
            button = page.get_by_role("button", name="Preview " + s["name"], exact=True)
            assert button.count() == 1
            button.click()
            assert page.locator(".style-meta .title").inner_text() == s["name"]
            assert page.locator(".style-meta .description").inner_text() == s["description"]
            assert page.locator(f'.tile[data-style="{s["id"]}"] .tile-label').inner_text() == s["name"]
            assert page.locator(f'.tile[data-style="{s["id"]}"] .pinmark').is_visible()
        stored = page.evaluate("JSON.parse(localStorage.getItem('lyricmotion.settings.v1'))")
        assert stored["activeStyle"] == "ship-visual"  # Previewing is not Select.
        for key in ["pins", "visualWeight", "constellationMode", "paymentVariant", "notificationVariant"]:
            assert stored[key] == seed[key], key
        assert page.evaluate("JSON.parse(localStorage.getItem('lyricmotion.palette.fixture-old-name')).name") == "Ship favorites"
        page.get_by_role("button", name="Expand", exact=True).click()
        page.screenshot(path=args.out / "official-gallery.png", full_page=True)
        browser.close()
    assert not errors, errors
    (args.out / "checks.json").write_text(json.dumps(dict(officialNames=19, stableIds=ids,
        savedPins="all 19 preserved", activeSelection="ship-visual retained",
        preferences="preserved", userPresetName="not rewritten", errors=errors), indent=2), encoding="utf8")
    print("PASS 19 official identities; legacy active ID, pins, style preferences and user preset label preserved")


if __name__ == "__main__":
    main()
