"""Local-only actual-renderer checks. No native input, Spotify access or uploads."""
import argparse
import io
import json
import statistics
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright, expect
from browser_v03 import IPC, fixture_art

ROOT = Path(__file__).resolve().parents[1]


def p95(values):
    return sorted(values)[min(len(values)-1, int(len(values)*.95))] if values else None


def pixel_mean(png):
    return ImageStat.Stat(Image.open(io.BytesIO(png)).convert("RGB")).mean


def run(url, out, soak):
    assert urlsplit(url).hostname == "127.0.0.1"
    out.mkdir(parents=True, exist_ok=True)
    # Generate a retained baseline module from the exact pre-increment checkpoint.
    source = subprocess.check_output(
        ["git", "show", "25918a2:src/color/BackgroundScene.ts"], cwd=ROOT).decode()
    for name in ["artwork", "backgroundShaders", "oklab", "palette"]:
        source = source.replace(f"'./{name}'", f"'/src/color/{name}'")
    (out / "baseline.ts").write_text(source, encoding="utf-8")
    report = {"scope": "headless Edge browser; synthetic artwork; not native qualification"}
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True,
            args=["--disable-background-networking", "--no-proxy-server"])
        ctx = browser.new_context(viewport={"width":1440,"height":900}, service_workers="block")
        ctx.route("**/*", lambda route: route.continue_() if
            urlsplit(route.request.url).netloc == urlsplit(url).netloc else route.abort())
        ctx.add_init_script("""(() => {
          const original = HTMLCanvasElement.prototype.getContext, seen = new WeakSet();
          window.__contexts = 0;
          HTMLCanvasElement.prototype.getContext = function(type, ...args) {
            const result = original.call(this, type, ...args);
            if (result && /^webgl/.test(type) && !seen.has(this)) {seen.add(this); window.__contexts++;}
            return result;
          };
        })();""")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "404" not in m.text else None)
        page.goto(url + "/playground-liquid-orbit.html")
        page.wait_for_function("window.orbitLab && orbitLab.stats().memory.textures >= 4")
        page.wait_for_timeout(2200)
        report["contexts"] = page.evaluate("window.__contexts")
        assert report["contexts"] == 1
        # Smooth continuous movement: compare moving and frozen halves across 1s.
        a = page.locator(".stage canvas").screenshot()
        page.wait_for_timeout(1200)
        b = page.locator(".stage canvas").screenshot()
        ai, bi = Image.open(io.BytesIO(a)).convert("RGB"), Image.open(io.BytesIO(b)).convert("RGB")
        w, h = ai.size
        diff = ImageChops.difference(ai, bi)
        static_mae = statistics.mean(ImageStat.Stat(diff.crop((0,0,w//2,h))).mean)
        moving_mae = statistics.mean(ImageStat.Stat(diff.crop((w//2,0,w,h))).mean)
        assert static_mae == 0 and moving_mae > .05, (static_mae, moving_mae)
        report["movement_mae"] = {"static":static_mae, "moving_1_2s":moving_mae}
        page.screenshot(path=str(out/"static-vs-fluid.png"))
        page.select_option("#comparison", "before")
        page.wait_for_timeout(2000)
        page.screenshot(path=str(out/"before-after.png"))
        page.select_option("#comparison", "treatments")
        for index in range(6):
            page.select_option("#art", str(index))
            page.wait_for_timeout(1800)
            page.screenshot(path=str(out/f"art-{index}.png"))
        # Bright, monochrome and missing/corrupt fixtures cover without black frames.
        for index in [8,6,7]:
            page.select_option("#art", str(index))
            page.wait_for_timeout(1800)
            png = page.locator(".stage canvas").screenshot()
            assert max(pixel_mean(png)) > 15, (index, pixel_mean(png))
            if index == 8:
                def linear(v):
                    v /= 255
                    return v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4
                image = Image.open(io.BytesIO(png)).convert("RGB")
                # Locator screenshots include the HTML comparison captions;
                # those white labels are not pixels from the background shader.
                pixels = list(image.crop((0,80,image.width,image.height)).getdata())
                max_lum = max(sum(linear(c)*w for c,w in zip(rgb,[.2126,.7152,.0722]))
                    for rgb in pixels[::97])
                contrast = 1.05/(max_lum+.05)
                assert contrast >= 4.5, contrast
                report["white_art_min_white_lyric_contrast_grain_off"] = contrast
            (out/f"edge-{index}.png").write_bytes(png)
        page.select_option("#art","1")
        page.wait_for_timeout(1800)
        # Every official animation is sampled by the unchanged MotionScene.
        options = page.locator("#style option").evaluate_all("(els)=>els.map(e=>({id:e.value,name:e.textContent})).filter(e=>e.id)")
        for opt in options:
            page.select_option("#style", opt["id"])
            page.evaluate("orbitLab.seek(1800)")
            page.wait_for_timeout(160)
            inspection = page.evaluate("orbitLab.inspect()")
            assert inspection["glyphs"], f"No lyric glyphs sampled in {opt['name']}"
            page.screenshot(path=str(out/f"style-{opt['id']}.png"))
        assert len(options) == 19
        report["styles"] = [opt["name"] for opt in options]
        page.select_option("#style","")
        page.click("#play")
        page.wait_for_timeout(200)
        frozen = page.locator(".stage canvas").screenshot()
        page.wait_for_timeout(400)
        assert frozen == page.locator(".stage canvas").screenshot(), "Pause did not freeze"
        page.click("#play")
        page.check("#reduced")
        page.wait_for_timeout(200)
        reduced = page.locator(".stage canvas").screenshot()
        page.wait_for_timeout(400)
        assert reduced == page.locator(".stage canvas").screenshot(), "Reduced motion did not freeze"
        page.uncheck("#reduced")
        # Quarter speed is an actual independent animation clock, not CSS playback.
        page.select_option("#rate",".25")
        t0 = page.evaluate("orbitLab.stats().clock")
        page.wait_for_timeout(1200)
        quarter = page.evaluate("orbitLab.stats().clock")-t0
        assert 200 < quarter < 500, quarter
        report["quarter_speed_clock_ms_in_1_2s"] = quarter
        page.select_option("#rate","1")
        # Short resource stress. Capture bounded GPU counts during interruptions.
        # A fresh page isolates background textures from the existing bounded
        # per-style glyph/illustration caches exercised above.
        page.reload()
        page.wait_for_function("window.orbitLab && orbitLab.stats().memory.textures >= 4")
        page.wait_for_timeout(2200)
        page.evaluate("orbitLab.configure({...orbitLab.stats().config, transitionMs:1600})")
        report["interrupted_fades"] = page.evaluate("""async () => {
          const config=orbitLab.stats().config;
          orbitLab.configure({...config,speed:0});
          const gl=orbitLab.renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
          let previous;const changes=[];let darkest=255;
          for(let frame=0;frame<100;frame++){
            if(frame%10===0)orbitLab.fixture((frame/10)%8);
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            let delta=0,sum=0,n=0;
            for(let i=0;i<pixels.length;i+=388){for(let c=0;c<3;c++){
              sum+=pixels[i+c];if(previous)delta+=Math.abs(pixels[i+c]-previous[i+c]);n++;
            }}
            darkest=Math.min(darkest,sum/n);if(previous)changes.push(delta/n);previous=pixels;
          }
          orbitLab.configure(config);
          return {frames:100,successiveChanges:10,maxFrameMae:Math.max(...changes),minimumMeanByte:darkest};
        }""")
        assert report["interrupted_fades"]["maxFrameMae"] < 8, report["interrupted_fades"]
        assert report["interrupted_fades"]["minimumMeanByte"] > 10
        page.wait_for_timeout(2000)
        cdp = ctx.new_cdp_session(page)
        cdp.send("HeapProfiler.collectGarbage")
        before = cdp.send("Runtime.getHeapUsage")
        counts = []
        for i in range(soak):
            page.evaluate("(i)=>orbitLab.fixture(i % 6)", i)
            page.wait_for_timeout(130)
            counts.append(page.evaluate("orbitLab.stats().memory.textures"))
        page.wait_for_timeout(2100)
        cdp.send("HeapProfiler.collectGarbage")
        after = cdp.send("Runtime.getHeapUsage")
        stats = page.evaluate("orbitLab.stats()")
        assert max(counts) <= 12, max(counts)
        assert stats["memory"]["textures"] == 10
        assert not stats["contextLost"]
        report["resource_stress"] = {"changes":soak, "peak_textures":max(counts),
            "settled_textures":stats["memory"]["textures"], "heap_before":before, "heap_after":after}
        # Warm measurements, no screenshot readbacks inside the sample window.
        page.wait_for_timeout(8000)
        stats = page.evaluate("orbitLab.stats()")
        report["performance"] = {
            "cpu_submit_p95_ms":p95(stats["cpuSubmitMs"]), "gpu_p95_ms":p95(stats["gpuMs"]),
            "raf_interval_p50_ms":statistics.median(stats["frameIntervals"]),
            "raf_interval_p95_ms":p95(stats["frameIntervals"]), "samples":len(stats["cpuSubmitMs"]),
            "memory":stats["memory"], "programs":stats["programs"],
            "renderer":page.evaluate("""() => {const gl=orbitLab.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
                return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)}""")}
        page.set_viewport_size({"width":2250,"height":1132})
        page.wait_for_timeout(8500)
        full = page.evaluate("orbitLab.stats()")
        report["performance_1920x1080_background_pixels"] = {
            "scope":"two 960x1080 comparison views, no lyrics or grain",
            "cpu_submit_p95_ms":p95(full["cpuSubmitMs"]),"gpu_p95_ms":p95(full["gpuMs"]),
            "raf_interval_p50_ms":statistics.median(full["frameIntervals"]),
            "raf_interval_p95_ms":p95(full["frameIntervals"]),"samples":len(full["cpuSubmitMs"])}
        page.set_viewport_size({"width":1440,"height":900})
        page.wait_for_timeout(100)
        # Byte-for-byte actual pixel oracle for all seven legacy modes; one context.
        page.click("#play")
        baseline_url = "/" + (out/"baseline.ts").relative_to(ROOT).as_posix()
        report["legacy_pixels"] = page.evaluate("""async (baselineUrl) => {
          const {BackgroundScene: Before}=await import(baselineUrl);
          const {BackgroundScene: After}=await import('/src/color/BackgroundScene.ts');
          const {defaultPalette}=await import('/src/color/palette.ts');
          const renderer=orbitLab.renderer, gl=renderer.getContext();
          const before=new Before(), after=new After(), result={};
          const art=document.querySelector('#art-preview').src;
          renderer.setScissorTest(false); renderer.setSize(320,200,false); renderer.setViewport(0,0,320,200);
          const read=(scene)=>{renderer.clear();renderer.render(scene.scene,scene.camera);
            const pixels=new Uint8Array(320*200*4);gl.readPixels(0,0,320,200,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return pixels};
          for(const mode of ['atmospheric','liquid-glass','artwork','mesh','zen','minimal','manual']){
            const s={mode,artworkDataUrl:art,reducedMotion:true};
            before.update(320,200,0,defaultPalette,s);after.update(320,200,0,defaultPalette,s);
            if(mode==='artwork')await new Promise(resolve=>setTimeout(resolve,180));
            before.update(320,200,2000,defaultPalette,s);after.update(320,200,2000,defaultPalette,s);
            const a=read(before),b=read(after);let changed=0;for(let i=0;i<a.length;i++)if(a[i]!==b[i])changed++;
            result[mode]={changedBytes:changed,totalBytes:a.length};
          }
          before.dispose();after.dispose();return result;
        }""", baseline_url)
        assert all(v["changedBytes"] == 0 for v in report["legacy_pixels"].values()), report["legacy_pixels"]
        report["artwork_orientation"] = page.evaluate("""async () => {
          const {BackgroundScene}=await import('/src/color/BackgroundScene.ts');
          const {defaultPalette}=await import('/src/color/palette.ts');
          const {orbitDefaults}=await import('/src/color/liquidOrbit.ts');
          const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d');
          ctx.fillStyle='#ff0000';ctx.fillRect(0,0,64,32);
          ctx.fillStyle='#0000ff';ctx.fillRect(0,32,64,32);
          const r=orbitLab.renderer,gl=r.getContext();let ready;
          const loaded=new Promise(resolve=>ready=resolve),bg=new BackgroundScene(ready);
          const s={mode:'liquid-orbit',artworkDataUrl:c.toDataURL(),motion:1,reducedMotion:true,grain:0,
            liquidOrbit:{...orbitDefaults,treatment:'orbit',rotationSpeed:0,orbital:0,blurRadius:0,scale:1}};
          bg.update(128,128,0,defaultPalette,s);await loaded;
          bg.update(128,128,20,defaultPalette,s);bg.prepare(r);
          r.setScissorTest(false);r.setSize(128,128,false);r.setViewport(0,0,128,128);
          const read=(x,y)=>{const p=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);return [...p]};
          r.clear();r.render(bg.scene,bg.camera);
          const top=read(64,100),bottom=read(64,28);
          bg.uniforms.uOrbitAngle.value=Math.PI/2;
          r.clear();r.render(bg.scene,bg.camera);
          const clockwiseRight=read(100,64),clockwiseLeft=read(28,64);
          bg.dispose();return{top,bottom,clockwiseRight,clockwiseLeft};
        }""")
        orientation = report["artwork_orientation"]
        assert orientation["top"][0] > orientation["top"][2]
        assert orientation["bottom"][2] > orientation["bottom"][0]
        assert orientation["clockwiseRight"][0] > orientation["clockwiseRight"][2]
        assert orientation["clockwiseLeft"][2] > orientation["clockwiseLeft"][0]
        report["app_integration"] = []
        # Native commands are mocked exclusively inside a fresh browser profile.
        # Exercises the production artwork acquisition -> background settings
        # path, not a new playback integration or proof of native behavior.
        for prefix in ["", "/__candidate_build"]:
            app_ctx = browser.new_context(viewport={"width":1280,"height":800}, service_workers="block")
            app_ctx.route("**/*", lambda route: route.continue_() if
                urlsplit(route.request.url).netloc == urlsplit(url).netloc else route.abort())
            ipc = IPC.replace("localStorage.setItem('lyricmotion.settings.v1', JSON.stringify({autoLookup:false}));",
                "if (!localStorage.getItem('lyricmotion.settings.v1')) localStorage.setItem('lyricmotion.settings.v1', JSON.stringify({autoLookup:false,grain:0}));")
            app_ctx.add_init_script(f"({ipc})({json.dumps(dict(artwork=fixture_art(),nextArtwork=fixture_art(warm=True)))})")
            app = app_ctx.new_page()
            app.on("pageerror", lambda e: errors.append(str(e)))
            app.goto(url+prefix+"/")
            app.wait_for_selector(".stage canvas")
            app.get_by_role("button",name="Live",exact=True).click()
            app.locator('[data-panel-trigger="aesthetics"]').click()
            selector = app.locator('[data-setting="mode"]')
            assert selector.locator("option").count() == 8
            selector.select_option("liquid-orbit")
            expect(app.locator('[aria-label="Liquid Orbit controls"]')).to_be_visible()
            app.locator('[data-action="orbit-preset"][data-value="Velvet"]').click()
            app.locator('[data-action="orbit-save"]').click()
            app.locator('[data-action="orbit-preset"][data-value="Chromatic"]').click()
            app.locator('[data-action="orbit-load"]').click()
            expect(app.locator('[data-orbit="rotationSpeed"]')).to_have_value("0.65")
            app.locator('summary').filter(has_text="Colours").click()
            app.locator('[data-setting="developerMode"]').check()
            app.locator('[data-setting="mode"]').select_option("liquid-orbit")
            # Reopen the panel so its unified developer flag is reflected.
            app.locator('[data-panel-trigger="aesthetics"]').click()
            app.locator('[data-panel-trigger="aesthetics"]').click()
            assert app.locator('[aria-label="Liquid Orbit controls"] details').get_attribute("open") is not None
            for key,value in [("rotationSpeed","3.25"),("scale","1.3"),("warpStrength","0.16")]:
                app.locator(f'[data-orbit="{key}"]').fill(value)
            app.locator('[data-orbit="treatment"]').select_option("fluid")
            saved = app.evaluate("JSON.parse(localStorage.getItem('lyricmotion.settings.v1'))")
            assert saved["liquidOrbit"]["rotationSpeed"] == 3.25
            app.locator('[data-panel-trigger="aesthetics"]').click()
            app.evaluate("__fixtureUpdate({generation:2,artworkRevision:2,title:'Second fixture'},true)")
            app.wait_for_timeout(2200)
            app.screenshot(path=str(out/f"app-{'built' if prefix else 'source'}.png"))
            app.reload()
            app.wait_for_selector(".stage canvas")
            app.locator('[data-panel-trigger="aesthetics"]').click()
            expect(app.locator('[data-setting="mode"]')).to_have_value("liquid-orbit")
            expect(app.locator('[data-orbit="rotationSpeed"]')).to_have_value("3.25")
            app.locator('[data-action="orbit-reset"]').click()
            expect(app.locator('[data-orbit="rotationSpeed"]')).to_have_value("1.8")
            # Reset only Orbit: existing global grading is untouched.
            after_reset = app.evaluate("JSON.parse(localStorage.getItem('lyricmotion.settings.v1'))")
            assert after_reset["grain"] == saved["grain"] == 0
            assert after_reset["saturation"] == saved["saturation"]
            report["app_integration"].append({"mount":prefix or "source","backgrounds":8,
                "custom_preset":True,"persist_reload":True,"developer_controls":True,
                "mocked_track_change":True,"isolated_reset":True})
            app_ctx.close()
        report["console_errors"] = errors
        assert not errors, errors
        ctx.close()
        # Short real-time recordings at normal and quarter clock speed.
        for speed in ["1",".25"]:
            video_ctx = browser.new_context(viewport={"width":1280,"height":800},
                record_video_dir=str(out/"video"), record_video_size={"width":1280,"height":800})
            v = video_ctx.new_page()
            v.goto(url+"/playground-liquid-orbit.html")
            v.wait_for_function("window.orbitLab")
            v.select_option("#art","1")
            v.select_option("#comparison","treatments")
            v.select_option("#style","ship")
            v.select_option("#rate", speed)
            v.wait_for_timeout(9000)
            video = v.video
            video_ctx.close()
            video.save_as(str(out/f"motion-{'normal' if speed == '1' else 'quarter'}.webm"))
        browser.close()
    (out/"report.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    (out/"review.html").write_text("""<!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1"><title>Liquid Orbit review</title>
      <style>body{margin:32px;background:#101118;color:#eee;font:15px/1.6 system-ui}main{max-width:1200px;margin:auto}
      img,video{display:block;width:100%;margin:16px 0 32px;border-radius:12px}a{color:#c0c9ef}
      .videos{display:grid;grid-template-columns:1fr 1fr;gap:20px}@media(max-width:800px){.videos{grid-template-columns:1fr}}</style>
      <main><h1>Liquid Orbit · local visual review</h1>
      <p>Synthetic artwork, actual Eonara BackgroundScene and unchanged MotionScene. Not native playback or a verified Spicetify match.</p>
      <p><a href="/playground-liquid-orbit.html">Interactive comparison lab</a> · <a href="report.json">Measured results</a></p>
      <h2>Orbit and Fluid in motion</h2><p>Use the video controls to pause or replay. These recordings use genuinely different renderer clocks.</p>
      <div class="videos"><section><h3>Normal speed</h3><video controls loop muted src="motion-normal.webm"></video></section>
      <section><h3>Quarter speed</h3><video controls loop muted src="motion-quarter.webm"></video></section></div>
      <h2>Existing blurred artwork / Liquid Orbit</h2><img src="before-after.png" alt="Existing background and new Liquid Orbit with the same synthetic artwork">
      <h2>Artwork families · Orbit / Fluid</h2>""" +
      "".join(f'<img loading="lazy" src="art-{i}.png" alt="{name}: Orbit and Fluid comparison">'
          for i,name in enumerate(["Warm red and orange","Blue and purple","Black and white","Green and gold","Brown and beige","Saturated colors"])) +
      '<h2>Odyssey over artwork</h2><img loading="lazy" src="style-ship.png" alt="Unchanged Odyssey over both motion treatments"></main></html>',
      encoding="utf-8")
    print(json.dumps(report,indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url",default="http://127.0.0.1:1478")
    parser.add_argument("--out",type=Path,default=ROOT/"artifacts/liquid-orbit")
    parser.add_argument("--changes",type=int,default=100)
    args=parser.parse_args()
    run(args.url.rstrip("/"),args.out.resolve(),args.changes)
