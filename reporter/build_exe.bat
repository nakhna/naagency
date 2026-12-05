@echo off
REM Naina Reporter v1 — Windows par exe banane ke liye (Python 3.10+ chahiye)
cd /d %~dp0
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m PyInstaller --noconfirm --onefile --noconsole --name Naina_Reporter --icon icon.ico naina_reporter.py
echo.
echo Taiyaar: dist\Naina_Reporter.exe
pause
