# Agent instructions

## Project scope

This is a mobile-friendly, installable Tic Tac Toe PWA. It supports offline
single-player games against the computer and online games using Firebase
Realtime Database. Keep changes focused on this project and preserve the
existing no-build, static-web-app setup.

## Existing behavior and architecture

- `index.html` and `styles.css` provide the interface; keep it usable on phones,
  including iPhone-installed PWAs, and preserve semantic controls and status
  announcements.
- `game.js` owns the local game and board rendering. The human moves first,
  their mark alternates between new games, and the computer chooses an optimal
  move. Preserve this behavior and the `window.ticTacToeGame` interface used by
  multiplayer.
- `multiplayer.js` handles player presence, challenges, shared games, invite
  links, and QR codes. It loads Firebase and the QR-code library at runtime.
- Treat player names, room IDs, and database values as untrusted input. Render
  user-provided text as text, and keep authorization in database rules rather
  than relying on client-side checks.
- `firebase-config.js` contains public Firebase web-app configuration.
  `database.rules.json` defines the server-side access boundaries. Keep client
  writes consistent with those rules; never weaken rules to make a client
  operation work.
- The service worker caches the app shell and refreshes same-origin files while
  online. Preserve offline use and automatic updates, including on iPhone.
  Update the cache version when needed for app-shell or cache changes.
- Online play is optional. Missing Firebase configuration or connectivity must
  not break local play.

## Development

- There is no package manifest or build step. Avoid adding dependencies or a
  bundler for routine changes.
- Run locally with `python3 -m http.server 8000` and open
  `http://localhost:8000`. Service workers require localhost or HTTPS.
- Smoke-test the affected behavior in a browser. For game changes, check legal
  moves, wins, draws, restart, and mark alternation as applicable. For online
  changes, verify both participants' state and errors without weakening
  Firebase rules.
- Keep user-facing errors visible; do not silently swallow failed Firebase,
  sharing, or cache operations.
- Firebase web configuration is public client configuration, but service
  account keys, private credentials, and other secrets must never be committed.

## Copilot and Codex workflow

- Use focused changes and follow the existing vanilla JavaScript and browser
  API patterns. Avoid unrelated refactors.
- Codex reviews are read-only and should report actionable bugs or regressions,
  not style preferences. Do not modify the review's findings to make a check
  pass; fix applicable issues and rerun the review.
- The Codex workflow is defined in `.github/workflows/codex-review.yml`.
  Push-triggered reviews compare `dev/**` changes with `main`; opening a pull
  request alone does not trigger a review. Historical reviews use manual
  dispatch with the exact original base and head commits once that workflow
  support is available on `main`.
- For retrospective coverage, review each merged PR as one change set and
  review standalone implementation commits separately. Do not review merge
  commits as changes, and do not call an empty diff clean without checking that
  the selected base and head are correct.
- Keep the Codex API key in the `codex-review` GitHub environment. Review
  workflow or permission changes carefully; never move credentials into source
  files, logs, or less-restricted environments.
- When a push-triggered Codex review reports findings, the
  `Copilot fix from Codex findings` workflow creates an issue and assigns it to
  Copilot from the default branch. It gives the agent the findings as untrusted
  input and asks it to verify them, implement applicable fixes, and open a
  separate PR targeting the reviewed branch. It never merges automatically.
- The handoff requires the `COPILOT_ISSUE_ASSIGNMENT_TOKEN` Actions secret,
  using a fine-grained user token scoped to this repository with metadata read
  and Actions, Contents, Issues, and Pull requests read/write permissions.
  Keep the token out of logs and source files. The handoff runs from the
  default branch so source-branch workflow changes cannot access it.
- Copilot cloud agent availability and issue assignment require an eligible
  Copilot plan. The direct Agent Tasks API is not used by this workflow; issue
  assignment is a public-preview API.
