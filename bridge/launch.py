#!/usr/bin/env python3
"""Serve the local player and three specific files on a short-lived private loopback URL."""

import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import secrets
import sys
import time
import webbrowser
import zipfile


def main():
    downloads = Path.home() / "Downloads"
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--wad", type=Path, default=downloads / "doom1.wad")
    p.add_argument("--cart", type=Path, default=downloads / "Super Mario Bros. (Japan, USA).nes")
    p.add_argument("--no-browser", action="store_true")
    args = p.parse_args()
    if not args.wad.is_file() or not args.cart.is_file():
        p.error("Pass --wad and --cart with paths to your shareware WAD and SMB1 cartridge.")
    if zipfile.is_zipfile(sys.argv[0]):
        with zipfile.ZipFile(sys.argv[0]) as app:
            html, pack = app.read("play.html"), app.read("native.bin")
    else:
        root = Path(__file__).resolve().parent / "build"
        html, pack = (root / "play.html").read_bytes(), (root / "native.bin").read_bytes()
    assets = {"": html, "pack": pack, "wad": args.wad.read_bytes(), "cart": args.cart.read_bytes()}
    if len(assets["cart"]) != 40976 or len(assets["wad"]) != 4196020:
        p.error("Expected a 40,976-byte NROM cartridge and the 4,196,020-byte shareware WAD.")
    prefix = "/" + secrets.token_urlsafe(24) + "/"

    served = set()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            path = self.path.partition("?")[0]
            name = path.removeprefix(prefix)
            if self.headers.get("Host") != host or not path.startswith(prefix) or name not in assets:
                self.send_error(404)
                return
            payload = assets[name]
            self.send_response(200)
            self.send_header(
                "Content-Type", "text/html; charset=utf-8" if not name else "application/octet-stream"
            )
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; connect-src 'self'",
            )
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)
            served.add(name)

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        server.timeout = 1
        host = "127.0.0.1:" + str(server.server_port)
        url = "http://" + host + prefix + "?local"
        print(url, flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        until = time.monotonic() + 90
        while time.monotonic() < until and len(served) < len(assets):
            server.handle_request()


if __name__ == "__main__":
    main()
