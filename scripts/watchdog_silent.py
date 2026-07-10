"""
Stock Site Watchdog - Silent version for pythonw.exe
Checks if the backend is healthy and restarts it if not.
"""
import os
import sys
import subprocess
import time
import urllib.request
import urllib.error
import datetime

BACKEND_DIR = r"E:\Agent Soft\stock-site\backend"
HEALTH_URL = "http://localhost:8000/api/health"
LOG_FILE = r"E:\Agent Soft\stock-site\watchdog_keepalive.log"
MAIN_SCRIPT = "main.py"

def log(msg):
    with open(LOG_FILE, "a", encoding="utf-8") as f:
        f.write(f"{datetime.datetime.now()} [WD] {msg}\n")

def check_health():
    try:
        req = urllib.request.Request(HEALTH_URL)
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status == 200
    except Exception:
        return False

def kill_old_backend():
    try:
        result = subprocess.run(
            ['tasklist', '/fi', 'imagename eq python.exe', '/fo', 'csv', '/nh'],
            capture_output=True, text=True, timeout=10
        )
        for line in result.stdout.strip().split('\n'):
            if not line.strip():
                continue
            parts = line.strip().split(',')
            if len(parts) >= 2:
                pid = parts[1].strip('"')
                try:
                    proc = subprocess.run(
                        ['wmic', 'process', 'where', f'processid={pid}', 'get', 'commandline'],
                        capture_output=True, text=True, timeout=5
                    )
                    if 'main.py' in proc.stdout:
                        subprocess.run(['taskkill', '/f', '/pid', pid],
                                     capture_output=True, timeout=5)
                        log(f"已杀掉旧进程 PID={pid}")
                except Exception:
                    pass
    except Exception as e:
        log(f"杀进程时出错: {e}")

def start_backend():
    """使用 VBS 启动后端，完全隐藏窗口"""
    vbs_path = os.path.join(os.path.dirname(__file__), "start_backend_hidden.vbs")
    subprocess.run(
        ["wscript.exe", "//B", vbs_path],
        capture_output=True, timeout=10
    )
    log("后端已重启")

def main():
    if check_health():
        return 0
    
    log("后端无响应，准备重启...")
    kill_old_backend()
    time.sleep(2)
    start_backend()
    return 0

if __name__ == "__main__":
    sys.exit(main())
