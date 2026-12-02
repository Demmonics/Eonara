"""Original provider-like lyrics. Actual WebGL sequences, never Spotify qualification."""
import argparse
import json
import math
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from visual_fixtures import build_fixture_url, make_contact_sheet
from cartography_review import STYLES

TEXTS = ["Moonlight gathers by the quiet river",
         "Raaste mein hawa aur ek naya ghar",
         "खिड़की से सूरज और हवा आए",
         "We trace a route home under stars"]
LINES = [dict(text=text, startMs=100+i*3200, endMs=2800+i*3200) for i, text in enumerate(TEXTS)]


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default="http://127.0.0.1:1447")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--baseline", action="store_true")
    args = ap.parse_args()
    assert urlsplit(args.url).hostname in ("localhost", "127.0.0.1")
    args.out.mkdir(parents=True, exist_ok=True)
    errors, results = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1182, "height": 741})
        page.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc == urlsplit(args.url).netloc else r.abort())
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(build_fixture_url(args.url))
        page.evaluate("() => window.__lyricFixture.waitFonts()")
        authored = []
        for line in LINES:
            words = line["text"].split()
            authored.append({**line, "words": [
                dict(text=w, startMs=line["startMs"]+i*2700//len(words),
                     endMs=line["startMs"]+(i+1)*2700//len(words))
                for i, w in enumerate(words)]})
        classes = {"line": LINES, "word": authored}
        if not args.baseline:
            def stamp(ms):
                return f"{ms//60000:02}:{ms//1000%60:02}.{ms%1000:03}"
            lrc = "\n".join(f"[{stamp(line['startMs'])}]{line['text']}\n[{stamp(line['endMs'])}]" for line in LINES)
            parsed = page.evaluate("(text) => window.__lyricFixture.parseLyrics(text,'lrc')", lrc)
            assert parsed["quality"] == "line" and parsed["lines"] == LINES
            classes["line"] = parsed["lines"]
            classes["estimated"] = page.evaluate("(lines) => window.__lyricFixture.prepareLyrics({lines,quality:'line'},true).lines", LINES)
            classes["mixed"] = [authored[0], classes["estimated"][1], LINES[2], authored[3]]
            classes["partial"] = [{**authored[0], "words":[authored[0]["words"][0],authored[0]["words"][-1]]}, *LINES[1:]]
            enhanced = "\n".join(f"[{stamp(line['startMs'])}]"+"".join(
                f"<{stamp(w['startMs'])}>{w['text']} " for w in line["words"])+f"<{stamp(line['endMs'])}>"
                for line in authored)
            parsed_word = page.evaluate("(text) => window.__lyricFixture.parseLyrics(text,'lrc')", enhanced)
            assert parsed_word["quality"] == "word"
            classes["enhanced-lrc"] = parsed_word["lines"]
            ttml = '<tt xmlns="http://www.w3.org/ns/ttml"><body><div>' + "".join(
                f'<p begin="{line["startMs"]}ms" end="{line["endMs"]}ms">{line["text"]}</p>' for line in LINES) + '</div></body></tt>'
            parsed_ttml = page.evaluate("(text) => window.__lyricFixture.parseLyrics(text,'ttml')", ttml)
            assert parsed_ttml["quality"] == "line"
            classes["ttml-line"] = parsed_ttml["lines"]
            ttml_word = '<tt xmlns="http://www.w3.org/ns/ttml"><body><div>' + "".join(
                f'<p begin="{line["startMs"]}ms" end="{line["endMs"]}ms">' + "".join(
                    f'<span begin="{w["startMs"]-line["startMs"]}ms" end="{w["endMs"]-line["startMs"]}ms">{w["text"]}{" " if i+1<len(line["words"]) else ""}</span>'
                    for i,w in enumerate(line["words"])) + '</p>' for line in authored) + '</div></body></tt>'
            parsed_ttml_word = page.evaluate("(text) => window.__lyricFixture.parseLyrics(text,'ttml')", ttml_word)
            assert parsed_ttml_word["quality"] == "word"
            for expected, actual in zip(authored, parsed_ttml_word["lines"]):
                assert actual["text"] == expected["text"]
                assert [(w["startMs"],w["endMs"]) for w in actual["words"]] == [(w["startMs"],w["endMs"]) for w in expected["words"]]
            classes["ttml-word"] = parsed_ttml_word["lines"]
            partial_ttml = '<tt xmlns="http://www.w3.org/ns/ttml"><body><p begin="0s" end="3s"><span begin="0.1s" end="0.5s">Moon</span> by the <span begin="1.8s" end="2.8s">river</span></p></body></tt>'
            partial_doc = page.evaluate("(text) => window.__lyricFixture.prepareLyrics(window.__lyricFixture.parseLyrics(text,'ttml'))", partial_ttml)
            assert partial_doc["quality"] == "word" and len(partial_doc["lines"][0]["words"]) == 2
            plain = page.evaluate("() => window.__lyricFixture.prepareLyrics(window.__lyricFixture.parseLyrics('Original untimed words\\nRemain unsynchronized','plain'))")
            assert plain["quality"] == "plain" and all(line["endMs"] == 0 for line in plain["lines"])
            (args.out / "original-line.lrc").write_text(lrc, encoding="utf-8")
            (args.out / "original-word.lrc").write_text(enhanced, encoding="utf-8")
            (args.out / "original-line.ttml").write_text(ttml, encoding="utf-8")
            (args.out / "original-word.ttml").write_text(ttml_word, encoding="utf-8")

        def render(style, lines, t, overlay=False):
            return page.evaluate("([style,lines,t,overlay]) => window.__lyricFixture.renderAt(t,{styleId:style,customLines:lines,durationMs:20000,stageOnly:true,grain:0,bgTimeMs:0,dpr:1,overlay}).inspection",
                                 [style, lines, t, overlay])

        styles = page.evaluate("() => window.__lyricFixture.styles?.()") or STYLES
        for style in styles:
            for quality, lines in classes.items():
                strip, samples = [], []
                for t in [150, 350, 650, 1050, 1650, 2400, 2800, 3050, 3300, 3700, 4400, 7000, 10500]:
                    state = render(style, lines, t)
                    samples.append(state)
                    if not args.baseline:
                        assert state["glyphs"], (style, quality, t, "empty")
                        assert all(g.get("text") != TEXTS[1] for g in state["glyphs"]) if t < 3300 else True
                        if style in ["fisheye", "fisheye-visual", "constellation"]:
                            assert not any(g.get("text") in TEXTS for g in state["glyphs"]), (style, quality, "sentence unit")
                        for glyph in state["glyphs"]:
                            assert all(math.isfinite(glyph[k]) for k in ["nx", "ny", "nw", "nh"])
                            assert 0 < glyph["nw"] < 1.5 and 0 < glyph["nh"] < 1, (style, quality, t, "unbounded glyph")
                    image = args.out / f"{style}-{quality}-{t}.jpg"
                    page.locator(".stage").screenshot(path=image, type="jpeg", quality=80)
                    strip.append((f"{quality} / {t} ms", image))
                make_contact_sheet(strip, args.out / f"{style}-{quality}.jpg", cols=5, tile_w=300)
                (args.out / f"{style}-{quality}.json").write_text(json.dumps(samples), encoding="utf-8")
                if not args.baseline:
                    direct = render(style, lines, 1650)
                    render(style, lines, 10500); render(style, lines, 150)
                    replay = render(style, lines, 1650)
                    for s in [direct, replay]:
                        s.pop("atlasRevision", None)
                    assert direct == replay, (style, quality, "seek")
                    assert render(style, lines, 1650, True)["glyphs"], (style, quality, "overlay profile")
                    assert not render(style, [], 1650)["glyphs"], (style, "track clear")
                results.append(dict(style=style, quality=quality, frames=len(samples)))
            if not args.baseline:
                for gap in [100,250,500,1000,1500,2000,2600,3000,8000]:
                    gap_lines = [dict(text="Previous river words",startMs=100,endMs=1000),
                                 dict(text="Future sunlight words",startMs=1000+gap,endMs=12000)]
                    state = render(style,gap_lines,1000+gap/2)
                    if gap <= 2600:
                        assert state["glyphs"] and state["presence"] == "bridge", (style,gap)
                        assert state.get("activeTokenText") is None
                        assert not any("Future" in g.get("text","") for g in state["glyphs"])
                    else:
                        assert not state["glyphs"] and state["presence"] == "instrumental-idle"
                unicode_strip = []
                for i, text in enumerate([
                    "نعود إلى البيت تحت القمر", "यह रास्ता leads us home",
                    "静かな川に月が映る", "별빛 아래 집으로",
                    "Cafe\u0301 👩🏽‍🚀 family 👨‍👩‍👧‍👦 rises!",
                    "Go", "Again, again, again!", "Bright river " * 45,
                ]):
                    for estimate in [False,True]:
                        unicode_lines = [dict(text=text,startMs=100,endMs=2400)]
                        if estimate:
                            unicode_lines = page.evaluate("(lines)=>window.__lyricFixture.prepareLyrics({lines,quality:'line'}).lines",unicode_lines)
                        state = render(style,unicode_lines,1200)
                        assert state["glyphs"], (style,text,estimate,"unicode empty")
                        if not estimate: assert state.get("activeTokenText") is None
                    image = args.out / f"{style}-unicode-{i}.jpg"
                    page.locator(".stage").screenshot(path=image,type="jpeg",quality=80)
                    unicode_strip.append((f"Unicode {i}",image))
                make_contact_sheet(unicode_strip,args.out/f"{style}-unicode.jpg",cols=4,tile_w=300)
        browser.close()
    assert not errors, errors
    (args.out / "checks.json").write_text(json.dumps(dict(results=results, errors=errors,
        scope="Headless rendered original fixtures only; not native/GSMTC/Spotify."), indent=2), encoding="utf-8")
    print(f"{len(results)} style/timing sequences captured")


if __name__ == "__main__":
    main()
