"""Run functional checks in headless Edge or Chrome with isolated browser workspaces."""
import argparse
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app


def browser_fixture():
    """Inline the application for an isolated browser test without a running service."""
    static = app.ROOT / "static"
    page = (static / "index.html").read_text(encoding="utf-8")
    page = re.sub(r'<link[^>]+>', '', page)
    page = re.sub(r'<script[^>]+></script>', '', page)
    css = (static / "style.css").read_text(encoding="utf-8-sig")
    page = page.replace("</head>", "<style>" + css + "</style></head>")
    store = (static / "local-store.js").read_text(encoding="utf-8")
    store = store.replace("location.protocol === 'file:'", "true").replace("localStorage.", "testStorage.")
    store = store.replace("const initial={products:[],sales:[],movements:[],voided_sales:[],sale_events:[]}", "const initial=seedFixture()")
    fixtures = Path(__file__).with_name("fixtures.js").read_text(encoding="utf-8")
    store = "const testStorage = {getItem(k){return this[k] || null}, setItem(k,v){this[k]=v}};\n" + store
    script = (static / "app.js").read_text(encoding="utf-8")
    return page.replace("</body>", "<script>" + fixtures + "</script><script>" + store + "</script><script>" + script + "</script></body>")


def find_browser():
    for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles"),
                 os.environ.get("LOCALAPPDATA")):
        if base:
            for rel in ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"):
                candidate = Path(base) / rel
                if candidate.is_file():
                    return str(candidate)
    return shutil.which("msedge") or shutil.which("google-chrome") or shutil.which("chromium")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", default=find_browser())
    args = parser.parse_args()
    if not args.browser:
        parser.error("Provide the path to Edge or Chrome with --browser.")
    success = True
    work = app.ROOT / ".browser-test-work"
    work.mkdir(exist_ok=True)
    for width in (1440, 390):
        with tempfile.TemporaryDirectory(dir=work, ignore_cleanup_errors=True) as tmp:
            fixture = Path(tmp) / "runner.html"
            runner = Path(__file__).with_name("browser_runner.html").read_text(encoding="utf-8")
            runner = runner.replace("APP_SOURCE_PLACEHOLDER", json.dumps(browser_fixture()).replace("<", "\\u003c"))
            runner = runner.replace("new URLSearchParams(location.search).get('width')||'1200'", repr(str(width)))
            fixture.write_text(runner, encoding="utf-8")
            try:
                proc = subprocess.run([args.browser, "--headless=new", "--disable-gpu",
                    "--no-first-run", f"--user-data-dir={tmp}/profile", "--virtual-time-budget=20000",
                    "--dump-dom", fixture.as_uri()], capture_output=True, text=True, timeout=45)
            except subprocess.TimeoutExpired:
                print(f"{width}px: browser timed out")
                success = False
                continue
            match = re.search(r'<pre id="result">(.*?)</pre>', proc.stdout, re.S)
            if not match:
                print(f"{width}px: browser did not return a result (exit {proc.returncode})")
                success = False
                continue
            result = json.loads(html.unescape(match.group(1)))
            print(f"{width}px: {result['status']} ({len(result['checks'])} checks)")
            if result["status"] != "PASS":
                print(result.get("error"))
                success = False
    return 0 if success else 1


if __name__ == "__main__":
    sys.exit(main())
