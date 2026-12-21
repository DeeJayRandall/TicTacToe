const cells = Array.from(document.querySelectorAll(".cell"));
const status = document.querySelector("#game-status");
const restartButton = document.querySelector("#restart");
const winningLines = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

let board;
let humanMark = "X";
let computerMark = "O";
let gameOver = false;
let computerTurn = false;
let computerTimer;
let multiplayerMode = false;
let multiplayerMove;
let multiplayerRestart;

function getWinningLine(position, mark) {
  return winningLines.find((line) => line.every((index) => position[index] === mark));
}

function updateStatus(message) {
  status.textContent = message;
}

function reportMultiplayerError(error) {
  updateStatus(`Online game error: ${error.message}`);
  console.error(error);
}

function renderBoard() {
  cells.forEach((cell, index) => {
    cell.textContent = board[index];
    cell.disabled = gameOver || computerTurn || board[index] !== "";
    cell.setAttribute(
      "aria-label",
      `Row ${Math.floor(index / 3) + 1}, column ${(index % 3) + 1}${board[index] ? `, ${board[index]}` : ""}`,
    );
    cell.classList.toggle("winning", winningLine?.includes(index) ?? false);
  });
}

let winningLine;

function finishIfOver(mark) {
  winningLine = getWinningLine(board, mark);
  if (winningLine) {
    gameOver = true;
    updateStatus(mark === humanMark ? "You win!" : "Computer wins!");
    return true;
  }
  if (board.every(Boolean)) {
    gameOver = true;
    updateStatus("It's a draw!");
    return true;
  }
  return false;
}

function scorePosition(position, depth, isMaximizing) {
  if (getWinningLine(position, computerMark)) return 10 - depth;
  if (getWinningLine(position, humanMark)) return depth - 10;
  if (position.every(Boolean)) return 0;

  let bestScore = isMaximizing ? -Infinity : Infinity;
  for (let index = 0; index < position.length; index += 1) {
    if (position[index] !== "") continue;
    position[index] = isMaximizing ? computerMark : humanMark;
    const score = scorePosition(position, depth + 1, !isMaximizing);
    position[index] = "";
    bestScore = isMaximizing ? Math.max(score, bestScore) : Math.min(score, bestScore);
  }
  return bestScore;
}

function chooseComputerMove() {
  let bestScore = -Infinity;
  let bestMoves = [];
  for (let index = 0; index < board.length; index += 1) {
    if (board[index] !== "") continue;
    board[index] = computerMark;
    const score = scorePosition(board, 0, false);
    board[index] = "";
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [index];
    } else if (score === bestScore) {
      bestMoves.push(index);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function playComputerTurn() {
  const move = chooseComputerMove();
  board[move] = computerMark;
  computerTurn = false;
  if (!finishIfOver(computerMark)) {
    updateStatus(`Your turn — you're ${humanMark}.`);
  }
  renderBoard();
}

function handleCellClick(event) {
  const index = cells.indexOf(event.currentTarget);
  if (gameOver || computerTurn || board[index] !== "") return;

  if (multiplayerMode) {
    Promise.resolve().then(() => multiplayerMove(index)).catch(reportMultiplayerError);
    return;
  }

  board[index] = humanMark;
  if (finishIfOver(humanMark)) {
    renderBoard();
    return;
  }

  computerTurn = true;
  updateStatus("Computer is thinking…");
  renderBoard();
  computerTimer = window.setTimeout(playComputerTurn, 300);
}

function startNewGame(alternateMark = true) {
  window.clearTimeout(computerTimer);
  if (alternateMark) humanMark = humanMark === "X" ? "O" : "X";
  computerMark = humanMark === "X" ? "O" : "X";
  board = Array(9).fill("");
  gameOver = false;
  computerTurn = false;
  winningLine = null;
  updateStatus(`Your turn — you're ${humanMark}.`);
  renderBoard();
}

cells.forEach((cell) => cell.addEventListener("click", handleCellClick));
restartButton.addEventListener("click", () => {
  if (multiplayerMode) {
    Promise.resolve().then(() => multiplayerRestart()).catch(reportMultiplayerError);
    return;
  }
  startNewGame();
});

board = Array(9).fill("");
startNewGame(false);

window.ticTacToeGame = {
  startMultiplayer({ mark, board: nextBoard, status: message, phase, turn, onMove, onRestart }) {
    window.clearTimeout(computerTimer);
    multiplayerMode = true;
    humanMark = mark;
    computerMark = mark === "X" ? "O" : "X";
    multiplayerMove = onMove;
    multiplayerRestart = onRestart;
    this.updateMultiplayer({ board: nextBoard, status: message, phase, turn });
    restartButton.textContent = "New game";
  },
  updateMultiplayer({ board: nextBoard, status: message, phase, turn }) {
    multiplayerMode = true;
    board = [...nextBoard];
    gameOver = ["x-wins", "o-wins", "draw"].includes(phase);
    computerTurn = turn !== humanMark || phase === "waiting";
    winningLine = getWinningLine(board, phase === "x-wins" ? "X" : "O");
    updateStatus(message);
    renderBoard();
  },
};
