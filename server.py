"""Giraparola: local Wi-Fi controller server. Run with: python3 server.py"""
import json
import os
import random
import secrets
import socket
import threading
import time
import webbrowser
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = 8000
PIN = str(random.randint(1000, 9999))
HOST_KEY = secrets.token_hex(16)
LOCK = threading.Lock()

# Host-only static assets (prevents players from fetching phrases.js over Wi-Fi)
STATIC_FILES = {
    "/style.css": ("style.css", "text/css"),
    "/phrases.js": ("phrases.js", "application/javascript"),
    "/hard_phrases.js": ("hard_phrases.js", "application/javascript"),
    "/game.js": ("game.js", "application/javascript"),
    "/kids_phrases.js": ("kids_phrases.js", "application/javascript"),
}

players, views, actions = {}, {}, []


def lan_ip():
    """Find the machine's active LAN IPv4 address for phones on the same Wi-Fi."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


class ReuseThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, body, kind="application/json", code=200):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        try:
            self.send_response(code)
            self.send_header("Content-Type", kind + "; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def asset(self, name, mime):
        try:
            with open(os.path.join(HERE, name), "rb") as f:
                self.send(f.read(), mime)
        except FileNotFoundError:
            self.send({"error": "File non trovato"}, code=404)

    def is_host(self):
        """Authenticate the TV host using HOST_KEY (cookie or header), never by IP alone."""
        header_key = self.headers.get("X-Host-Key", "")
        if header_key and secrets.compare_digest(header_key, HOST_KEY):
            return True
        raw_cookie = self.headers.get("Cookie", "")
        if raw_cookie:
            cookie = SimpleCookie()
            try:
                cookie.load(raw_cookie)
            except Exception:
                return False
            morsel = cookie.get("gp_host")
            if morsel and secrets.compare_digest(morsel.value, HOST_KEY):
                return True
        return False

    def do_GET(self):
        path, _, query = self.path.partition("?")

        if path == "/":
            supplied = parse_qs(query).get("host", [""])[0]
            if supplied and secrets.compare_digest(supplied, HOST_KEY):
                self.send_response(302)
                self.send_header("Location", "/")
                self.send_header("Set-Cookie", f"gp_host={HOST_KEY}; Path=/; HttpOnly; SameSite=Strict")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            self.asset("Giraparola.html" if self.is_host() else "telefono.html", "text/html")
        elif path == "/play":
            self.asset("telefono.html", "text/html")
        elif path in STATIC_FILES:
            if not self.is_host():
                return self.send({"error": "Host non autorizzato"}, code=403)
            filename, mime = STATIC_FILES[path]
            self.asset(filename, mime)
        elif path == "/api/info":
            if not self.is_host():
                return self.send({"error": "Host non autorizzato"}, code=403)
            url = f"http://{lan_ip()}:{PORT}/play"
            self.send({"url": url, "qrUrl": f"{url}?pin={PIN}", "pin": PIN})
        elif path == "/api/me":
            token = unquote(query)
            with LOCK:
                name = players.get(token)
                self.send({"name": name, "view": views.get(name)})
        else:
            self.send({}, code=404)

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 <= size <= 100_000:
                return self.send({}, code=413)
            d = json.loads(self.rfile.read(size) or b"{}")
            if not isinstance(d, dict):
                return self.send({}, code=400)

            with LOCK:
                if self.path == "/api/join":
                    name = str(d.get("name", "")).strip()[:14]
                    pin = str(d.get("pin", "")).strip()
                    if not secrets.compare_digest(pin, PIN):
                        return self.send({"error": "PIN sbagliato"}, code=403)
                    if not name:
                        return self.send({"error": "Scrivi il tuo nome"}, code=400)
                    if any(existing.casefold() == name.casefold() for existing in players.values()):
                        return self.send({"error": "Questo nome è già in uso"}, code=409)
                    if len(players) >= 6:
                        return self.send({"error": "Ci sono già 6 giocatori"}, code=400)
                    token = "%032x" % random.SystemRandom().getrandbits(128)
                    players[token] = name
                    self.send({"token": token})

                elif self.path == "/api/act":
                    name = players.get(d.get("token"))
                    if name:
                        actions.append({
                            "name": name,
                            "type": d.get("type"),
                            "value": d.get("value"),
                            "ts": time.monotonic_ns(),
                        })
                    self.send({"ok": bool(name)})

                elif self.path == "/api/kick":
                    if not self.is_host():
                        return self.send({"error": "Host non autorizzato"}, code=403)
                    target = str(d.get("name", "")).strip().casefold()
                    gone = [tok for tok, nm in players.items() if nm.casefold() == target]
                    for tok in gone:
                        del players[tok]
                    for nm in list(views.keys()):
                        if nm.casefold() == target:
                            del views[nm]
                    actions[:] = [a for a in actions if a["name"].casefold() != target]
                    self.send({"ok": True, "removed": len(gone)})

                elif self.path == "/api/host":
                    if not self.is_host():
                        return self.send({"error": "Host non autorizzato"}, code=403)
                    views.clear()
                    new_views = d.get("views", {})
                    if isinstance(new_views, dict):
                        views.update(new_views)
                    pending = sorted(actions, key=lambda a: a["ts"])
                    actions.clear()
                    self.send({
                        "players": list(dict.fromkeys(players.values())),
                        "actions": pending,
                    })

                else:
                    self.send({}, code=404)
        except (ValueError, AttributeError):
            self.send({}, code=400)


if __name__ == "__main__":
    host_url = f"http://localhost:{PORT}/?host={HOST_KEY}"
    server = ReuseThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(
        f"\nSchermo TV (privato): {host_url}"
        f"\nTelefoni (Wi-Fi):     http://{lan_ip()}:{PORT}/play"
        f"\nPIN:                  {PIN}"
        "\n\nNon condividere il link TV con i giocatori. Ctrl+C per chiudere."
    )
    threading.Timer(1, webbrowser.open, [host_url]).start()
    server.serve_forever()