@echo off
cd /d "%~dp0"
schtasks /Change /TN "Schedule Alerts" /DISABLE >nul
schtasks /End /TN "Schedule Alerts" >nul 2>&1
if exist data\app.pid for /f %%p in (data\app.pid) do taskkill /F /FI "PID eq %%p" /FI "IMAGENAME eq node.exe" >nul
if exist data\app.pid del data\app.pid
echo The app is OFF. No alerts are sent until you run turn-on.cmd.
if not "%1"=="quiet" pause
