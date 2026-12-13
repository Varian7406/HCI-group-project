# PyInstaller recipe for a double-click app (Windows .exe / macOS .app / Linux binary).
# Build with packaging/build.py or the "Build apps" GitHub workflow.
# Run from the repo root:  pyinstaller packaging/p11.spec --noconfirm
import sys

block_cipher = None
a = Analysis(
    ["../tools/serve.py"],
    pathex=[".."],
    datas=[("../assets", "assets"), ("../webapp/static", "webapp/static")],
    hiddenimports=["uvicorn.logging", "uvicorn.loops.auto", "uvicorn.protocols.http.auto",
                   "uvicorn.protocols.websockets.auto", "uvicorn.lifespan.on", "webapp.server"],
)
pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="P11", console=True)
coll = COLLECT(exe, a.binaries, a.zipfiles, a.datas, name="P11")
if sys.platform == "darwin":
    app = BUNDLE(coll, name="P11.app", bundle_identifier="uk.ac.p11.onestep")
