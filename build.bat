@echo off
setlocal EnableExtensions
title Project Alpha - Rebuild
cd /d "%~dp0"

echo ============================================
echo   Project Alpha - Rebuild production bundle
echo ============================================
echo.

if not exist "web\node_modules" (
    echo Installing frontend dependencies...
    pushd web
    call npm install
    if errorlevel 1 (
        echo npm install failed.
        pause
        exit /b 1
    )
    popd
)

echo Building...
pushd web
call npm run build
set "RESULT=%errorlevel%"
popd

if not "%RESULT%"=="0" (
    echo.
    echo Build FAILED - see messages above.
    pause
    exit /b 1
)

echo.
echo Build complete.  Double-click  start.bat  to launch Project Alpha.
echo.
pause