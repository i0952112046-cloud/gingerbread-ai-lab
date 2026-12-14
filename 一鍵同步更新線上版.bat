@echo off
chcp 65001 >nul
set GIT="C:\Users\user\AppData\Local\GitHubDesktop\app-3.6.6\resources\app\git\cmd\git.exe"
set SRC=%~dp0
set DST=C:\Users\user\Documents\GitHub\gingerbread-ai-lab

echo [1/2] 正在從 Google 雲端硬碟同步最新檔案到本機 Git 庫...
robocopy "%SRC%." "%DST%" /MIR /XD .git .netlify /XF desktop.ini Thumbs.db *.log >nul

echo [2/2] 正在推送到 GitHub 並自動觸發 Netlify 線上更新...
cd /d "%DST%"
%GIT% add -A
%GIT% commit -m "Update gingerbread AI lab app"
%GIT% push
echo.
echo 完成！約 5~10 秒後 https://animated-caramel-b3fe23.netlify.app 就會自動更新。
pause
