' Start Hermes QQ Bot Gateway at Windows boot
' Uses: pythonw.exe + launch_gateway_uv.py (no console window, no UV fork)
' Called from: HKCU\Software\Microsoft\Windows\CurrentVersion\Run\HermesGateway
'
' This VBS is kept as backup reference; the primary startup is
' now via registry Run key directly pointing to pythonw.exe.
' But keep VBS as a fallback - launch it with 15s delay after boot.

Set WshShell = CreateObject("WScript.Shell")
Q = Chr(34)

' Use venv pythonw.exe (real GUI binary, no console flash)
pythonw = "C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv\Scripts\pythonw.exe"
target  = "E:\Agent Soft\stock-site\scripts\launch_gateway_uv.py"

' Set environment variables
Set WshEnv = WshShell.Environment("PROCESS")
WshEnv("HERMES_HOME") = "C:\Users\j1735\AppData\Local\hermes"
WshEnv("HERMES_GATEWAY_DETACHED") = "1"

' Start with wait-on-failure logic (0 = hidden window)
WshShell.CurrentDirectory = "C:\Users\j1735\AppData\Local\hermes"
WshShell.Run Q & pythonw & Q & " " & Q & target & Q, 0, False
