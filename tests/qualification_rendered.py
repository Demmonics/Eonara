"""Rendered defect qualification; local browser or owned isolated native executable."""
import argparse,io,json,sys,time,subprocess,tempfile
from pathlib import Path
from PIL import Image,ImageChops,ImageStat
from playwright.sync_api import sync_playwright
from browser_v03 import IPC,fixture_art
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--url',default='http://127.0.0.1:1489');p.add_argument('--exe',type=Path);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
report={'native':bool(a.exe),'checks':{},'errors':[]}
def check(name,value):
 report['checks'][name]=value
 (a.out/'report.json').write_text(json.dumps(report,indent=2))
 assert value,name

def run(page):
 page.on('pageerror',lambda e:report['errors'].append(str(e)))
 page.wait_for_function('!!window.__lyricFixture',timeout=60000)
 page.evaluate("localStorage.setItem('eonara.developer.motion.v1',JSON.stringify({version:1,overrides:{codestyle:{'layout.x':42,obsolete:1}},presets:[{id:'recovered',styleId:'codestyle',name:'Recovered valid preset',values:{'layout.x':10,obsolete:1}}]}))")
 page.reload(wait_until='domcontentloaded');page.wait_for_function('!!window.__lyricFixture')
 page.evaluate('window.__lyricFixture.waitFonts()')
 page.evaluate('window.__lyricFixture.renderAt(1600,{styleId:"codestyle",mode:"liquid-orbit",grain:0,bgTimeMs:5000})')
 page.evaluate('window.__lyricFixture.setDeveloperMode(true)')
 page.wait_for_selector('.motion-inspector')
 check('BUG-006_rendered_recovery',page.locator('[data-dev=presets] option[value=recovered]').count()==1 and page.locator('[data-param=\"layout.x\"]').input_value()=='42')
 page.locator('[data-dev=name]').fill('Preserve me');page.locator('[data-dev=save]').click()
 count=page.locator('[data-dev=presets] option').count()
 selected=page.locator('[data-dev=presets]').input_value()
 page.locator('[data-dev=presets]').select_option('')
 for action in ['delete','rename','duplicate']:page.locator(f'[data-dev={action}]').click()
 check('BUG-003_unsaved_preserves_presets',page.locator('[data-dev=presets] option').count()==count)
 page.locator('[data-dev=presets]').select_option(selected);page.locator('[data-dev=name]').fill('Explicit rename');page.locator('[data-dev=rename]').click()
 check('BUG-003_explicit_rename',page.locator('[data-dev=presets] option:checked').inner_text()=='Explicit rename')
 page.locator('[data-dev=duplicate]').click();check('BUG-003_explicit_duplicate',page.locator('[data-dev=presets] option').count()==count+1)
 page.locator('[data-dev=delete]').click();check('BUG-003_explicit_delete',page.locator('[data-dev=presets] option').count()==count)
 page.screenshot(path=str(a.out/'presets.png'))
 page.evaluate('window.__lyricFixture.setDeveloperMode(false)')
 page.locator('[data-panel-trigger=aesthetics]').click()
 page.locator('.panel details').evaluate_all('ds=>ds.forEach(d=>d.open=true)')
 before=page.locator('.panel details').evaluate_all('ds=>ds.map(d=>d.open)')
 page.locator('[data-action=orbit-preset][data-value=Velvet]').click()
 check('BUG-002_all_sections_open',before==page.locator('.panel details').evaluate_all('ds=>ds.map(d=>d.open)'))
 page.screenshot(path=str(a.out/'accordions.png'))
 page.keyboard.press('Escape')
 # Real file chooser/error toast path, preserving four distinct failure classes.
 page.locator('[data-panel-trigger=diagnostics]').last.click()
 for name,data,expected in [('large.lrc',b'x'*256001,'256,000'),('bad.ttml',b'<tt><broken','Invalid TTML XML'),('empty.txt',b'','No lyrics'),('unknown.bin',b'x','Unsupported')]:
  with page.expect_file_chooser() as chooser:page.locator('[data-action=import-lyrics]').click()
  chooser.value.set_files({'name':name,'mimeType':'text/plain','buffer':data})
  page.wait_for_timeout(150)
  notice=page.locator('.notice').inner_text()
  report.setdefault('import_messages',{})[name]=notice
  check('BUG-004_'+name,expected.lower() in notice.lower())
 page.keyboard.press('Escape')
 page.evaluate('window.__lyricFixture.renderAt(1600,{styleId:"codestyle-visual",mode:"liquid-orbit",grain:0,bgTimeMs:5000,stageOnly:true})')
 # Prove actual artwork contribution, not fallback-only restoration.
 page.evaluate('window.__lyricFixture.setArtwork(null)');page.wait_for_timeout(200)
 page.evaluate('window.__lyricFixture.renderAt(1600,{bgTimeMs:5000})')
 canvas=page.locator('.stage canvas');fallback=Image.open(io.BytesIO(canvas.screenshot())).convert('RGB')
 art=fixture_art(warm=True)
 page.evaluate('(art)=>window.__lyricFixture.setArtwork(art)',art)
 for t in [6000,7000,8000,9000]:
  page.wait_for_timeout(250);page.evaluate('(t)=>window.__lyricFixture.renderAt(1600,{bgTimeMs:t})',t)
 before_png=canvas.screenshot();before=Image.open(io.BytesIO(before_png)).convert('RGB');(a.out/'warm-before.png').write_bytes(before_png)
 delta=sum(ImageStat.Stat(ImageChops.difference(before,fallback)).mean)/3
 report['artwork_vs_fallback_mae']=delta;check('BUG-001_warm_art_active',delta>2)
 page.evaluate('''() => { const c=document.querySelector('.stage canvas'); const g=c.getContext('webgl2'); window.__restoreEvent=false;c.addEventListener('webglcontextrestored',()=>window.__restoreEvent=true,{once:true});const e=g.getExtension('WEBGL_lose_context');e.loseContext();setTimeout(()=>e.restoreContext(),250); }''')
 for _ in range(150):
  page.wait_for_timeout(100)
  if page.evaluate('() => window.__restoreEvent'):break
 else:raise AssertionError('Native WebGL context did not restore')
 page.wait_for_timeout(500)
 page.evaluate('window.__lyricFixture.renderAt(1600,{bgTimeMs:9000})');page.wait_for_timeout(200);page.evaluate('window.__lyricFixture.renderAt(1600,{bgTimeMs:9000})')
 after_png=canvas.screenshot();(a.out/'warm-after.png').write_bytes(after_png)
 mae=sum(ImageStat.Stat(ImageChops.difference(before,Image.open(io.BytesIO(after_png)).convert('RGB'))).mean)/3
 report['context_restore_mae']=mae;check('BUG-001_native_warm_recovery' if a.exe else 'BUG-001_browser_warm_recovery',mae<.1)
 # Render normalized duplicate-time cues, then seek backwards to the same frame.
 normalized=page.evaluate("window.__lyricFixture.parseLyrics('[00:02.00]Second line\\n[00:01.00]First line\\n[00:01.00]Translation','lrc')")
 check('BUG-005_sorted_duplicate_cues',len(normalized['lines'])==3 and all(l['endMs']>l['startMs'] for l in normalized['lines']))
 page.evaluate('(lines)=>window.__lyricFixture.renderAt(1600,{customLines:lines,bgTimeMs:9000})',normalized['lines'])
 page.wait_for_timeout(150);page.evaluate('window.__lyricFixture.renderAt(1600,{bgTimeMs:9000})')
 seek_before=canvas.screenshot()
 page.evaluate('window.__lyricFixture.renderAt(7000,{bgTimeMs:9000})');page.evaluate('window.__lyricFixture.renderAt(1600,{bgTimeMs:9000})')
 seek_after=canvas.screenshot()
 # Ignore the import-toast strip outside the lyric composition.
 im1=Image.open(io.BytesIO(seek_before)).convert('RGB');im2=Image.open(io.BytesIO(seek_after)).convert('RGB')
 crop=(0,170,im1.width,im1.height)
 seek_mae=sum(ImageStat.Stat(ImageChops.difference(im1.crop(crop),im2.crop(crop))).mean)/3
 report['seek_mae']=seek_mae;check('BUG-005_rendered_deterministic_seek',seek_mae<.1)
 check('no_page_errors',not report['errors'])
 report['resources']=page.evaluate('window.__lyricFixture.resources()')
 (a.out/'report.json').write_text(json.dumps(report,indent=2))

