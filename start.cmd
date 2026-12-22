@echo off
cd /d "%~dp0"
set "PATH=%ProgramFiles%\nodejs;%PATH%"
if not exist node_modules call npm.cmd install --omit=dev
call npm.cmd start
pause
