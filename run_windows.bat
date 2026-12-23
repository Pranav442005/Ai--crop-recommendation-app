@echo off
setlocal
cd /d "%~dp0"
title Kisan Mitra
if not exist "kisan_mitra_backend\config.py" copy /y "kisan_mitra_backend\config.example.py" "kisan_mitra_backend\config.py" >nul
if not exist ".venv\Scripts\python.exe" (
  echo Creating your local Python environment...
  where py >nul 2>&1
  if errorlevel 1 (
    python -m venv .venv
  ) else (
    py -3 -m venv .venv
  )
  if errorlevel 1 goto fail
)
set "PY=.venv\Scripts\python.exe"
"%PY%" -c "import sys; assert sys.version_info >= (3,11)" 2>nul
if errorlevel 1 (
  echo Please use Python 3.11 or newer. Python 3.13 is recommended.
  goto fail
)
"%PY%" -c "import flask,pymongo,dns,requests,PIL,waitress" >nul 2>&1
if errorlevel 1 (
  echo Installing packages. Internet access is needed for this step.
  "%PY%" -m pip install -r "kisan_mitra_backend\requirements.txt"
  if errorlevel 1 goto fail
)
echo Settings are in kisan_mitra_backend\config.py
echo Keep this window open while using Kisan Mitra.
"%PY%" "kisan_mitra_backend\app.py"
if errorlevel 1 goto fail
exit /b 0
:fail
echo.
echo Could not start Kisan Mitra. Check the error above and the README.
pause
exit /b 1
