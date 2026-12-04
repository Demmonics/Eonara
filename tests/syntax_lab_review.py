"""Exercise local development-only comparison controls, without native/player claims."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT=Path("artifacts/syntax-cinematic/lab")
OUT.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge",headless=True)
    page=browser.new_page(viewport={"width":1500,"height":1100})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto("http://127.0.0.1:1478/spikes/syntax-lab/")
    page.wait_for_function("window.__syntaxLab?.ready()")
    page.evaluate("window.__syntaxLab.sample(2560)")
    poses={}
    for name in ["A","B","C"]:
        page.locator(f'[data-config="{name}"]').click()
        page.screenshot(path=OUT/f"configuration-{name}.png",full_page=True)
        poses[name]=page.evaluate("document.querySelector('#candidate').contentWindow.__lyricFixture.renderAt(2560).inspection.rootPosition")
    assert poses["A"]!=poses["B"]!=poses["C"]
    # Character presets cannot secretly change the approved camera.
    camera=page.evaluate("window.__syntaxLab.sample(150).inspection.rootPosition")
    entry_values=[]
    for name in ["Soft","Fluid","Expressive"]:
        page.locator("#entryPreset").select_option(name)
        pose=page.evaluate("window.__syntaxLab.sample(150).inspection.rootPosition")
        assert pose==camera
        entry_values.append(page.locator("#entry-initialScale").input_value())
    assert len(set(entry_values))==3
    page.locator("#freeze").check()
    frozen=page.evaluate("window.__syntaxLab.sample(150).inspection.rootPosition")
    assert page.evaluate("window.__syntaxLab.sample(200).inspection.rootPosition")==frozen
    page.locator("#freeze").uncheck()
    page.evaluate("window.__syntaxLab.sample(2560)")
    # A slider must repaint even while paused.
    page.locator("#param-forwardTravel").evaluate("(e)=>{e.value='0';e.dispatchEvent(new Event('input'))}")
    assert page.evaluate("window.__syntaxLab.parameters().forwardTravel")==0
    assert page.locator("#candidateTitle").inner_text().startswith("Candidate Custom")
    before=page.locator("#time").inner_text()
    page.locator("#forward").click()
    assert page.locator("#time").inner_text()!=before
    page.locator("#back").click()
    assert page.locator("#time").inner_text()==before
    page.locator("#quarter").click()
    assert page.locator("#quarter").get_attribute("aria-pressed")=="true"
    page.locator("#play").click()
    page.wait_for_timeout(250)
    page.locator("#play").click()
    assert page.locator("#time").inner_text()!=before
    fixed=page.locator("#time").inner_text()
    page.wait_for_timeout(100)
    assert page.locator("#time").inner_text()==fixed
    page.locator("#style").select_option("codestyle-visual")
    page.locator("#fixture").select_option("semantic-stress")
    page.locator("#reduced").check()
    pose=page.evaluate("document.querySelector('#candidate').contentWindow.__lyricFixture.renderAt(850).inspection")
    assert pose["rootPosition"]==[0,0,0] and pose["rootRotation"]==[0,0,0]
    page.evaluate("window.__syntaxLab.sample(850)")
    with page.expect_download() as download:
        page.locator("#export").click()
    download.value.save_as(OUT/"exported-parameters.json")
    assert json.loads((OUT/"exported-parameters.json").read_text())["syntaxMotion"]["forwardTravel"]==0
    page.set_viewport_size({"width":760,"height":900})
    page.screenshot(path=OUT/"narrow-lab.png",full_page=True)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errors,errors
    (OUT/"checks.json").write_text(json.dumps(dict(configurations=poses,controls="passed",errors=errors),indent=2))
    browser.close()
print("PASS A/B/C, paused sliders, frame steps, quarter playback, pause, reduced motion and export")
