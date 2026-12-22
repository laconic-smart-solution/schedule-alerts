@echo off
schtasks /Change /TN "Schedule Alerts" /ENABLE >nul
schtasks /Run /TN "Schedule Alerts" >nul
echo The app is ON. Open http://localhost:3000 in a few seconds.
if not "%1"=="quiet" pause
