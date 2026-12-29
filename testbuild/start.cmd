@echo off
rem Paste the two test values right after the = signs, save this file, then double-click it.
set "HOPE_CLERK_PUBLISHABLE_KEY="
set "HOPE_SERVER_URL="

if not defined HOPE_CLERK_PUBLISHABLE_KEY goto blank
if not defined HOPE_SERVER_URL goto blank
start "" "%~dp0Hope.exe"
exit /b 0

:blank
echo Open this file in Notepad and paste the two test values first.
echo Whoever sent you this build has them.
pause
exit /b 1
