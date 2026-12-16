@echo off
setlocal
cd /d "%~dp0"
title Watchkeeper - The Last Caretaker
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Watchkeeper requires Node.js 20 or newer. Get the LTS version at nodejs.org.
  pause
  exit /b 1
)
node.exe server.cjs
if errorlevel 1 pause

