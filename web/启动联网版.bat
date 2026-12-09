@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js was not found.
  echo The online version needs Node.js 18 or newer: https://nodejs.org/
  echo The offline version still works from the offline launcher.
  echo.
  pause
  exit /b 1
)
start "Stellar Atlas Online" /D "%~dp0" cmd /k node server.js
timeout /t 2 >nul
start "" "http://127.0.0.1:8787/"
exit /b 0