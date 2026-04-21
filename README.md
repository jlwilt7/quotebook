# Who Said That?!

A Kahoot-style multiplayer party game built around your friend group's quote
books. The host runs the game on a TV / laptop; friends join from their phones
with a 4-letter room code and try to guess who said each quote.

- **Host view** → `host.html` (shown on the big screen)
- **Player view** → `index.html` (phones)
- **Backend** → Supabase (Postgres + Realtime, free tier is fine)
- **Hosting** → GitHub Pages (static — no build step)

Designed to be cheap, low-friction, and embarrassingly fun.

---

## One-time setup

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com), make a new project. Any region
   near you works. Save the **Project URL** and **anon public key** from
   _Project settings → API_.
2. Open the SQL editor and paste the contents of
   [`supabase/schema.sql`](supabase/schema.sql). Run it once.
   - This creates the tables (`quotes`, `rooms`, `rounds`, `players`,
     `guesses`), the RPC functions that drive the game, and RLS policies.
   - It also adds all tables to the `supabase_realtime` publication so the
     host and players stay in sync.

### 2. Point the client at your project

```sh
cp config.example.js config.js
# edit config.js: set SUPABASE_URL + SUPABASE_ANON_KEY
```

`config.js` is loaded as a plain `<script>` before everything else and just
sets `window.QB_CONFIG`. The anon key is fine to commit if you want — it's
designed to be public and is constrained by the RLS policies in
`schema.sql`. That said, if you're forking this publicly, **don't commit your
service-role key** (below).

### 3. Load your quote books into the database

The 6 `.txt` quote books in the repo get parsed by
[`scripts/ingest-quotes.mjs`](scripts/ingest-quotes.mjs) and upserted into the
`quotes` table. This uses the **service-role key** (writes bypass RLS), so
run it from your machine only — never ship that key to the browser.

```sh
# install the one dependency
npm install @supabase/supabase-js

# dry-run first — just prints stats, no DB writes
node scripts/ingest-quotes.mjs --dry-run

# then load for real
export SUPABASE_URL="https://YOUR-PROJECT-REF.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="eyJ..."
node scripts/ingest-quotes.mjs
```

Flags:
- `--dry-run` — parse and print, no writes (works without installing supabase-js).
- `--wipe` — delete all existing quotes before re-inserting.
- `--file <path>` — restrict to a single file (repeatable).

The parser lives in the script. If you add new quote book files, drop them
in the repo root with `.txt` extension and re-run.

### 4. Deploy to GitHub Pages

1. Push this repo to GitHub.
2. _Settings → Pages → Build and deployment → Source: Deploy from a branch_,
   pick `main` and `/ (root)`.
3. After a minute, you'll get a URL like
   `https://you.github.io/quotebook/`.
4. **Hosting the game**: go to `https://you.github.io/quotebook/host.html`.
   - First visit: click "New Room" — creates a room code and a host_secret.
     The host_secret lands in your URL (`?code=ABCD&secret=...`) and in
     localStorage so refreshes keep working.
   - Share the **player URL** with the room code — it's shown on the lobby
     screen. Friends open it on their phones, type their name, pick an
     avatar, and land in the lobby.
   - Click "Start Game" when everyone is in. Rounds auto-advance once
     everyone has guessed; "Reveal Answer →" forces the reveal early.

> The host_secret is a random UUID. As long as nobody else grabs the URL
> out of your browser tab, they can't control your room.

---

## How the game flows

| Host view | Player view | Supabase state |
| --- | --- | --- |
| Lobby with room code + roster | Join form | `rooms.state = 'lobby'` |
| "ROUND N" splash (2.4s) | "ROUND N" splash | `state = 'intro'` |
| Quote + live guess counter + timer | 4 multiple-choice buttons + timer | `state = 'guess'` |
| Speaker reveal + correct/wrong split | Personal result + running score | `state = 'reveal'` |
| Final standings / medals | Your rank + leaderboard | `state = 'final'` |

Scoring: flat +100 per correct guess (keep it simple — speed bonuses can come
later). Players are re-rankable between rounds because scores live on the
`players` row.

---

## Local dev

It's a static site, so anything that serves the directory works:

```sh
# python
python3 -m http.server 8000
# or node
npx serve .
```

Then open `http://localhost:8000/host.html` and
`http://localhost:8000/?code=XXXX` in two windows.

Babel Standalone compiles the JSX in the browser on load, so there's no
build step — edits to `*.html`, `assets/*.css`, `assets/*.js`, or
`assets/*.jsx` take effect on refresh.

---

## Repo layout

```
assets/
  app.css         design tokens, keyframes
  shared.js       Supabase client + avatar maps, attached to window.QB
  atoms.jsx       React primitives (Avatar, Card, Btn, Screen, TimerBar, …)
supabase/
  schema.sql      tables, RPCs, RLS — apply once in Supabase SQL editor
scripts/
  ingest-quotes.mjs  parse the txt files + bulk-upsert into `quotes`
config.example.js    copy to config.js and fill in your Supabase keys
host.html            TV / laptop control view
index.html           phone player view
Quote Book Game.html standalone single-player fallback (older version)
*.txt                raw quote books (source of truth for the parser)
```

---

## Notes

- **Avatars** — `assets/shared.js` has a hand-curated `AVATAR_BY_NAME` map
  so each person's reveal always shows the same emoji/color. Add more names
  there as new speakers qualify.
- **Roster** — `start_game` derives the 4-option ballot roster from
  speakers with ≥3 quotes (capped at the 10 most prolific). If you have
  fewer than 4 eligible speakers, the RPC will error — add more quotes or
  lower the threshold in `schema.sql`.
- **Realtime** — the host subscribes to `rooms`, `players`, and `guesses`
  for the live room. Each player subscribes to `rooms`, `players`, and
  their own guesses. Filters are per-room so cross-game noise is avoided.
- **Timer** — the timer bar in both views derives remaining time from
  `rooms.round_started_at` (a wall-clock timestamp), so host + player
  clocks always agree, even for people who load the page mid-round.
