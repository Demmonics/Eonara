"""Phase 4 Extended Native Soak (~90-105 minutes configurable).

Runs packaged Eonara.exe under an isolated profile with controlled local SMTC
fixture (never Spotify / user data) or native local LRC rehearsal fallback when
Windows GSMTC is blocked by lockscreen (LogonUI), cycling all 19 animations and
all 8 backgrounds (including Liquid Orbit), play/pause/seek, overlay show/hide,
periodic fullscreen toggles (pre-WM_CLOSE due to BUG-009), Developer Mode
toggle, and tray hide idle + restore.

Captures every sample cleanly to rolling JSONL (`soak_samples.jsonl`) and computes
Warmup (0..10m) vs Steady-State (10m..end) memory/GPU/handle/IPC leak slopes.
Respects strict system Free RAM guard (pauses below 3.0 GiB).
"""
import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import psutil
import win32api
import win32con
import win32gui
import win32process
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "spikes/qa"))
sys.path.insert(0, str(ROOT / "tests"))
import win32 as win
from native_ui import settings as apply_settings
from browser_v03 import fixture_art

MODES = [
    "liquid-orbit",
    "liquid-glass",
    "artwork",
    "atmospheric",
    "mesh",
    "zen",
    "minimal",
    "manual",
]

INIT = """(() => {
  const s = window.__soak = {
    contexts: 0, lost: 0, restored: 0,
    errors: [], frames: 0, totalMs: 0, maxMs: 0, run: false,
  };
  const origGet = HTMLCanvasElement.prototype.getContext;
  const seen = new WeakSet();
  HTMLCanvasElement.prototype.getContext = function(k, ...a) {
    const c = origGet.call(this, k, ...a);
    if (c && /^webgl/.test(k) && !seen.has(c)) {
      seen.add(c);
      s.contexts++;
      this.addEventListener('webglcontextlost', () => s.lost++);
      this.addEventListener('webglcontextrestored', () => s.restored++);
    }
    return c;
  };
  addEventListener('error', e => s.errors.push('err:' + e.message));
  addEventListener('unhandledrejection', e => s.errors.push('rej:' + String(e.reason)));
})();"""
INIT += (ROOT / 'tests/qualification_metrics.js').read_text(encoding='utf-8')


def free_port(start: int = 14631) -> int:
    for port in range(start, start + 50):
        s = socket.socket()
        try:
            s.bind(("127.0.0.1", port))
            return port
        except OSError:
            pass
        finally:
            s.close()
    raise RuntimeError("No free ephemeral port")


def desktop_input_ok() -> bool:
    try:
        win.cursor()
        return True
    except Exception:
        return False


def invoke(page, name: str, args: dict | None = None, timeout_ms: int = 8000):
    t0 = time.monotonic()
    res = page.evaluate("""async ([name, args, timeout]) => Promise.race([
      window.__TAURI_INTERNALS__.invoke(name, args).then(value => ({ok: true, value})).catch(e => ({ok: false, error: String(e)})),
      new Promise(r => setTimeout(() => r({ok: false, timeout: true}), timeout))
    ])""", [name, args or {}, timeout_ms])
    rtt_ms = (time.monotonic() - t0) * 1000.0
    assert res.get("ok"), (name, res)
    return res["value"], rtt_ms


def import_lrc_for_soak(page, path: Path):
    if not page.locator("[data-action=import-lyrics]").is_visible():
        page.locator('[data-player="Other players"]').evaluate("el => el.click()")
    with page.expect_file_chooser() as chooser:
        page.locator("[data-action=import-lyrics]").click()
    chooser.value.set_files(path)
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        txt = page.evaluate("() => document.querySelector('.notice')?.textContent || ''")
        if "attached" in txt.lower() or "rehearsal" in txt.lower():
            break
        time.sleep(0.1)
    else:
        raise AssertionError("Native UI did not acknowledge local soak LRC import")
    page.keyboard.press("Escape")


