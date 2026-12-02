"""Current Web only: render every seeded family with a single authored word."""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from visual_fixtures import make_contact_sheet


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default="http://127.0.0.1:1459/")
    ap.add_argument("--out", type=Path, default=Path("artifacts/web-restoration-final/short"))
    args = ap.parse_args()
    assert urlsplit(args.url).hostname in ("localhost", "127.0.0.1")
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "renderer-deps.ts").write_text("export {Scene,PerspectiveCamera,WebGLRenderer} from 'three';", encoding="utf-8")
    errors, shots, records = [], [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1182, "height": 741})
        page.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc == urlsplit(args.url).netloc else r.abort())
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(args.url.rstrip("/") + "/?fixture=one-word&stageOnly=1")
        page.evaluate("""async () => {
          await document.fonts.ready;
          const {Scene,PerspectiveCamera,WebGLRenderer}=await import('RENDERER_DEPS');
          const {Painter}=await import('/src/motion/painter.ts');
          const {Frame}=await import('/src/motion/frame.ts');
          const {TextAtlas}=await import('/src/motion/text.ts');
          const {buildTimeline,hash}=await import('/src/motion/timeline.ts');
          const {web}=await import('/src/motion/spatial.ts');
          const {webTopology}=await import('/src/motion/webTopology.ts');
          const scene=new Scene(),p=new Painter(),atlas=new TextAtlas();
          scene.add(p.root);
          const renderer=new WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
          renderer.setSize(1182,741);
          document.body.innerHTML='';
          document.body.style.cssText='margin:0;background:radial-gradient(ellipse at 65% 25%,#79512c,#442517 60%,#100d10)';
          document.body.append(renderer.domElement);
          const camera=new PerspectiveCamera(36,1182/741,.5,5000);
          camera.position.z=741/(2*Math.tan(Math.PI/10));
          const cases={};
          const words=['Still','Stay','Glow','Drift','Quiet','Silk','Light','Moon','Home','Soft',
            'River','Night','Rain','Hold','Dream','Shine','Rise','Breathe','Cloud','Snow',
            'Wind','Sky','Dawn','Warm','Gold','Pearl','Ember','Silver','Blue','Hush'];
          for(let i=0;i<words.length&&Object.keys(cases).length<5;i++){
            const text=words[i],startMs=100;
            const cues=buildTimeline([{text,startMs,endMs:3000,words:[{text,startMs,endMs:3000}]}]);
            const kind=webTopology(hash(`${cues[0].id}:${text}:0`),[0,0],300,180).kind;
            cases[kind]??={cues,startMs,text};
          }
          window.renderShortWeb=(kind,offset,low=false,quiet=false,spider=true)=>{
            const {cues,startMs,text}=cases[kind];
            p.begin();
            const paths=[];
            const original=p.path;
            p.path=function(points,color,width,paint={},progress=1){
              paths.push({points:points.length,opacity:paint.opacity,progress});
              return original.call(this,points,color,width,paint,progress);
            };
            web(new Frame(p,atlas,{width:1182,height:741,size:1,intensity:1,speed:1,
              reducedMotion:quiet,lowDetail:low,font:'Inter Variable',foreground:'#fff6eb',
              active:'#fff6eb',muted:'#c4b7b0',highlightBackground:'#ecc6a0',
              highlightForeground:'#201910',webSpider:spider},cues,cues[0],startMs+offset,'web'));
            p.path=original;
            p.finish();atlas.finish();renderer.render(scene,camera);
            return {kind,text,fullRings:paths.filter(x=>x.points===7&&x.progress===1&&x.opacity>=.14).length};
          };
          window.shortWebKinds=Object.keys(cases);
        }""".replace("RENDERER_DEPS", f"/{args.out.as_posix()}/renderer-deps.ts"))
        kinds = page.evaluate("window.shortWebKinds")
        assert set(kinds) == {"orb", "broken", "corner", "dense", "decayed"}
        for kind in kinds:
            for label, offset, low, quiet, spider in [
                ("onset", 0, False, False, True),
                ("flex", 140, False, False, True),
                ("settled", 900, False, False, True),
                ("low-quiet", 900, True, True, True),
                ("silk-only", 900, False, False, False),
            ]:
                result = page.evaluate("a=>window.renderShortWeb(...a)", [kind, offset, low, quiet, spider])
                assert result["fullRings"] >= 15, result
                image = args.out / f"{kind}-{label}.jpg"
                page.locator("canvas").screenshot(path=image, type="jpeg", quality=94)
                shots.append((f"{kind} / {label} / {result['text']}", image))
                records.append({**result, "phase": label})
        browser.close()
    assert not errors, errors
    make_contact_sheet(shots, args.out / "families.jpg", cols=5, tile_w=320)
    (args.out / "checks.json").write_text(json.dumps({"records": records, "errors": errors,
        "sources": {name: hashlib.sha256(Path(name).read_bytes()).hexdigest() for name in
            ["src/motion/spatial.ts", "src/motion/normalWeaver.ts", "src/motion/webTopology.ts"]},
        "scope": "Current WebGL source, five single-word seeded families; not native qualification."}, indent=2), encoding="utf-8")
    print(f"PASS {len(records)} current-source short-phrase family/phase renders")


if __name__ == "__main__":
    main()
