"""Isolated packaged WebView2 regression/soak. Never attaches to user processes.

Controlled original SMTC publisher is not a third-party player/audio timing oracle.
All evidence stays local under artifacts; no production telemetry or restarts.
"""
import argparse
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time

import psutil
import win32con
import win32gui
import win32process
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "spikes/qa"))
from native_ui import settings

INIT = """(()=>{
const stats=window.__stability={contexts:0,lost:0,restored:0,errors:[],frames:0,totalMs:0,maxMs:0};
const get=HTMLCanvasElement.prototype.getContext,seen=new WeakSet();
HTMLCanvasElement.prototype.getContext=function(k,...a){
 const c=get.call(this,k,...a);
 if(c&&(k==='webgl2'||k==='webgl')&&!seen.has(c)){
   seen.add(c);stats.contexts++;this.addEventListener('webglcontextlost',()=>stats.lost++);
   this.addEventListener('webglcontextrestored',()=>stats.restored++);
 }return c;
};
addEventListener('error',e=>stats.errors.push(String(e.message)));
addEventListener('unhandledrejection',e=>stats.errors.push(String(e.reason)));
})()"""


def invoke(page, name, args=None, timeout=8000):
    result = page.evaluate("""async([name,args,timeout])=>Promise.race([
      window.__TAURI_INTERNALS__.invoke(name,args).then(value=>({ok:true,value})).catch(e=>({error:String(e)})),
      new Promise(r=>setTimeout(()=>r({timeout:true}),timeout))
    ])""", [name, args or {}, timeout])
    assert result.get("ok"), (name, result)
    return result["value"]


def memory(process):
    records = []
    for child in [psutil.Process(process.pid), *psutil.Process(process.pid).children(recursive=True)]:
        try:
            m = child.memory_info()
            records.append(dict(pid=child.pid, name=child.name(), rss=m.rss, private=m.private,
                                cpuSeconds=sum(child.cpu_times()[:2]), threads=child.num_threads()))
        except psutil.NoSuchProcess:
            pass
    return dict(rss=sum(r["rss"] for r in records), private=sum(r["private"] for r in records),
                cpuSeconds=sum(r["cpuSeconds"] for r in records), processes=records)


def gpu_memory(pids):
    # Read only GPU counter rows for this isolated process tree.
    script = "$ids=@(" + ",".join(map(str, pids)) + """);
      @( (Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage','\\GPU Process Memory(*)\\Shared Usage' -ErrorAction Stop).CounterSamples |
      ForEach-Object { if($_.InstanceName -match '^pid_(\\d+)_') {
        $processId=[int]$Matches[1]; if($ids -contains $processId) {
          @{pid=$processId;counter=($_.Path.Split('\\')[-1]);bytes=$_.CookedValue}
        }
      }}) | ConvertTo-Json -Compress
    """
    result = subprocess.run(["pwsh", "-NoProfile", "-Command", script], capture_output=True, text=True, timeout=20)
    if result.returncode:
        return dict(unavailable=result.stderr[-500:])
    return json.loads(result.stdout or "[]")


