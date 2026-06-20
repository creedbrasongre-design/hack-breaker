const SIZE = 7;
const MAX_ROUNDS = 10;
const ACTIONS_PER_TURN = 2;

const state = {
  phase: "red",
  round: 1,
  actions: ACTIONS_PER_TURN,
  selectedAction: "move",
  selectedAgent: 0,
  keys: 0,
  alert: 0,
  winner: null,
  redAgents: [],
  firewalls: new Set(),
  honeypots: new Set(),
  breachedData: new Set(),
  logs: []
};

const fixedNodes = {
  entry: "0,3",
  core: "6,3",
  data: new Set(["3,1", "3,5", "5,2"])
};

const boardEl = document.getElementById("board");
const turnLabel = document.getElementById("turnLabel");
const roundLabel = document.getElementById("roundLabel");
const actionsLabel = document.getElementById("actionsLabel");
const keysLabel = document.getElementById("keysLabel");
const alertLabel = document.getElementById("alertLabel");
const phaseTitle = document.getElementById("phaseTitle");
const phaseHelp = document.getElementById("phaseHelp");
const redControls = document.getElementById("redControls");
const blueControls = document.getElementById("blueControls");
const logEl = document.getElementById("log");
const winnerModal = document.getElementById("winnerModal");
const winnerTitle = document.getElementById("winnerTitle");
const winnerText = document.getElementById("winnerText");

function key(x, y) {
  return `${x},${y}`;
}

function parseKey(k) {
  const [x, y] = k.split(",").map(Number);
  return { x, y };
}

function inBounds(x, y) {
  return x >= 0 && x < SIZE && y >= 0 && y < SIZE;
}

function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function isAdjacent(a, b) {
  return manhattan(a, b) === 1;
}

function addLog(text) {
  state.logs.unshift(text);
  if (state.logs.length > 18) state.logs.pop();
}

function resetGame() {
  state.phase = "red";
  state.round = 1;
  state.actions = ACTIONS_PER_TURN;
  state.selectedAction = "move";
  state.selectedAgent = 0;
  state.keys = 0;
  state.alert = 0;
  state.winner = null;
  state.firewalls = new Set(["2,3", "4,3"]);
  state.honeypots = new Set(["2,1"]);
  state.breachedData = new Set();
  state.redAgents = [
    { x: 0, y: 2, captured: false, detected: false },
    { x: 0, y: 4, captured: false, detected: false }
  ];
  state.logs = [
    "Mission begins. Red Team has entered the edge of the network.",
    "Blue Team is guarding the Web Core."
  ];
  winnerModal.classList.add("hidden");
  render();
}

function setPhase(phase) {
  state.phase = phase;
  state.actions = ACTIONS_PER_TURN;
  state.selectedAction = phase === "red" ? "move" : "firewall";

  if (phase === "red") {
    state.redAgents.forEach(agent => {
      if (!agent.captured && Math.random() < 0.35) agent.detected = false;
    });
  }

  updateActionButtons();
  render();
}

function endTurn() {
  if (state.winner) return;

  if (state.phase === "red") {
    setPhase("blue");
  } else {
    state.round += 1;
    state.alert = Math.max(0, state.alert - 1);

    if (state.round > MAX_ROUNDS) {
      endGame("Blue Team", "Blue Team protected the Web Core until the end of Round 10.");
      return;
    }

    setPhase("red");
  }
}

function spendAction() {
  state.actions -= 1;
  checkWin();
  if (state.winner) return;

  if (state.actions <= 0) {
    endTurn();
  } else {
    render();
  }
}

function currentAgent() {
  return state.redAgents[state.selectedAgent];
}

function agentAt(x, y) {
  return state.redAgents.findIndex(agent => !agent.captured && agent.x === x && agent.y === y);
}

function clickCell(x, y) {
  if (state.winner) return;

  if (state.phase === "red") {
    handleRedClick(x, y);
  } else {
    handleBlueClick(x, y);
  }
}

