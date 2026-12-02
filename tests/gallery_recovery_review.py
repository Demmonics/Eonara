"""Matched historical gallery and configuration recovery; browser-only, no native app."""
import argparse
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from visual_fixtures import make_contact_sheet
from color_grain_audit import srgb_to_linear, linear_to_oklab
from browser_v03 import IPC, fixture_art

ROOT = "http://127.0.0.1:1478"
NAMES = {s["id"]:s["name"] for s in json.loads(Path("public/style-identity.json").read_text(encoding="utf-8"))["styles"]}
VERSIONS = {
    "2730b36": "/__identity/",
    "aeee021": "/__parallax/",
    "89f87ac": "/__recovery_89f/",
    # c2fd2fd's frontend is byte-identical source to c48ba1b (Git guard below).
    "c48ba1b": "/__echoes_before/",
    "75f0456": "/__recovery_75f/",
    "corrected": "/",
}


def capture(browser, version, state, out):
    context = browser.new_context(viewport=dict(width=1440, height=1000), device_scale_factor=1)
    page = context.new_page()
    errors = []
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(ROOT+VERSIONS[version]+"?fixture=demo&style=ship&time=8200",wait_until="domcontentloaded")
    page.wait_for_function("()=>!!window.__lyricFixture")
    page.evaluate("()=>window.__lyricFixture.waitFonts()")
    patch = dict(bgTimeMs=0, intensity=100, size=100, speed=100)
    if state == "manual-hero":
        patch.update(matchArt=False, mode="manual")
    page.evaluate("p=>window.__lyricFixture.renderAt(8200,p)",patch)
    page.get_by_role("button",name="Expand",exact=True).click()
    for tile in page.locator(".tile").all():
        tile.scroll_into_view_if_needed()
        page.wait_for_timeout(190)
    page.evaluate("scrollTo(0,0)")
    folder = out/f"{version}-{state}"
    folder.mkdir(parents=True,exist_ok=True)
    page.screenshot(path=folder/"gallery.png",full_page=True,animations="disabled")
    records, sheet = [], []
    for tile in page.locator(".tile").all():
        tile.scroll_into_view_if_needed()
        page.wait_for_timeout(160)
        style = tile.get_attribute("data-style")
        path = folder/f"{style}.png"
        raw = tile.screenshot(path=path,animations="disabled")
        rgb = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"),dtype=float)/255
        field = rgb[12:65,8:-8]
        lab = linear_to_oklab(srgb_to_linear(field))
        chroma = np.hypot(lab[...,1],lab[...,2])
        dom = tile.evaluate("""e=>{const c=e.querySelector('canvas'),s=getComputedStyle(c);
          return {width:c.width,height:c.height,cssWidth:e.clientWidth,cssHeight:e.clientHeight,
            opacity:s.opacity,blend:s.mixBlendMode,veil:getComputedStyle(e,'::after').backgroundImage,
            tileBackground:getComputedStyle(e).backgroundImage}}""")
        records.append(dict(style=style,medianChroma=float(np.median(chroma)),p90=float(np.percentile(field,90)*255),**dom))
        sheet.append((NAMES[style],path))
    assert not errors, errors
    assert len(records)==19
    make_contact_sheet(sheet,folder/"19-styles.jpg",cols=4,tile_w=360)
    (folder/"checks.json").write_text(json.dumps(records,indent=2),encoding="utf-8")
    context.close()
    return records


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out",type=Path,default=Path("artifacts/recovery-motion/gallery"))
    ap.add_argument("--versions",default=",".join(VERSIONS))
    ap.add_argument("--viewer-only",action="store_true")
    args=ap.parse_args();args.out.mkdir(parents=True,exist_ok=True)
    import subprocess
    assert not subprocess.check_output(["git","diff","c48ba1b","c2fd2fd","--","src","public","index.html","package.json","package-lock.json"])
    prior=args.out/"checks.json"
    all_records=json.loads(prior.read_text(encoding="utf-8")) if prior.exists() else {}
    with sync_playwright() as pw:
        if args.viewer_only:
            for key,records in all_records.items():
                folder=args.out/key
                make_contact_sheet([(NAMES[r["style"]],folder/f"{r['style']}.png") for r in records],
                                   folder/"19-styles.jpg",cols=4,tile_w=360)
        capture_versions=[] if args.viewer_only else args.versions.split(",")
        browser=pw.chromium.launch(channel="msedge",headless=True) if capture_versions else None
        for version in capture_versions:
            for state in ("automatic","manual-hero"):
                all_records[f"{version}-{state}"]=capture(browser,version,state,args.out)
        if "corrected" in capture_versions:
            live=[]
            for prefix in (VERSIONS["75f0456"],"/"):
                context=browser.new_context(viewport=dict(width=1440,height=1000),reduced_motion="reduce")
                context.route("**/*",lambda r:r.continue_() if r.request.url.startswith(ROOT) else r.abort())
                context.add_init_script(f"({IPC})({json.dumps(dict(artwork=fixture_art(),nextArtwork=fixture_art(warm=True)))})")
                page=context.new_page();page.goto(ROOT+prefix)
                page.evaluate("document.fonts.ready")
                page.get_by_role("button",name="Live",exact=True).click()
                page.evaluate("__fixtureUpdate({playing:false,positionMs:43125})")
                page.wait_for_timeout(1300)
                page.add_style_tag(content=".hero-footer{visibility:hidden!important}")
                live.append(np.asarray(Image.open(io.BytesIO(page.locator('.stage').screenshot())).convert("RGB"),dtype=float))
                assert not page.evaluate("document.documentElement.classList.contains('curated-gallery')")
                context.close()
            mae=float(np.abs(live[0]-live[1]).mean())
            assert mae<.001,mae
            (args.out/"live-guard.json").write_text(json.dumps(dict(mae=mae,scope="Mocked paused Live artwork; browser-only"),indent=2))
        if browser:browser.close()
    versions=[v for v in VERSIONS if f"{v}-automatic" in all_records]
    if "corrected-automatic" in all_records:
        for state in ("automatic","manual-hero"):
            for r in all_records[f"corrected-{state}"]:
                assert r["width"]==r["cssWidth"] and r["height"]==r["cssHeight"],r
                assert r["blend"]=="normal" and r["opacity"]=="1",r
        for a,b in zip(all_records["corrected-automatic"],all_records["corrected-manual-hero"]):
            assert abs(a["medianChroma"]-b["medianChroma"])<.002,(a["style"],a,b)
    for state in ("automatic","manual-hero"):
        rows=[]
        for style in all_records[next(iter(all_records))]:
            key=style["style"]
            for version in versions:
                rows.append((f"{version} {NAMES[key]}",args.out/f"{version}-{state}"/f"{key}.png"))
        make_contact_sheet(rows,args.out/f"comparison-{state}.jpg",cols=len(versions),tile_w=300)
    (args.out/"checks.json").write_text(json.dumps(all_records,indent=2),encoding="utf-8")
    html="""<!doctype html><meta charset="utf-8"><title>Eonara gallery recovery</title>
<body style="background:#10131b;color:#e7ebf2;font:16px system-ui;padding:24px">
<h1>Gallery: matched checkpoints and configuration</h1>
<p>1440×1000, DPR1, Demo8200ms, background0ms, fresh profile, same fonts/settings.
c48ba1b uses the retained c2fd2fd frontend; source equality is asserted.</p>
<p>Columns: __COLUMNS__. Original palettes are not substituted for the newer approved Parallax grades.</p>
<h2>Automatic Demo</h2><img style="width:100%" src="comparison-automatic.jpg">
<h2>Manual hero colors (catalog must retain style previews)</h2><img style="width:100%" src="comparison-manual-hero.jpg">
<p><a href="checks.json">Per-style chroma, exposure, backing resolution, blending and veil telemetry</a></p>"""
    (args.out/"review.html").write_text(html.replace("__COLUMNS__",", ".join(versions)),encoding="utf-8")
    print("PASS retained gallery viewer rebuilt" if args.viewer_only else "PASS matched19-style gallery captures: "+args.versions)


if __name__=="__main__":
    main()
