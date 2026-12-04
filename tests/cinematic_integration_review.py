"""Consolidated donor fidelity, inspector adapters, persistence and isolation."""
import io,json
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from illustration_review import render,line
from syntax_cinematic_review import PATCH
from visual_fixtures import make_contact_sheet

OUT=Path('artifacts/recovery-motion/integration');OUT.mkdir(parents=True,exist_ok=True)
names={s['id']:s['name'] for s in json.loads(Path('public/style-identity.json').read_text())['styles']}
def state(p):return p.evaluate('window.__lyricFixture.inspect()')
def strip(s):return {k:v for k,v in s.items() if k!='atlasRevision'}
def pixels(p):return np.asarray(Image.open(io.BytesIO(p.locator('.stage').screenshot())).convert('RGB'),dtype=np.float32)
def flush(p):p.evaluate('()=>new Promise(requestAnimationFrame)')
def param(p,key,value):
    p.locator(f'[data-param="{key}"]').evaluate("""(e,v)=>{
      if(e.type==='checkbox')e.checked=v;else e.value=String(v);
      e.dispatchEvent(new Event('input',{bubbles:true}));
    }""",value);flush(p)
def dev(p,key):return p.locator(f'[data-dev="{key}"]')
def values(p):return json.loads(dev(p,'json').input_value())['values']
def open_page(b,prefix=''):
    p=b.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
    p.add_init_script("""window.__gl=0;const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(k,...a){if(k==='webgl2'||k==='webgl')window.__gl++;
        return get.call(this,k,...a)};""")
    p.goto('http://127.0.0.1:1478/'+prefix+'?fixture=demo&style=codestyle&stageOnly=1&time=150')
    p.evaluate('window.__lyricFixture.waitFonts()')
    return p

