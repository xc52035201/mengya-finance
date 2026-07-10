Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "E:\Agent Soft\stock-site"
WshShell.Run """C:\Users\j1735\AppData\Local\hermes\hermes-agent\venv\Scripts\pythonw.exe"" serve.py --daemon", 0, False
