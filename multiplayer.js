import { firebaseConfig } from "./firebase-config.js";

const shareButton = document.querySelector("#share-game");
const shareDialog = document.querySelector("#share-dialog");
const qrContainer = document.querySelector("#qr-code");
const copyButton = document.querySelector("#copy-link");
const closeButton = document.querySelector("#close-share");
const game = window.ticTacToeGame;
const roomId = new URLSearchParams(window.location.search).get("room");

let currentRoom;
let currentUid;
let currentMark;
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
  const { appSdk, authSdk, databaseSdk } = await loadFirebase();
  const app = appSdk.getApps().length ? appSdk.getApp() : appSdk.initializeApp(firebaseConfig);
  const auth = authSdk.getAuth(app);
  await auth.authStateReady();
  const credential = auth.currentUser
    ? { user: auth.currentUser }
    : await authSdk.signInAnonymously(auth);
  currentUid = credential.user.uid;
  return { database: databaseSdk.getDatabase(app), databaseSdk };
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

if (roomId) {
  shareButton.textContent = "Share this game";
  joinRoom(roomId).catch((error) => {
    document.querySelector("#game-status").textContent = `Could not join online game: ${error.message}`;
    console.error(error);
  });
}
