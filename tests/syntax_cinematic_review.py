"""Serial actual-render Syntax review; original authored cues and one local server."""
import argparse
import io
import json
from pathlib import Path
import subprocess
from urllib.parse import urlsplit
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from illustration_review import render, line
from visual_fixtures import make_contact_sheet

STYLES = ["codestyle", "codestyle-visual"]
LINES = [line("When stars begin to shine",0,2200),
         line("We follow a river of light",2400,4800),
         line("The moon carries a quiet flame",5000,7400),
         line("Words drift into the night",8000,10300)]
PALETTE = dict(primary="#143375", secondary="#762952", accent="#ef846e")
PATCH = dict(customLines=LINES, stageOnly=True, palette=PALETTE, bgTimeMs=0,
    font="Inter Variable", weight=600, illustrationMode="automatic",
    illustrationPlacement="auto", illustrationDensity=100)


def image(page):
    return page.locator(".stage").screenshot(type="png", animations="disabled")


def array(data):
    return np.array(Image.open(io.BytesIO(data)).convert("RGB"), dtype=np.float32)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default="http://127.0.0.1:1478/")
    ap.add_argument("--out", type=Path, default=Path("artifacts/syntax-cinematic/review"))
    ap.add_argument("--motion", action="store_true")
    ap.add_argument("--seconds", type=float, default=10)
    ap.add_argument("--fps", type=int, default=24)
    args = ap.parse_args()
    assert urlsplit(args.url).hostname == "127.0.0.1"
    args.out.mkdir(parents=True, exist_ok=True)
    errors, records = [], []
    before = args.url.rstrip("/") + "/__baseline/"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        pages = []
        for url in [before, args.url]:
            p = browser.new_page(viewport={"width": 960, "height": 600}, device_scale_factor=1)
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.goto(url + "?fixture=demo&style=codestyle&stageOnly=1&time=0")
            p.evaluate("window.__lyricFixture.waitFonts()")
            assert p.evaluate("document.fonts.check('600 32px \"Inter Variable\"')"), "Baseline/candidate font not loaded"
            pages.append(p)
        if args.motion:
            for version, page in zip(["before", "after"], pages):
                for style in STYLES:
                    out = args.out / "motion" / version / style
                    out.mkdir(parents=True, exist_ok=True)
                    render(page, 0, {**PATCH, "styleId": style})
                    for i in range(round(args.seconds*args.fps)):
                        t=i*1000/args.fps
                        result=render(page,t)
                        page.locator(".stage").screenshot(path=out/f"{i:05d}.jpg",
                            type="jpeg",quality=93,animations="disabled")
                        if i%args.fps==0:
                            records.append(dict(version=version,style=style,time=t,
                                rootPosition=result["inspection"]["rootPosition"],
                                rootRotation=result["inspection"]["rootRotation"]))
                    clip=out.with_suffix(".mp4")
                    subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-threads","2",
                        "-framerate",str(args.fps),"-i",str(out/"%05d.jpg"),"-c:v","libx264",
                        "-pix_fmt","yuv420p","-crf","18",str(clip)],check=True)
                    print(f"Captured {version} / {style}",flush=True)
        else:
            sheets=[]
            for style in STYLES:
                for t in [50,150,450,850,1500,2399,2400,2460,2560,2760,3100,5100]:
                    for version,p in zip(["before","after"],pages):
                        r=render(p,t,{**PATCH,"styleId":style})
                        path=args.out/f"{version}-{style}-{t}.png"
                        p.locator(".stage").screenshot(path=path)
                        sheets.append((f"{version} / {style} / {t}ms",path))
                        if version=="after":
                            assert r["inspection"]["cards"],(style,t,"missing caret")
                            assert r["inspection"]["cards"][-1]["fillColor"]=="#ff2b3a"
                p=pages[1]
                r=render(p,850,{**PATCH,"styleId":style})["inspection"]
                assert r==render(p,850)["inspection"],(style,"pause drift")
                render(p,3500);render(p,50)
                assert r==render(p,850)["inspection"],(style,"seek drift")
                q=render(p,850,{"reducedMotion":True})["inspection"]
                assert q["rootPosition"]==[0,0,0] and q["rootRotation"]==[0,0,0]
                render(p,850,{"reducedMotion":False})
                a=render(p,110)["inspection"];b=render(p,115)["inspection"]
                assert a["rootPosition"]!=b["rootPosition"],"No continuous writing flow"
            make_contact_sheet(sheets,args.out/"before-after.jpg",cols=4,tile_w=360)

            # Shared new shader is explicitly off in all 17 unrelated styles.
            ids=pages[0].evaluate("window.__lyricFixture.styles()")
            unchanged=[]
            for style in ids:
                if style in STYLES: continue
                values=[];shots=[]
                for p in pages:
                    r=render(p,1500,{**PATCH,"styleId":style})
                    values.append({k:v for k,v in r["inspection"].items() if k!="atlasRevision"});shots.append(array(image(p)))
                if values[0]!=values[1]:
                    (args.out/"geometry-mismatch.json").write_text(json.dumps(dict(style=style,before=values[0],after=values[1]),indent=2))
                assert values[0]==values[1],(style,"unrelated geometry changed")
                mae=float(np.abs(shots[0]-shots[1]).mean())
                assert mae<.05,(style,"unrelated pixels changed",mae)
                unchanged.append(dict(style=style,pixelMAE=mae))

            cases = [
                [line("Sun",0,1600),line("Moon",1800,3600)],
                [line("We trace bright words across a long unbroken river of changing light",0,5000)],
                [line("star star star star star",0,1500)],
                [line("Quiet",0,5000)],
                [line("星空 光 月",0,2600)],
                [line("من الفجر إلى الليل",0,2600)],
                [line("सूरज और चाँद",0,2600)],
                [line("hello عالم moon",0,2600)],
                [dict(text="Untimed words stay whole",startMs=0,endMs=3000)],
            ]
            p=pages[1];samples=0
            for viewport in [(1280,800),(760,530),(480,380)]:
                p.set_viewport_size(dict(zip(["width","height"],viewport)))
                for style in STYLES:
                    for lines in cases:
                        for t in [1,125,650,1250]:
                            r=render(p,t,{**PATCH,"customLines":lines,"styleId":style})
                            assert r["inspection"]["cards"] and r["inspection"]["glyphs"],(viewport,style,lines,t)
                            for item in r["inspection"]["glyphs"]:
                                assert np.isfinite([item["cx"],item["cy"],item["nw"],item["nh"]]).all()
                            samples+=1
            # A future semantic owner cannot get an illustration during prefix typing.
            future=[dict(text="and sun",startMs=0,endMs=3000,words=[
                dict(text="and",startMs=0,endMs=600),dict(text="sun",startMs=1000,endMs=3000)])]
            r=render(p,300,{**PATCH,"customLines":future,"styleId":"codestyle-visual"})
            assert not r["inspection"]["icons"],"Future owner illustration"
            r=render(p,1400)
            assert r["inspection"]["icons"]
            r=render(p,100,{"customLines":[line("and so here now")]})
            assert not r["inspection"]["icons"],"Stale illustration"
            records=dict(unchangedStyles=unchanged,caseSamples=samples,seekPauseReduced="passed",
                         futureAndTrackClear="passed")
        for p in pages:p.close()
        browser.close()
    assert not errors,errors
    manifest=dict(revision=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip(),
        baseline="c6b0f6c / runtime 2730b36",conditions=dict(viewport=[960,600],dpr=1,palette=PALETTE,
        font="Inter Variable; inherited monospaced Syntax atlas",cues=LINES,fps=args.fps),
        records=records,errors=errors,scope="Actual browser renderer, not native or user artistic acceptance")
    name="motion.json" if args.motion else "checks.json"
    (args.out/name).write_text(json.dumps(manifest,indent=2),encoding="utf8")
    print("PASS Syntax matched motion capture" if args.motion else "PASS Syntax render cases and 17 unrelated styles")


if __name__=="__main__":
    main()
