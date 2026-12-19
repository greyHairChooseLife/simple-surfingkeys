#!/usr/bin/env python3
"""Native messaging host that serves the Surfingkeys personal config files.

It only reads files from ~/.config/surfingkeys (or the XDG_CONFIG_HOME override).
Requests:
  {"id": N, "type": "stat"}  -> {"id": N, "ok": true, "stamp": "..."}
  {"id": N, "type": "read"}  -> {"id": N, "ok": true, "stamp": "...",
                                 "config_toml": "...",
                                 "styles": {"theme": "...", "hints": "...", "visual": "..."}}
"""
import json
import os
import struct
import sys
from pathlib import Path

try:
    import tomllib
except ImportError:  # pragma: no cover
    tomllib = None

CONFIG_DIR = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "surfingkeys"
DEFAULT_STYLES = {
    "theme": "theme.css",
    "hints": "hints.css",
    "visual": "visual.css",
}


def read_message():
    header = sys.stdin.buffer.read(4)
    if len(header) < 4:
        return None
    length = struct.unpack("@I", header)[0]
    body = sys.stdin.buffer.read(length)
    if len(body) < length:
        return None
    try:
        return json.loads(body.decode("utf-8"))
    except Exception:
        return None


def send_message(obj):
    data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("@I", len(data)))
    sys.stdout.buffer.write(data)
    sys.stdout.buffer.flush()


def read_text(path):
    try:
        return path.read_text(encoding="utf-8")
    except Exception:
        return ""


def style_paths():
    names = dict(DEFAULT_STYLES)
    cfg_text = read_text(CONFIG_DIR / "config.toml")
    if cfg_text and tomllib is not None:
        try:
            parsed = tomllib.loads(cfg_text)
            styles = parsed.get("styles", {}) if isinstance(parsed, dict) else {}
            mapping = {
                "theme": "theme_file",
                "hints": "hints_file",
                "visual": "visual_file",
            }
            for key, field in mapping.items():
                value = styles.get(field) if isinstance(styles, dict) else None
                if isinstance(value, str) and value:
                    names[key] = value
        except Exception:
            pass
    paths = {}
    for key, name in names.items():
        p = Path(name)
        if not p.is_absolute():
            p = CONFIG_DIR / p
        paths[key] = p
    return paths


def stamp_of(paths):
    entries = []
    cfg = CONFIG_DIR / "config.toml"
    all_paths = [("config", cfg)]
    for key in ("theme", "hints", "visual"):
        all_paths.append((key, paths[key]))
    for label, p in all_paths:
        try:
            st = p.stat()
            entries.append(f"{label}:{p}:{st.st_mtime_ns}:{st.st_size}")
        except FileNotFoundError:
            entries.append(f"{label}:{p}:missing")
        except Exception:
            entries.append(f"{label}:{p}:error")
    return "|".join(entries)


def handle(msg):
    msg_id = msg.get("id")
    typ = msg.get("type")
    paths = style_paths()
    if typ == "stat":
        return {"id": msg_id, "ok": True, "stamp": stamp_of(paths)}
    if typ == "read":
        return {
            "id": msg_id,
            "ok": True,
            "stamp": stamp_of(paths),
            "config_toml": read_text(CONFIG_DIR / "config.toml"),
            "styles": {
                "theme": read_text(paths["theme"]),
                "hints": read_text(paths["hints"]),
                "visual": read_text(paths["visual"]),
            },
        }
    return {"id": msg_id, "ok": False, "error": "unknown request type"}


def main():
    while True:
        msg = read_message()
        if msg is None:
            break
        try:
            send_message(handle(msg))
        except Exception as exc:
            send_message({"id": msg.get("id"), "ok": False, "error": str(exc)})


if __name__ == "__main__":
    main()
