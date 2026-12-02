"""Discover every scene variant/world; original live-compatible WebGL fixtures only."""
import argparse
import json
import math
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from visual_fixtures import build_fixture_url, make_contact_sheet
from live_timing_review import LINES

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--url",default="http://127.0.0.1:1455")
    ap.add_argument("--out",type=Path,required=True)
    args=ap.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    errors,results,sheets=[],[],{}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1182,"height":741})
        page.route("**/*",lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(args.url).netloc else r.abort())
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("console",lambda e:errors.append(e.text) if e.type=="error" else None)
        page.goto(build_fixture_url(args.url))
        page.evaluate("()=>window.__lyricFixture.waitFonts()")
        inventory=page.evaluate("()=>window.__lyricFixture.sceneCases()")
        assert len(inventory["worlds"])==9 and len(inventory["variants"])==13 and len(inventory["constellations"])>=12
        cases=[]
        for v in inventory["variants"]:
            cases.append((v["styleId"],v["variant"],{v["setting"]:v["variant"]},v["styleId"]))
        for w in inventory["worlds"]:
            cases.append(("map-journey",w["id"],{"mapWorld":w["id"],"mapVariation":37},"worlds"))
        for s in inventory["constellations"]:
            cases.append(("constellation",s["id"],{"constellationMode":"astronomical","constellation":s["id"]},"stars"))
        cases += [("constellation","procedural",{"constellationMode":"procedural"},"stars")]
        cases += [("branches",f,{"branchFamily":f},"organic") for f in inventory["branchFamilies"]]
        cases += [("web","weaver",{"webSpider":True},"organic"),("web","silk-only",{"webSpider":False},"organic")]
        cases += [("message-thread","thread",{},"thread")]
        authored=[]
        for line in LINES:
            words=line["text"].split()
            authored.append({**line,"words":[dict(text=w,startMs=line["startMs"]+i*2700//len(words),
                endMs=line["startMs"]+(i+1)*2700//len(words)) for i,w in enumerate(words)]})
        estimated=page.evaluate("(lines)=>window.__lyricFixture.prepareLyrics({lines,quality:'line'},true).lines",LINES)
        classes={"line":LINES,"word":authored,"estimated":estimated,
                 "mixed":[authored[0],estimated[1],LINES[2],authored[3]],
                 "partial":[{**authored[0],"words":[authored[0]["words"][0],authored[0]["words"][-1]]},*LINES[1:]]}
        def render(style,settings,lines,t,**extras):
            patch=dict(
                styleId=style,customLines=lines,durationMs=20000,sceneSettings=settings,
                stageOnly=True,grain=0,bgTimeMs=0,dpr=1,overlay=False)
            patch.update(extras)
            return page.evaluate("([t,p])=>window.__lyricFixture.renderAt(t,p).inspection",[t,patch])
        for style,name,settings,group in cases:
            for quality,lines in classes.items():
                samples=[]
                for t in [150,650,1650,3050,3700,7000,10500]:
                    state=render(style,settings,lines,t)
                    assert state["glyphs"],(style,name,quality,t,"empty")
                    for g in state["glyphs"]:
                        assert all(math.isfinite(g[k]) for k in ["nx","ny","nw","nh"]),(style,name,"nonfinite")
                        assert 0<g["nw"]<1.5 and 0<g["nh"]<1,(style,name,quality,t,"unbounded")
                    samples.append(state)
                direct=render(style,settings,lines,1650)
                render(style,settings,lines,10500);render(style,settings,lines,150)
                replay=render(style,settings,lines,1650)
                for s in [direct,replay]:s.pop("atlasRevision",None)
                assert direct==replay,(style,name,quality,"seek")
                assert render(style,settings,lines,1650,overlay=True)["glyphs"]
                assert not render(style,settings,[],1650)["glyphs"]
                quiet=render(style,settings,lines,1650,reducedMotion=True)
                assert quiet["glyphs"]
                render(style,settings,lines,1650,reducedMotion=False)
                results.append(dict(style=style,variant=name,quality=quality,frames=len(samples)))
                if quality=="line":
                    render(style,settings,lines,10500 if group=="worlds" else 1650)
                    image=args.out/f"{style}-{name}.jpg"
                    page.locator(".stage").screenshot(path=image,type="jpeg",quality=88)
                    sheets.setdefault(group,[]).append((name,image))
            # Both known short-gap retention and long-rest/track clear for every option.
            for gap in [500,2600,3000]:
                lines=[dict(text="Original previous river",startMs=100,endMs=1000),
                       dict(text="Future next clearing",startMs=1000+gap,endMs=8000)]
                state=render(style,settings,lines,1000+gap/2)
                assert bool(state["glyphs"]) == (gap<=2600),(style,name,gap)
                assert not state.get("activeTokenText"),(style,name,"gap falsely active")
            # Repeat resource-switch pressure without a second browser/capture process.
        for group,shots in sheets.items():make_contact_sheet(shots,args.out/f"{group}.jpg",cols=3,tile_w=380)
        for i in range(24):
            render("map-journey",{"mapWorld":inventory["worlds"][i%9]["id"],"mapVariation":i},LINES,1650)
        (args.out/"checks-core.json").write_text(json.dumps(dict(inventory=inventory,results=results,errors=errors),indent=2),encoding="utf-8")
        # Actual browser keyboard/layout gate, not native-window or monitor proof.
        page.evaluate("()=>window.__lyricFixture.renderAt(1650,{styleId:'branches',stageOnly:false})")
        before=page.locator(".stage").bounding_box()
        await_button=page.get_by_role("button",name="Enter fullscreen",exact=True)
        expect(await_button).to_be_visible()
        page.keyboard.press("F11")
        expect(page.locator("html")).to_have_class(__import__("re").compile(r"immersive"))
        assert page.locator(".stage").bounding_box()["height"]>=735
        assert page.locator(".top").evaluate("e=>e.inert")
        page.mouse.move(10,10)
        expect(page.locator(".immersive-controls")).to_be_hidden(timeout=5000)
        page.mouse.move(25,25)
        expect(page.locator(".immersive-controls")).to_be_visible()
        page.screenshot(path=args.out/"immersive-browser.png")
        page.keyboard.press("Escape")
        expect(page.locator("html")).not_to_have_class(__import__("re").compile(r"immersive"))
        assert abs(page.locator(".stage").bounding_box()["height"]-before["height"])<2
        # Selectors, not just internal fixture options, must persist.
        page.locator('[data-panel-trigger="aesthetics"]').click()
        page.locator('#panel summary').filter(has_text="Scene variants").click()
        page.locator('#setting-notificationVariant').select_option("capsule")
        if not page.locator('#setting-paymentVariant').is_visible():
            page.locator('#panel summary').filter(has_text="Scene variants").click()
        page.locator('#setting-paymentVariant').select_option("timeline")
        saved=page.evaluate("()=>JSON.parse(localStorage.getItem('lyricmotion.settings.v1'))")
        assert saved["notificationVariant"]=="capsule" and saved["paymentVariant"]=="timeline"
        page.reload()
        page.evaluate("()=>window.__lyricFixture.renderAt(1650,{stageOnly:false})")
        page.locator('[data-panel-trigger="aesthetics"]').click()
        page.locator('#panel summary').filter(has_text="Scene variants").click()
        assert page.locator('#setting-notificationVariant').input_value()=="capsule"
        assert page.locator('#setting-paymentVariant').input_value()=="timeline"
        browser.close()
    assert not errors,errors
    (args.out/"checks.json").write_text(json.dumps(dict(inventory=inventory,results=results,errors=errors,
        fullscreen="Browser fixture keyboard/layout/idle/restore passed; native monitor gate separate.",
        scope="Original local fixtures; not native playback, FPS or Spotify."),indent=2),encoding="utf-8")
    print(f"PASS {len(cases)} discovered presentations, {len(results)} timing sequences; fullscreen browser gate")

if __name__=="__main__":main()
