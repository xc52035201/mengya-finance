"""
Hermes venv path setup - adds the Hermes venv site-packages to sys.path.
Use this as the first import before importing any Hermes packages.
"""
import sys
import site
import os

VENV_PATH = r"C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv"
SITE_PACKAGES = os.path.join(VENV_PATH, "Lib", "site-packages")

if SITE_PACKAGES not in sys.path:
    sys.path.insert(0, SITE_PACKAGES)
    # Also mark the venv as active so .pth files work
    site.addsitedir(SITE_PACKAGES)
