"""Audit tracked canonical text; do not touch captures, histories, licenses or user data."""
import argparse
import collections
import json
from pathlib import Path
import re
import subprocess

HISTORICAL = {
    "BLOCKERS.md", "DECISIONS.md", "HANDOFF.md", "PROGRESS.md", "TASKS.md", "CHANGELOG.md",
    "docs/BENCHMARKS.md", "docs/CARTOGRAPHY_HANDOFF.md", "docs/CINEMATIC_INTEGRATION_HANDOFF.md",
    "docs/CINEMATIC_STABILITY_RELEASE.md", "docs/COMBINED_SPIDER_RELEASE.md",
    "docs/ECHOES_ACTIVE_HANDOFF.md", "docs/ECHOES_VISIBILITY_CORRECTION.md",
    "docs/GALLERY_RECOVERY.md", "docs/HERO_CREATIVE_EXPANSION_REPORT.md",
    "docs/HERO_MOTION_HANDOFF.md", "docs/IDENTITY_EDITION_RELEASE.md",
    "docs/INTEGRATED_FF204AE_RELEASE.md", "docs/LIVE_PLAYBACK_REPAIR.md",
    "docs/LYRICMOTION.md", "docs/PRIORITY_MOTION_REFINEMENT.md",
    "docs/SPATIAL_DESIGN_RESEARCH.md", "docs/SPATIAL_EXPANSION_HANDOFF.md",
    "docs/SYNTAX_CINEMATIC.md", "docs/UNIFIED_RELEASE_HANDOFF.md",
    "docs/VERCI_DEEP_INVESTIGATION.md", "docs/VERCI_FEATURE_GAP.md",
    "docs/VERCI_MOTION_ANALYSIS.md", "docs/VERCI_TECHNICAL_ANALYSIS.md",
    "docs/VERCI_VISUAL_MIGRATION_PLAN.md", "docs/VISUAL_ANALYSIS.md",
    "docs/VISUAL_COMPARISON.md", "docs/VISUAL_IDENTITY_HANDOFF.md",
    "docs/VISUAL_UNIFIED_RELEASE.md", "docs/WEB_RESTORATION.md",
    "docs/WINDOWS_INTEGRATION.md", "docs/WORKSPACE_CONSOLIDATION.md",
}
COMPATIBILITY = {"docs/STYLE_IDENTITY.md", "public/style-identity.json",
                 "scripts/audit_style_identity.py"}
UI = {"src/ui.ts", "src/motion/types.ts", "public/illustration-review.html"}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, default=Path("artifacts/identity-edition/legacy-audit.json"))
    args = ap.parse_args()
    manifest = json.loads(Path("public/style-identity.json").read_text(encoding="utf8"))
    names = sorted([s["previousName"] for s in manifest["styles"]], key=len, reverse=True)
    pattern = re.compile(r"(?<![\w/-])(?:" + "|".join(map(re.escape, names)) + r")(?![\w/-])")
    paths = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard"],
                                    text=True).splitlines()
    records = []
    for name in sorted(set(paths)):
        p = Path(name)
        if p.suffix not in {".md", ".html", ".ts", ".rs", ".py", ".json", ".txt"}:
            continue
        if not p.is_file():
            continue
        text = p.read_text(encoding="utf-8-sig", errors="replace")
        for line_no, line in enumerate(text.splitlines(), 1):
            matches = pattern.findall(line)
            if not matches:
                continue
            if name in COMPATIBILITY:
                kind = "compatibility aliases"
            elif name.startswith((".agents/", "public/illustrations/", "src/illustrations/")):
                kind = "third-party or technical references"
            elif name.startswith("research/") or name in HISTORICAL or name.startswith("docs/native-motion/"):
                kind = "historical evidence"
            elif name == "docs/ILLUSTRATION_LIBRARY.md" and line_no < 23:
                kind = "historical evidence"
            elif any(term in line for term in ["Visual Studio", "Web Worker", "Web API", "Visual field", "Visual Showcase"]):
                kind = "third-party or technical references"
            elif name == "docs/REQUIREMENTS.md" or name == "docs/CARTOGRAPHY_SPEC.md":
                kind = "third-party or technical references"
            elif name in UI:
                # API docs are internal, but labels/metadata/HTML text must be migrated.
                kind = "stable internal identifiers" if line.lstrip().startswith(("/**", "*", "//")) else "unresolved migration issues"
            elif name.startswith(("src/", "tests/", "scripts/", "spikes/")):
                kind = "stable internal identifiers"
            else:
                kind = "unresolved migration issues"
            records.append(dict(path=name, line=line_no, names=matches, classification=kind,
                                excerpt=line[:240]))
    counts = dict(collections.Counter(r["classification"] for r in records))
    report = dict(scope="Tracked canonical source/docs plus untracked non-ignored text; generated evidence, original captures and binary assets excluded",
                  records=records, counts=counts)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2), encoding="utf8")
    unresolved = [r for r in records if r["classification"] == "unresolved migration issues"]
    print(json.dumps(dict(counts=counts, unresolved=unresolved), ensure_ascii=True, indent=2))
    assert not unresolved, "Review unresolved animation display names"


if __name__ == "__main__":
    main()
