"""Delivered Eonara native release smoke; no publisher, settings save or long soak.

Uses a newly owned native host/profile and loopback CDP. Fullscreen operations
target only that host; no global keyboard/mouse input or user-process attachment.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from urllib.parse import urlsplit

import win32api
import win32con
import win32gui
import win32process
from playwright.sync_api import sync_playwright

from echoes_elastic_review import PATCH, render
from native_stability import INIT, invoke, windows


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def stop_owned(process):
    if process.poll() is not None:
        return process.returncode == 0
    for hwnd in windows(process.pid):
        thread = win32process.GetWindowThreadProcessId(hwnd)[0]
        win32api.PostThreadMessage(thread, win32con.WM_QUIT, 0, 0)
        break
    try:
        return process.wait(timeout=15) == 0
    except subprocess.TimeoutExpired:
        process.terminate()
        process.wait(timeout=10)
        return False


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("exe", type=Path)
    ap.add_argument("--commit", required=True)
    ap.add_argument("--dist", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--port", type=int, default=14629)
    ap.add_argument("--cycles", type=int, default=12)
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", args.port))
    exe = args.exe.resolve()
    profile = Path(tempfile.mkdtemp(prefix="eonara-release-", dir=Path(
        os.environ["LOCALAPPDATA"])/"Temp/eonara-qa"))
    for name in ("roaming","local","webview"):
        (profile/name).mkdir()
    env = {**os.environ, "APPDATA":str(profile/"roaming"), "LOCALAPPDATA":str(profile/"local"),
           "WEBVIEW2_USER_DATA_FOLDER":str(profile/"webview"),
           "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS":
               f"--remote-debugging-address=127.0.0.1 --remote-debugging-port={args.port} --disable-background-networking"}
    log = (args.out/"native.log").open("w",encoding="utf-8")
    process = subprocess.Popen([str(exe)],env=env,stdout=log,stderr=log)
    report = dict(profile=str(profile),pid=process.pid,fullscreen=[],errors=[],cleanShutdown=False,
                  scope="Delivered native WebView2 launch/assets/fullscreen/fixtures; not a media-player, physical-input, DPI or stability soak qualification")
    try:
        with sync_playwright() as pw:
            browser = None
            deadline = time.monotonic()+45
            while time.monotonic()<deadline:
                assert process.poll() is None,"Native host exited before readiness"
                try:
                    browser=pw.chromium.connect_over_cdp(f"http://127.0.0.1:{args.port}",timeout=1000)
                    break
                except Exception:
                    time.sleep(.25)
            assert browser,"Owned WebView2 endpoint unavailable"
            context=browser.contexts[0]
            page=next(p for p in context.pages if "overlay=1" not in p.url)
            page.wait_for_function("()=>!!window.__TAURI_INTERNALS__")
            identity=invoke(page,"native_diagnostics")
            assert identity["processId"]==process.pid
            assert identity["sourceCommit"]==args.commit and identity["sourceDirtyAtBuild"]=="false",identity
            assert identity["executableSha256"]==sha(exe)
            assert Path(identity["executablePath"]).resolve()==exe
            report["identity"]=identity
            page.on("pageerror",lambda e:report["errors"].append(str(e)))
            page.on("crash",lambda _:report["errors"].append("Owned native page crashed"))
            context.route("**/*",lambda r:r.continue_() if urlsplit(r.request.url).hostname in
                          ("tauri.localhost","ipc.localhost") or r.request.url.startswith(("data:","blob:")) else r.abort())
            invoke(page,"main_fullscreen",{"enabled":False,"monitor":None})
            hwnd=windows(process.pid)[0]
            for cycle in range(args.cycles):
                before=win32gui.GetWindowRect(hwnd)
                start=time.monotonic()
                assert invoke(page,"main_fullscreen",{"enabled":True,"monitor":None}) is True
                assert invoke(page,"native_window_visible") is True
                full=win32gui.GetWindowRect(hwnd)
                assert invoke(page,"main_fullscreen",{"enabled":False,"monitor":None}) is False
                assert invoke(page,"native_window_visible") is True
                restored=win32gui.GetWindowRect(hwnd)
                assert full!=before,"Fullscreen did not change native window bounds"
                assert max(abs(a-b) for a,b in zip(before,restored))<=32,(before,restored)
                report["fullscreen"].append(dict(cycle=cycle,elapsedMs=(time.monotonic()-start)*1000,
                    before=before,fullscreen=full,restored=restored))
            print(f"PASS {args.cycles} owned native fullscreen/IPC/restore cycles",flush=True)

            origin=page.url.split("?",1)[0].rstrip("/")
            assert "tauri.localhost" in origin,origin
            context.add_init_script(INIT)
            page.goto(origin+"/?fixture=demo&style=message-thread")
            page.wait_for_function("()=>!!window.__lyricFixture")
            page.evaluate("()=>window.__lyricFixture.waitFonts()")
            expected_files={}
            for path in (args.dist/"assets").iterdir():
                if path.suffix in (".js",".css",".woff2"):
                    expected_files["assets/"+path.name]=sha(path)
            report["embeddedFrontend"]=page.evaluate("""async expected=>{
              const result=[];
              for(const [path,hash] of Object.entries(expected)){
                const r=await fetch('/'+path),bytes=await r.arrayBuffer();
                const digest=await crypto.subtle.digest('SHA-256',bytes);
                const value=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
                if(!r.ok||hash!==value)throw Error('Embedded frontend mismatch: '+path);
                result.push({path,sha256:value,bytes:bytes.byteLength});
              }return result;
            }""",expected_files)
            report["embeddedArtwork"]=page.evaluate("""async()=>{
              const manifest=await(await fetch('/illustrations/manifest.json')).json();
              let verified=0;const collections={};
              for(let i=0;i<manifest.assets.length;i+=8){
                await Promise.all(manifest.assets.slice(i,i+8).map(async a=>{
                  const r=await fetch('/'+a.path),bytes=await r.arrayBuffer();
                  const hash=await crypto.subtle.digest('SHA-256',bytes);
                  const value=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
                  if(!r.ok||value!==a.sha256)throw Error('Embedded artwork mismatch: '+a.id);
                  verified++;collections[a.collection]=(collections[a.collection]||0)+1;
                }));
              }return{verified,collections};
            }""")
            assert report["embeddedArtwork"]["verified"]==4754
            report["officialNames"]=page.evaluate("""async()=>{
              const m=await(await fetch('/style-identity.json')).json();
              const names=[...document.querySelectorAll('.tile-label')].map(n=>n.textContent);
              if(JSON.stringify(names)!==JSON.stringify(m.styles.map(s=>s.name)))throw Error('Native style labels differ');
              return names;
            }""")
            assert len(report["officialNames"])==19

            render(page,0,PATCH)
            poses=[]
            for t in (1800,1865,1915,2030,2140,2600,2695,3100,3350,5115):
                sample=render(page,t)
                poses.append(sample)
                if t in (1865,1915,2600,5115):
                    page.locator(".stage").screenshot(path=args.out/f"echoes-{t}.png")
            by_time={s["timeMs"]:{c["cueId"]:c for c in s["echoesTelemetry"]} for s in poses}
            assert abs(by_time[1800]["c1"]["bubbleScale"]-.24)<1e-8
            assert by_time[1800]["c1"]["birthMs"]==by_time[1800]["c1"]["words"][0]["onsetMs"]
            assert any(by_time[1865]["c0"]["directionalBlur"])
            assert by_time[1915]["c1"]["bubbleScale"]>1.09
            assert by_time[2030]["c1"]["bubbleScale"]<1
            assert by_time[2140]["c1"]["bubbleScale"]==1
            assert by_time[2600]["c1"]["outlineOpacity"]>0
            assert by_time[3350]["c1"]["outlineOpacity"]==0
            (args.out/"echoes-poses.json").write_text(json.dumps(poses),encoding="utf-8")
            contexts=page.evaluate("window.__stability.contexts")
            page.evaluate("()=>window.__lyricFixture.setDeveloperMode(true)")
            assert page.locator('[data-param^="echoes."]').count()==49
            page.locator('[data-dev="restore"]').click()
            factory=json.loads(page.locator('[data-dev="json"]').input_value())["values"]
            report["echoesFactory"]={k[7:]:v for k,v in factory.items() if k.startswith("echoes.")}
            assert len(report["echoesFactory"])==49
            assert report["echoesFactory"]["conversationPattern"]=="rapid-alternating"
            assert report["echoesFactory"]["motionProfile"]=="Expressive"
            assert report["echoesFactory"]["mapAttachments"]=="contextual"
            assert report["echoesFactory"]["outlineDurationMs"]==750
            assert page.evaluate("window.__stability.contexts")==contexts
            page.evaluate("()=>window.__lyricFixture.setDeveloperMode(false)")

            render(page,8200,dict(fixtureId="demo",stageOnly=False,mode="manual",matchArt=False))
            assert page.evaluate("document.documentElement.classList.contains('curated-gallery')")
            assert not page.evaluate("document.documentElement.classList.contains('curated-demo')")
            page.get_by_role("button",name="Expand",exact=True).click()
            tiles=[]
            for tile in page.locator(".tile").all():
                tile.scroll_into_view_if_needed()
                # Native WebView2 may paint the last queued tile after180ms.
                # Wait for the production painter's actual completion marker,
                # not an arbitrary browser/desktop timing assumption.
                page.wait_for_function("""e=>{
                  const c=e.querySelector('canvas'),d=Math.min(devicePixelRatio,2);
                  return c.dataset.gallerySample==='8200'&&
                    c.width===Math.round(e.clientWidth*d)&&c.height===Math.round(e.clientHeight*d);
                }""",arg=tile.element_handle(),timeout=8000)
                state=tile.evaluate("""e=>{const c=e.querySelector('canvas'),s=getComputedStyle(c);
                  return{id:e.dataset.style,width:c.width,height:c.height,
                    expectedWidth:Math.round(e.clientWidth*Math.min(devicePixelRatio,2)),
                    expectedHeight:Math.round(e.clientHeight*Math.min(devicePixelRatio,2)),
                    blend:s.mixBlendMode,opacity:s.opacity}}""")
                assert state["width"]==state["expectedWidth"] and state["height"]==state["expectedHeight"],state
                assert state["blend"]=="normal" and state["opacity"]=="1"
                tiles.append(state)
            assert len(tiles)==19
            report["gallery"]=tiles
            page.evaluate("scrollTo(0,0)")
            page.screenshot(path=args.out/"native-gallery.png",full_page=True)
            report["renderer"]=page.evaluate("window.__stability")
            assert not report["renderer"]["errors"] and report["renderer"]["lost"]==0
            assert not report["errors"],report["errors"]
            report["cleanShutdown"]=stop_owned(process)
            assert report["cleanShutdown"],"Owned host did not exit normally"
            if browser.is_connected():browser.close()
        print("PASS delivered native provenance, all embedded assets/fonts, gallery, Echoes and49 controls",flush=True)
    finally:
        if process.poll() is None:
            report["cleanShutdown"]=stop_owned(process)
        report["exitCode"]=process.returncode
        log.close()
        (args.out/"checks.json").write_text(json.dumps(report,indent=2),encoding="utf-8")


if __name__=="__main__":
    main()
