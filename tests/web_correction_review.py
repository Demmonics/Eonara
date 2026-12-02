"""Recover Web-only render dependencies into ignored artifacts; matched local WebGL review."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
from visual_fixtures import make_contact_sheet

ap=argparse.ArgumentParser()
ap.add_argument("--url",default="http://127.0.0.1:1459")
ap.add_argument("--out",type=Path,default=Path("artifacts/web-correction"))
ap.add_argument("--capture",action="store_true")
args=ap.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
config=args.out/"vite.config.mjs"
if not config.exists():
    config.write_text("export default {cacheDir:'artifacts/web-correction/vite-cache',optimizeDeps:{entries:['index.html'],include:['three','yaml'],noDiscovery:true}}",encoding="utf-8")
refs=["b5d445f","cdc6c1b","857fbf2","a818b08"]
for ref in refs:
    source=subprocess.check_output(["git","show",f"{ref}:src/motion/spatial.ts"],text=True,encoding="utf-8")
    source=re.sub(r"from '(\./[^']+)'",lambda m:f"from '/src/motion/{m[1][2:]}'",source)
    if ref!="b5d445f":
        weaver=subprocess.check_output(["git","show",f"{ref}:src/motion/weaver.ts"],text=True,encoding="utf-8")
        weaver=re.sub(r"from '(\./[^']+)'",lambda m:f"from '/src/motion/{m[1][2:]}'",weaver)
        (args.out/f"weaver-{ref}.ts").write_text(weaver,encoding="utf-8")
        source=source.replace("from '/src/motion/weaver'",f"from './weaver-{ref}.ts'")
    (args.out/f"spatial-{ref}.ts").write_text(source,encoding="utf-8")
harness="""
import {Scene,PerspectiveCamera,WebGLRenderer} from 'three';
import {Painter} from '/src/motion/painter';
import {Frame} from '/src/motion/frame';
import {TextAtlas} from '/src/motion/text';
import {buildTimeline,displayCue} from '/src/motion/timeline';
import {web as corrected} from '/src/motion/spatial';
const refs=REFS;
const versions={corrected};
for(const ref of refs)versions[ref]=(await import(`./spatial-${ref}.ts`)).web;
const scene=new Scene(),p=new Painter(),atlas=new TextAtlas();
scene.add(p.root);
const renderer=new WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.setSize(1182,741);renderer.setPixelRatio(1);
document.body.append(renderer.domElement);
const camera=new PerspectiveCamera(36,1182/741,.5,5000);
camera.position.z=741/(2*Math.tan(Math.PI/10));
const lines=[{text:'Moonlight gathers by the quiet river',startMs:100,endMs:3100,
words:['Moonlight','gathers','by','the','quiet','river'].map((text,i)=>({text,startMs:100+i*500,endMs:600+i*500}))},
{text:'Stay',startMs:3300,endMs:6300,words:[{text:'Stay',startMs:3300,endMs:6300}]}];
const cues=buildTimeline(lines);
const options={width:1182,height:741,size:1,intensity:1,speed:1,reducedMotion:false,
font:'Inter Variable',foreground:'#fff6eb',active:'#fff6eb',muted:'#c4b7b0',
highlightBackground:'#ecc6a0',highlightForeground:'#201910',webSpider:true};
window.renderWeb=(version,t)=>{
  p.begin();p.root.position.set(0,0,0);p.root.rotation.set(0,0,0);
  const cue=displayCue(cues,t);
  if(cue)versions[version](new Frame(p,atlas,options,cues,cue,t,'web'));
  p.finish();atlas.finish();renderer.render(scene,camera);
};
window.playWeb=(version,rate=1)=>{const start=performance.now();function tick(now){
 window.renderWeb(version,100+((now-start)*rate)%6200);requestAnimationFrame(tick)}requestAnimationFrame(tick)};
window.webReady=true;
"""
(args.out/"harness.ts").write_text(harness.replace("REFS",json.dumps(refs)),encoding="utf-8")
(args.out/"compare.html").write_text("""<!doctype html><meta charset="utf-8">
<title>Normal Web recovery review</title><style>
body{margin:0;background:radial-gradient(ellipse at 65% 25%,#79512c,#442517 60%,#100d10);color:#fff;font:16px system-ui}
canvas{display:block;margin:auto;max-width:100%;height:auto!important}nav{padding:14px;display:flex;gap:10px}
button,select{padding:8px;background:#251d1a;color:#fff;border:1px solid #827065}
</style><nav><select id="version">"""+"".join(f'<option>{r}</option>' for r in [*refs,"corrected"])+"""</select>
<button onclick="location.search='?version='+version.value+'&rate=1'">Play 1x</button>
<button onclick="location.search='?version='+version.value+'&rate=.25'">Play quarter speed</button>
<span>Same original lyrics, camera, palette and current shared painter; historical Web source.</span></nav>
<script type="module">import './harness.ts';const q=new URLSearchParams(location.search);
version.value=q.get('version')||'corrected';window.playWeb(version.value,Number(q.get('rate')||1));</script>""",encoding="utf-8")
if not args.capture:
    print("Recovered sources and local review player prepared")
    raise SystemExit
shots=[]
errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge",headless=True)
    # Each capture gets an isolated page without the player RAF.
    for ref in [*refs,"corrected"]:
        isolated=browser.new_page(viewport={"width":1182,"height":820})
        isolated.on("pageerror",lambda e:errors.append(str(e)))
        isolated.goto(args.url)
        isolated.evaluate("()=>{document.body.innerHTML='';document.body.style.cssText='margin:0;background:radial-gradient(ellipse at 65% 25%,#79512c,#442517 60%,#100d10)'}")
        isolated.evaluate("(path)=>import(path)",f"/{args.out.as_posix()}/harness.ts")
        frames=args.out/ref
        frames.mkdir(exist_ok=True)
        for i in range(96):
            t=min(6230,100+i*1000/15)
            isolated.evaluate("([v,t])=>window.renderWeb(v,t)",[ref,t])
            image=frames/f"{i:04d}.jpg"
            isolated.locator("canvas").screenshot(path=image,type="jpeg",quality=90)
            if i in [12,36,60,84]:shots.append((f"{ref} / {t:.0f} ms",image))
        isolated.close()
    browser.close()
assert not errors,errors
for ref in [*refs,"corrected"]:
    subprocess.run(["ffmpeg","-y","-loglevel","error","-framerate","15","-i",str(args.out/ref/"%04d.jpg"),
        "-c:v","libx264","-threads","2","-pix_fmt","yuv420p","-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2",
        str(args.out/f"{ref}.mp4")],check=True)
make_contact_sheet(shots,args.out/"matched.jpg",cols=4,tile_w=380)
(args.out/"manifest.json").write_text(json.dumps(dict(
    refs=refs,revision=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip(),
    normalSources={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in
        [Path("src/motion/spatial.ts"),Path("src/motion/normalWeaver.ts")]},
    errors=errors,frames=480,scope="Recovered historical Web source and its weaver on current shared painter; not old full binaries/native qualification"),indent=2),encoding="utf-8")
print("Captured five matched Web versions, 480 frames; historical source on shared current painter, not historical full binaries")
