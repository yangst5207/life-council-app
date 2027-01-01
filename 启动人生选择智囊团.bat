@echo off
chcp 65001 >nul
setlocal
set "PORT=4173"
set "BASE=http://127.0.0.1:%PORT%/"

powershell -NoProfile -Command "try { $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 '%BASE%'; exit 0 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto open

cd /d "%~dp0"
set "PY=C:\Users\admin\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
if exist "%PY%" (
  powershell -NoProfile -Command "Start-Process -WindowStyle Hidden -FilePath '%PY%' -ArgumentList '-m','http.server','%PORT%','--bind','127.0.0.1','--directory','.'"
) else (
  start "" /min python -m http.server %PORT% --bind 127.0.0.1 --directory "."
)

timeout /t 2 /nobreak >nul

:open
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  start "" "%EDGE%" --app=%BASE%
) else (
  start "" "%BASE%"
)
exit /b 0
