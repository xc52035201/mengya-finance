"""投资笔记 — 统一启动脚本
用法:  python serve.py           # 启动后端（前台）
       python serve.py --daemon  # 启动后端（后台无窗口，Windows用pythonw.exe）
"""
import sys
import os
import subprocess

BACKEND_DIR = os.path.join(os.path.dirname(__file__), "backend")

def start_foreground():
    os.chdir(BACKEND_DIR)
    import uvicorn
    from main import app
    uvicorn.run(app, host="0.0.0.0", port=8000)

def start_daemon():
    pythonw = os.path.join(os.path.dirname(sys.executable), "pythonw.exe")
    if not os.path.exists(pythonw):
        pythonw = sys.executable  # fallback
    subprocess.Popen(
        [pythonw, "-c", f"""
import os, sys
os.chdir({BACKEND_DIR!r})
sys.path.insert(0, {BACKEND_DIR!r})
from main import app
import uvicorn
uvicorn.run(app, host='0.0.0.0', port=8000)
"""],
        creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NO_WINDOW,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL,
    )
    print(f"✅ 后端已后台启动 (port 8000)")

if __name__ == "__main__":
    if "--daemon" in sys.argv:
        start_daemon()
    else:
        start_foreground()
