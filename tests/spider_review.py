"""Gallery, deterministic preview and varied silk checks; never native input proof."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from visual_fixtures import build_fixture_url, make_contact_sheet

ap=argparse.ArgumentParser()
ap.add_argument("--url",default="http://127.0.0.1:1457")
ap.add_argument("--out",type=Path,required=True)
args=ap.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
errors,results,shots=[],[],[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge",headless=True)
    page=browser.new_page(viewport={"width":1182,"height":741})
    page.route("**/*",lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(args.url).netloc else r.abort())
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda e:errors.append(e.text) if e.type=="error" else None)
    page.goto(build_fixture_url(args.url,stage_only=False))
    page.evaluate("()=>window.__lyricFixture.waitFonts()")
    for style,title in [("traumatizing-spider","Traumatizing Spider"),("web","Web")]:
        tile=page.locator(f'.tile[data-style="{style}"]')
        tile.locator('.tile-label').click()
        expect(page.locator(".style-meta .title")).to_have_text(title)
        page.screenshot(path=args.out/f"gallery-{style}.png")
        tile.locator('.tile-select').click()
        saved=page.evaluate("()=>JSON.parse(localStorage.getItem('lyricmotion.settings.v1'))")
        assert saved["activeStyle"]==style
    for style in ["web","traumatizing-spider"]:
        for i,text in enumerate(["The moon forgot to leave", "Silk gathers in the quiet",
                "A little nightmare says hello", "We trace the old corners",
                "Nothing here has eight legs", "Stars wait beyond the window"]):
            line=dict(text=text,startMs=100,endMs=4100)
            page.evaluate("([s,l])=>window.__lyricFixture.renderAt(2100,{styleId:s,customLines:[l],stageOnly:true,grain:0,bgTimeMs:0})",[style,line])
            direct=page.evaluate(
                "()=>window.__lyricFixture.renderAt(2100).inspection")
            page.evaluate("()=>window.__lyricFixture.renderAt(3900)")
            replay=page.evaluate("()=>window.__lyricFixture.renderAt(2100).inspection")
            for state in [direct,replay]:state.pop("atlasRevision",None)
            assert direct==replay,(style,text,"seek")
            assert direct["glyphs"] and not direct.get("activeTokenText"),(style,"line provenance")
            image=args.out/f"{style}-{i}.jpg"
            page.locator(".stage").screenshot(path=image,type="jpeg",quality=92)
            shots.append((f"{style} / {i}",image))
            results.append(dict(style=style,text=text,glyphs=len(direct["glyphs"])))
        for width,height in [(760,530),(420,800),(1280,800)]:
            page.set_viewport_size(dict(width=width,height=height))
            state=page.evaluate("()=>window.__lyricFixture.renderAt(2100).inspection")
            assert state["glyphs"]
            image=args.out/f"{style}-{width}.jpg"
            page.locator(".stage").screenshot(path=image,type="jpeg",quality=92)
            shots.append((f"{style} / {width}",image))
    browser.close()
assert not errors,errors
make_contact_sheet(shots,args.out/"shapes.jpg",cols=3,tile_w=440)
(args.out/"checks.json").write_text(json.dumps(dict(results=results,errors=errors,
    gallery="Both separate styles previewed and selected via actual gallery buttons"),indent=2),encoding="utf-8")
print("PASS separate gallery selection/preview, reproducible silk shapes and compact viewports")
