@echo off
rem ============================================================
rem  Navi - ujian dalaman (dev / preview / HTTPS telefon)
rem  Guna: start.bat [1^|2^|3]
rem  Tanpa argumen: menu interaktif.
rem ============================================================
setlocal EnableExtensions
title Navi - Ujian Dalaman
cd /d "%~dp0"

echo ============================================================
echo  Navi - PWA navigasi offline (ujian dalaman)
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [RALAT] Node.js tidak dijumpai. Pasang Node.js 18+ dari https://nodejs.org
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [RALAT] npm tidak dijumpai. Pasang Node.js 18+ dari https://nodejs.org
  pause
  exit /b 1
)

if not exist node_modules (
  echo Memasang kebergantungan...
  call npm install
  if errorlevel 1 (
    echo [RALAT] npm install gagal.
    pause
    exit /b 1
  )
)

set "NVIDIA_KEY="
if exist .env (
  for /f "usebackq tokens=1,* delims==" %%a in (".env") do (
    if /i "%%a"=="NVIDIA_API_KEY" set "NVIDIA_KEY=%%b"
  )
)
if not defined NVIDIA_KEY (
  echo [AMARAN] NVIDIA_API_KEY tiada dalam .env - proksi akan gagal bermula.
  echo.
)

if not "%~1"=="" set "MODE=%~1"
if not "%MODE%"=="" goto modeready

echo Pilih mod ujian:
echo   1. Dev penuh       - Vite dev :5173 + proksi agentic :8787
echo   2. Build + preview - build produksi, preview :4173 + proksi :8787
echo   3. HTTPS + telefon - dev + cloudflared tunnel awam
echo.
choice /c 123 /n /m "Pilihan [1/2/3]: "
set "MODE=%errorlevel%"

:modeready
if "%MODE%"=="1" goto dev
if "%MODE%"=="2" goto preview
if "%MODE%"=="3" goto public
echo [RALAT] Mod "%MODE%" tidak dikenali. Guna 1, 2 atau 3.
exit /b 2

:dev
echo.
echo [MODE] Dev penuh di http://localhost:5173/
start "Navi - proksi agentic" /D "%~dp0" cmd /k node plugins\agentic-ask\server\proxy.cjs
start "Navi - dev" /D "%~dp0" cmd /k npm run dev:local
timeout /t 4 /nobreak >nul
start "" http://127.0.0.1:5173/
echo Dev berjalan. Tutup tetingkap untuk hentikan.
goto done

:preview
echo.
echo [MODE] Build produksi + preview http://127.0.0.1:4173/
call npm run build
if errorlevel 1 (
  echo [RALAT] Build gagal.
  pause
  exit /b 1
)
start "Navi - proksi agentic" /D "%~dp0" cmd /k node plugins\agentic-ask\server\proxy.cjs
start "Navi - preview" /D "%~dp0" cmd /k npm run preview -- --port 4173 --strictPort
timeout /t 3 /nobreak >nul
start "" http://127.0.0.1:4173/
echo Preview berjalan. Ujian service worker paling hampir dengan produksi.
goto done

:public
echo.
echo [MODE] Dev + HTTPS tunnel untuk telefon.
echo AMARAN: URL tunnel adalah AWAM. Sesiapa yang tahu URL boleh buka apl
echo dan menggunakan kuota kunci NVIDIA anda. Ujian dalaman sahaja.
echo.

set "CF=cloudflared"
if exist "tools\cloudflared.exe" set "CF=tools\cloudflared.exe"
goto cfdone
where cloudflared >nul 2>nul
if not errorlevel 1 goto cfdone

echo Memuat turun cloudflared.exe...
powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile 'tools/cloudflared.exe' -UseBasicParsing; 'OK' } catch { 'GAGAL: ' + $_.Exception.Message }"
if not exist "tools\cloudflared.exe" (
  echo [RALAT] Muat turun cloudflared gagal. Muat turun manual dari
  echo   https://github.com/cloudflare/cloudflared/releases
  echo   dan letak cloudflared.exe dalam folder tools\.
  pause
  exit /b 1
)
set "CF=tools\cloudflared.exe"

:cfdone
start "Navi - proksi agentic" /D "%~dp0" cmd /k node plugins\agentic-ask\server\proxy.cjs
start "Navi - dev" /D "%~dp0" cmd /k npm run dev:local
timeout /t 3 /nobreak >nul

echo Membuka tunnel ke Vite :5173...
echo Salin URL https://xxxx.trycloudflare.com ke telefon.
echo PENTING: URL proksi dalam Tetapan agentic mesti URL tunnel yang sama
echo          (tunnel ke Vite; Vite memproksi /v1 ke 127.0.0.1:8787).
echo.
start "Navi - tunnel" /D "%~dp0" cmd /k %CF% tunnel --url http://127.0.0.1:5173
goto done

:done
echo.
echo Tetingkap baharu dibuka untuk setiap proses. Tutup tetingkap itu untuk hentikan.
echo PWA produksi: https://state-of-protocol.github.io/agentic-navi/
if /i not "%NAVI_NO_PAUSE%"=="1" pause
endlocal
