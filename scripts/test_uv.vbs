Set WshShell = CreateObject("WScript.Shell")
UVPythonw = "C:\Users\j1735\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none\pythonw.exe"
' Test: run a simple Python script that creates a file
WshShell.Run """" & UVPythonw & """ -c ""import sys; open('E:\Agent Soft\stock-site\scripts\uv_test.txt', 'w').write('OK: ' + sys.executable)""", 0, False
