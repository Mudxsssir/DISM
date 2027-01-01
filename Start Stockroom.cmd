@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto python
py -3 app.py --desktop
goto done
:python
python app.py --desktop
:done
if errorlevel 1 pause
