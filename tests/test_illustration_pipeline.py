"""Offline artwork provenance and SVG security tests; no browser/native access."""
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("prepare_illustrations", ROOT / "scripts/prepare_illustrations.py")
pipeline = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pipeline)


class IllustrationPipelineTests(unittest.TestCase):
    def test_rejects_active_or_external_svg(self):
        for svg in [
            '<svg><script>alert(1)</script></svg>',
            '<svg onload="alert(1)"><path d="M0 0"/></svg>',
            '<svg><foreignObject>HTML</foreignObject></svg>',
            '<svg><image href="https://example.com/track"/></svg>',
            '<svg><use href="https://example.com/track"/></svg>',
            '<svg><path fill="url(https://example.com/track)" d="M0 0"/></svg>',
            '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///secret">]><svg>&x;</svg>',
            '<svg><style>@import "remote";</style></svg>',
        ]:
            with self.subTest(svg=svg), self.assertRaises((ValueError, Exception)):
                pipeline.sanitize_svg(svg)

    def test_all_prepared_sources_are_passive_hashed_and_attributed(self):
        manifest = json.loads((ROOT / "public/illustrations/manifest.json").read_text(encoding="utf-8"))
        self.assertGreater(len(manifest["concepts"]), 1000)
        coverage = json.loads((ROOT / "public/illustrations/coverage.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(coverage["groups"]), 1000)
        for asset in manifest["assets"]:
            path = ROOT / "public" / asset["path"]
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), asset["sha256"], asset["id"])
            self.assertRegex(asset["revision"], r"^[0-9a-f]{40}$")
            self.assertIn(asset["license"], ["MIT", "Apache-2.0"])
            self.assertTrue(asset["attribution"])
            if path.suffix == ".svg":
                pipeline.sanitize_svg(path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
