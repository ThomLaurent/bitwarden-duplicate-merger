"""Build the demo that runs in a browser, without installing anything: the tool's own code under Pyodide.

The page is the window's page (bwdedupe.window.page) and calls the same bridge, served by
Python compiled to WebAssembly instead of pywebview. Only the demo vault is offered.

Usage: python tools/web-demo.py <output dir> [--pyodide URL] [--bundle URL]
Writes index.html and bwdedupe.json. Pyodide is expected at --pyodide (default: pyodide/ next to the page).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from bwdedupe import window  # noqa: E402

BOOT = r'''
import sys, tempfile, threading, types
from pathlib import Path
# No threads in the browser: background work runs inline.
threading.Thread.start = lambda self: self.run()
# Only used to download bw, which the demo never does.
sys.modules["ssl"] = types.ModuleType("ssl")
sys.path.insert(0, "/app")
from bwdedupe.server import App, Places
from bwdedupe.window import Bridge
import json
folder = Path(tempfile.mkdtemp())
app = App(None, "", lock_on_quit=False, places=lambda demo: Places(folder / "work.json", folder / "reports"))
app.choose("demo")
bridge = Bridge(app)

def call(method, path, body):
    return json.dumps(bridge.call(method, path, json.loads(body) if body else None))
'''

# Nothing to quit and no folder to show in a browser tab.
CSS = '.top .ibtn[aria-label="Quit"], .reportbar .ibtn[aria-label^="Show the file"] { display: none; }'

SHIM = '''<script src="%(pyodide)spyodide.js"></script>
<script>
(async () => {
  document.querySelector(".splash").textContent = "Loading the demo (about 14 MB the first time)\\u2026";
  const py = await loadPyodide({ indexURL: %(pyodide_js)s });
  const files = await (await fetch(%(bundle_js)s)).json();
  for (const [path, text] of Object.entries(files)) {
    const full = "/app/" + path;
    py.FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
    py.FS.writeFile(full, text);
  }
  py.runPython(%(boot)s);
  const pycall = py.globals.get("call");
  const call = (method, path, body) => JSON.parse(pycall(method, path, body == null ? "" : JSON.stringify(body)));
  window.pywebview = { api: { call: async (method, path, body) => {
    if (path === "/api/report/open") {
      // The report in a new tab, to print it or keep it.
      const res = call("GET", "/api/report?run=" + encodeURIComponent(body.run));
      if (res.status === 200) open(URL.createObjectURL(new Blob([res.data], { type: "text/html" })));
      return { status: res.status, data: res.status === 200 ? {} : res.data };
    }
    return call(method, path, body);
  } } };
  dispatchEvent(new Event("pywebviewready"));
})().catch((err) => { document.querySelector("#app").textContent = "The demo could not start: " + err; });
</script>'''


def js(value) -> str:
    return json.dumps(value).replace("</", "<\\/")


def build(out: Path, pyodide: str = "pyodide/", bundle: str = "bwdedupe.json") -> None:
    package = ROOT / "bwdedupe"
    files = {p.relative_to(ROOT).as_posix(): p.read_text(encoding="utf-8")
             for p in sorted(package.rglob("*"))
             if p.is_file() and p.suffix in {".py", ".dat"} and "__pycache__" not in p.parts}
    shim = SHIM % {"pyodide": pyodide, "pyodide_js": js(pyodide), "bundle_js": js(bundle), "boot": js(BOOT)}
    html = window.page().replace("</style>", CSS + "</style>", 1).replace("</body>", shim + "\n</body>", 1)
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(html, encoding="utf-8")
    (out / "bwdedupe.json").write_text(json.dumps(files), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("out", type=Path)
    parser.add_argument("--pyodide", default="pyodide/", help="URL of the Pyodide folder, ending with /")
    parser.add_argument("--bundle", default="bwdedupe.json", help="URL the page loads the tool's files from")
    args = parser.parse_args()
    build(args.out, args.pyodide, args.bundle)


if __name__ == "__main__":
    main()
