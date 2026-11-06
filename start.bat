@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Project Alpha Launcher
cd /d "%~dp0"

echo ============================================
echo   Project Alpha - AI Visual Project OS
echo ============================================
echo.

set "PY=%~dp0server\.venv\Scripts\python.exe"
set "MODE=prod"

REM ---------------- 1. Python venv (first run only) ----------------
if not exist "%PY%" (
    echo [1/4] Creating Python environment...
    python -m venv server\.venv
    if errorlevel 1 (
        echo.
        echo ERROR: Python was not found. Install Python 3.11+ from
        echo        https://www.python.org/downloads/  ^(tick "Add Python to PATH"^)
        echo        then double-click this file again.
        echo.
        pause
        exit /b 1
    )
)

REM ---------------- 2. Backend dependencies (into the venv) ----------------
echo [2/4] Installing backend dependencies...
"%PY%" -m pip install -r server\requirements.txt --quiet --disable-pip-version-check

REM ---------------- 3. .env (first run only) ----------------
if not exist "server\.env" (
    copy /y server\.env.example server\.env >nul
    echo.
    echo   FIRST RUN: open  server\.env  and paste your Gemini keys:
    echo     GEMINI_KEYS=key1,key2,...,key10    ^<- all on one line, comma-separated
    echo   ^(Without a key it runs in demo "mock" mode.^)
    echo.
)

REM ---------------- 4. Frontend dependencies (first run only) ----------------
if not exist "web\node_modules" (
    echo [3/4] Installing frontend dependencies...
    pushd web
    call npm install
    popd
)

REM ---------------- 5. Production build (first run / after updates) ----------------
if not exist "web\out\index.html" (
    echo Building production bundle...
    pushd web
    call npm run build
    if errorlevel 1 (
        echo.
        echo   Build failed - starting in dev mode instead.
        set "MODE=dev"
    )
    popd
)

REM ---------------- 6. Launch ----------------
echo [4/4] Starting Project Alpha...

netstat -ano | findstr /C:":8000 " | findstr "LISTENING" >nul
if not errorlevel 1 (
    echo   Backend already running on :8000 - skipping
) else (
    start "Project Alpha API (8000)" /D "%~dp0server" cmd /k ".venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
    echo   Backend starting on :8000
)

if "!MODE!"=="dev" goto devweb

echo   Serving app from :8000 ^(single port^)
goto waitapi

:devweb
netstat -ano | findstr /C:":3000 " | findstr "LISTENING" >nul
if not errorlevel 1 (
    echo   Frontend already running on :3000 - skipping
) else (
    start "Project Alpha Web (3000)" /D "%~dp0web" cmd /k "npm run dev"
    echo   Frontend starting on :3000
)

:waitapi
echo.
echo  Waiting for backend...
set /a tries=0
:waitapiloop
set /a tries+=1
curl.exe -s -o nul --max-time 2 http://localhost:8000/api/health
if not errorlevel 1 goto opened
if %tries% geq 60 goto opened
timeout /t 1 /nobreak >nul
goto waitapiloop

:opened
if "!MODE!"=="prod" (
    start "" "http://localhost:8000"
) else (
    start "" "http://localhost:3000"
)

REM ---------------- 8. Desktop shortcut (first run only) ----------------
powershell -NoProfile -Command "$p=[Environment]::GetFolderPath('Desktop')+'\Project Alpha.lnk'; if(-not (Test-Path $p)){ $ws=New-Object -ComObject WScript.Shell; $s=$ws.CreateShortcut($p); $s.TargetPath='%~dp0start.bat'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='shell32.dll,167'; $s.Save() }" >nul 2>nul

echo.
if "!MODE!"=="prod" (
    echo  Project Alpha is running:  http://localhost:8000   ^(Launched a desktop shortcut: "Project Alpha"^)
    echo  To update the app later, run  build.bat  ^(rebuilds the bundle^).
    echo.
    echo  To stop: close the "Project Alpha API" window ^(or use Task Manager if hidden^).
) else (
    echo  Project Alpha is running:  http://localhost:3000   ^(dev mode^)
    echo  Backend API:       http://localhost:8000/api/health
    echo.
    echo  To stop: close the two "Project Alpha" windows ^(or skip "already running" ones^).
)
echo.
pause