with sync_playwright() as pw:
 if a.exe:
  sys.path.insert(0,str(ROOT.parent/'extended-qualification/tests'))
  import qa_phase4_desktop_lifecycle as qa
  with tempfile.TemporaryDirectory(prefix='eonara-rendered-') as tmp:
   config=Path(tmp)/'roaming/app.lyricmotion.desktop';config.mkdir(parents=True)
   (config/'settings-v1.json').write_text(json.dumps({'autoLookup':False,'liveCaptions':False}))
   proc=qa.launch_eonara(a.exe,Path(tmp),qa_port:=qa.free_port(14661))
   try:
    browser=qa.wait_cdp(pw,proc,qa_port);ctx=browser.contexts[0]
    deadline=time.monotonic()+60;page=None
    while time.monotonic()<deadline:
     for pg in ctx.pages:
      pg.wait_for_timeout(100)
      if pg.url.startswith('http://tauri.localhost') and 'overlay=1' not in pg.url:page=pg;break
     if page:break
    assert page
    page.goto('http://tauri.localhost/?fixture=demo',wait_until='domcontentloaded',timeout=90000);run(page)
   finally:qa.kill_proc(proc)
 else:
  browser=pw.chromium.launch(channel='msedge',headless=True,args=['--disable-background-networking'])
  ctx=browser.new_context(viewport={'width':1366,'height':860})
  ctx.add_init_script(f'({IPC})({json.dumps(dict(artwork=fixture_art(),nextArtwork=fixture_art(warm=True)))})')
  page=ctx.new_page();page.goto(a.url+'/?fixture=demo',wait_until='domcontentloaded',timeout=90000);run(page);browser.close()
print(json.dumps(report['checks']))