function handleRedClick(x, y) {
  const clickedAgent = agentAt(x, y);
  if (clickedAgent !== -1) {
    state.selectedAgent = clickedAgent;
    addLog(`Red selected Agent ${clickedAgent + 1}.`);
    render();
    return;
  }

  const agent = currentAgent();
  if (!agent || agent.captured) {
    addLog("That red agent has been captured. Select another agent.");
    render();
    return;
  }

  const target = { x, y };
  const targetKey = key(x, y);

  if (state.selectedAction === "move") {
    if (!isAdjacent(agent, target)) {
      addLog("Move blocked: red agents can move only 1 cell.");
      render();
      return;
    }

    if (state.firewalls.has(targetKey)) {
      addLog("Firewall blocked the move. Red Team must scan or choose another route.");
      state.alert += 1;
      spendAction();
      return;
    }

    agent.x = x;
    agent.y = y;

    if (state.honeypots.has(targetKey)) {
      agent.detected = true;
      state.alert += 2;
      addLog(`Agent ${state.selectedAgent + 1} stepped into a honeypot and is detected!`);
    } else {
      addLog(`Agent ${state.selectedAgent + 1} moved to ${targetKey}.`);
    }

    spendAction();
  }

  if (state.selectedAction === "scan") {
    const found = nearbyCells(agent.x, agent.y)
      .filter(k => state.firewalls.has(k) || state.honeypots.has(k) || fixedNodes.data.has(k) || fixedNodes.core === k);

    if (found.length) {
      addLog(`Scan result near Agent ${state.selectedAgent + 1}: ${found.join(", ")}.`);
    } else {
      addLog(`Scan result near Agent ${state.selectedAgent + 1}: no obvious defenses nearby.`);
    }
    spendAction();
  }

  if (state.selectedAction === "breach") {
    const here = key(agent.x, agent.y);

    if (fixedNodes.data.has(here) && !state.breachedData.has(here)) {
      state.breachedData.add(here);
      state.keys += 1;
      state.alert += 1;
      addLog(`Red stole a data key from server ${here}.`);
      spendAction();
      return;
    }

    if (fixedNodes.core === here) {
      if (state.keys >= 2) {
        endGame("Red Team", "Red Team reached the Web Core with 2 data keys and completed the breach.");
      } else {
        addLog("The Web Core is locked. Red Team needs 2 data keys first.");
        render();
      }
      return;
    }

    addLog("Nothing useful to breach on that cell. Stand on a data server or the Web Core.");
    render();
  }
}

function handleBlueClick(x, y) {
  const targetKey = key(x, y);

  if (state.selectedAction === "firewall") {
    if (fixedNodes.entry === targetKey || fixedNodes.core === targetKey || fixedNodes.data.has(targetKey)) {
      addLog("Blue cannot place a firewall on entry, data servers, or the Web Core.");
      render();
      return;
    }

    if (agentAt(x, y) !== -1) {
      addLog("Blue cannot place a firewall directly on a red agent.");
      render();
      return;
    }

    state.firewalls.add(targetKey);
    state.honeypots.delete(targetKey);
    addLog(`Blue placed a firewall at ${targetKey}.`);
    spendAction();
  }

  if (state.selectedAction === "honeypot") {
    if (fixedNodes.entry === targetKey || fixedNodes.core === targetKey || fixedNodes.data.has(targetKey)) {
      addLog("Blue cannot place a honeypot on entry, data servers, or the Web Core.");
      render();
      return;
    }

    if (agentAt(x, y) !== -1) {
      addLog("Blue cannot place a honeypot directly on a red agent.");
      render();
      return;
    }

    state.honeypots.add(targetKey);
    state.firewalls.delete(targetKey);
    addLog(`Blue placed a honeypot at ${targetKey}.`);
    spendAction();
  }

  if (state.selectedAction === "trace") {
    const idx = agentAt(x, y);

    if (idx !== -1) {
      state.redAgents[idx].captured = true;
      addLog(`Direct trace successful. Blue captured Agent ${idx + 1}!`);
      spendAction();
      return;
    }

    const nearAgent = state.redAgents.findIndex(agent =>
      !agent.captured && manhattan(agent, { x, y }) <= 1
    );

    if (nearAgent !== -1) {
      state.redAgents[nearAgent].detected = true;
      state.alert += 1;
      addLog(`Trace ping near ${targetKey}. Agent ${nearAgent + 1} is detected.`);
    } else {
      addLog(`Trace at ${targetKey} found nothing.`);
    }

    spendAction();
  }

  if (state.selectedAction === "patch") {
    if (state.firewalls.delete(targetKey) || state.honeypots.delete(targetKey)) {
      addLog(`Blue patched ${targetKey}, clearing old defense code.`);
    } else {
      addLog(`Patch at ${targetKey}: nothing to clear.`);
    }
    state.alert = Math.max(0, state.alert - 1);
    spendAction();
  }
}

