@echo off
rem Jana roads.pmtiles daripada OpenStreetMap menggunakan Planetiler (perlu Java 21+).
rem BELUM DIUJI oleh pembina scaffold ini — semak bendera dalam README Planetiler jika ada ralat.
rem Guna: tools\build-region.bat selangor
setlocal
cd /d "%~dp0"
if not exist data mkdir data
cd data

set NAME=%1
if "%NAME%"=="" set NAME=selangor

rem Bounding box: minLon,minLat,maxLon,maxLat (anggaran kasar Selangor/Lembah Klang — laraskan)
set BOUNDS=100.7,2.5,102.0,3.9

if not exist planetiler.jar (
  echo Muat turun planetiler.jar dari https://github.com/onthegomap/planetiler/releases ke tools\data\
  pause
  exit /b 1
)

java -Xmx4g -jar planetiler.jar --area=malaysia-singapore-brunei --download ^
  --bounds=%BOUNDS% --maxzoom=14 ^
  --only-layers=transportation ^
  --output=%NAME%.pmtiles --force

echo.
echo Siap: tools\data\%NAME%.pmtiles
echo Import melalui Tetapan ^> Import fail .pmtiles, atau letak di public\regions\roads.pmtiles untuk pembangunan.
pause
