Set WshShell = CreateObject("WScript.Shell")
Q = Chr(34)
UVPy = "C:\Users\j1735\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none\pythonw.exe"
' Test: write to a file
WshShell.Run Q & UVPy & Q & " -c ""open('E:\\Agent Soft\\stock-site\\scripts\\uv_test2.txt','w').write('OK2')""", 0, True
