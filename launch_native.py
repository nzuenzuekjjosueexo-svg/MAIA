"""Point d'entrée autonome pour lancer l'application native MAIA (Windows / PyInstaller)."""

from __future__ import annotations

import sys

from maia_desktop.app import main

if __name__ == "__main__":
    sys.exit(main())
