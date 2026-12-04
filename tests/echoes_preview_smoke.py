"""Serial local review-viewer, packaged frontend and rapid-cue browser checks."""
import json
from pathlib import Path

from playwright.sync_api import sync_playwright
from echoes_elastic_review import line, PATCH, render


def main():
    out = Path("artifacts/recovery-motion/smoke")
    out.mkdir(parents=True, exist_ok=True)
    errors, cases = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        context = browser.new_context(viewport=dict(width=1440, height=900))
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto("http://127.0.0.1:1478/artifacts/recovery-motion/echoes/review.html")
        page.get_by_role("button", name="B+W₀", exact=True).click()
        assert "1800.000" in page.locator("#time").inner_text()
        assert '"birthMs": 1800' in page.locator("#telemetry").inner_text()
        page.get_by_role("button", name="F+echo", exact=True).click()
        assert "2600.000" in page.locator("#time").inner_text()
        page.locator("#zoom").check()
        assert page.locator(".crop.zoom").count() == 3
        page.screenshot(path=out/"viewer.png", full_page=True)

        page.goto("http://127.0.0.1:1478/__candidate_build/?fixture=demo&style=message-thread&stageOnly=1")
        page.wait_for_function("()=>!!window.__lyricFixture")
        page.evaluate("()=>window.__lyricFixture.waitFonts()")
        base = render(page,1800,PATCH)
        assert base["echoesTelemetry"][-1]["bubbleScale"] < 1
        page.evaluate("()=>window.__lyricFixture.setDeveloperMode(true)")
        assert page.locator('[data-param^="echoes."]').count() == 49
        page.locator('[data-dev="restore"]').click()
        first = render(page,1800)
        page.locator('[data-param="echoes.entryScaleFrom"]').evaluate("""e=>{
            e.value='.65';e.dispatchEvent(new Event('input',{bubbles:true}))}""")
        altered = render(page,1800)
        assert altered["echoesTelemetry"][-1]["bubbleScale"] > first["echoesTelemetry"][-1]["bubbleScale"]
        page.screenshot(path=out/"built-inspector.png",full_page=True)
        page.evaluate("()=>window.__lyricFixture.setDeveloperMode(false)")
        assert render(page,1800)["echoesTelemetry"] == base["echoesTelemetry"]
        cases.append("built production renderer, 49 controls and disabled override isolation")
        context.close()

        # Fresh source context; no inspector state or competing browser capture.
        context = browser.new_context(viewport=dict(width=1182,height=741))
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto("http://127.0.0.1:1478/?fixture=demo&style=message-thread&stageOnly=1")
        page.evaluate("()=>window.__lyricFixture.waitFonts()")
        rapid = [line(f"A reply {i}",100+i*90,40,2000) for i in range(8)]
        samples = []
        for pattern in ("rapid-alternating","grouped","single-speaker","auto"):
            render(page,0,PATCH|dict(customLines=rapid,echoes=dict(conversationPattern=pattern)))
            for t in range(100,1200,17):
                s = render(page,t)
                assert 0 < len(s["echoesTelemetry"]) <= 5
                samples.append(s)
            frozen = render(page,561)
            render(page,850);render(page,230)
            repeated = render(page,561)
            assert repeated["echoesTelemetry"] == frozen["echoesTelemetry"]
            cases.append(f"rapid overlap: {pattern}")
        # Long wrapping and repeated words use the production atlas and stable IDs.
        custom = [line("A quiet reply " * 12,100,30,5000)]
        s = render(page,1100,PATCH|dict(customLines=custom,echoes={}))
        assert s["inspection"]["glyphs"]
        page.locator(".stage").screenshot(path=out/"multiline.png")
        samples.append(s)
        cleared = render(page,1100,dict(customLines=[]))
        assert not cleared["inspection"]["glyphs"] and not cleared["echoesTelemetry"]
        assert not errors, errors
        (out/"rapid-samples.json").write_text(json.dumps(samples),encoding="utf-8")
        (out/"checks.json").write_text(json.dumps(dict(cases=cases,errors=errors,
            scope="Browser-only; not native playback"),indent=2),encoding="utf-8")
        browser.close()
    print("PASS review viewer, built 49-control inspector, rapid four-mode seek continuity, multiline and track clear")


if __name__ == "__main__":
    main()
