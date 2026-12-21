# TicTacToe

An iPhone-friendly Progressive Web App for playing tic tac toe against the computer.
The human always moves first, and their mark alternates between X and O on each
new game.

## Run locally

Serve this directory over HTTP (service workers require localhost or HTTPS):

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000` in a browser. To install it on a phone, host it over
HTTPS and open the URL in the phone's browser.
