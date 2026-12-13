"""Build the standalone app for the OS you are on:  python packaging/build.py

Windows -> dist/P11/P11.exe      macOS -> dist/P11.app (+ P11.dmg)      Linux -> dist/P11/P11
PyInstaller cannot cross-compile, so run this on each OS (or let the
"Build apps" GitHub workflow do all three).
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-r", "requirements.txt", "pyinstaller"], cwd=ROOT)
    subprocess.check_call([sys.executable, "-m", "PyInstaller", "packaging/p11.spec", "--noconfirm"], cwd=ROOT)
    if sys.platform == "darwin":
        subprocess.check_call(["hdiutil", "create", "-volname", "P11", "-srcfolder", "dist/P11.app",
                               "-ov", "-format", "UDZO", "dist/P11.dmg"], cwd=ROOT)
    print("Built into", ROOT / "dist")


if __name__ == "__main__":
    main()
