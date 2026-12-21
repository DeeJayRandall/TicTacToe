import { firebaseConfig } from "./firebase-config.js";

const shareButton = document.querySelector("#share-game");
const shareDialog = document.querySelector("#share-dialog");
const qrContainer = document.querySelector("#qr-code");
const copyButton = document.querySelector("#copy-link");
const closeButton = document.querySelector("#close-share");
const nameDialog = document.querySelector("#name-dialog");
const nameForm = document.querySelector("#name-form");
const nameInput = document.querySelector("#player-name");
const playerList = document.querySelector("#player-list");
const playersStatus = document.querySelector("#players-status");
const challengeList = document.querySelector("#challenge-list");
const game = window.ticTacToeGame;
const roomId = new URLSearchParams(window.location.search).get("room");

let currentRoom;
let currentUid;
let currentName;
let currentMark;
let database;
let databaseSdk;
let firebasePromise;
let qrPromise;

function isConfigured() {
  return Object.values(firebaseConfig).every((value) => value.length > 0);
}

function loadFirebase() {
  if (!isConfigured()) {
    throw new Error("Online play needs Firebase settings. Follow the setup steps in README.md.");
  }
  if (!firebasePromise) {
    firebasePromise = Promise.all([
      import("https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js"),
    ]).then(([appSdk, authSdk, databaseSdk]) => {
      return { appSdk, authSdk, databaseSdk };
    }).catch((error) => {
      firebasePromise = undefined;
      throw error;
    });
  }
  return firebasePromise;
}

async function ensureSignedIn() {
  const { appSdk, authSdk, databaseSdk: sdk } = await loadFirebase();
  const app = appSdk.getApps().length ? appSdk.getApp() : appSdk.initializeApp(firebaseConfig);
  const auth = authSdk.getAuth(app);
  await auth.authStateReady();
  const credential = auth.currentUser
    ? { user: auth.currentUser }
    : await authSdk.signInAnonymously(auth);
  currentUid = credential.user.uid;
  databaseSdk = sdk;
  database = sdk.getDatabase(app);
  return { database, databaseSdk: sdk };
}

function getRoomLink(id) {
  const url = new URL(window.location.href);
  url.searchParams.set("room", id);
  return url.href;
}

function winningStatus(board, mark) {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  return lines.some((line) => line.every((index) => board[index] === mark));
}

function statusMessage(state) {
  if (state.status === "waiting") return `Waiting for your friend to join — you're ${currentMark}.`;
  if (state.status === "draw") return "It's a draw!";
  if (state.status === "x-wins" || state.status === "o-wins") {
    return `${state.status[0].toUpperCase()} wins!`;
  }
  return state.turn === currentMark.toLowerCase()
    ? `Your turn — you're ${currentMark}.`
    : `Friend's turn — you're ${currentMark}.`;
}

function renderState(state) {
  const mark = state.players.x === currentUid
    ? "X"
    : state.players.o === currentUid
      ? "O"
      : null;
  if (!mark) {
    document.querySelector("#game-status").textContent = "This game is already full.";
    return;
  }
  currentMark = mark;
  game.startMultiplayer({
    mark,
    board: state.board,
    status: statusMessage(state),
    phase: state.status,
    turn: state.turn.toUpperCase(),
    onMove: playMove,
    onRestart: restartGame,
  });
  game.updateMultiplayer({
    board: state.board,
    status: statusMessage(state),
    phase: state.status,
    turn: state.turn.toUpperCase(),
  });
}

async function playMove(index) {
  const { database, databaseSdk } = await ensureSignedIn();
  const room = databaseSdk.ref(database, `games/${currentRoom}`);
  await databaseSdk.runTransaction(room, (state) => {
    if (
      !state
      || state.status !== "playing"
      || state.turn !== currentMark.toLowerCase()
      || state.board[index] !== ""
    ) return;

    const board = [...state.board];
    board[index] = currentMark;
    const nextMark = currentMark === "X" ? "O" : "X";
    let status = "playing";
    if (winningStatus(board, currentMark)) status = `${currentMark.toLowerCase()}-wins`;
    else if (board.every(Boolean)) status = "draw";

    return {
      ...state,
      board,
      turn: nextMark.toLowerCase(),
      status,
    };
  });
}

