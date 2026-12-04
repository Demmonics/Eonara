"""Retained eleven-control optical playground, sharing its recovered schema."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

out=Path('artifacts/cinematic-integration/parallax-playground');out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge',headless=True)
    p=b.new_page(viewport={'width':1440,'height':900});errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto('http://127.0.0.1:1478/playground-parallax.html')
    p.wait_for_function('window.__parallaxPlayground')
    p.evaluate('document.fonts.ready')
    p.evaluate('window.__parallaxPlayground.seek(1450)')
    assert p.locator('[data-param]').count()==11
    for control in p.locator('[data-param]').all():
        key=control.get_attribute('data-param')
        v=control.evaluate('(e)=>{e.value=e.max;e.dispatchEvent(new Event("input",{bubbles:true}));return +e.value}')
        assert p.evaluate('(k)=>window.__parallaxPlayground.getState().parallaxOverrides[k]',key)==v
    for name in ['restrained','cinematic','asymmetric']:
        p.locator(f'[data-preset="{name}"]').click()
        assert p.evaluate('window.__parallaxPlayground.getState().preset')==name
    p.locator('[data-preset="cinematic"]').click()
    p.locator('#pg-rate').click()
    assert p.evaluate('window.__parallaxPlayground.getState().rate')==.25
    p.locator('#pg-step-fwd').click();p.locator('#pg-step-back').click()
    assert abs(p.evaluate('window.__parallaxPlayground.getState().timeMs')-1450)<.01
    p.locator('#pg-style').select_option('fisheye-visual')
    assert p.evaluate('window.__parallaxPlayground.getState().demoPalette')=='parallax-visual-demo'
    p.locator('#pg-style').select_option('fisheye')
    p.screenshot(path=out/'playground.png',full_page=True)
    exported=json.loads(p.locator('#pg-json').input_value())
    assert exported
    assert not errors,errors
    (out/'checks.json').write_text(json.dumps(dict(controls=11,presets=3,errors=errors,export=exported),indent=2))
    b.close()
print('PASS retained Parallax eleven controls, three presets, quarter/frame transport, style and JSON')
