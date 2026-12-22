@echo off
cd /d "%~dp0"
echo Sending a test email...
"%ProgramFiles%\nodejs\node.exe" --env-file-if-exists=.env src/send-test-email.js
if not "%1"=="quiet" pause
