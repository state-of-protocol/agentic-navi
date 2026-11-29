#!/usr/bin/env sh
# Jana roads.pmtiles (Planetiler, Java 21+). BELUM DIUJI oleh pembina scaffold — semak bendera jika ada ralat.
# Guna: ./tools/build-region.sh selangor
set -e
cd "$(dirname "$0")"; mkdir -p data; cd data
NAME="${1:-selangor}"
BOUNDS="${BOUNDS:-100.7,2.5,102.0,3.9}"   # minLon,minLat,maxLon,maxLat (anggaran kasar)
[ -f planetiler.jar ] || { echo "Letak planetiler.jar di tools/data/ (github.com/onthegomap/planetiler/releases)"; exit 1; }
java -Xmx4g -jar planetiler.jar --area=malaysia-singapore-brunei --download \
  --bounds="$BOUNDS" --maxzoom=14 --only-layers=transportation \
  --output="$NAME.pmtiles" --force
echo "Siap: tools/data/$NAME.pmtiles"
