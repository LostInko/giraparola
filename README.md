# Giraparola Show

An Italian TV-style word-wheel quiz game inspired by *La Ruota della Fortuna*. Play solo or with up to 6 players on one screen, or pair smartphones over local Wi-Fi as buzzers and turn controllers.

## Features

- **Full TV show flow:** Toss-up (*Il giro del mondo*), classic rounds with *Bancarotta*, *Passa*, *Express*, *Jolly*, *Mistero*, and *Premio* wedges, mid-game Crossword (*Cruciverba*), speed-up round (*Ultimo giro*), and *Gran finale* with prize envelopes.
- **Two difficulty levels:** *Normale* (no move clock, called letters marked in red and locked) and *Difficile* (timed turns, memory-only letters, bankruptcy on wrong solutions).
- **Phone controllers over Wi-Fi:** Zero-dependency Python server (`server.py`) with PIN login, duplicate-name protection, kick sync, server-timestamped buzzers, and an authenticated private TV host session (`?host=` cookie).
- **Works offline too:** Open `Giraparola.html` directly from disk with no server or build step required.
- **Custom phrases & audio:** Add your own `Category: phrase` lines from the lobby; all sound effects are synthesized via Web Audio API.

## Project Structure

```text
.
├── Giraparola.html   # TV host page shell (loads CSS and classic JS scripts)
├── style.css         # TV studio theme, board grid, wheel container, animations
├── phrases.js        # Italian phrase and crossword word banks
├── game.js           # Game state, rules, canvas wheel, audio, host sync
├── telefono.html     # Self-contained mobile controller page
├── server.py         # Local Python HTTP server for Wi-Fi multiplayer
├── LEGGIMI.txt       # Quick Italian setup guide for players/hosts
├── LICENSE           # MIT License
└── .gitignore
```

Classic `<link>` and `<script>` tags are used intentionally instead of ES modules or `fetch()` so `file://` double-click mode keeps working without CORS errors.

## Getting Started

### Option A — TV / PC only (no server)
Double-click `Giraparola.html` in any modern browser. Players take turns using the mouse or keyboard.

### Option B — Multiplayer with phones (same Wi-Fi)
**Requirement:** Python 3 (standard library only, no `pip install`).

```bash
python3 server.py     # macOS / Linux
py server.py          # Windows
```

1. The terminal prints a **private** TV URL containing `?host=<key>` and automatically opens it in your browser.
2. Players open `http://<your-lan-ip>:8000/play` on their phones and join with the 4-digit PIN shown on the TV.
3. Keep the terminal window open while playing; press `Ctrl+C` to stop the server.

> **Security note:** Never share the `?host=` URL with players. Host authentication uses a random per-session cookie instead of IP checks, which also protects `/phrases.js`, `/game.js`, and `/style.css` from being read over the network if you later expose the server through a tunnel.

## Controls (TV host keyboard)

| Key | Action |
| --- | --- |
| `1` – `6` | Buzz in for player 1–6 (*Il giro del mondo* / *Cruciverba*) |
| `Space` | Spin the wheel |
| `A` – `Z` | Call a letter |
| `Enter` | Start solving / advance after a solved board |

## Custom Phrases

In the lobby, expand **Aggiungi le tue frasi** and enter one phrase per line:

```text
Famiglia: Il risotto della nonna
Amici: La pizza del venerdì sera
```

Every word must be 14 letters or fewer, and the wrapped phrase must fit on 4 rows of 14 characters. Custom phrases are saved in `localStorage`.

## Roadmap

- [ ] Remote play support (live board preview on phones)
- [ ] Host undo / manual score & typo override controls
- [ ] Custom wheel wedges and importable phrase packs
- [ ] WebSocket / SSE push updates (replacing polling)

## License

Released under the [MIT License](LICENSE).