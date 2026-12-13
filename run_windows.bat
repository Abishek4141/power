@echo off
setlocal
cd /d "%~dp0"

echo ==========================================
echo       POWER HOUSE - Starting Website
echo ==========================================

where py >nul 2>nul
if errorlevel 1 (
  echo Python launcher was not found.
  echo Install Python 3.10+ and enable "Add Python to PATH".
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
  echo Creating Python virtual environment...
  py -m venv .venv
  if errorlevel 1 goto failed
)

call ".venv\Scripts\activate.bat"
echo Installing required packages...
python -m pip install -r requirements.txt
if errorlevel 1 goto failed

echo.
echo Website: http://127.0.0.1:8000
echo API docs: http://127.0.0.1:8000/docs
echo Keep this window open while using the website.
echo Press Ctrl+C to stop the server.
echo.
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo Something went wrong. Check the message above.
pause
exit /b 1
