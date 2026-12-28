#!/usr/bin/env bash
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
mkdir -p "$ROOT/assets"

# 1. Start script
cat > "$SCRIPT_DIR/avvia_giraparola.sh" <<'EOF'
#!/usr/bin/env bash
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT"

if ! python3 -c "import socket; s=socket.socket(); s.settimeout(0.5); s.connect(('127.0.0.1', 8000)); s.close()" 2>/dev/null; then
  nohup python3 "$ROOT/server.py" > "$ROOT/.giraparola.log" 2>&1 < /dev/null &
  echo $! > "$ROOT/.giraparola.pid"
  for i in $(seq 1 30); do
    python3 -c "import socket; s=socket.socket(); s.settimeout(0.3); s.connect(('127.0.0.1', 8000)); s.close()" 2>/dev/null && break
    sleep 0.2
  done
fi

xdg-open "http://localhost:8000" >/dev/null 2>&1 &
EOF
chmod +x "$SCRIPT_DIR/avvia_giraparola.sh"

# 2. Stop script
cat > "$SCRIPT_DIR/ferma_giraparola.sh" <<'EOF'
#!/usr/bin/env bash
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
if [ -f "$ROOT/.giraparola.pid" ]; then
  kill "$(cat "$ROOT/.giraparola.pid")" 2>/dev/null || true
  rm -f "$ROOT/.giraparola.pid"
fi
EOF
chmod +x "$SCRIPT_DIR/ferma_giraparola.sh"

# 3. Wheel icon (kept in assets/ if not already committed)
if [ ! -f "$ROOT/assets/giraparola.svg" ]; then
  cat > "$ROOT/assets/giraparola.svg" <<'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="#072b2c"/>
  <circle cx="64" cy="64" r="46" fill="#ffc83d" stroke="#fff8e7" stroke-width="5"/>
  <path d="M64 64 L64 18 A46 46 0 0 1 110 64 Z" fill="#ff5d52"/>
  <path d="M64 64 L110 64 A46 46 0 0 1 64 110 Z" fill="#46d6a5"/>
  <path d="M64 64 L64 110 A46 46 0 0 1 18 64 Z" fill="#7b3fa0"/>
  <path d="M64 64 L18 64 A46 46 0 0 1 64 18 Z" fill="#5ab4ff"/>
  <circle cx="64" cy="64" r="14" fill="#072b2c" stroke="#ffc83d" stroke-width="4"/>
</svg>
EOF
fi

# 4. Desktop & App Menu shortcut
DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"
mkdir -p "$HOME/.local/share/applications" "$DESKTOP_DIR"

DESKTOP_FILE="$SCRIPT_DIR/Giraparola.desktop"
cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=Giraparola
Comment=Avvia Giraparola senza terminale
Exec="$SCRIPT_DIR/avvia_giraparola.sh"
Path=$ROOT
Icon=$ROOT/assets/giraparola.svg
Terminal=false
Categories=Game;
Actions=Stop;

[Desktop Action Stop]
Name=Ferma server
Exec="$SCRIPT_DIR/ferma_giraparola.sh"
EOF

chmod +x "$DESKTOP_FILE"
cp "$DESKTOP_FILE" "$HOME/.local/share/applications/Giraparola.desktop"
cp "$DESKTOP_FILE" "$DESKTOP_DIR/Giraparola.desktop"
chmod +x "$DESKTOP_DIR/Giraparola.desktop"
gio set "$DESKTOP_DIR/Giraparola.desktop" metadata::trusted true 2>/dev/null || true

echo "Fatto! Trovi l'icona Giraparola sul Desktop e nel menu applicazioni."