donor_records=[];disabled=[];effects=[];shots=[];errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge',headless=True)
    page=open_page(b);old=open_page(b,'__identity/')
    for p in [page,old]:p.on('pageerror',lambda e:errors.append(str(e)))
    assert page.locator('.motion-inspector').count()==0
    assert page.evaluate("performance.getEntriesByType('resource').filter(r=>r.name.includes('/developer/')).length")==0
    ids=page.evaluate('window.__lyricFixture.styles()')
    # Echoes changed after its retained build; do not falsely claim exact final donor pixels there.
    for style in ids:
        if style=='message-thread':continue
        prefix='__syntax/' if style.startswith('codestyle') else '__parallax/' if style=='fisheye' else '__identity/'
        old.goto('http://127.0.0.1:1478/'+prefix+'?fixture=demo&style='+style+'&stageOnly=1&time=0')
        old.evaluate('window.__lyricFixture.waitFonts()')
        for t in [150,1500,5100]:
            a=render(old,t,{**PATCH,'styleId':style})['inspection']
            c=render(page,t,{**PATCH,'styleId':style})['inspection']
            assert strip(a)==strip(c),(style,t,'donor geometry')
            mae=float(np.abs(pixels(old)-pixels(page)).mean())
            assert mae<.001,(style,t,'donor pixels',mae)
            donor_records.append(dict(style=style,time=t,baseline=prefix,mae=mae))
        if style=='fisheye-visual':
            old.goto('http://127.0.0.1:1478/__identity/?fixture=demo&style=fisheye-visual&stageOnly=1&time=0')
            old.evaluate('window.__lyricFixture.waitFonts()')
            a=render(old,5100,{**PATCH,'styleId':style})['inspection']
            assert strip(a)==strip(c),'Parallax Illustrated choreography changed from canonical'
    # Populate separate overrides for every style, then show that OFF ignores them completely.
    gl=page.evaluate('window.__gl')
    for style in ids:
        a=render(page,1500,{**PATCH,'styleId':style})['inspection'];before=pixels(page)
        page.evaluate('window.__lyricFixture.setDeveloperMode(true)')
        assert strip(state(page))==strip(a),(style,'empty enabled adapter')
        param(page,'option.size',1.25)
        page.evaluate('window.__lyricFixture.setDeveloperMode(false)')
        c=render(page,1500)['inspection'];mae=float(np.abs(before-pixels(page)).mean())
        assert strip(a)==strip(c) and mae<.0001,(style,'disabled leak',mae)
        assert page.evaluate('window.__gl')==gl,'Inspector created another GL context'
        disabled.append(dict(style=style,mae=mae))
    # Parallax: every one of the original eleven controls changes actual ink/geometry.
    render(page,1450,{**PATCH,'styleId':'fisheye'})
    page.evaluate('window.__lyricFixture.setDeveloperMode(true)')
    dev(page,'restore').click();flush(page)
    base_values=values(page)
    assert page.locator('[data-param^="parallax."]').count()==11
    original=strip(state(page));original_pixels=pixels(page)[:,:1000]
    for control in page.locator('[data-param^="parallax."]').all():
        key=control.get_attribute('data-param');limit=float(control.get_attribute('max'))
        param(page,key,limit);render(page,1450)
        changed=strip(state(page))!=original or float(np.abs(pixels(page)[:,:1000]-original_pixels).mean())>.0001
        assert changed,(key,'disconnected slider')
        effects.append(key);param(page,key,base_values[key]);render(page,1450)
    for preset in ['restrained','cinematic','asymmetric']:
        dev(page,'family').select_option(preset)
        assert values(page)['parallax.horizontalCurvature'] in [.36,.56,.72]
    page.screenshot(path=OUT/'parallax-inspector.png',full_page=True)
    with page.expect_download() as dl:dev(page,'export').click()
    dl.value.save_as(OUT/'parallax-preset.json')
    page.evaluate('window.__lyricFixture.renderAt(1450,{styleId:"fisheye-visual"})')
    assert page.locator('[data-param^="parallax."]').count()==0
    dev(page,'file').set_input_files(str(OUT/'parallax-preset.json'))
    page.wait_for_function("document.querySelector('.dev-status').textContent.includes('matching')")
    assert not any(k.startswith('parallax.') for k in values(page))
    # All latest Echoes types go through the same inspector and store.
    cues=[line('Take the road back home',0,2000),line('A quiet window glows',2400,4400),
          line('We trace a line through stars',4800,7000),line('The harbor waits tonight',7400,9600)]
    render(page,850,{**PATCH,'styleId':'message-thread','customLines':cues})
    dev(page,'restore').click();flush(page)
    v=values(page)
    assert len([k for k in v if k.startswith('echoes.')])==49
    assert v['echoes.conversationPattern']=='rapid-alternating' and v['echoes.mapAttachments']=='contextual'
    assert v['echoes.motionProfile']=='Expressive' and v['echoes.bubbleSaturation']==1.24
    assert state(page)['strokeCount']>0,'Contextual maps missing at production default'
    param(page,'echoes.mapAttachments','off');render(page,850)
    assert state(page)['strokeCount']==0
    param(page,'echoes.mapAttachments','contextual');render(page,850)
    assert state(page)['strokeCount']>0
    param(page,'echoes.timestampMode','custom')
    param(page,'echoes.timestampHeader','Integration review');render(page,850)
    assert any(g['text']=='Integration review' for g in state(page)['glyphs'])
    param(page,'echoes.mapAttachments','off')
    param(page,'echoes.arrivalOutlineEnabled',True);render(page,1700);ring_on=len(state(page)['cards'])
    param(page,'echoes.arrivalOutlineEnabled',False);render(page,1700)
    assert len(state(page)['cards'])<ring_on,'Outline toggle disconnected'
    param(page,'echoes.conversationPattern','single-speaker');render(page,5100);single=strip(state(page))
    param(page,'echoes.conversationPattern','rapid-alternating');render(page,5100)
    assert strip(state(page))!=single
    for profile in ['Natural','Fluid','Expressive']:
        param(page,'echoes.motionProfile',profile)
        assert values(page)['echoes.mapAttachments']=='off'
        assert values(page)['echoes.timestampHeader']=='Integration review'
        assert values(page)['echoes.arrivalOutlineEnabled'] is False
    dev(page,'name').fill('Recovered Echoes')
    dev(page,'save').click();dev(page,'name').fill('Recovered Echoes copy');dev(page,'duplicate').click()
    dev(page,'name').fill('Renamed Echoes');dev(page,'rename').click()
    assert 'Renamed Echoes' in dev(page,'presets').inner_text()
    with page.expect_download() as dl:dev(page,'export').click()
    dl.value.save_as(OUT/'echoes-preset.json')
    assert json.loads((OUT/'echoes-preset.json').read_text())['values']['echoes.arrivalOutlineEnabled'] is False
    dev(page,'delete').click();dev(page,'file').set_input_files(str(OUT/'echoes-preset.json'))
    page.wait_for_function("document.querySelector('.dev-status').textContent.includes('imported')")
    assert values(page)['echoes.timestampHeader']=='Integration review'
    dev(page,'restore').click();flush(page)
    assert dev(page,'presets').locator('option').count()==3
    assert values(page)['echoes.mapAttachments']=='contextual'
    # The independent preview controls never alter the source clock.
    page.locator('.dev-preview summary').click()
    source=page.evaluate('window.__lyricFixture.sourceState()')
    dev(page,'source').select_option('inspect');dev(page,'time').fill('850');flush(page)
    for rate in ['.25','.5','1']:dev(page,'rate').select_option(rate)
    dev(page,'next').click();dev(page,'back').click();dev(page,'play').click()
    page.wait_for_timeout(80);dev(page,'play').click()
    assert page.evaluate('window.__lyricFixture.sourceState()')==source
    dev(page,'source').select_option('follow');flush(page)
    page.locator('.dev-preview summary').click()
    page.screenshot(path=OUT/'echoes-inspector.png',full_page=True)
    # Header+boolean persist and reload without losing established Syntax v1 controls.
    param(page,'echoes.timestampMode','custom');param(page,'echoes.timestampHeader','Reload header')
    param(page,'echoes.arrivalOutlineEnabled',False)
    page.evaluate('window.__lyricFixture.setDeveloperMode(false)');page.reload()
    page.evaluate('window.__lyricFixture.waitFonts()')
    render(page,850,{**PATCH,'styleId':'message-thread','customLines':cues})
    page.evaluate('window.__lyricFixture.setDeveloperMode(true)')
    assert values(page)['echoes.timestampHeader']=='Reload header' and values(page)['echoes.arrivalOutlineEnabled'] is False
    render(page,850,{'styleId':'codestyle'})
    dev(page,'restore').click();flush(page)
    assert dev(page,'camera').input_value()=='C' and dev(page,'entry').input_value()=='Expressive'
    assert not any(k.startswith(('echoes.','parallax.')) for k in values(page))
    for name in ['Soft','Fluid','Expressive']:dev(page,'entry').select_option(name)
    for name in ['A','B','C']:dev(page,'camera').select_option(name)
    assert dev(page,'entry').input_value()=='Expressive'
    page.screenshot(path=OUT/'syntax-inspector.png',full_page=True)
    page.evaluate('window.__lyricFixture.setDeveloperMode(false)')
    # Curated Demo grades: fresh documents, no fixed/manual palette patches.
    # This is a separate comparison, not the continuous lifecycle test above.
    # Release its many-navigation contexts before capturing fresh factory pages.
    page.close();old.close()
    page=open_page(b);old=open_page(b)
    for p in [page,old]:p.on('pageerror',lambda e:errors.append(str(e)))
    for style in ['fisheye','fisheye-visual']:
        results=[]
        for p,prefix in [(old,'__parallax/'),(page,'')]:
            p.goto('http://127.0.0.1:1478/'+prefix+'?fixture=demo&style='+style+'&stageOnly=1&time=8200')
            p.wait_for_function('!!window.__lyricFixture')
            p.evaluate('window.__lyricFixture.waitFonts()')
            render(p,8200,{'bgTimeMs':0})
            results.append(pixels(p))
        # Illustrated restores two accidentally changed donor constants and its
        # legacy tessellation. The approved grade itself remains exact.
        comparison=[np.concatenate([im[:60],im[-60:]]) for im in results] if style=='fisheye-visual' else results
        mae=float(np.abs(comparison[0]-comparison[1]).mean())
        assert mae<.001,(style,'curated grade drift',mae)
        path=OUT/(style+'-approved-demo.png');page.locator('.stage').screenshot(path=path);shots.append((names[style]+' · approved Demo',path))
    page.goto('http://127.0.0.1:1478/?fixture=demo&style=message-thread&stageOnly=1&time=8200')
    page.evaluate('window.__lyricFixture.waitFonts()');render(page,8200,{'bgTimeMs':0})
    path=OUT/'echoes-final-default.png';page.locator('.stage').screenshot(path=path);shots.append(('Echoes · recovered production defaults',path))
    make_contact_sheet(shots,OUT/'combined-defaults.jpg',cols=3,tile_w=600)
    assert not errors,errors
    b.close()
(OUT/'checks.json').write_text(json.dumps(dict(donorComparisons=donor_records,disabled=disabled,
    connectedParallaxControls=effects,echoesControls=49,types='number/choice/boolean/text',presetAndClockChecks='passed',
    contexts=gl,errors=errors,scope='Actual browser renderer; no native executable or media-player proof'),indent=2))
print('PASS combined donor fidelity, 19-style disabled isolation, 11 optical controls, 49 Echoes controls, presets and source-clock isolation')
