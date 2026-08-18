#!/usr/bin/env python3
"""Dev server for the prototype — like python -m http.server, but never caches.

    python3 serve.py            # http://localhost:8123
    python3 serve.py 9000       # a different port

Why this exists instead of `python3 -m http.server`: that server sends
Last-Modified and no Cache-Control, so Chrome is free to reuse a file without
revalidating. Edit two files and the browser can end up running a NEW
index.html against an OLD main.js. The mismatch throws during start-up, the
chooser's click handlers are never attached, and the game looks frozen on the
grid-selection screen with no obvious error.

Every response here carries no-store, so what you reload is always what is on
disk. It also binds 0.0.0.0, so a phone on the same Wi-Fi can reach it.
"""

import http.server
import socket
import socketserver
import sys
from pathlib import Path

WEB_DIR = Path(__file__).resolve().parent / "web"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8123


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        # Keep 404s (missing piece art is normal) but drop the 200 noise.
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))       # no packet is sent; just picks the route
        return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


class ReusableServer(socketserver.TCPServer):
    allow_reuse_address = True          # restart immediately after Ctrl+C


if __name__ == "__main__":
    if not WEB_DIR.is_dir():
        sys.exit(f"web/ not found next to {Path(__file__).name} — run it from the repo.")

    with ReusableServer(("0.0.0.0", PORT), NoCacheHandler) as httpd:
        ip = lan_ip()
        print(f"俄羅斯方塊  →  http://localhost:{PORT}")
        if ip:
            print(f"on your phone (same Wi-Fi)  →  http://{ip}:{PORT}")
        print("no-store headers are on, so a reload always gets the current files.")
        print("Ctrl+C to stop.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nstopped.")
