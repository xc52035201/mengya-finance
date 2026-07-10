"""
Universal launcher: runs any Python script with Hermes venv packages.
Usage: pythonw.exe run_with_venv.py <script_path> [args...]

Adds the Hermes venv site-packages to sys.path, then runs the target script.
"""
import sys
import os
import runpy

# Add Hermes venv site-packages
venv_sp = r"C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv\Lib\site-packages"
if venv_sp not in sys.path:
    sys.path.insert(0, venv_sp)

if len(sys.argv) < 2:
    print("Usage: pythonw.exe run_with_venv.py <script_path> [args...]")
    sys.exit(1)

script_path = os.path.abspath(sys.argv[1])
script_dir = os.path.dirname(script_path)
sys.argv = sys.argv[1:]  # Pass remaining args to the target script

# Change to script's directory
os.chdir(script_dir)

# Run the target script
runpy.run_path(script_path, run_name="__main__")
