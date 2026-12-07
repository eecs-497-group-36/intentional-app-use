#!/usr/bin/env python3
"""Build a clean Kaizen demo ZIP from the runtime files."""

import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parent
DEMO_FILES = (
    "index.html",
    "kaizen.css",
    "nature.css",
    "app.js",
    "manifest.webmanifest",
    "service-worker.js",
    "assets/pip-panda.png",
    "assets/kaizen-icon-192.png",
    "assets/kaizen-icon-512.png",
    "server.py",
    "README.txt",
)


def package_demo(output: Path) -> None:
    """Archive only the distributable files, with index.html at the ZIP root."""
    for name in DEMO_FILES:
        if not (ROOT / name).is_file():
            raise FileNotFoundError(name)
    with ZipFile(output, mode="x", compression=ZIP_DEFLATED) as bundle:
        for name in DEMO_FILES:
            bundle.write(ROOT / name, name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Path to a new ZIP file")
    package_demo(parser.parse_args().output)
