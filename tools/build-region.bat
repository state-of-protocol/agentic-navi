@echo off
rem ============================================================
rem  Navi - bina region PMTiles daripada OpenStreetMap
rem  Ujian dalaman. Perlu Internet; Java 21+ dimuat turun jika tiada.
rem
rem  Guna:
rem    tools\build-region.bat
rem    tools\build-region.bat kl 100.7 2.5 102.0 3.9 14
rem
rem  Hasil: tools\data\<nama>.pmtiles
rem  Pilihan: salin ke public\regions\<nama>.pmtiles + entri manifest.
rem ============================================================
setlocal EnableExtensions
cd /d "%~dp0\.."

set "NAME=%~1"
if "%NAME%"=="" set "NAME=kl"
set "LABEL=%~1"
if "%LABEL%"=="" set "LABEL=Kuala Lumpur / Lembah Klang"
if /i "%NAME%"=="kl" set "LABEL=Kuala Lumpur / Lembah Klang"

rem 4 nombor berasingan, atau satu argumen "minLon,minLat,maxLon,maxLat".
if "%~3"=="" goto defaultbounds
set "BOUNDS=%~2,%~3,%~4,%~5"
set "MAXZOOM=%~6"
if "%MAXZOOM%"=="" set "MAXZOOM=14"
goto boundsok

:defaultbounds
if "%~2"=="" goto klbounds
set "BOUNDS=%~2"
set "MAXZOOM=%~3"
if "%MAXZOOM%"=="" set "MAXZOOM=14"
goto boundsok

:klbounds
set "BOUNDS=100.7,2.5,102.0,3.9"
set "MAXZOOM=14"

:boundsok
set "DATA=tools\data"
set "PBF=%DATA%\malaysia-singapore-brunei-latest.osm.pbf"
set "PBF_URL=https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf"
set "JAR=%DATA%\planetiler.jar"
set "OUT=%DATA%\%NAME%.pmtiles"

if not exist "%DATA%" mkdir "%DATA%"

echo ============================================================
echo  Navi - bina region peta
echo  Nama        : %NAME%
echo  Bounds      : %BOUNDS%
echo  Zoom maks   : %MAXZOOM%
echo  Output      : %OUT%
echo ============================================================
echo.

where curl.exe >nul 2>nul
if errorlevel 1 (
  echo [RALAT] curl.exe tiada. Windows 10/11 sepatutnya ada di C:\Windows\System32.
  pause
  exit /b 1
)

rem ---------- Java 21+ ----------
set "JAVA="
if exist "%DATA%\jre21" (
  for /d %%D in ("%DATA%\jre21\*") do if exist "%%D\bin\java.exe" set "JAVA=%%D\bin\java.exe"
)
if defined JAVA goto javaok

where java >nul 2>nul
if errorlevel 1 goto getjava

java -version 2> "%TEMP%\navi-java-version.txt"
set "JV="
for /f "tokens=3" %%v in ('findstr /i "version" "%TEMP%\navi-java-version.txt"') do set "JV=%%v"
if defined JV set "JV=%JV:"=%"
set "MAJ="
if defined JV for /f "delims=." %%m in ("%JV%") do set "MAJ=%%m"
if not defined MAJ goto getjava
if %MAJ% LSS 21 goto getjava
set "JAVA=java"
goto javaok

:getjava
echo Java 21+ tidak dijumpai. Memuat turun Temurin JRE 21 -^> 47 MB...
curl.exe -L --fail --retry 3 --retry-delay 3 -o "%DATA%\jre21.zip" "https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jre/hotspot/normal/eclipse?project=jdk"
if errorlevel 1 (
  echo [RALAT] Muat turun Java gagal. Pasang Java 21+ dari https://adoptium.net dan jalankan semula.
  pause
  exit /b 1
)
powershell -NoProfile -Command "Expand-Archive -Path '%DATA%\jre21.zip' -DestinationPath '%DATA%\jre21' -Force"
if errorlevel 1 (
  echo [RALAT] Ekstrak Java gagal.
  pause
  exit /b 1
)
set "JAVA="
for /d %%D in ("%DATA%\jre21\*") do if exist "%%D\bin\java.exe" set "JAVA=%%D\bin\java.exe"
if not defined JAVA (
  echo [RALAT] java.exe tidak dijumpai selepas ekstrak.
  pause
  exit /b 1
)