async function restartGame() {
  const { database, databaseSdk } = await ensureSignedIn();
  const room = databaseSdk.ref(database, `games/${currentRoom}`);
  await databaseSdk.runTransaction(room, (state) => {
    if (!state) return;
    return {
      ...state,
      board: Array(9).fill(""),
      turn: "x",
      status: state.players.o ? "playing" : "waiting",
    };
  });
}

async function joinRoom(id) {
  const { database, databaseSdk } = await ensureSignedIn();
  const room = databaseSdk.ref(database, `games/${id}`);
  const result = await databaseSdk.runTransaction(room, (state) => {
    if (!state || state.players.x === currentUid) return;
    if (state.status !== "waiting" || state.players.o) return;
    if (state.invitedUid && state.invitedUid !== currentUid) return;
    return { ...state, players: { ...state.players, o: currentUid }, status: "playing" };
  });
  if (!result.committed && result.snapshot.exists()) {
    const existing = result.snapshot.val();
    if (existing.players.x !== currentUid && existing.players.o !== currentUid) {
      document.querySelector("#game-status").textContent = "This game is already full.";
      return;
    }
  } else if (!result.snapshot.exists()) {
    document.querySelector("#game-status").textContent = "This game link is no longer available.";
    return;
  }
  currentRoom = id;
  updatePlayerActions();
  if (result.committed) {
    await databaseSdk.remove(databaseSdk.ref(database, `challenges/${currentUid}/${id}`));
  }
  databaseSdk.onValue(room, (snapshot) => {
    if (!snapshot.exists()) {
      document.querySelector("#game-status").textContent = "This game link is no longer available.";
      return;
    }
    renderState(snapshot.val());
  }, (error) => {
    document.querySelector("#game-status").textContent = `Could not sync online game: ${error.message}`;
    console.error(error);
  });
}

function renderPlayers(snapshot) {
  const players = snapshot.val() || {};
  const onlinePlayers = Object.entries(players)
    .filter(([uid, player]) => uid !== currentUid && player?.name)
    .slice(0, 10);
  playerList.replaceChildren();
  if (onlinePlayers.length === 0) {
    playersStatus.textContent = "No other players are online right now.";
    return;
  }
  playersStatus.textContent = `${onlinePlayers.length} player${onlinePlayers.length === 1 ? "" : "s"} online`;
  for (const [uid, player] of onlinePlayers) {
    const row = document.createElement("li");
    row.className = "player-row";
    const name = document.createElement("span");
    name.textContent = player.name;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Challenge";
    button.disabled = Boolean(currentRoom);
    button.addEventListener("click", () => challengePlayer(uid, player.name, button));
    row.append(name, button);
    playerList.append(row);
  }
}

function renderChallenges(snapshot) {
  const challenges = snapshot.val() || {};
  challengeList.replaceChildren();
  const entries = Object.entries(challenges);
  if (entries.length === 0) {
    const empty = document.createElement("li");
    empty.className = "players-status";
    empty.textContent = "No challenges yet.";
    challengeList.append(empty);
    return;
  }
  for (const [id, challenge] of entries) {
    const row = document.createElement("li");
    row.className = "player-row";
    const label = document.createElement("span");
    label.textContent = `${challenge.fromName || "A player"} challenged you`;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Accept";
    button.disabled = Boolean(currentRoom);
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await joinRoom(id);
      } catch (error) {
        document.querySelector("#game-status").textContent = `Could not accept challenge: ${error.message}`;
        console.error(error);
      } finally {
        button.disabled = Boolean(currentRoom);
      }
    });
    row.append(label, button);
    challengeList.append(row);
  }
}

function updatePlayerActions() {
  const disabled = Boolean(currentRoom);
  playerList.querySelectorAll("button").forEach((button) => {
    button.disabled = disabled;
  });
  challengeList.querySelectorAll("button").forEach((button) => {
    button.disabled = disabled;
  });
}

