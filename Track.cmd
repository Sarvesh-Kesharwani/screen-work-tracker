@echo off
setlocal
set "TRACKER_DIR=D:\2. Projects\1. screen-work-tracker"
set "ELECTRON=%TRACKER_DIR%\node_modules\electron\dist\electron.exe"

if not exist "%ELECTRON%" (
  pushd "%TRACKER_DIR%"
  call npm exec electron -- --version >nul 2>&1
  popd
)

if not exist "%ELECTRON%" (
  echo Vantage could not download Electron.
  echo Run: cd /d "%TRACKER_DIR%" ^&^& npm install
  exit /b 1
)

start "" "%ELECTRON%" "%TRACKER_DIR%"
exit /b 0