function nearbyCells(x, y) {
  const cells = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const nx = x + dx;
      const ny = y + dy;
      if (inBounds(nx, ny) && !(dx === 0 && dy === 0)) {
        cells.push(key(nx, ny));
      }
    }
  }
  return cells;
}

function checkWin() {
  const allCaptured = state.redAgents.every(agent => agent.captured);
  if (allCaptured) {
    endGame("Blue Team", "Blue Team captured every red agent before the Web Core was breached.");
  }
}

function endGame(winner, text) {
  state.winner = winner;
  winnerTitle.textContent = `${winner} Wins!`;
  winnerText.textContent = text;
  winnerModal.classList.remove("hidden");
  render();
}

function render() {
  turnLabel.textContent = state.phase === "red" ? "Red Team" : "Blue Team";
  roundLabel.textContent = `${Math.min(state.round, MAX_ROUNDS)} / ${MAX_ROUNDS}`;
  actionsLabel.textContent = state.actions;
  keysLabel.textContent = `${state.keys} / 2`;
  alertLabel.textContent = state.alert;

  const redPhase = state.phase === "red";
  phaseTitle.textContent = redPhase ? "Red Team Phase" : "Blue Team Phase";
  phaseHelp.textContent = redPhase
    ? "Select a red agent, then move, scan nearby defenses, or breach a data server/Web Core."
    : "Place firewalls, trace suspected cells, drop honeypots, or patch old defenses.";
  redControls.classList.toggle("hidden", !redPhase);
  blueControls.classList.toggle("hidden", redPhase);

  renderBoard();
  renderLog();
  updateActionButtons();
}

function renderBoard() {
  boardEl.innerHTML = "";

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const k = key(x, y);
      const cell = document.createElement("button");
      cell.className = "cell";
      cell.type = "button";
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", `Cell ${k}`);

      if (fixedNodes.entry === k) cell.classList.add("entry-bg");
      if (fixedNodes.data.has(k)) cell.classList.add("data-bg");
      if (fixedNodes.core === k) cell.classList.add("core-bg");
      if (state.firewalls.has(k)) cell.classList.add("firewall-bg");
      if (state.honeypots.has(k)) cell.classList.add("honeypot-bg");

      const selected = state.phase === "red" &&
        currentAgent() &&
        !currentAgent().captured &&
        currentAgent().x === x &&
        currentAgent().y === y;
      if (selected) cell.classList.add("selected");

      const symbols = [];

      if (fixedNodes.entry === k) symbols.push(`<span class="badge entry" title="Entry">E</span>`);
      if (fixedNodes.data.has(k) && !state.breachedData.has(k)) symbols.push(`<span class="badge data" title="Data server">D</span>`);
      if (fixedNodes.core === k) symbols.push(`<span class="badge core" title="Web Core">C</span>`);
      if (state.firewalls.has(k)) symbols.push(`<span class="badge firewall" title="Firewall">F</span>`);
      if (state.honeypots.has(k)) symbols.push(`<span class="badge honeypot" title="Honeypot">H</span>`);

      state.redAgents.forEach((agent, idx) => {
        if (!agent.captured && agent.x === x && agent.y === y) {
          const className = agent.detected ? "detected-agent" : "red-agent";
          const label = agent.detected ? `Detected Agent ${idx + 1}` : `Red Agent ${idx + 1}`;
          symbols.push(`<span class="badge ${className}" title="${label}">R${idx + 1}</span>`);
          if (agent.detected) cell.classList.add("danger-bg");
        }
      });

      cell.innerHTML = `
        <div class="coords">${k}</div>
        <div class="symbols">${symbols.join("")}</div>
      `;
      cell.addEventListener("click", () => clickCell(x, y));
      boardEl.appendChild(cell);
    }
  }
}

function renderLog() {
  logEl.innerHTML = state.logs.map(item => `<li>${item}</li>`).join("");
}

function updateActionButtons() {
  const buttons = document.querySelectorAll(".action");
  buttons.forEach(btn => {
    btn.classList.toggle("active", btn.dataset.action === state.selectedAction);
  });
}

document.querySelectorAll(".action").forEach(btn => {
  btn.addEventListener("click", () => {
    state.selectedAction = btn.dataset.action;
    updateActionButtons();
  });
});

document.getElementById("endTurnBtn").addEventListener("click", endTurn);
document.getElementById("newGameBtn").addEventListener("click", resetGame);
document.getElementById("playAgainBtn").addEventListener("click", resetGame);

resetGame();
