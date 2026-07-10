Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "E:\Agent Soft\stock-site"
WshShell.Run """C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv\Scripts\pythonw.exe"" auto_import.py", 0, False
