"""Regression checks for the file set distributed in the demo ZIP."""

import json
import re
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from package_demo import package_demo


class PackageTests(unittest.TestCase):
    def test_shell_and_manifest_references_are_packaged(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "demo.zip"
            package_demo(output)
            with ZipFile(output) as bundle:
                shell = bundle.read("index.html").decode()
                manifest = json.loads(bundle.read("manifest.webmanifest"))
                worker = bundle.read("service-worker.js").decode()
                referenced = set(re.findall(r'(?:href|src)="([^"]+)"', shell))
                referenced.update(icon["src"] for icon in manifest["icons"])
                precache = set(re.findall(r'"([^"]+)"', re.search(r"const SHELL = \[(.*?)\]", worker, re.S)[1]))
                files = set(bundle.namelist())
                self.assertEqual(precache, referenced | {"./", "index.html"})
                self.assertLessEqual(referenced | {"index.html", "service-worker.js", "server.py"}, files)
                self.assertFalse(any(name.startswith((".data/", ".git/")) for name in files))
                self.assertIsNone(bundle.testzip())
