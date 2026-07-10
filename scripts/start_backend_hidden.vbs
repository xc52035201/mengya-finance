Set WshShell = CreateObject("WScript.Shell")
Q = Chr(34)
UVPy = "C:\Users\j1735\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none\pythonw.exe"
Target = "E:\Agent Soft\stock-site\scripts\launch_backend_uv.py"
WshShell.Run Q & UVPy & Q & " " & Q & Target & Q, 0, False
