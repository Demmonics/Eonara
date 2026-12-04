"""Resume only the interrupted 35-control Echoes playground verification."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

out=Path('artifacts/cinematic-integration/echoes-recovery')
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge',headless=True)
    p=b.new_page(viewport={'width':1440,'height':1000});errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto('http://127.0.0.1:1478/playground-echoes.html')
    p.wait_for_function('window.__echoesLab')
    p.evaluate('document.fonts.ready')
    original=p.evaluate('window.__echoesLab.getParams()')
    assert original['conversationPattern']=='rapid-alternating'
    assert original['mapAttachments']=='contextual' and original['motionProfile']=='Expressive'
    assert original['bubbleSaturation']==1.24 and original['bubbleBrightness']==1
    assert original['incomingDarkness']==1.06
    assert p.locator('[data-param]').count()==29
    assert p.locator('[data-select]').count()==4
    assert p.locator('[data-bool]').count()==1 and p.locator('[data-text]').count()==1
    for control in p.locator('[data-param]').all():
        key=control.get_attribute('data-param')
        value=control.evaluate('(e)=>{e.value=String(+e.min + +e.step);e.dispatchEvent(new Event("input"));return +e.value}')
        assert abs(p.evaluate('(k)=>window.__echoesLab.getParams()[k]',key)-value)<1e-9,key
    p.evaluate('(v)=>window.__echoesLab.importJson(JSON.stringify(v))',original)
    for control in p.locator('[data-select]').all():
        key=control.get_attribute('data-select')
        for value in control.locator('option').evaluate_all('(es)=>es.map(e=>e.value)'):
            control.select_option(value)
            assert p.evaluate('(k)=>window.__echoesLab.getParams()[k]',key)==value
    p.locator('[data-bool]').uncheck()
    assert not p.evaluate('window.__echoesLab.getParams().arrivalOutlineEnabled')
    p.locator('[data-bool]').check()
    p.locator('[data-text]').fill('Review header')
    assert p.evaluate('window.__echoesLab.getParams().timestampHeader')=='Review header'
    for name in ['Natural','Fluid','Expressive']:
        p.locator(f'[data-preset="{name}"]').click()
        assert p.evaluate('window.__echoesLab.getParams().motionProfile')==name
    p.evaluate('(v)=>window.__echoesLab.importJson(JSON.stringify(v))',original)
    p.evaluate('window.__echoesLab.seek(1850)')
    p.evaluate('window.__echoesLab.setViewMode("split")')
    p.wait_for_timeout(150)
    p.screenshot(path=out/'35-control-split.png',full_page=True)
    p.locator('[data-rate="0.25"]').click()
    p.locator('#step-fwd').click()
    p.locator('#step-back').click()
    assert '1850' in p.locator('#time-readout').inner_text()
    exported=json.loads(p.locator('#json-out').inner_text())
    assert exported.get('echoes',exported)['conversationPattern']=='rapid-alternating'
    assert not errors,errors
    (out/'checks.json').write_text(json.dumps(dict(controls=35,numeric=29,select=4,boolean=1,text=1,
        defaults=original,errors=errors,scope='Recovered source playground; not native playback'),indent=2))
    b.close()
print('PASS recovered Echoes 35 controls, final defaults, presets, split, quarter/frame transport and JSON')