def tree_stats(pid: int) -> dict:
    rows = []
    root = psutil.Process(pid)
    for child in [root, *root.children(recursive=True)]:
        try:
            m = child.memory_full_info()
            rows.append({
                "pid": child.pid,
                "name": child.name(),
                "rss": m.rss,
                "private": m.private,
                "private_working_set": m.uss,
                "commit": m.pagefile,
                "cpu_s": sum(child.cpu_times()[:2]),
                "threads": child.num_threads(),
                "handles": child.num_handles(),
            })
        except psutil.NoSuchProcess:
            pass
    return {
        "rss_mib": round(sum(r["rss"] for r in rows) / 2**20, 2),
        "private_mib": round(sum(r["private"] for r in rows) / 2**20, 2),
        # Private commit and pagefile are overlapping Windows counters; never add them.
        "commit_mib": round(sum(r["commit"] for r in rows) / 2**20, 2),
        "private_working_set_mib": round(sum(r["private_working_set"] for r in rows) / 2**20, 2),
        "cpu_s": round(sum(r["cpu_s"] for r in rows), 3),
        "threads": sum(r["threads"] for r in rows),
        "handles": sum(r["handles"] for r in rows),
        "pids": [r["pid"] for r in rows],
        "proc_count": len(rows),
    }


def gpu_stats(pids: list[int]) -> dict:
    if not pids:
        return {"dedicated_mib": None, "shared_mib": None}
    ps_ids = ",".join(str(p) for p in pids)
    script = (
        f"$ids=@({ps_ids}); "
        "$ded=0; $shr=0; $matched=0; "
        "try { (Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage','\\GPU Process Memory(*)\\Shared Usage' -ErrorAction Stop).CounterSamples | "
        "ForEach-Object { if($_.InstanceName -match '^pid_(\\d+)_') { "
        "$p=[int]$Matches[1]; if($ids -contains $p) { $matched++; "
        "if($_.Path -like '*Dedicated Usage'){ $ded += $_.CookedValue } else { $shr += $_.CookedValue } } } }; "
        "if($matched -eq 0){throw 'No owned GPU counters'}; @{dedicated_mib=[math]::Round($ded/1MB,2); shared_mib=[math]::Round($shr/1MB,2)} | ConvertTo-Json -Compress "
        "} catch { '{\"error\":true}' }"
    )
    try:
        r = subprocess.run(["powershell.exe", "-NoProfile", "-Command", script], capture_output=True, text=True, timeout=15)
        if r.returncode == 0 and r.stdout.strip():
            d = json.loads(r.stdout.strip())
            if not d.get("error"):
                return d
    except Exception:
        pass
    return {"dedicated_mib": None, "shared_mib": None}


def hwnds_for(pid: int):
    found = []
    win32gui.EnumWindows(lambda h, _: found.append(h) if
                         win32process.GetWindowThreadProcessId(h)[1] == pid and
                         win32gui.GetWindowText(h) == "Eonara" else None, None)
    return found


