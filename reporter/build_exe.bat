@echo off
REM PPLE Reporter v1 — Windows par exe banane ke liye (Python 3.10+ chahiye)
cd /d %~dp0
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m PyInstaller --noconfirm --onefile --noconsole --name PPLE_Reporter --icon icon.ico pple_reporter.py
echo.
echo Taiyaar: dist\PPLE_Reporter.exe
pause