:javaok
if /i "%NAVI_DRY%"=="1" (
  echo [DRY] Java  : "%JAVA%"
  echo [DRY] JAR   : %JAR%
  echo [DRY] PBF   : %PBF%
  echo [DRY] Arahan:
  echo       "%JAVA%" -Xmx3g -jar "%JAR%" --osm-path="%PBF%" --bounds="%BOUNDS%" --maxzoom=%MAXZOOM% --only-layers=transportation --output="%OUT%" --download --force --storage=mmap --tmpdir="%DATA%\tmp"
  goto done
)

rem ---------- planetiler.jar ----------
if exist "%JAR%" goto jarok
echo Memuat turun planetiler.jar -^> 89 MB...
curl.exe -L --fail --retry 3 --retry-delay 3 -o "%JAR%" "https://github.com/onthegomap/planetiler/releases/latest/download/planetiler.jar"
if errorlevel 1 (
  echo [RALAT] Muat turun planetiler.jar gagal.
  pause
  exit /b 1
)
:jarok

rem ---------- PBF ----------
if exist "%PBF%" goto pbfok
echo Memuat turun PBF Malaysia/Singapura/Brunei -^> 242 MB...
echo Fail besar; jika terputus, jalankan semula dan ia akan dimuat turun semula.
curl.exe -L --fail --retry 3 --retry-delay 3 -o "%PBF%" "%PBF_URL%"
if errorlevel 1 (
  echo [RALAT] Muat turun PBF gagal. Semak Internet dan cuba lagi.
  pause
  exit /b 1
)

:pbfok
for %%A in ("%PBF%") do set "PBF_SIZE=%%~zA"
if not defined PBF_SIZE goto pbffail
if %PBF_SIZE% GEQ 100000000 goto build
goto build

:pbffail
echo [RALAT] Fail PBF tiada atau tidak lengkap.
echo        Padam "%PBF%" dan jalankan semula.
pause
exit /b 1

:build
echo.
echo Menjana tiles - anggaran 3-6 minit untuk Lembah Klang...
echo Tekan Ctrl+C untuk berhenti.
echo.

"%JAVA%" -Xmx3g -jar "%JAR%" --osm-path="%PBF%" --bounds="%BOUNDS%" --maxzoom=%MAXZOOM% --only-layers=transportation --output="%OUT%" --download --force --storage=mmap --tmpdir="%DATA%\tmp"
if errorlevel 1 goto buildfail
if not exist "%OUT%" goto buildfail

for %%A in ("%OUT%") do set "BYTES=%%~zA"
echo.
echo Siap: %OUT% ^(%BYTES% bait^)
echo.

if /i "%NAVI_NOCOPY%"=="1" goto done

choice /c yn /n /m "Salin ke public\regions\%NAME%.pmtiles? [Y/N] "
if errorlevel 2 goto done

if not exist public\regions mkdir public\regions
copy /y "%OUT%" "public\regions\%NAME%.pmtiles" >nul
if errorlevel 1 (
  echo [RALAT] Salin gagal. Fail mungkin sedang dikunci oleh pelayar atau editor.
  pause
  exit /b 1
)
echo Disalin ke public\regions\%NAME%.pmtiles
echo.
echo Tambah entri ini ke public\regions\manifest.json:
echo   {
echo     "id": "%NAME%",
echo     "name": "%LABEL%",
echo     "url": "%NAME%.pmtiles",
echo     "bytes": %BYTES%,
echo     "bbox": [%BOUNDS%]
echo   }
echo.
echo Kemudian: npm run build ^&^& npm run push
goto done

:buildfail
echo.
echo [RALAT] Planetiler gagal. Semak mesej di atas.
echo        RAM cukup? Java 21? Folder tools\data boleh ditulis?
pause
exit /b 1

:done
pause
endlocal

