#!/bin/bash
# macOS double-click launcher.  macOS opens .command files in Terminal and
# runs them, which is the closest that OS gets to a double-clickable exe.
# All the real work lives in install.sh; this file just finds it, because
# Terminal starts in $HOME and a relative path would go looking for the
# project in the wrong place.
cd "$(dirname "$0")" || exit 1
bash ./install.sh
echo
echo "You can close this window now (or press any key)."
read -r -n 1 -s
