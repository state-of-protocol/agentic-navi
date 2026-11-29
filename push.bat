@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>nul || (
  echo Node.js tidak dijumpai. Pasang dari https://nodejs.org
  pause
  exit /b 1
)

where git >nul 2>nul || (
  echo Git tidak dijumpai. Pasang dari https://git-scm.com
  pause
  exit /b 1
)

rem One-touch push: pelancar membaca plugins.config.json dan menolak PROJEK INI (bukan folder plugin)
node tools\plugin-push.cjs %*
set "EXITCODE=%ERRORLEVEL%"
echo.
pause
exit /b %EXITCODE%