async function challengePlayer(uid, name, button) {
  button.disabled = true;
  try {
    const gameRef = databaseSdk.push(databaseSdk.ref(database, "games"));
    const state = {
      players: { x: currentUid, o: null },
      board: Array(9).fill(""),
      turn: "x",
      status: "waiting",
      invitedUid: uid,
    };
    await databaseSdk.set(gameRef, state);
    await databaseSdk.set(databaseSdk.ref(database, `challenges/${uid}/${gameRef.key}`), {
      fromUid: currentUid,
      fromName: currentName,
      gameId: gameRef.key,
      createdAt: databaseSdk.serverTimestamp(),
    });
    await joinRoom(gameRef.key);
    document.querySelector("#game-status").textContent = `Challenge sent to ${name}. Waiting for them to accept.`;
  } catch (error) {
    document.querySelector("#game-status").textContent = `Could not challenge ${name}: ${error.message}`;
    console.error(error);
  } finally {
    button.disabled = Boolean(currentRoom);
  }
}

async function startPresence(name) {
  currentName = name;
  const { database, databaseSdk } = await ensureSignedIn();
  const presenceRef = databaseSdk.ref(database, `presence/${currentUid}`);
  const writePresence = () => databaseSdk.set(presenceRef, {
    name,
    lastSeen: databaseSdk.serverTimestamp(),
  });
  databaseSdk.onValue(databaseSdk.ref(database, ".info/connected"), async (snapshot) => {
    if (!snapshot.val()) return;
    try {
      await databaseSdk.onDisconnect(presenceRef).remove();
      await writePresence();
    } catch (error) {
      playersStatus.textContent = `Could not update your online status: ${error.message}`;
      console.error(error);
    }
  }, (error) => {
    playersStatus.textContent = `Could not track your online status: ${error.message}`;
    console.error(error);
  });
  databaseSdk.onValue(databaseSdk.ref(database, "presence"), renderPlayers, (error) => {
    playersStatus.textContent = `Could not load players: ${error.message}`;
    console.error(error);
  });
  databaseSdk.onValue(databaseSdk.ref(database, `challenges/${currentUid}`), renderChallenges, (error) => {
    document.querySelector("#game-status").textContent = `Could not load challenges: ${error.message}`;
    console.error(error);
  });
  playersStatus.textContent = "Looking for players online…";
  if (roomId) {
    shareButton.textContent = "Share this game";
    await joinRoom(roomId);
  }
}

async function loadQRCode() {
  if (window.QRCode) return;
  if (!qrPromise) {
    qrPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Could not load the QR code generator."));
      document.head.append(script);
    }).catch((error) => {
      qrPromise = undefined;
      throw error;
    });
  }
  await qrPromise;
}

async function showInvite() {
  if (currentRoom) {
    await showQRCode(getRoomLink(currentRoom));
    return;
  }

  const { database, databaseSdk } = await ensureSignedIn();
  const room = databaseSdk.push(databaseSdk.ref(database, "games"));
  const state = {
    players: { x: currentUid, o: null },
    board: Array(9).fill(""),
    turn: "x",
    status: "waiting",
  };
  await databaseSdk.set(room, state);
  currentRoom = room.key;
  await joinRoom(currentRoom);
  await showQRCode(getRoomLink(currentRoom));
}

async function showQRCode(url) {
  await loadQRCode();
  qrContainer.replaceChildren();
  new window.QRCode(qrContainer, {
    text: url,
    width: 240,
    height: 240,
    colorDark: "#20231f",
    colorLight: "#fffefa",
    correctLevel: window.QRCode.CorrectLevel.M,
  });
  copyButton.dataset.url = url;
  copyButton.textContent = "Copy invite link";
  shareDialog.showModal();
}

shareButton.addEventListener("click", async () => {
  shareButton.disabled = true;
  try {
    await showInvite();
  } catch (error) {
    document.querySelector("#game-status").textContent = `Could not start online game: ${error.message}`;
    console.error(error);
  } finally {
    shareButton.disabled = false;
  }
});

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(copyButton.dataset.url);
    copyButton.textContent = "Link copied!";
  } catch (error) {
    copyButton.textContent = "Copy failed — use the QR code";
    console.error(error);
  }
});

closeButton.addEventListener("click", () => shareDialog.close());
shareDialog.addEventListener("click", (event) => {
  if (event.target === shareDialog) shareDialog.close();
});

nameInput.value = localStorage.getItem("tic-tac-toe-player-name") || "";
nameDialog.showModal();
nameForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  if (!name) {
    nameInput.focus();
    return;
  }
  localStorage.setItem("tic-tac-toe-player-name", name);
  nameDialog.close();
  startPresence(name).catch((error) => {
    playersStatus.textContent = `Could not connect to online players: ${error.message}`;
    console.error(error);
  });
});
