"""Actual-renderer inspector/preset/clock isolation and disabled equivalence."""
import io,json
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from illustration_review import render
from syntax_cinematic_review import PATCH

OUT=Path('artifacts/syntax-cinematic/developer')
OUT.mkdir(parents=True,exist_ok=True)
def stripped(state):return {k:v for k,v in state.items() if k!='atlasRevision'}
def pixels(page):
    return np.array(Image.open(io.BytesIO(page.locator('.stage').screenshot())).convert('RGB'),dtype=np.float32)
def set_param(page,key,value):
    page.locator(f'[data-param="{key}"]').evaluate(
        "(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}))}",value)
def dev(page,key):return page.locator(f'[data-dev="{key}"]')

records=[];errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',headless=True)
    pages=[]
    for path in ['__entry_checkpoint/','']:
        p=browser.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
        p.add_init_script("""window.__createdGL=0;
          const original=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(kind,...args){
            if(kind==='webgl'||kind==='webgl2'||kind==='experimental-webgl')window.__createdGL++;
            return original.call(this,kind,...args);
          };""")
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto('http://127.0.0.1:1478/'+path+'?fixture=demo&style=codestyle&stageOnly=1&time=0')
        p.evaluate('window.__lyricFixture.waitFonts()')
        pages.append(p)
    old,page=pages
    assert page.locator('.motion-inspector').count()==0
    assert page.evaluate("performance.getEntriesByType('resource').filter(r=>r.name.includes('/developer/')).length")==0
    assert page.evaluate("localStorage.getItem('eonara.developer.motion.v1')") is None
    for style in page.evaluate('window.__lyricFixture.styles()'):
        for t in [150,850,2560]:
            values=[];shots=[]
            for p in pages:
                values.append(stripped(render(p,t,{**PATCH,'styleId':style})['inspection']))
                shots.append(pixels(p))
            assert values[0]==values[1],(style,t,'disabled geometry changed')
            mae=float(np.abs(shots[0]-shots[1]).mean())
            assert mae<.0001,(style,t,'disabled pixels changed',mae)
            records.append(dict(style=style,time=t,mae=mae))
    render(page,150,{**PATCH,'styleId':'codestyle'})
    original=stripped(page.evaluate('window.__lyricFixture.inspect()'))
    before=pixels(page)
    contexts=page.evaluate('window.__createdGL')
    source=page.evaluate('window.__lyricFixture.sourceState()')
    page.evaluate('window.__lyricFixture.setDeveloperMode(true)')
    page.locator('.motion-inspector').wait_for()
    page.locator('.dev-preview summary').click()
    assert stripped(page.evaluate('window.__lyricFixture.inspect()'))==original,'Empty enabled adapter changed geometry'
    assert page.evaluate('window.__createdGL')==contexts,'Inspector created a permanent GL context'
    set_param(page,'entry.initialScale',.65)
    page.evaluate('window.__lyricFixture.renderAt(150)')
    after=pixels(page)
    assert float(np.abs(before[:,:1000]-after[:,:1000]).mean())>.001,'Entry slider did not affect real pixels'
    set_param(page,'layout.x',50)
    current=page.evaluate('window.__lyricFixture.renderAt(150).inspection')
    assert abs(current['rootPosition'][0]-original['rootPosition'][0]-50)<.001
    dev(page,'comparison').select_option('factory')
    factory=page.evaluate('window.__lyricFixture.renderAt(150).inspection')
    assert stripped(factory)==original,'Factory comparison did not restore actual renderer'
    dev(page,'comparison').select_option('custom')
    # Independent clock controls must never touch the source clock/state.
    dev(page,'source').select_option('inspect')
    dev(page,'time').fill('750')
    dev(page,'next').click();dev(page,'back').click()
    page.wait_for_function("Math.abs(+document.querySelector('[data-dev=time]').value-750)<1")
    assert abs(float(dev(page,'time').input_value())-750)<1
    for rate in ['.25','.5','1']:
        dev(page,'rate').select_option(rate)
    dev(page,'play').click();page.wait_for_timeout(150);dev(page,'play').click()
    stopped=dev(page,'time').input_value();page.wait_for_timeout(75)
    assert dev(page,'time').input_value()==stopped
    assert page.evaluate('window.__lyricFixture.sourceState()')==source,'Editor changed source playback state'
    dev(page,'freeze').check()
    a=page.evaluate('window.__lyricFixture.renderAt(150).inspection.rootPosition')
    dev(page,'time').fill('850')
    b=page.evaluate('window.__lyricFixture.renderAt(150).inspection.rootPosition')
    assert a==b,'Camera freeze failed'
    dev(page,'freeze').uncheck()
    dev(page,'name').fill('Writing one')
    dev(page,'save').click()
    assert dev(page,'presets').locator('option').count()==2
    dev(page,'name').fill('Writing two');dev(page,'duplicate').click()
    assert dev(page,'presets').locator('option').count()==3
    dev(page,'name').fill('Renamed writing');dev(page,'rename').click()
    assert 'Renamed writing' in dev(page,'presets').inner_text()
    with page.expect_download() as dl:dev(page,'export').click()
    dl.value.save_as(OUT/'exported.json')
    exported=json.loads((OUT/'exported.json').read_text())
    assert exported['styleId']=='codestyle' and exported['values']['layout.x']==50
    dev(page,'delete').click()
    assert dev(page,'presets').locator('option').count()==2
    dev(page,'file').set_input_files(str(OUT/'exported.json'))
    page.wait_for_function("document.querySelector('.dev-status').textContent.includes('imported')")
    assert dev(page,'presets').locator('option').count()==3
    dev(page,'restore').click()
    assert dev(page,'presets').locator('option').count()==3
    saved=json.loads(page.evaluate("localStorage.getItem('eonara.developer.motion.v1')"))
    assert saved['overrides']['codestyle']=={}
    # Current overrides and presets reload from their own key; settings remain untouched.
    set_param(page,'layout.x',42)
    set_param(page,'entry.duration',250)
    dev(page,'source').select_option('follow')
    page.evaluate('window.__lyricFixture.renderAt(150,{styleId:"fisheye"})')
    assert page.locator('[data-param^="entry."]').count()==0
    assert page.locator('.dev-freeze').is_hidden()
    assert page.locator('[data-param="option.size"]').count()==1
    page.evaluate('window.__lyricFixture.renderAt(150,{styleId:"codestyle-visual"})')
    assert page.locator('[data-param="option.illustrationPlacement"]').count()==1
    assert dev(page,'presets').locator('option').count()==1,'Cross-style preset leaked'
    page.evaluate('window.__lyricFixture.renderAt(150,{styleId:"codestyle"})')
    assert page.locator('[data-param="layout.x"]').input_value()=='42'
    dev(page,'zoom').select_option('2')
    page.evaluate('window.__lyricFixture.setDeveloperMode(false)')
    assert page.locator('.motion-inspector').count()==0
    assert page.locator('.stage canvas').evaluate('(c)=>c.style.transform')==''
    assert stripped(page.evaluate('window.__lyricFixture.renderAt(150).inspection'))==original
    assert np.abs(pixels(page)-before).mean()<.0001,'Stored overrides affected disabled mode'
    assert page.evaluate('window.__createdGL')==contexts
    page.reload();page.evaluate('window.__lyricFixture.waitFonts()')
    render(page,150,{**PATCH,'styleId':'codestyle'})
    assert page.locator('.motion-inspector').count()==0
    page.evaluate('window.__lyricFixture.setDeveloperMode(true)')
    assert page.locator('[data-param="layout.x"]').input_value()=='42'
    # Unsupported / malformed import must not replace the active tuning.
    dev(page,'file').set_input_files(dict(name='invalid.json',mimeType='application/json',buffer=b'{"version":999}'))
    page.wait_for_function("document.querySelector('.dev-status').textContent.includes('supported')")
    assert page.locator('[data-param="layout.x"]').input_value()=='42'
    page.screenshot(path=OUT/'inspector-wide.png',full_page=True)
    page.set_viewport_size({'width':1024,'height':768})
    page.screenshot(path=OUT/'inspector-1024.png',full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.set_viewport_size({'width':760,'height':900})
    page.screenshot(path=OUT/'inspector-760.png',full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors,errors
    # Reach the real setting, not just the fixture test hook.
    page.evaluate('window.__lyricFixture.setDeveloperMode(false)')
    page.goto('http://127.0.0.1:1478/?fixture=demo&style=codestyle&time=150')
    page.evaluate('window.__lyricFixture.waitFonts()')
    page.locator('[data-panel-trigger="aesthetics"]').click()
    panel=page.locator('#panel')
    panel.locator('summary',has_text='Colours & advanced').click()
    page.locator('[data-setting="developerMode"]').check()
    page.locator('.motion-inspector').wait_for()
    assert page.evaluate("JSON.parse(localStorage.getItem('lyricmotion.settings.v1')).developerMode") is True
    page.locator('[data-dev="disable"]').click()
    assert page.locator('.motion-inspector').count()==0
    assert page.evaluate("JSON.parse(localStorage.getItem('lyricmotion.settings.v1')).developerMode") is False
    browser.close()
(OUT/'checks.json').write_text(json.dumps(dict(disabledSamples=records,contextCount=contexts,controls='passed',
    presetCRUDImportExport='passed',sourceClockIsolation='passed',errors=errors,
    scope='Browser actual renderer; no native/player-clock qualification'),indent=2))
print('PASS 57 disabled-equivalence samples / 19 styles; no extra GL context; actual controls, isolated clock and preset management')
