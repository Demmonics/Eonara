"""Visible Echoes shutter A/B, exact source-clock cycle and private optional reference.

Only original synthetic lyrics are captured from Eonara. Supplied reference media
is read solely when explicitly passed; derivatives remain in ignored artifacts.
"""
import argparse
import base64
import io
import json
import math
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from echoes_elastic_review import PATCH, render, encode
from visual_fixtures import make_contact_sheet

BASE = "http://127.0.0.1:1478"
LANDMARKS = [1799,1800,1817,1833,1865,1915,2030,2140,2200,2233,2295,2420,
             2599,2600,2617,2695,2850,3100,3349,3350,3415,5000,5065,5115,6400,7150]


def reference(html_path, out):
    s=html_path.read_text(encoding="utf-8")
    marker="const DATA="
    data,_=json.JSONDecoder().raw_decode(s[s.index(marker)+len(marker):])
    d=data["V"]
    folder=out/"private-reference";folder.mkdir(exist_ok=True)
    entries=[]
    for i in range(23,69):
        p=folder/f"{i:03d}.jpg"
        p.write_bytes(base64.b64decode(d["frames"][i].split(",",1)[1]))
        entries.extend([f"file '{p.name}'",f"duration {d['pts'][i+1]-d['pts'][i]:.9f}"])
    entries.append("file '068.jpg'")
    (folder/"frames.txt").write_text("\n".join(entries),encoding="utf-8")
    subprocess.run(["ffmpeg","-y","-hide_banner","-loglevel","error","-f","concat","-safe","0",
                    "-i",str(folder/"frames.txt"),"-fps_mode","vfr","-c:v","libx264","-threads","2",
                    "-pix_fmt","yuv420p",str(out/"reference-private.mp4")],check=True)
    (out/"reference-pts-private.json").write_text(json.dumps(dict(indices=list(range(23,69)),
        pts=d["pts"][23:69],scope="Private supplied frame package. Different lyrics and source PTS; not lyric timestamps.")))


def diagnostic(out, samples):
    metrics=[]
    for t in [1833,1865,1915,2233,2295,3415]:
        on=np.asarray(Image.open(out/f"corrected-{t}.png").convert("RGB"),dtype=float)
        off=np.asarray(Image.open(out/f"blur-off-{t}.png").convert("RGB"),dtype=float)
        delta=np.abs(on-off)
        roi=delta[130:610,290:910]
        metrics.append(dict(timeMs=t,mae=float(roi.mean()),changedFraction=float((roi.max(2)>6).mean())))
        Image.fromarray(np.uint8(np.clip(delta*4,0,255))).save(out/f"blur-difference-{t}.png")
        im=Image.fromarray(np.uint8(on));draw=ImageDraw.Draw(im)
        sample=next(s for s in samples if s["timeMs"]==t)
        for item in sample["inspection"]["cards"]+sample["inspection"]["glyphs"]:
            sh=item.get("shutter")
            if not sh or item["opacity"]<.3:continue
            x,y=item["cx"]*im.width,item["cy"]*im.height
            vx,vy=sh["center"];a=sh["angle"]
            dx=(vx*math.cos(a)-vy*math.sin(a))*3
            dy=-(vx*math.sin(a)+vy*math.cos(a))*3
            draw.line((x,y,x+dx,y+dy),fill="#95ffcf",width=2)
            draw.ellipse((x+dx-2,y+dy-2,x+dx+2,y+dy+2),fill="#95ffcf")
        draw.text((20,20),"Actual shader center vectors: display length x3; full affine fields in JSON",fill="white")
        im.save(out/f"shutter-vectors-{t}.png")
    # Enforce visible rendered effect, not just nonzero telemetry.
    assert max(m["mae"] for m in metrics)>.65,metrics
    assert max(m["changedFraction"] for m in metrics)>.02,metrics
    (out/"blur-visibility.json").write_text(json.dumps(metrics,indent=2))
    make_contact_sheet([(f"{k} {t}ms",out/f"{k}-{t}.png") for t in [1833,1865,1915,2233]
                        for k in ["blur-off","corrected","blur-difference","shutter-vectors"]],
                       out/"blur-diagnostic.jpg",cols=4,tile_w=450)


def viewer(out, records):
    data=json.dumps(records).replace("<","\\u003c")
    html="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Eonara — Echoes visible motion correction</title><style>
