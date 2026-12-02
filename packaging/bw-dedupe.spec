# PyInstaller spec for the standalone executables (Python is bundled inside).
# Build: pyinstaller packaging/bw-dedupe.spec
# Windows and macOS builds also bundle pywebview: pip install --require-hashes -r packaging/requirements-<os>.txt
import os
import sys

root = os.path.dirname(SPECPATH)
sys.path.insert(0, root)
from bwdedupe import __version__  # noqa: E402

a = Analysis(
    [os.path.join(root, "bw_dedupe.py")],
    pathex=[root],
    datas=[
        (os.path.join(root, "bwdedupe", "web"), "bwdedupe/web"),
        (os.path.join(root, "bwdedupe", "public_suffix_list.dat"), "bwdedupe"),
    ],
    excludes=["tkinter"],
)
pyz = PYZ(a.pure)

if sys.platform == "darwin":
    # An app bundle, so that double-clicking it opens no Terminal window.
    exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="bw-dedupe", console=False, upx=False)
    coll = COLLECT(exe, a.binaries, a.datas, name="bw-dedupe", upx=False)
    app = BUNDLE(coll, name="Bitwarden duplicate merger.app", bundle_identifier="io.github.thomlaurent.bw-dedupe",
                 info_plist={"CFBundleShortVersionString": __version__, "CFBundleVersion": __version__,
                             "NSHighResolutionCapable": True})
else:
    # No console window on Windows: the tool runs in its own window, or in the browser and quits from there.
    exe = EXE(pyz, a.scripts, a.binaries, a.datas, name="bw-dedupe", console=sys.platform != "win32", upx=False)
