# AGENTS.md

Guidance for coding agents working in this repository.

Proof of Stack is an original falling-blocks puzzle PWA with a deliberately dumb
"blockchain" pun. Rows are the player's: each cleared row recovers one (silly) seed
word. Red bug cells are the hacker's: some pieces carry one. The only way to lose is
to top out, and the hacker's job is to bury you with attacks.

An attack pushes a bricked row with one gap (and usually one bug) up from below. It
happens whenever two or more bugs touch side to side (`bugGroups`; the touching bugs
turn into grey bricked cells), and also every `attackEvery(wallet)` pieces that clear
nothing; a clear of two or
more rows restarts the count. Clearing a row "catches" its bugs, and every
`CATCH_FOR_AIRDROP` caught deals an Airdrop, a one-cell gold piece that clears the row
it lands in. Unlocking a wallet (12 words) pays a bonus per empty row, wipes the board,
and starts a faster round; gravity also speeds up a little with each word. Keep the
theme light: short punny labels, never walls of text. Do not reference or imitate any
existing commercial falling-block game's name, art, music, or look.

Visual rule: colour carries state only (blue = yours, red = hacker bugs, grey =
bricked, gold = reward) on plain neutrals and system type. Every animation or flourish must
communicate a state change; no decorative paper textures, eyebrow labels, monospace
furniture, chunky offset shadows, gradients, or emoji. Copy stays plain except for the
punchlines.

Static site, no build, no dependencies. Vanilla ES modules in `docs/`, published by
GitHub Pages from `main` → `/docs`.

## Commands

```sh
npm test         # node --test: the pure rules in docs/game.js
npm start        # local server on http://127.0.0.1:4340/proof-of-stack/ (no caching)
HOST=192.168.1.42 npm start   # reachable from a phone on the same Wi-Fi
```

## Architecture

- `docs/game.js`: the rules, pure and deterministic, no DOM. The whole state is plain JSON,
  including the seeded RNG, so saves restore exactly. Lock order: place, clear rows,
  collapse, brick linked bugs (`bugGroups`), top-out check, wallet unlock or attack
  countdown, raise attack rows (`raiseRow`, at most `MAX_ATTACK_ROWS` per lock), then Airdrops. `resolveLock`
  is also used to warn when the ghost's landing spot would link two bugs.
- `docs/app.js`: canvas rendering, effects, HUD, recovered-words strip, touch and keyboard
  input, overlays, saves (`localStorage`, keys prefixed `proof-of-stack:<path>:`).
- `docs/audio.js`: synthesized WebAudio effects plus looping CC0 chiptune music from
  `docs/assets/` (credits in `docs/assets/MUSIC-LICENSE.txt`): "main" for wallets 1-2,
  "fast" from wallet 3. One master gain, so Mute silences both. Sets
  `navigator.audioSession.type = 'playback'` so iPhones play sound on silent mode. While
  muted it suspends the AudioContext and sets the session to `'ambient'`, and never
  starts audio, so other apps' media keeps playing on iPhone.
- `docs/sw.js` + `docs/sw-register.js`: offline cache and the "Update now" flow,
  adapted from Plainlet. `docs/update.html` is the independent recovery page.

## Sharing and stats

- A game is replayable from its seed. `gameSeed` keeps the starting seed; pieces and words
  draw from `seed`, attack rows from `aseed`, so play never changes which pieces are dealt.
  (Later bags still depend on the wallet reached when they are shuffled.)
- The game-over Share button sends text with a link `?g=<seed base 36>&s=<score>`. Opening
  it offers "Play their game" with the score to beat (`game.target`). Links carry nothing else.
- Finished games are tallied in `localStorage` key `stats`: counts, words, play time, and
  how long games lasted in the buckets `TIME_EDGES` (minutes). The menu shows them and
  Share stats sends a text bar chart. Sharing uses `navigator.share`, else the clipboard.

## Releasing

Bump `VERSION` in `docs/sw.js` and `RELEASE` in `docs/app.js` together whenever any
shipped file changes, and add new shipped files to `FILES` in `docs/sw.js`. Commit,
push `main`, wait for the Pages deployment, and verify the live `sw.js` shows the new
version. Live site: https://ryanlmelvin.github.io/proof-of-stack/

Follow `../GITHUB_PAGES_PWA_TIPS.md` for PWA conventions (persistent Install button,
safe-area handling, credit "By Ryan L. Melvin" in the menu).

## Tuning knobs

`bugsPerTen`, `gravityMs`, `attackEvery`, `CATCH_FOR_AIRDROP`, `walletBonus`,
`wordsNeeded`, and the scoring table live at the
top of `docs/game.js`. Touch thresholds (12 px axis lock, 0.8-cell horizontal steps,
0.6-cell soft-drop steps, 60 px / 180 ms flicks) live in `docs/app.js`.