*{box-sizing:border-box}body{margin:0;background:#10131b;color:#e7ebf2;font:15px/1.5 system-ui,sans-serif}
main{max-width:1600px;margin:auto;padding:24px}h1{margin:0}p{color:#bdc8db}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}figure{margin:0;min-width:0}
img,video{width:100%;display:block;background:#080b11}button,select{padding:9px;background:#202a3b;color:inherit;border:1px solid #53617b;border-radius:4px}
.tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:16px 0}
.crop{overflow:hidden}.zoom img{transform:scale(1.8);transform-origin:50% 44%}
pre{font:12px ui-monospace,monospace;white-space:pre-wrap;max-height:400px;overflow:auto;padding:16px;background:#182030}
@media(max-width:800px){.grid{grid-template-columns:1fr}}
</style><main><h1>Echoes — visible directional motion</h1>
<p>Previous75f0456 / corrected / corrected with directional blur disabled. Identical authored lyrics,
1182×741, DPR1, factory10% global blur, fixed palette/background. Browser evidence, not native audio synchronization.</p>
<div class="tools"><button id="play">Play all</button><button id="pause">Pause</button><button id="reset">Restart</button>
<label>Speed <select id="rate"><option value="1">1×</option><option value=".25">¼×</option></select></label></div>
<div class="grid">__VIDEOS__</div>
<details><summary>Private reference sequence — separate lyrics and PTS timebase</summary>
<p>Supplied V023–V068. Locally decoded private reference; not included in Git.
Compare growth, upward history streaks and outline behavior, not unmatched timestamps.</p>
<video style="max-width:760px" muted playsinline controls src="reference-private.mp4"></video></details>
<h2>Exact60Hz frame step</h2><div class="tools"><button id="prev">−1 frame</button><button id="next">+1 frame</button>
<input id="frame" type="range" min="0" max="179" value="9" style="width:450px"><output id="time"></output>
<label><input id="zoom" type="checkbox" checked> Close-up</label></div><div id="events" class="tools"></div>
<div class="grid">__IMAGES__</div><pre id="telemetry"></pre>
<h2>Directional blur OFF / ON / absolute difference×4 / shader vectors×3</h2>
<p>The A/B changes only motionBlurGain; optical softness, growth, timing and geometry remain identical.
Center arrows visualize signed translation; the JSON also records radial growth/tangential roll gradients.</p>
<img src="blur-diagnostic.jpg"><p><a href="blur-visibility.json">Measured pixel differences</a> ·
<a href="landmarks.json">Exact landmarks and shader uniforms</a> · <a href="../gallery/review.html">19-style gallery recovery</a></p>
</main><script>const data=__DATA__,q=s=>document.querySelector(s),names=['previous','corrected','blur-off'];
const videos=[...document.querySelectorAll('.grid video')],slider=q('#frame');
q('#play').onclick=()=>Promise.all(videos.map(v=>v.play()));
q('#pause').onclick=()=>videos.forEach(v=>v.pause());q('#reset').onclick=()=>videos.forEach(v=>v.currentTime=0);
q('#rate').onchange=e=>document.querySelectorAll('video').forEach(v=>v.playbackRate=Number(e.target.value));
function label(sample){q('#time').textContent=sample.timeMs.toFixed(3)+' ms';
q('#telemetry').textContent=JSON.stringify({poses:sample.echoesTelemetry,
shaderShutters:[...(sample.inspection?.cards||[]),...(sample.inspection?.glyphs||[])].filter(s=>s.shutter)},null,2)}
let frames=[],frameMode=true;
function show(n){frameMode=true;n=Math.max(0,Math.min(179,n));slider.value=n;names.forEach(k=>q('#'+k).src=k+'/'+String(n).padStart(4,'0')+'.jpg');
const t=1650+n*1000/60;label(frames[n]||{timeMs:t,echoesTelemetry:'Loading local frame telemetry'})}
slider.oninput=()=>show(Number(slider.value));q('#prev').onclick=()=>show(Number(slider.value)-1);q('#next').onclick=()=>show(Number(slider.value)+1);
q('#zoom').onchange=e=>document.querySelectorAll('.crop').forEach(c=>c.classList.toggle('zoom',e.target.checked));
for(const [text,t] of [['Before B',1799],['B+W₀',1800],['Growth',1865],['Peak',1915],['Rebound',2030],
['Settled',2140],['Word peak',2295],['F+echo',2600],['Final word peak',2695],['Echo fade',3100],['Zero',3350],['Map growth',5115]]){
const b=document.createElement('button');b.textContent=text;b.onclick=()=>{frameMode=false;names.forEach(k=>q('#'+k).src=k+'-'+t+'.png');label(data.corrected.find(s=>s.timeMs===t))};q('#events').append(b)}show(9);
fetch('corrected/samples.json').then(r=>r.json()).then(v=>{frames=v;if(frameMode)show(Number(slider.value))});
</script></html>"""
    videos="".join(f'<figure><figcaption>{n}</figcaption><video muted playsinline controls src="{n}-normal.mp4"></video></figure>' for n in records)
    images="".join(f'<figure><figcaption>{n}</figcaption><div class="crop zoom"><img id="{n}" alt="{n} exact frame"></div></figure>' for n in records)
    (out/"review.html").write_text(html.replace("__DATA__",data).replace("__VIDEOS__",videos).replace("__IMAGES__",images),encoding="utf-8")


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out",type=Path,default=Path("artifacts/recovery-motion/echoes"))
    ap.add_argument("--capture",action="store_true")
    ap.add_argument("--reference-html",type=Path)
    ap.add_argument("--viewer-only",action="store_true")
    args=ap.parse_args();out=args.out;out.mkdir(parents=True,exist_ok=True)
    if args.viewer_only:
        viewer(out,json.loads((out/"landmarks.json").read_text(encoding="utf-8")))
        return
    records={};errors=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        for name,prefix in [("previous","/__recovery_75f/"),("corrected","/"),("blur-off","/")]:
            context=browser.new_context(viewport=dict(width=1182,height=741),device_scale_factor=1)
            page=context.new_page();page.on("pageerror",lambda e:errors.append(str(e)))
            page.goto(BASE+prefix+"?fixture=demo&style=message-thread&stageOnly=1",wait_until="domcontentloaded")
            page.wait_for_function("()=>!!window.__lyricFixture")
            page.evaluate("()=>window.__lyricFixture.waitFonts()")
            patch=PATCH|dict(echoes=dict(motionBlurGain=0) if name=="blur-off" else {})
            render(page,0,patch)
            samples=[]
            for t in LANDMARKS:
                samples.append(render(page,t))
                page.locator(".stage").screenshot(path=out/f"{name}-{t}.png",animations="disabled")
            records[name]=samples
            if name=="corrected":
                trace={s["timeMs"]:{c["cueId"]:c for c in s["echoesTelemetry"]} for s in samples}
                b=trace[1800]["c1"]
                assert b["birthMs"]==b["words"][0]["onsetMs"]==1800
                assert abs(b["bubbleScale"]-.24)<1e-8 and b["words"][0]["scale"]==.28
                assert trace[1915]["c1"]["bubbleScale"]>1.09
                assert trace[2030]["c1"]["bubbleScale"]<1
                assert trace[2140]["c1"]["bubbleScale"]==1
                assert trace[2295]["c1"]["words"][2]["scale"]>1.11
                assert trace[2420]["c1"]["words"][2]["scale"]==1
                assert trace[2600]["c1"]["finalMs"]==2600 and trace[2600]["c1"]["outlineOpacity"]>0
                assert trace[3350]["c1"]["outlineOpacity"]==0
                assert any(trace[1865]["c0"]["directionalBlur"])
                assert not any(trace[3100]["c1"]["directionalBlur"])
            if name=="blur-off":
                assert all(not any(c["directionalBlur"]) for s in samples for c in s["echoesTelemetry"])
            if args.capture:
                folder=out/name;folder.mkdir(exist_ok=True);frames=[]
                for i in range(180):
                    frames.append(render(page,1650+i*1000/60))
                    page.locator(".stage").screenshot(path=folder/f"{i:04d}.jpg",type="jpeg",quality=94,animations="disabled")
                (folder/"samples.json").write_text(json.dumps(frames),encoding="utf-8")
            context.close()
        browser.close()
    assert not errors,errors
    diagnostic(out,records["corrected"])
    (out/"landmarks.json").write_text(json.dumps(records),encoding="utf-8")
    if args.reference_html:reference(args.reference_html,out)
    if args.capture:
        for name in records:
            encode(out/name,60);encode(out/name,60,.25)
    viewer(out,records)
    (out/"manifest.json").write_text(json.dumps(dict(
        revision=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip(),
        previous="75f0456",capture=args.capture,fps=60,frames=180,
        scope="Headless actual WebGL and opt-in local private reference; not native playback",
        errors=errors),indent=2))
    print("PASS visible rendered shutter A/B, exact event coupling, growth/rebound/settle and completion expiry")


if __name__=="__main__":
    main()