def linear_slope(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 3:
        return None
    n = len(xs)
    mx = sum(xs) / n
    my = sum(ys) / n
    denom = sum((x - mx) ** 2 for x in xs)
    if denom <= 1e-12:
        return 0.0
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / denom


def compute_slopes(samples: list[dict], start_min: float, end_min: float | None = None) -> dict:
    sub = [
        s for s in samples
        if (s["elapsed_s"] / 60.0) >= start_min and (end_min is None or (s["elapsed_s"] / 60.0) <= end_min)
    ]
    if len(sub) < 3:
        return {"count": len(sub)}
    hrs = [s["elapsed_s"] / 3600.0 for s in sub]
    def slope_of(fn):
        pts = [(h, fn(s)) for h, s in zip(hrs, sub) if fn(s) is not None]
        if len(pts) < 3:
            return None
        sl = linear_slope([p[0] for p in pts], [p[1] for p in pts])
        return round(sl, 3) if sl is not None else None

    r0 = sub[0]["resources"]
    r1 = sub[-1]["resources"]
    return {
        "count": len(sub),
        "private_mib_per_hr": slope_of(lambda s: s["proc"]["private_mib"]),
        "rss_mib_per_hr": slope_of(lambda s: s["proc"]["rss_mib"]),
        "js_heap_used_mib_per_hr": slope_of(lambda s: s["js_heap_used_mib"]),
        "gpu_dedicated_mib_per_hr": slope_of(lambda s: s["gpu"]["dedicated_mib"]),
        "gpu_shared_mib_per_hr": slope_of(lambda s: s["gpu"]["shared_mib"]),
        "atlas_runs_per_hr": slope_of(lambda s: (s["resources"].get("main") or {}).get("textAtlas",{}).get("runs")),
        "atlas_pixels_per_hr": slope_of(lambda s: (s["resources"].get("main") or {}).get("textAtlas",{}).get("pixels")),
        "threads_per_hr": slope_of(lambda s: s["proc"]["threads"]),
        "handles_per_hr": slope_of(lambda s: float(s["proc"]["handles"])),
        "main_textures_per_hr": slope_of(lambda s: float((s["resources"].get("renderer") or {}).get("memory", {}).get("textures", 0))),
        "gallery_textures_per_hr": slope_of(lambda s: float((s["resources"].get("galleryRenderer") or {}).get("memory", {}).get("textures", 0))),
        "main_textures_delta": (r1.get("renderer") or {}).get("memory", {}).get("textures", 0) - (r0.get("renderer") or {}).get("memory", {}).get("textures", 0),
        "gallery_textures_delta": (r1.get("galleryRenderer") or {}).get("memory", {}).get("textures", 0) - (r0.get("galleryRenderer") or {}).get("memory", {}).get("textures", 0),
        "geometries_delta": (r1.get("renderer") or {}).get("memory", {}).get("geometries", 0) - (r0.get("renderer") or {}).get("memory", {}).get("geometries", 0),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--exe", type=Path, required=True)
    ap.add_argument("--commit", required=True)
    ap.add_argument("--sha256", help="Expected final portable SHA256; refuse a different executable")
    ap.add_argument("--minutes", type=float, default=120.0)
    ap.add_argument("--interval-s", type=float, default=30.0)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()

    args.out.mkdir(parents=True, exist_ok=True)
    samples_jsonl = args.out / "soak_samples.jsonl"
    if samples_jsonl.exists():
        raise SystemExit('Refusing to overwrite an existing soak; choose a new --out directory.')
    summary_json = args.out / "phase4_soak_report.json"

    input_unlocked = desktop_input_ok()
    port = free_port(14631)
    profile = Path(tempfile.mkdtemp(prefix="eonara-qa-soak-"))
    for d in ("roaming", "local", "webview"):
        (profile / d).mkdir()

    env = {
        **os.environ,
        "APPDATA": str(profile / "roaming"),
        "LOCALAPPDATA": str(profile / "local"),
        "WEBVIEW2_USER_DATA_FOLDER": str(profile / "webview"),
        "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS": f"--remote-debugging-address=127.0.0.1 --remote-debugging-port={port} --disable-background-networking",
    }

    commands_file = args.out / "soak_smtc_commands.txt"
    commands_file.write_text("", encoding="ascii")

    def send_cmd(txt: str):
        with commands_file.open("a", encoding="ascii") as f:
            f.write(txt + "\n")

    native_log = (args.out / "soak-native.log").open("w", encoding="utf8")
    pub_log = (args.out / "soak-publisher.log").open("w", encoding="utf8")
    config_dir=profile / 'roaming/app.lyricmotion.desktop'
    config_dir.mkdir(parents=True,exist_ok=True)
    (config_dir/'settings-v1.json').write_text(json.dumps({'autoLookup':False,'liveCaptions':False}))
    proc = subprocess.Popen([str(args.exe.resolve())], env=env, stdout=native_log, stderr=native_log)
    publisher = None
    samples: list[dict] = []
    errors: list[str] = []
    rtts: list[float] = []
    low_ram_pauses = 0
    tray_idle_checked = False
    tray_restore_ok = False
    fullscreen_cycles = 0
    fullscreen_skipped_after_tray_bug009 = False
    clean_shutdown = False
    provenance = {}
    smtc_mode = "SMTC_ACTIVE"

    try:
        with sync_playwright() as pw:
            browser = None
            for _ in range(80):
                assert proc.poll() is None, "Native host exited early"
                try:
                    browser = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{port}", timeout=1000)
                    break
                except Exception:
                    time.sleep(0.25)
            assert browser, "WebView2 CDP unavailable"
            ctx = browser.contexts[0]
            ctx.add_init_script(INIT)
            page = None
            for _ in range(600):
                for pending_page in ctx.pages:
                    pending_page.wait_for_timeout(100)
                cands = [
                    p for p in ctx.pages
                    if p.url.startswith(("http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"))
                    and "overlay=1" not in p.url
                ]
                if cands:
                    page = cands[0]
                    break
                time.sleep(0.15)
            assert page, f"Main WebView page not ready: {[p.url for p in ctx.pages]}"
            page.wait_for_function("!!window.__TAURI_INTERNALS__", timeout=15000)
            diagnostics,_=invoke(page,'native_diagnostics')
            provenance={k:diagnostics[k] for k in ['sourceCommit','sourceDirtyAtBuild','executableSha256']}
            assert provenance['sourceCommit'].startswith(args.commit), 'Source provenance mismatch'
            assert provenance['sourceDirtyAtBuild']=='false', 'Soak requires a clean-source candidate'
            if args.sha256:assert provenance['executableSha256'].lower()==args.sha256.lower(),'Executable hash mismatch'
            cdp = ctx.new_cdp_session(page)
            cdp.send("Runtime.enable")

            identity, _ = invoke(page, "native_diagnostics")
            assert identity["sourceCommit"].startswith(args.commit[:7]) and identity["sourceDirtyAtBuild"] == "false", identity

            page.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
            page.on("crash", lambda _: errors.append("WebView2 page crashed"))

            origin = page.url.split("?", 1)[0].rstrip("/")
            page.goto(origin + "/?fixture=suite&style=ship", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function("!!window.__lyricFixture && !!window.__TAURI_INTERNALS__", timeout=15000)
            page.evaluate("window.__lyricFixture.waitFonts()")
            page.evaluate('window.__lyricFixture.setContinuous(true)')
            for overlay_page in ctx.pages:
                if 'overlay=1' in overlay_page.url:
                    overlay_page.reload(wait_until='domcontentloaded')
            styles = page.evaluate("window.__lyricFixture.styles()")
            assert len(styles) == 19, len(styles)

            apply_settings(page, {"autoLookup": False, "estimated": False, "hidePaused": False, "developerMode": False})

            # Attempt SMTC controlled fixture; fall back honestly to native local LRC rehearsal if GSMTC is blocked by lockscreen
            hold_s = min(14400, max(300, int(args.minutes * 60 + 240)))
            publisher = subprocess.Popen(
                ["powershell.exe", "-NoProfile", "-NonInteractive", "-File",
                 str(ROOT / "spikes/qa/smtc_publisher.ps1"),
                 "-Title", "Eonara Soak Track A",
                 "-HoldSeconds", str(hold_s),
                 "-CommandsFile", str(commands_file.resolve())],
                stdout=pub_log, stderr=pub_log,
            )
            dl = time.monotonic() + (18.0 if input_unlocked else 6.0)
            session = None
            while time.monotonic() < dl:
                snap, _ = invoke(page, "media_snapshot")
                session = next((s for s in snap["sessions"] if s["title"] == "Eonara Soak Track A"), None)
                if session and session["timelineValid"]:
                    break
                time.sleep(0.25)

            if session:
                apply_settings(page, {"sourceId": session["id"]})
                invoke(page, "media_select", {"id": session["id"]})
            else:
                smtc_mode = "BLOCKED_DESKTOP_LOCKED_REHEARSAL_FALLBACK" if not input_unlocked else "SMTC_TIMEOUT_REHEARSAL_FALLBACK"
                send_cmd("exit")
                try:
                    publisher.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    subprocess.run(["taskkill", "/PID", str(publisher.pid), "/T", "/F"], check=False, capture_output=True)
                publisher = None

            lrc = args.out / "soak_original.lrc"
            phrases = [
                "Sun and moon above the ocean road",
                "Stars and flowers by the mountain home",
                "Fire and rain trace a line through clouds",
                "Birds and trees beside the quiet river",
            ]
            lrc.write_text("\n".join(
                f"[00:{sec:02}.00]" + " ".join(f"<00:{sec + j * 0.4:05.2f}>{w}" for j, w in enumerate(phrases[(sec // 4) % 4].split()))
                for sec in range(0, 56, 4)
            ), encoding="utf8")
            page.locator('[data-action="live"]').evaluate("e => e.click()")
            import_lrc_for_soak(page, lrc.resolve())
            if not session:
                page.locator('[data-action="pause"]').evaluate("e => e.click()")

            # Observe the application's actual scheduler; never force renderSource
            # from an independent RAF, which would invalidate hidden-idle evidence.

            start = time.monotonic()
            last_cpu = 0.0
            last_t = start
            n = 0
            in_tray_idle = False

            while True:
                if (args.out / 'STOP').exists():break
                assert proc.poll() is None, f"Native host exited unexpectedly at n={n}"
                elapsed = time.monotonic() - start
                sys_avail_gb = psutil.virtual_memory().available / 1024**3

                if sys_avail_gb < 3.0:
                    low_ram_pauses += 1
                    invoke(page, "overlay_hide")
                    if session:
                        send_cmd("pause")
                    print(f"WARN LOW RAM ({sys_avail_gb:.2f} GiB) pausing stress at {elapsed/60:.1f}m", flush=True)
                    time.sleep(args.interval_s)
                    if psutil.virtual_memory().available / 1024**3 < 2.6:
                        errors.append(f"stopped_early_low_ram_{sys_avail_gb:.2f}GiB")
                        break
                    if session:
                        send_cmd("play")
                    continue

                style = styles[n % len(styles)]
                mode = MODES[n % len(MODES)]

                # Tray hide idle window test near 72%..86% (bounded inside soak) so post-WM_CLOSE BUG-009 does not hide earlier fullscreen cycles
                tray_start_s = args.minutes * 60 * (0.88 if args.minutes >= 20 else 0.72)
                tray_hold_s = 150.0 if args.minutes >= 20 else min(75.0, max(35.0, args.minutes * 60 * 0.14))
                if not tray_idle_checked and args.minutes >= 6 and elapsed >= tray_start_s:
                    hwnds = hwnds_for(proc.pid)
                    if hwnds:
                        win32gui.PostMessage(hwnds[0], win32con.WM_CLOSE, 0, 0)
                        in_tray_idle = True
                        tray_idle_checked = True
                elif in_tray_idle and elapsed >= (tray_start_s + tray_hold_s):
                    all_h = hwnds_for(proc.pid)
                    for h in all_h:
                        win32gui.ShowWindow(h, win32con.SW_SHOW)
                        win32gui.ShowWindow(h, win32con.SW_RESTORE)
                    invoke(page, "main_fullscreen", {"enabled": False, "monitor": None})
                    page.wait_for_timeout(300)
                    in_tray_idle = False
                    vis_back, _ = invoke(page, "native_window_visible")
                    tray_restore_ok = bool(vis_back)

                if not in_tray_idle:
                    apply_settings(page, {"activeStyle": style, "mode": mode})
                    page.locator(f'[data-style="{style}"]').first.evaluate("e => e.click()")
                    page.locator('[data-action="select"]').evaluate("e => e.click()")
                    page.evaluate("(e) => window.__lyricFixture.setDeveloperMode(e)", (n % 5 == 1))
                    # Explicit synthetic local artwork, separate from native media metadata.
                    page.evaluate('(art)=>window.__lyricFixture.setArtwork(art)', fixture_art(warm=n%2==0))

                    if n % 4 == 0:
                        _, rtt = invoke(page, "overlay_show")
                        rtts.append(rtt)
                        for op in ctx.pages:
                            if "overlay=1" in op.url and not getattr(op, "_qa_hooked", False):
                                op._qa_hooked = True
                                op.on("pageerror", lambda e: errors.append("overlay_pageerror:" + str(e)))
                                op.on("crash", lambda _: errors.append("Overlay WebView2 crashed"))
                    elif n % 4 == 2:
                        _, rtt = invoke(page, "overlay_hide")
                        rtts.append(rtt)

                    if n % 10 == 5:
                        if True:  # BUG-009 must remain exercised after tray restoration
                            _, r1 = invoke(page, "main_fullscreen", {"enabled": True, "monitor": None})
                            _, r2 = invoke(page, "main_fullscreen", {"enabled": False, "monitor": None})
                            rtts.extend([r1, r2])
                            fullscreen_cycles += 1
                        else:
                            fullscreen_skipped_after_tray_bug009 = True

                if session:
                    if n % 6 == 2:
                        send_cmd("pause")
                    elif n % 6 == 3:
                        send_cmd("seek 12")
                        send_cmd("play")
                    elif n % 8 == 4:
                        send_cmd("title Eonara Soak Track B")
                    elif n % 8 == 5:
                        send_cmd("title Eonara Soak Track A")
                        send_cmd("seek 0")
                        send_cmd("play")
                else:
                    if n % 6 == 2:
                        page.locator('[data-action="pause"]').evaluate("e => e.click()")
                    elif n % 6 == 3:
                        page.locator('[data-action="restart"]').evaluate("e => e.click()")
                        page.locator('[data-action="pause"]').evaluate("e => e.click()")

                pm = tree_stats(proc.pid)
                now = time.monotonic()
                cpu_pct = 0.0 if n == 0 else round(100.0 * max(0.0, pm["cpu_s"] - last_cpu) / max(0.001, now - last_t), 1)
                last_cpu, last_t = pm["cpu_s"], now

                gm = gpu_stats(pm["pids"])
                heaps=[]
                for heap_page in ctx.pages:
                    if heap_page.is_closed():continue
                    try:
                        heap_cdp=ctx.new_cdp_session(heap_page)
                        heaps.append(heap_cdp.send("Runtime.getHeapUsage"))
                        heap_cdp.detach()
                    except Exception:pass
                heap={"usedSize":sum(h["usedSize"] for h in heaps),"totalSize":sum(h["totalSize"] for h in heaps)}
                res_info = page.evaluate("window.__lyricFixture.resources()")
                render_info = page.evaluate("window.__soak")
                pipeline_pages={}
                for instrumented_page in ctx.pages:
                    if instrumented_page.is_closed():continue
                    try:pipeline_pages['overlay' if 'overlay=1' in instrumented_page.url else 'main']=instrumented_page.evaluate('() => window.__qualificationMetrics?.snapshot() ?? null')
                    except Exception:pass
                _, snap_rtt = invoke(page, "media_snapshot")
                rtts.append(snap_rtt)

                row = {
                    "n": n,
                    "elapsed_s": round(elapsed, 1),
                    "style": style,
                    "mode": mode,
                    "in_tray_idle": in_tray_idle,
                    "sys_free_ram_gib": round(psutil.virtual_memory().available / 1024**3, 2),
                    "proc": {k: v for k, v in pm.items() if k != "pids"},
                    "cpu_1core_pct": cpu_pct,
                    "gpu": gm,
                    "js_heap_page_count": len(heaps),
                    "js_heap_used_mib": round(heap["usedSize"] / 2**20, 2),
                    "js_heap_total_mib": round(heap["totalSize"] / 2**20, 2),
                    "resources": res_info,
                    "pipeline": page.evaluate("window.__qualificationMetrics.snapshot()"),
                    "pipeline_pages": pipeline_pages,
                    "soak_stats": render_info,
                    "ipc_rtt_ms": round(snap_rtt, 2),
                }
                samples.append(row)
                with samples_jsonl.open("a", encoding="utf-8") as sf:
                    sf.write(json.dumps(row) + "\n")

                if render_info.get("errors"):
                    errors.extend(render_info["errors"])
                    break
                if render_info.get("lost", 0) > 0:
                    errors.append(f"webgl_context_lost_at_{elapsed:.1f}s")
                    break

                if True:  # progress every sample (default 30 seconds)
                    print(
                        f"SOAK {elapsed/60:.1f}/{args.minutes:.0f}m n={n} {style}/{mode} "
                        f"priv={pm['private_mib']:.1f}MiB heap={row['js_heap_used_mib']:.1f}MiB "
                        f"gpuD={gm.get('dedicated_mib')} freeRAM={row['sys_free_ram_gib']:.2f}GiB",
                        flush=True,
                    )

                if elapsed >= args.minutes * 60 or (args.out / 'STOP').exists():
                    break
                sleep_s = min(args.interval_s, max(0.2, args.minutes * 60 - elapsed))
                page.wait_for_timeout(int(sleep_s * 1000))
                n += 1

            # Clean shutdown via WM_QUIT
            page.evaluate("window.__soak.run = false")
            invoke(page, "overlay_hide")
            for h in hwnds_for(proc.pid):
                tid = win32process.GetWindowThreadProcessId(h)[0]
                win32api.PostThreadMessage(tid, win32con.WM_QUIT, 0, 0)
                break
            try:
                proc.wait(timeout=20)
                clean_shutdown = (proc.returncode == 0)
            except subprocess.TimeoutExpired:
                clean_shutdown = False
    except (Exception, KeyboardInterrupt) as exc:
        errors.append('runner_exception:'+type(exc).__name__)
        print('SOAK INTERRUPTED: '+type(exc).__name__,flush=True)
    finally:
        if publisher and publisher.poll() is None:
            send_cmd("exit")
            try:
                publisher.wait(timeout=8)
            except subprocess.TimeoutExpired:
                subprocess.run(["taskkill", "/PID", str(publisher.pid), "/T", "/F"], check=False, capture_output=True)
        if proc.poll() is None:
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], check=False, capture_output=True)
        native_log.close()
        pub_log.close()
        shutil.rmtree(profile, ignore_errors=True)

    sorted_rtts = sorted(rtts)
    summary = {
        "commit": args.commit,
        "provenance": provenance,
        "desktop_input_unlocked": input_unlocked,
        "smtc_mode": smtc_mode,
        "target_minutes": args.minutes,
        "continuous_target_completed": bool(samples and samples[-1]["elapsed_s"] >= args.minutes*60 and not errors and clean_shutdown),
        "qualified_120_minutes": bool(samples and args.minutes>=120 and samples[-1]["elapsed_s"]>=7200 and not errors and clean_shutdown),
        "actual_minutes": round((samples[-1]["elapsed_s"] / 60.0), 2) if samples else 0.0,
        "sample_count": len(samples),
        "clean_shutdown": clean_shutdown,
        "fullscreen_cycles": fullscreen_cycles,
        "fullscreen_skipped_after_tray_bug009": fullscreen_skipped_after_tray_bug009,
        "tray_idle_checked": tray_idle_checked,
        "tray_restore_ok": tray_restore_ok,
        "low_ram_pauses": low_ram_pauses,
        "errors": errors,
        "warmup_0_10m": compute_slopes(samples, 0.0, 10.0),
        "steady_visible_10m_plus": compute_slopes([s for s in samples if not s["in_tray_idle"]], 10.0, None),
        "steady_10m_plus": compute_slopes(samples, 10.0, None),
        "warmup_phase": compute_slopes(samples, 0.0, min(10.0, args.minutes * 0.4)),
        "steady_phase": compute_slopes(samples, min(10.0, args.minutes * 0.4), None),
        "overall": compute_slopes(samples, 0.0, None),
        "ipc_rtt_ms": {
            "p50": round(sorted_rtts[len(sorted_rtts) // 2], 2) if sorted_rtts else None,
            "p95": round(sorted_rtts[int(len(sorted_rtts) * 0.95)], 2) if sorted_rtts else None,
            "max": round(max(sorted_rtts), 2) if sorted_rtts else None,
        },
        "first_sample": samples[0] if samples else None,
        "last_sample": samples[-1] if samples else None,
    }
    summary_json.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"SOAK COMPLETE clean={clean_shutdown} mode={smtc_mode} errors={len(errors)} -> {summary_json}", flush=True)
    if errors or not clean_shutdown:raise SystemExit(1)


if __name__ == "__main__":
    main()
