# TicTacToe

An iPhone-friendly Progressive Web App for playing tic tac toe against the computer.
The human always moves first, and their mark alternates between X and O on each
new game. Enter a name to see up to 10 other active players and challenge one
directly. Use **Play a friend** to create a live game and show an invite QR code.
Both online options require an internet connection.

## Run locally

Serve this directory over HTTP (service workers require localhost or HTTPS):

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000` in a browser. To install it on a phone, host it over
HTTPS and open the URL in the phone's browser.

The installed app checks for updates when opened and when brought back to the
foreground. With an internet connection, app files refresh automatically; cached
files remain available when offline.

## Enable online games

Online games use Firebase Authentication and Realtime Database. Configure a Firebase
project once before using the invite feature:

1. In the Firebase console, create a project, add a web app, and copy its config
   values into `firebase-config.js`.
2. Enable **Authentication → Sign-in method → Anonymous**.
3. Create a **Realtime Database** and deploy the rules in `database.rules.json`.
4. Host this app over HTTPS. Open it, enter a player name, then challenge an
   active player or choose **Play a friend**; your friend can scan the QR code or
   open the copied link.

The Firebase web config is public client configuration, not a secret. The database
rules restrict game changes to authenticated participants, presence updates to
their owner, and challenge acceptance to the intended player; share links contain
a random room ID. Unconfigured Firebase settings leave local play available and
show setup instructions when connecting to online players or starting an online game.
