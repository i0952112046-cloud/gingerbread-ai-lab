@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
set "GIT="
for /d %%D in ("%LOCALAPPDATA%\GitHubDesktop\app-*") do (
  if exist "%%D\resources\app\git\cmd\git.exe" set "GIT=%%D\resources\app\git\cmd\git.exe"
)
if "%GIT%"=="" (
  echo 找不到 GitHub Desktop 內建 git.exe，請改用 GitHub Desktop 介面推送。
  pause
  exit /b 1
)
set "SRC=%~dp0"
set "DST=C:\Users\user\Documents\GitHub\gingerbread-ai-lab"

echo [1/2] 正在從 Google 雲端硬碟同步最新檔案到本機 Git 庫...
robocopy "%SRC%." "%DST%" /MIR /XD .git .netlify /XF desktop.ini Thumbs.db *.log >nul

echo [2/2] 正在提交變更（接著可於 GitHub Desktop 按 Push origin 同步上線）...
cd /d "%DST%"
"%GIT%" add -A
"%GIT%" commit -m "Update gingerbread AI lab app"
"%GIT%" push
pause
