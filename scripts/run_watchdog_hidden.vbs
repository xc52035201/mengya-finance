Set WshShell = CreateObject("WScript.Shell")
' UV pythonw.exe - real GUI binary, NO console window
UVPythonw = "C:\Users\j1735\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none\pythonw.exe"
Runner = "E:\Agent Soft\stock-site\scripts\run_with_venv.py"
Target = "E:\Agent Soft\stock-site\scripts\watchdog_silent.py"

WshShell.CurrentDirectory = "E:\Agent Soft\stock-site"
WshShell.Run """" & UVPythonw & """ """ & Runner & """ """ & Target & """", 0, False
