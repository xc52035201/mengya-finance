Set WshShell = CreateObject("WScript.Shell")
Q = Chr(34)

' Paths
VenvPythonw = "C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv\Scripts\pythonw.exe"
Args = "-m hermes_cli.main gateway run --replace"

' Set environment
Set WshEnv = WshShell.Environment("PROCESS")
WshEnv("HERMES_HOME") = "C:\Users\j1735\AppData\Local\hermes"
WshEnv("PYTHONIOENCODING") = "utf-8"
WshEnv("HERMES_GATEWAY_DETACHED") = "1"
WshEnv("VIRTUAL_ENV") = "C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv"
WshEnv("PATH") = "C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv\Scripts;" & WshEnv("PATH")

' Start gateway - window style 0 = hidden
WshShell.CurrentDirectory = "C:\Users\j1735\AppData\Local\hermes"
WshShell.Run Q & VenvPythonw & Q & " " & Args, 0, False
