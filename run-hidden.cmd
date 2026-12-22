@echo off
rem Started by the Windows task "Schedule Alerts". To start the app by hand, use start.cmd.
cd /d "%~dp0"
"%ProgramFiles%\nodejs\node.exe" --env-file-if-exists=.env src/server.js > data\app.log 2>&1
