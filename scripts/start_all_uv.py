"""
Start Hermes gateway using UV pythonw.exe (no console window).
Also starts the stock site backend.
"""
import sys
import os

# Step 1: Add Hermes venv to path BEFORE any other imports
HERMES_VENV = r"C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv"
SITE_PACKAGES = os.path.join(HERMES_VENV, "Lib", "site-packages")
if SITE_PACKAGES not in sys.path:
    sys.path.insert(0, SITE_PACKAGES)

# Step 2: Run the gateway
os.chdir(r"C:\Users\j1735\AppData\Local\hermes")
from hermes_cli.main import gateway_run
import asyncio
asyncio.run(gateway_run())
