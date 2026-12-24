@echo off
title BugScoutWeb Launcher
echo ====================================================
echo   Menjalankan BugScoutWeb (Backend + Frontend)
echo ====================================================
echo Pastikan MariaDB / MySQL (Laragon / XAMPP) sudah menyala!
echo.

start "BugScoutWeb - Backend API (Port 4000)" cmd /k "cd /d %~dp0backend && npm.cmd start"
timeout /t 2 /nobreak >nul
start "BugScoutWeb - Frontend Web (Port 5173)" cmd /k "cd /d %~dp0frontend && npm.cmd run dev"

echo.
echo Backend API  : http://localhost:4000
echo Frontend Web : http://localhost:5173
echo.
pause
