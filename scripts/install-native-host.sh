#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/surfingkeys"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/surfingkeys"
if [ -x /usr/bin/python3 ]; then
    PYTHON_BIN="/usr/bin/python3"
else
    PYTHON_BIN="$(command -v python3)"
fi

mkdir -p "$DATA_DIR" "$CONFIG_DIR"
cp "$REPO_ROOT/native/surfingkeys_host.py" "$DATA_DIR/surfingkeys_host.py"
chmod +x "$DATA_DIR/surfingkeys_host.py"

cat > "$DATA_DIR/start.sh" <<WRAPPER
#!/bin/sh
exec "$PYTHON_BIN" "$DATA_DIR/surfingkeys_host.py"
WRAPPER
chmod +x "$DATA_DIR/start.sh"

# Install example config and styles only when they do not exist yet.
for name in config.toml theme.css hints.css visual.css; do
    if [ ! -e "$CONFIG_DIR/$name" ]; then
        cp "$REPO_ROOT/examples/$name" "$CONFIG_DIR/$name"
        echo "created $CONFIG_DIR/$name"
    fi
done

HOST_PATH="$DATA_DIR/start.sh"
CHROME_EXT_ID="ieiaikieedoajiobdkgifoapjoijjhbc"
FIREFOX_EXT_ID="surfingkeys-personal@local"

write_chrome_manifest() {
    local dir="$1"
    mkdir -p "$dir"
    cat > "$dir/surfingkeys.json" <<JSON
{
  "name": "surfingkeys",
  "description": "Personal Surfingkeys config host",
  "path": "$HOST_PATH",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://$CHROME_EXT_ID/"
  ]
}
JSON
    echo "installed $dir/surfingkeys.json"
}

write_firefox_manifest() {
    local dir="$1"
    mkdir -p "$dir"
    cat > "$dir/surfingkeys.json" <<JSON
{
  "name": "surfingkeys",
  "description": "Personal Surfingkeys config host",
  "path": "$HOST_PATH",
  "type": "stdio",
  "allowed_extensions": [
    "$FIREFOX_EXT_ID"
  ]
}
JSON
    echo "installed $dir/surfingkeys.json"
}

CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"
[ -d "$CONFIG_HOME/google-chrome" ] && write_chrome_manifest "$CONFIG_HOME/google-chrome/NativeMessagingHosts"
[ -d "$CONFIG_HOME/chromium" ] && write_chrome_manifest "$CONFIG_HOME/chromium/NativeMessagingHosts"
if [ -d "$CONFIG_HOME/BraveSoftware" ]; then
    [ -d "$CONFIG_HOME/BraveSoftware/Brave-Browser" ] && write_chrome_manifest "$CONFIG_HOME/BraveSoftware/Brave-Browser/NativeMessagingHosts"
    [ -d "$CONFIG_HOME/BraveSoftware/Brave-Browser-Nightly" ] && write_chrome_manifest "$CONFIG_HOME/BraveSoftware/Brave-Browser-Nightly/NativeMessagingHosts"
fi
write_firefox_manifest "${HOME}/.mozilla/native-messaging-hosts"

echo "Native host installed. Build the extension and load the unpacked dist directory."
