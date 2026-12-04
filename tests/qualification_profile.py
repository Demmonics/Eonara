"""Bounded native full-pipeline CPU/GPU/resource profile with owned QA process."""
import argparse,json,sys,tempfile,time,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_v03 import fixture_art
from native_extended_soak import tree_stats,gpu_stats,invoke,desktop_input_ok,hwnds_for
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--exe',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(ROOT.parent/'extended-qualification/tests'))
import qa_phase4_desktop_lifecycle as qa
import win32gui,win32con
report={'phases':[],'errors':[],'desktop_unlocked':desktop_input_ok()}
with tempfile.TemporaryDirectory(prefix='eonara-profile-') as tmp:
 config=Path(tmp)/'roaming/app.lyricmotion.desktop';config.mkdir(parents=True)
 (config/'settings-v1.json').write_text(json.dumps({'autoLookup':False,'liveCaptions':False}))
 port=qa.free_port(14671);proc=qa.launch_eonara(a.exe,Path(tmp),port)
 try:
  with sync_playwright() as pw:
   browser=qa.wait_cdp(pw,proc,port);ctx=browser.contexts[0]
   ctx.add_init_script((ROOT/'tests/qualification_metrics.js').read_text())
   page=None
   for _ in range(600):
    for pg in ctx.pages:
     pg.wait_for_timeout(100)
     if pg.url.startswith('http://tauri.localhost') and 'overlay=1' not in pg.url:page=pg;break
    if page:break
   assert page
   page.goto('http://tauri.localhost/?fixture=demo',wait_until='domcontentloaded',timeout=60000)
   page.wait_for_function('!!window.__lyricFixture')
   page.evaluate('window.__lyricFixture.setContinuous(true)')
   page.on('pageerror',lambda e:report['errors'].append(str(e)))
   provenance,_=invoke(page,'native_diagnostics');report['provenance']={k:provenance[k] for k in ['sourceCommit','sourceDirtyAtBuild','executableSha256']}
   page.evaluate('(a)=>window.__lyricFixture.setArtwork(a)',fixture_art(warm=True))
   cdp=ctx.new_cdp_session(page);cdp.send('Profiler.enable')
   modes=['atmospheric','liquid-glass','artwork','mesh','zen','minimal','manual','liquid-orbit']
   for i,mode in enumerate(modes):
    page.evaluate('(mode)=>window.__lyricFixture.renderAt(1200,{styleId:"ship",mode,stageOnly:false,grain:23})',mode)
    page.locator('[data-action=pause]').evaluate('e=>e.click()')
    page.wait_for_timeout(1000)
    page.evaluate('window.__qualificationMetrics.reset()')
    cdp.send('Profiler.start')
    start=tree_stats(proc.pid);t=time.monotonic()
    page.wait_for_timeout(3000)
    stop=tree_stats(proc.pid);elapsed=time.monotonic()-t
    profile=cdp.send('Profiler.stop')['profile'];(a.out/f'{mode}.cpuprofile').write_text(json.dumps(profile))
    _,rtt=invoke(page,'media_snapshot')
    row={'mode':mode,'elapsed_s':elapsed,'process_tree':stop,'cpu_1core_pct':100*max(0,stop['cpu_s']-start['cpu_s'])/elapsed,'ipc_rtt_ms':rtt,'pipeline':page.evaluate('window.__qualificationMetrics.snapshot()'),'resources':page.evaluate('window.__lyricFixture.resources()'),'heap':cdp.send('Runtime.getHeapUsage')}
    assert row['pipeline']['cpuCallbacks']['count']>30,'Profile did not exercise continuous native rendering'
    row['process_tree'].pop('pids',None);report['phases'].append(row)
    (a.out/'profile.json').write_text(json.dumps(report,indent=2))
    print('Profiled '+mode,flush=True)
   # Gallery + Developer Mode + overlay are included as real native surfaces.
   page.evaluate('window.__lyricFixture.setDeveloperMode(true)');invoke(page,'overlay_show');page.wait_for_timeout(1500)
   report['developer_overlay_resources']=page.evaluate('window.__lyricFixture.resources()');invoke(page,'overlay_hide')
   hwnd=hwnds_for(proc.pid)[0]
   qa.win.post_message(hwnd,0x0010,0,0);page.wait_for_timeout(500)
   before=page.evaluate('window.__qualificationMetrics.snapshot()');tree_before=tree_stats(proc.pid);t=time.monotonic()
   page.wait_for_timeout(5000)
   after=page.evaluate('window.__qualificationMetrics.snapshot()');tree_after=tree_stats(proc.pid)
   report['hidden_idle']={'duration_s':time.monotonic()-t,'main_raf_callback_delta':after['callbacks']-before['callbacks'],'cpu_seconds_delta':tree_after['cpu_s']-tree_before['cpu_s'],'private_mib_delta':tree_after['private_mib']-tree_before['private_mib']}
   report['physical_tray']='BLOCKED_DESKTOP_LOCKED'
   if report['desktop_unlocked']:
    r=subprocess.run([sys.executable,str(ROOT/'spikes/qa/tray_control.py'),'--action','Open Eonara','--pids',str(proc.pid)],capture_output=True,text=True,timeout=25)
    page.wait_for_timeout(500);visible,_=invoke(page,'native_window_visible')
    report['physical_tray']='PASS' if r.returncode==0 and visible and win32gui.IsWindowVisible(hwnd) else 'FAIL'
   pm=tree_stats(proc.pid);report['gpu_memory']=gpu_stats(pm['pids'])
   (a.out/'profile.json').write_text(json.dumps(report,indent=2))
 finally:qa.kill_proc(proc)
print('Native profile completed; tray='+report['physical_tray'])
