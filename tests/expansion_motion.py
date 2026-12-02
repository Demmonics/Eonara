"""Serial original-fixture recordings of all worlds and interface variants."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from visual_fixtures import build_fixture_url, make_contact_sheet
from live_timing_review import LINES

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--url",default="http://127.0.0.1:1455")
    ap.add_argument("--out",type=Path,required=True)
    ap.add_argument("--fps",type=int,default=15)
    ap.add_argument("--seconds",type=float,default=4.2)
    args=ap.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    errors,records=[],[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1182,"height":741},device_scale_factor=1)
        page.route("**/*",lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(args.url).netloc else r.abort())
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("console",lambda e:errors.append(e.text) if e.type=="error" else None)
        page.goto(build_fixture_url(args.url))
        page.evaluate("()=>window.__lyricFixture.waitFonts()")
        inventory=page.evaluate("()=>window.__lyricFixture.sceneCases()")
        estimated=page.evaluate("(lines)=>window.__lyricFixture.prepareLyrics({lines,quality:'line'},true).lines",LINES)
        cases=[("constellation","constellation",{"constellationMode":"astronomical","constellation":"orion"},estimated,3000),
               ("branches","branches",{"branchFamily":"willow"},estimated,3000),
               ("web","web",{"webSpider":True},estimated,3000),
               ("message-thread","message-thread",{},estimated,3000)]
        cases += [(f"{v['styleId']}--{v['variant']}",v["styleId"],{v["setting"]:v["variant"]},LINES,3000) for v in inventory["variants"]]
        cases += [(f"world--{w['id']}","map-journey",{"mapWorld":w["id"],"mapVariation":37},LINES,8000) for w in inventory["worlds"]]
        for key,style,settings,lines,start in cases:
            folder=args.out/key
            folder.mkdir(exist_ok=True)
            sheet=[]
            for i in range(round(args.seconds*args.fps)):
                time=start+i*1000/args.fps
                page.evaluate("([t,p])=>window.__lyricFixture.renderAt(t,p)",[time,dict(
                    styleId=style,customLines=lines,durationMs=20000,sceneSettings=settings,
                    stageOnly=True,grain=0,bgTimeMs=0,dpr=1,overlay=False,reducedMotion=False)])
                page.evaluate("()=>new Promise(requestAnimationFrame)")
                image=folder/f"{i:04d}.jpg"
                page.locator(".stage").screenshot(path=image,type="jpeg",quality=90,animations="disabled")
                if i%max(1,args.fps//2)==0:sheet.append((f"{key} / {time:.0f} ms",image))
            make_contact_sheet(sheet,args.out/f"{key}.jpg",cols=3,tile_w=380)
            records.append(dict(key=key,style=style,settings=settings,startMs=start,frames=round(args.seconds*args.fps),
                                timing="estimated" if lines is estimated else "line"))
        browser.close()
    assert not errors,errors
    # Release WebGL resources before encoding; single encoder, two threads.
    for record in records:
        key=record["key"]
        subprocess.run(["ffmpeg","-y","-hide_banner","-loglevel","error","-framerate",str(args.fps),
            "-i",str(args.out/key/"%04d.jpg"),"-c:v","libx264","-threads","2","-preset","veryfast",
            "-crf","18","-pix_fmt","yuv420p","-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2",
            str(args.out/f"{key}.mp4")],check=True)
    manifest=dict(revision=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip(),
        bundles={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in Path("dist/assets").glob("index-*.js")},
        cases=records,fps=args.fps,seconds=args.seconds,errors=errors,
        scope="Deterministic headless WebGL recordings of original line/estimated fixtures; not native FPS or Spotify.")
    (args.out/"manifest.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
    print(f"Captured {len(records)} presentations / {sum(r['frames'] for r in records)} frames serially")
if __name__=="__main__":main()