def windows(pid):
    found = []
    win32gui.EnumWindows(lambda h, _: found.append(h) if
                        win32process.GetWindowThreadProcessId(h)[1] == pid and
                        win32gui.GetWindowText(h) == "Eonara" else None, None)
    return found


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("exe", type=Path)
    ap.add_argument("--commit", required=True)
    ap.add_argument("--minutes", type=float, default=0)
    ap.add_argument("--out", type=Path, default=Path("artifacts/cinematic-stability/native"))
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 14629))
    profile = Path(tempfile.mkdtemp(prefix="eonara-stability-", dir=Path(
        os.environ["LOCALAPPDATA"]) / "Temp/eonara-qa"))
    for name in ["roaming", "local", "webview"]:
        (profile / name).mkdir()
    env = {**os.environ, "APPDATA": str(profile / "roaming"),
           "LOCALAPPDATA": str(profile / "local"), "WEBVIEW2_USER_DATA_FOLDER": str(profile / "webview"),
           "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS":
               "--remote-debugging-address=127.0.0.1 --remote-debugging-port=14629 --disable-background-networking"}
    log = (args.out / "native-output.log").open("w", encoding="utf8")
    process = subprocess.Popen([str(args.exe.resolve())], env=env, stdout=log, stderr=log)
    publisher = None
    report = dict(scope="Packaged WebView2; controlled SMTC fixture, not third-party player verification",
                  profile=str(profile), pid=process.pid, samples=[], fullscreen=[], errors=[], cleanShutdown=False)
    commands = args.out / "commands.txt"
    commands.touch()

    def command(text):
        with commands.open("a", encoding="ascii") as f:
            f.write(text + "\n")

    try:
        with sync_playwright() as pw:
            browser = None
            for _ in range(60):
                assert process.poll() is None, "Native host exited before readiness"
                try:
                    browser = pw.chromium.connect_over_cdp("http://127.0.0.1:14629", timeout=1000)
                    break
                except Exception:
                    time.sleep(.25)
            assert browser, "Native WebView2 endpoint unavailable"
            context = browser.contexts[0]
            context.add_init_script(INIT)
            pages = [p for p in context.pages if "overlay=1" not in p.url]
            assert len(pages) == 1
            page = pages[0]
            page.wait_for_function("!!window.__TAURI_INTERNALS__")
            identity = invoke(page, "native_diagnostics")
            assert identity["processId"] == process.pid
            assert identity["sourceCommit"].startswith(args.commit) and identity["sourceDirtyAtBuild"] == "false", identity
            report["identity"] = identity
            page.on("pageerror", lambda e: report["errors"].append(str(e)))
            page.on("crash", lambda _: report["errors"].append("WebView2 page crashed"))
            # Confirm the formerly deterministic native UI hang is gone.
            for i in range(12):
                start = time.monotonic()
                assert invoke(page, "main_fullscreen", {"enabled": True, "monitor": None}) is True
                assert invoke(page, "native_window_visible") is True
                assert invoke(page, "main_fullscreen", {"enabled": False, "monitor": None}) is False
                report["fullscreen"].append(dict(cycle=i, elapsedMs=(time.monotonic()-start)*1000))
            print("PASS 12 native fullscreen enter/IPC/restore cycles", flush=True)
            origin = page.url.split("?", 1)[0].rstrip("/")
            page.goto(origin + "/?fixture=demo&style=message-thread")
            page.wait_for_function("!!window.__lyricFixture")
            page.evaluate("window.__lyricFixture.waitFonts()")
            ids = page.evaluate("window.__lyricFixture.styles()")
            assert len(ids) == 19
            for style in ids:
                result = page.evaluate("(s)=>window.__lyricFixture.renderAt(8200,{styleId:s})", style)
                assert result["inspection"]["styleId"] == style
            page.evaluate("window.__lyricFixture.renderAt(850,{styleId:'message-thread'})")
            page.evaluate("window.__lyricFixture.setDeveloperMode(true)")
            assert page.locator('[data-param^="echoes."]').count() == 35
            page.locator('[data-dev="restore"]').click()
            for key, expected in [("conversationPattern", "rapid-alternating"), ("motionProfile", "Expressive"), ("mapAttachments", "contextual")]:
                assert page.locator(f'[data-param="echoes.{key}"]').input_value() == expected
            factory = json.loads(page.locator('[data-dev="json"]').input_value())["values"]
            report["echoesFactory"] = {k[7:]: v for k, v in factory.items() if k.startswith("echoes.")}
            assert len(report["echoesFactory"]) == 35 and report["echoesFactory"]["arrivalOutlineEnabled"] is True
            page.evaluate("window.__lyricFixture.setDeveloperMode(false)")
            from illustration_review import line
            words = [line("One two three", 0, 1200), line("Four five six", 1600, 2800),
                     line("Seven eight nine", 3200, 4400), line("Ten eleven twelve", 4800, 6000)]
            stages = []
            for t in [820, 850, 920, 1010]:
                inspection = page.evaluate("""([t,lines])=>window.__lyricFixture.renderAt(t,
                  {styleId:'message-thread',customLines:lines,echoes:{},reducedMotion:false}).inspection""", [t, words])
                word = next(g for g in inspection["glyphs"] if g["text"] == "three")
                settled = next(g for g in inspection["glyphs"] if g["text"] == "One")
                stages.append(dict(time=t, height=word["pxHeight"], softness=word["softness"],
                                   rise=(word["cy"]-settled["cy"])*inspection["height"], opacity=word["opacity"]))
            assert all(a["height"] < b["height"] and a["rise"] > b["rise"] and
                       a["softness"] > b["softness"] for a, b in zip(stages, stages[1:]))
            assert stages[-1]["softness"] == 0 and abs(stages[-1]["rise"]) < .0001
            ring_counts = []
            for enabled in [True, False]:
                s = page.evaluate("""(enabled)=>window.__lyricFixture.renderAt(850,
                  {echoes:{arrivalOutlineEnabled:enabled}}).inspection""", enabled)
                ring_counts.append(len(s["cards"]))
            assert ring_counts[0] > ring_counts[1]
            report["echoesWordStages"] = stages
            report["arrivalOutlineCards"] = ring_counts
            page.evaluate("window.__lyricFixture.renderAt(850,{echoes:{}})")
            print("PASS packaged Echoes expressive word growth/rise/softness/sharpening and arrival outlines with inspector OFF", flush=True)
            # Original fixture imported through the existing UI, never network lyrics.
            settings(page, {"autoLookup": False, "estimated": False, "hidePaused": False, "developerMode": False})
            publisher_log = (args.out / "publisher.log").open("w", encoding="utf8")
            publisher = subprocess.Popen(["powershell.exe", "-NoProfile", "-NonInteractive", "-File",
                str(ROOT / "spikes/qa/smtc_publisher.ps1"), "-Title", "Eonara Stability Original",
                "-HoldSeconds", str(max(180, int(args.minutes*60+180))), "-CommandsFile", str(commands.resolve())],
                stdout=publisher_log, stderr=publisher_log)
            deadline = time.monotonic() + 20
            while True:
                snap = invoke(page, "media_snapshot")
                session = next((s for s in snap["sessions"] if s["title"] == "Eonara Stability Original"), None)
                if session and session["timelineValid"]:
                    break
                assert time.monotonic() < deadline, snap
                page.wait_for_timeout(200)
            settings(page, {"sourceId": session["id"]})
            invoke(page, "media_select", {"id": session["id"]})
            lrc = args.out / "original.lrc"
            phrases = ["Sun and moon above the ocean road", "Stars and flowers by the mountain home",
                       "Fire and rain trace a line through clouds", "Birds and trees beside the river"]
            lrc.write_text("\n".join(f"[00:{sec:02}.00]" + " ".join(
                f"<00:{sec+j*.4:05.2f}>{word}" for j, word in enumerate(phrases[(sec//4)%4].split()))
                for sec in range(0, 56, 4)), encoding="utf8")
            # Import helper uses the real file input and current selected native session.
            sys.path.insert(0, str(ROOT / "tests"))
            from native_controlled_media import import_original
            page.locator('[data-action="live"]').evaluate("e=>e.click()")
            import_original(page, lrc.resolve())
            page.evaluate("""()=>{
              window.__stability.run=true;
              function tick(){
                if(!window.__stability.run)return;
                const t=performance.now();window.__lyricFixture.renderSource();
                const ms=performance.now()-t,s=window.__stability;
                s.frames++;s.totalMs+=ms;s.maxMs=Math.max(s.maxMs,ms);
                requestAnimationFrame(tick);
              }requestAnimationFrame(tick);
            }""")
            start = time.monotonic()
            last_cpu, last_at = 0, start
            n = 0
            while True:
                assert process.poll() is None, "Native host exited during soak"
                elapsed = time.monotonic() - start
                style = ids[n % len(ids)]
                # Select through normal settings and existing UI; current preview follows tile selection.
                settings(page, {"activeStyle": style, "mode": ["atmospheric", "liquid-glass", "blurred-art", "mesh", "zen", "minimal", "manual"][n % 7]})
                page.locator(f'[data-style="{style}"]').first.evaluate("e=>e.click()")
                page.locator('[data-action="select"]').evaluate("e=>e.click()")
                page.evaluate("(enabled)=>window.__lyricFixture.setDeveloperMode(enabled)", n % 4 == 1)
                if n % 4 == 0:
                    invoke(page, "overlay_show")
                elif n % 4 == 2:
                    invoke(page, "overlay_hide")
                if n % 6 == 2:
                    command("pause")
                elif n % 6 == 3:
                    command("seek 12")
                    command("play")
                if n % 8 == 4:
                    command("title Eonara Stability Alternate")
                elif n % 8 == 5:
                    command("title Eonara Stability Original")
                    command("seek 0")
                    command("play")
                if n % 10 == 6:
                    for hwnd in windows(process.pid):
                        win32gui.ShowWindow(hwnd, win32con.SW_MINIMIZE)
                elif n % 10 == 7:
                    for hwnd in windows(process.pid):
                        win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
                data = memory(process)
                data["elapsedSeconds"] = elapsed
                data["style"] = style
                data["cpuPercentOneCore"] = 0 if n == 0 else 100*(data["cpuSeconds"]-last_cpu)/max(.001, time.monotonic()-last_at)
                last_cpu, last_at = data["cpuSeconds"], time.monotonic()
                data["resources"] = page.evaluate("window.__lyricFixture.resources()")
                data["gpuMemory"] = gpu_memory([r["pid"] for r in data["processes"]])
                data["rendering"] = page.evaluate("window.__stability")
                data["native"] = invoke(page, "media_snapshot")
                report["samples"].append(data)
                (args.out / "progress.json").write_text(json.dumps(report, indent=2), encoding="utf8")
                print(f"SOAK {elapsed:.1f}s {style} private={data['private']/2**20:.1f}MiB contexts={data['rendering']['contexts']}", flush=True)
                assert not data["rendering"]["errors"], data["rendering"]["errors"]
                assert not report["errors"], report["errors"]
                assert data["rendering"]["lost"] == 0, "WebGL context loss during soak"
                if elapsed >= args.minutes*60:
                    break
                page.wait_for_timeout(min(15000, max(1, (args.minutes*60-elapsed)*1000)))
                n += 1
            report["elapsedSeconds"] = time.monotonic()-start
            page.evaluate("window.__stability.run=false")
            invoke(page, "overlay_hide")
            # WM_QUIT terminates the owned event loop normally (not TerminateProcess).
            for hwnd in windows(process.pid):
                tid = win32process.GetWindowThreadProcessId(hwnd)[0]
                import win32api
                win32api.PostThreadMessage(tid, win32con.WM_QUIT, 0, 0)
                break
            process.wait(timeout=20)
            report["cleanShutdown"] = process.returncode == 0
            assert report["cleanShutdown"], process.returncode
            print("PASS native stability regression/soak and normal event-loop shutdown", flush=True)
    finally:
        if publisher and publisher.poll() is None:
            command("exit")
            publisher.wait(timeout=10)
        if process.poll() is None:
            report["forcedCleanup"] = True
            process.terminate()
            process.wait(timeout=10)
        log.close()
        (args.out / "checks.json").write_text(json.dumps(report, indent=2), encoding="utf8")


if __name__ == "__main__":
    main()
