"""Launch Hermes gateway using pythonw.exe (no console window, no UV fork).

Uses subprocess so the gateway runs in its OWN process space and does not
compete with the desktop GUI for concurrent_log_handler locks.

CRITICAL: Uses the venv's pythonw.exe (NOT python.exe) so there is NEVER
a console window. Sets PYTHONPATH so pythonw.exe can find Hermes
dependencies installed in the venv.
"""
import sys, os, subprocess

# pythonw.exe has no stdout - provide dummy
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w")

# === Determine paths ===
venv_dir = r"C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv"
venv_pythonw = os.path.join(venv_dir, "Scripts", "pythonw.exe")
venv_site = os.path.join(venv_dir, "Lib", "site-packages")
hermes_dir = r"C:\Users\j1735\AppData\Local\hermes"

# === Prevent duplicate instances ===
lock_file = os.path.expanduser("~/.hermes/gateway_uv.lock")
if os.path.exists(lock_file):
    try:
        with open(lock_file) as f:
            old_pid = int(f.read().strip())
        subprocess.run(["taskkill", "/F", "/PID", str(old_pid)],
                       capture_output=True, timeout=5)
    except Exception:
        pass

# Check if pythonw.exe works
if not os.path.exists(venv_pythonw):
    # Fallback: try UV's system pythonw.exe
    venv_pythonw = r"C:\Users\j1735\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none\pythonw.exe"

if not os.path.exists(venv_pythonw):
    print("ERROR: Cannot find pythonw.exe", file=sys.stderr)
    sys.exit(1)

# === Strip stale platform env vars ===
_stale_prefixes = ["WEIXIN_", "FEISHU_", "LARK_", "WX_"]
for _k in list(os.environ.keys()):
    if any(_k.startswith(p) for p in _stale_prefixes):
        del os.environ[_k]

# Set PYTHONPATH so pythonw.exe can find venv packages
env = os.environ.copy()
existing = env.get("PYTHONPATH", "")
env["PYTHONPATH"] = (venv_site + ";" + existing) if existing else venv_site
env["HERMES_HOME"] = hermes_dir
env["HERMES_GATEWAY_DETACHED"] = "1"

# Clean stale concurrent_log_handler lock files for gateway.log only
logs_dir = os.path.join(hermes_dir, "logs")
os.makedirs(logs_dir, exist_ok=True)
for fname in os.listdir(logs_dir):
    if fname.startswith(".__") and "gateway" in fname:
        try:
            os.remove(os.path.join(logs_dir, fname))
        except OSError:
            pass

# Remove old-style gateway_state.json that may confuse things
state_file = os.path.join(hermes_dir, "logs", "gateway_state.json")
if os.path.exists(state_file):
    try:
        os.remove(state_file)
    except OSError:
        pass

# === Launch gateway as a SUBPROCESS using pythonw.exe ===
# pythonw.exe + -m + PYTHONPATH = no console window, all deps available
proc = subprocess.Popen(
    [venv_pythonw, "-m", "hermes_cli.main", "gateway", "run", "--replace"],
    cwd=hermes_dir,
    env=env,
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
    creationflags=subprocess.CREATE_NO_WINDOW,
)

# Write child PID to lock file so next launch can kill it
with open(lock_file, "w") as f:
    f.write(str(proc.pid))
