@echo off
for %%I in ("%~dp0..\..") do set "ROOT=%%~fI"
cd /d "%ROOT%"
where py >nul 2>nul
if %errorlevel%==0 (set "PY=py") else (set "PY=python")
%PY% -c "import socket; s=socket.socket(); s.settimeout(0.5); s.connect(('127.0.0.1', 8000)); s.close()" 2>nul
if errorlevel 1 (
  start /min "Giraparola Server" %PY% "%ROOT%\server.py"
  timeout /t 2 /nobreak >nul
)
start "" "http://localhost:8000"