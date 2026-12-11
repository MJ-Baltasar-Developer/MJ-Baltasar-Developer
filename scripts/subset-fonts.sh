#!/usr/bin/env bash
# One-off (safe to re-run): download the OFL font families, make static
# instances where needed, and subset them to WOFF2 in assets/fonts/.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Prefer uv (works without python3-venv/ensurepip); fall back to python3 -m venv.
if command -v uv >/dev/null 2>&1; then
  [ -x .venv/bin/python ] || uv venv -q .venv
  uv pip install -q --python .venv/bin/python fonttools brotli
else
  [ -x .venv/bin/python ] || python3 -m venv .venv
  .venv/bin/pip install -q fonttools brotli
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

BASE="https://github.com/google/fonts/raw/main/ofl"
UNI="U+0020-007E,U+00B7,U+2014,U+2019,U+201C,U+201D,U+2022,U+25B6,U+25C6,U+25CF,U+2709"
mkdir -p assets/fonts

# Downloads (TTF into the temp dir, licences straight into assets/fonts/)
curl -fsSL -o "$TMP/bungee.ttf"            "$BASE/bungee/Bungee-Regular.ttf"
curl -fsSL -o "$TMP/righteous.ttf"         "$BASE/righteous/Righteous-Regular.ttf"
curl -fsSL -o "$TMP/space-mono.ttf"        "$BASE/spacemono/SpaceMono-Regular.ttf"
curl -fsSL -o "$TMP/space-mono-bold.ttf"   "$BASE/spacemono/SpaceMono-Bold.ttf"
curl -fsSL -o "$TMP/josefin-var.ttf"       "$BASE/josefinsans/JosefinSans%5Bwght%5D.ttf"
curl -fsSL -o assets/fonts/OFL-bungee.txt       "$BASE/bungee/OFL.txt"
curl -fsSL -o assets/fonts/OFL-righteous.txt    "$BASE/righteous/OFL.txt"
curl -fsSL -o assets/fonts/OFL-space-mono.txt   "$BASE/spacemono/OFL.txt"
curl -fsSL -o assets/fonts/OFL-josefin-sans.txt "$BASE/josefinsans/OFL.txt"

# Josefin Sans ships only as a variable font: pin static 400 and 700 instances.
.venv/bin/fonttools varLib.instancer "$TMP/josefin-var.ttf" wght=400 -o "$TMP/josefin-400.ttf"
.venv/bin/fonttools varLib.instancer "$TMP/josefin-var.ttf" wght=700 -o "$TMP/josefin-700.ttf"

subset() {
  .venv/bin/pyftsubset "$1" --flavor=woff2 --unicodes="$UNI" --output-file="assets/fonts/$2.woff2"
}
subset "$TMP/bungee.ttf"          bungee
subset "$TMP/righteous.ttf"       righteous
subset "$TMP/space-mono.ttf"      space-mono
subset "$TMP/space-mono-bold.ttf" space-mono-bold
subset "$TMP/josefin-400.ttf"     josefin-sans
subset "$TMP/josefin-700.ttf"     josefin-sans-bold

echo "Done: $(ls assets/fonts | wc -l) files in assets/fonts/"
