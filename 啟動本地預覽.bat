@echo off
chcp 65001 >nul
echo 正在啟動「三分力學七分甜」本地網頁伺服器...
start "" http://localhost:8080/
powershell -ExecutionPolicy Bypass -File "%~dp0start-local.ps1" -Port 8080
pause
