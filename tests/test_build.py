import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class BuildTest(unittest.TestCase):
    def test_demo_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "index.html"
            r = subprocess.run(
                [sys.executable, str(ROOT / "build.py"), "--out", str(out)],
                capture_output=True,
                text=True,
            )
            self.assertEqual(r.returncode, 0, r.stderr)
            html = out.read_text(encoding="utf-8")
            self.assertIn("示例：研究计划讨论", html)
            self.assertNotIn("/*__", html)

    def test_missing_data_is_friendly_error(self):
        r = subprocess.run(
            [sys.executable, str(ROOT / "build.py"), "--data", "nope.json"],
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("input not found", r.stderr + r.stdout)
        self.assertNotIn("Traceback", r.stderr)

    def test_invalid_snapshot_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            bad = Path(tmp) / "bad.json"
            bad.write_text(
                '{"workspaces": [{"id": "x", "threads": [{"id": "t",'
                ' "messages": [{"role": "system", "text": "hi"}]}]}]}',
                encoding="utf-8",
            )
            r = subprocess.run(
                [sys.executable, str(ROOT / "build.py"), "--data", str(bad)],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("role not in user/assistant", r.stderr + r.stdout)

    def test_privacy_warning_only_for_non_demo(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            snap = tmp / "snap.local.json"
            snap.write_text(
                (ROOT / "examples" / "demo.json").read_text(encoding="utf-8"),
                encoding="utf-8",
            )
            r = subprocess.run(
                [sys.executable, str(ROOT / "build.py"),
                 "--data", str(snap), "--out", str(tmp / "out.html")],
                capture_output=True, text=True,
            )
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("隐私警告", r.stderr)
            r = subprocess.run(
                [sys.executable, str(ROOT / "build.py"),
                 "--out", str(tmp / "demo.html")],
                capture_output=True, text=True,
            )
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertNotIn("隐私警告", r.stderr)

    def test_no_private_export_files_in_repo(self):
        for name in ("chats.json", "turns.jsonl", "bodies.jsonl"):
            self.assertFalse((ROOT / name).exists(), f"{name} must not be committed")


if __name__ == "__main__":
    unittest.main()
