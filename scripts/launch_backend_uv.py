"""Launch stock site backend using UV pythonw.exe (no console window, no UV fork)."""
import sys, os

# pythonw.exe has no stdout/stderr - provide dummy to avoid uvicorn crash
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w")

sys.path.insert(0, r"C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv\Lib\site-packages")
backend_dir = r"E:\Agent Soft\stock-site\backend"
sys.path.insert(0, backend_dir)
os.chdir(backend_dir)

from main import app
import uvicorn
uvicorn.run(app, host="0.0.0.0", port=8000, log_config=None)
