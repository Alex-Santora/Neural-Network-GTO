import { cardLabel, evaluateSeven } from "./handEvaluator.js";
import { PokerAIModel } from "./aiModel.js";
import {
  ACTIONS,
  ALL_IN,
  CHECK_CALL,
  CUSTOM_BET_TO,
  FOLD,
  POT_RAISE,
  PokerEngine,
  RAISE_125,
  RAISE_33,
  RAISE_50,
  RAISE_75,
} from "./pokerEngine.js";

const engine = new PokerEngine();
const ai = new PokerAIModel();
const HUMAN = 0;
const AI = 1;
const QUICK_BETS = [
  { short: "1/3", label: "1/3 Pot", action: RAISE_33 },
  { short: "1/2", label: "1/2 Pot", action: RAISE_50 },
  { short: "3/4", label: "3/4 Pot", action: RAISE_75 },
  { short: "Pot", label: "Pot", action: POT_RAISE },
];
const HAND_NAMES = [
  "high card",
  "one pair",
  "two pair",
  "three of a kind",
  "straight",
  "flush",
  "full house",
  "four of a kind",
  "straight flush",
];

const el = {
  felt: document.querySelector("#felt"),
  board: document.querySelector("#board"),
  humanCards: document.querySelector("#humanCards"),
  aiCards: document.querySelector("#aiCards"),
  pot: document.querySelector("#pot"),
  potDisplay: document.querySelector("#potDisplay"),
  street: document.querySelector("#street"),
  toCall: document.querySelector("#toCall"),
  turnBanner: document.querySelector("#turnBanner"),
  lastAction: document.querySelector("#lastAction strong"),
  streetFlash: document.querySelector("#streetFlash"),
  humanStack: document.querySelector("#humanStack"),
  aiStack: document.querySelector("#aiStack"),
  humanCommitted: document.querySelector("#humanCommitted"),
  aiCommitted: document.querySelector("#aiCommitted"),
  humanStatus: document.querySelector("#humanStatus"),
  aiStatus: document.querySelector("#aiStatus"),
  humanSeat: document.querySelector("#humanSeat"),
  aiSeat: document.querySelector("#aiSeat"),
  humanDealer: document.querySelector("#humanDealer"),
  aiDealer: document.querySelector("#aiDealer"),
  humanBlind: document.querySelector("#humanBlind"),
  aiBlind: document.querySelector("#aiBlind"),
  aiThinking: document.querySelector("#aiThinking"),
  humanBetPop: document.querySelector("#humanBetPop"),
  aiBetPop: document.querySelector("#aiBetPop"),
  actionPanel: document.querySelector("#actionPanel"),
  primaryActions: document.querySelector("#primaryActions"),
  betBox: document.querySelector("#betBox"),
  betMode: document.querySelector("#betMode"),
  selectedBet: document.querySelector("#selectedBet"),
  quickBets: document.querySelector("#quickBets"),
  betSlider: document.querySelector("#betSlider"),
  confirmBet: document.querySelector("#confirmBet"),
  newHand: document.querySelector("#newHand"),
  resetGame: document.querySelector("#resetGame"),
  modelStatus: document.querySelector("#modelStatus"),
  stats: document.querySelector("#stats"),
  equity: document.querySelector("#equity"),
  handNumber: document.querySelector("#handNumber"),
  eventLog: document.querySelector("#eventLog"),
  aiProbabilities: document.querySelector("#aiProbabilities"),
  debugState: document.querySelector("#debugState"),
};

const stats = { hands: 0, humanWins: 0, aiWins: 0, showdowns: 0 };
const uiState = {
  aiThinking: false,
  aiRunning: false,
  animating: false,
  previousBoardCount: 0,
  handNumber: 1,
  lastAction: "New hand starting",
  selectedRaiseAction: RAISE_75,
  selectedRaiseAmount: 0,
  playerStatus: ["Waiting", "Waiting"],
  lastAiMix: null,
  actionInFlight: false,
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatStreet(street) {
  return street.charAt(0).toUpperCase() + street.slice(1);
}

function handName(id) {
  if (engine.board.length < 5) return "";
  const score = evaluateSeven([...engine.players[id].hole, ...engine.board]);
  return HAND_NAMES[score?.[0] ?? 0];
}

function addLog(message) {
  const item = document.createElement("li");
  item.textContent = message;
  el.eventLog.prepend(item);
  while (el.eventLog.children.length > 12) el.eventLog.lastElementChild.remove();
}

function setLastAction(message) {
  uiState.lastAction = message;
  addLog(message);
}

function resetHandUi(message = "New hand starting") {
  el.eventLog.replaceChildren();
  uiState.lastAiMix = null;
  uiState.previousBoardCount = 0;
  uiState.playerStatus = ["Waiting", "Waiting"];
  setLastAction(message);
}

function rankFromLabel(label) {
  return label.replace(/[♣♦♥♠]/g, "");
}

function cardNode(card, { hidden = false, fresh = false, winning = false } = {}) {
  const div = document.createElement("div");
  const label = card ? cardLabel(card) : "";
  const red = card?.[1] === "h" || card?.[1] === "d";
  div.className = [
    "card",
    hidden ? "hidden" : "",
    !card ? "empty" : "",
    red && !hidden ? "red" : "",
    fresh ? "reveal" : "",
    winning ? "winning" : "",
  ].filter(Boolean).join(" ");
  div.dataset.rank = hidden || !card ? "" : rankFromLabel(label);
  div.textContent = hidden ? "?" : label;
  return div;
}

function renderCards(container, cards, { hidden = false, slots = cards.length, freshFrom = Infinity, winning = false } = {}) {
  container.replaceChildren();
  for (let i = 0; i < slots; i++) {
    container.appendChild(cardNode(cards[i], {
      hidden: hidden || !cards[i],
      fresh: i >= freshFrom && Boolean(cards[i]),
      winning,
    }));
  }
}

function toCallFor(id) {
  return engine.bettingPlan(id).amountToCall;
}

function actionTarget(action, id = HUMAN) {
  const player = engine.players[id];
  const plan = engine.bettingPlan(id);
  if (action === FOLD) return 0;
  if (action === CHECK_CALL) return player.committed + plan.callAmount;
  if (action === ALL_IN) return plan.allIn.targetTo;
  if (action === POT_RAISE) return plan.options[POT_RAISE]?.targetTo ?? plan.allIn.targetTo;
  if (typeof action === "object" && action?.type === CUSTOM_BET_TO) return action.targetTo;
  return plan.options[action]?.targetTo ?? player.committed;
}

function actionCost(action, id = HUMAN) {
  return Math.max(0, actionTarget(action, id) - engine.players[id].committed);
}

function legalRaiseActions(id = HUMAN) {
  const plan = engine.bettingPlan(id);
  return [RAISE_33, RAISE_50, RAISE_75, RAISE_125, POT_RAISE].filter((action) => plan.options[action]);
}

function actionForAmount(amount, id = HUMAN) {
  const candidates = legalRaiseActions(id);
  if (!candidates.length) return null;
  return candidates.reduce((best, action) => {
    const delta = Math.abs(actionTarget(action, id) - amount);
    const bestDelta = Math.abs(actionTarget(best, id) - amount);
    return delta < bestDelta ? action : best;
  }, candidates[0]);
}

function exactActionFromSlider(id = HUMAN) {
  return { type: CUSTOM_BET_TO, targetTo: Number(el.betSlider.value) };
}

function actionVerb(action, id = HUMAN) {
  const toCall = toCallFor(id);
  if (action === CHECK_CALL) return toCall > 0 ? "Call" : "Check";
  if (action === ALL_IN) return "All In";
  if (action === FOLD) return "Fold";
  return toCall > 0 ? "Raise to" : "Bet";
}

function engineAction(action, id = HUMAN) {
  if (action === POT_RAISE) return { type: CUSTOM_BET_TO, targetTo: actionTarget(action, id) };
  return action;
}

function actionMessage(actor, action, contributed, targetCommitment, beforeToCall) {
  const name = actor === HUMAN ? "You" : "AI";
  if (action === FOLD) return `${name} folded`;
  if (action === CHECK_CALL) return contributed > 0 ? `${name} called ${contributed} bb` : `${name} checked`;
  if (action === ALL_IN) return `${name} went all in for ${contributed} bb`;
  if (beforeToCall > 0) return `${name} raised to ${targetCommitment} bb`;
  return `${name} bet ${contributed} bb`;
}

function statusForAction(action, contributed, targetCommitment, beforeToCall) {
  if (action === FOLD) return "Folded";
  if (action === ALL_IN) return "All in";
  if (action === CHECK_CALL) return contributed > 0 ? "Called" : "Checked";
  return beforeToCall > 0 ? "Raised" : "Bet";
}

function streetNameForBoard(beforeBoard, afterBoard) {
  if (beforeBoard < 3 && afterBoard >= 3) return "Flop";
  if (beforeBoard < 4 && afterBoard >= 4) return "Turn";
  if (beforeBoard < 5 && afterBoard >= 5) return "River";
  return "";
}

function terminalActionMessage(beforePot) {
  if (!engine.terminal) return "";
  if (engine.winner === null) return `Split pot. Both players show ${handName(HUMAN)}.`;
  const winner = engine.winner === HUMAN ? "You" : "AI";
  if (engine.showdown) return `${winner} won ${beforePot} bb with ${handName(engine.winner)}`;
  return `${winner} won ${beforePot} bb`;
}

function setBadge(element, text) {
  element.textContent = text;
  element.classList.toggle("acting", text === "Acting");
  element.classList.toggle("folded", text === "Folded");
  element.classList.toggle("allin", text === "All in");
}

function renderTurnState() {
  el.turnBanner.classList.remove("your-turn", "ai-turn", "terminal");
  if (engine.terminal) {
    el.turnBanner.textContent = engine.showdown ? "Showdown" : "Waiting for Next Hand";
    el.turnBanner.classList.add("terminal");
  } else if (uiState.aiThinking || engine.currentPlayer === AI) {
    el.turnBanner.textContent = "AI Thinking...";
    el.turnBanner.classList.add("ai-turn");
  } else if (engine.canPlayerAct(HUMAN)) {
    el.turnBanner.textContent = "Your Action";
    el.turnBanner.classList.add("your-turn");
  } else {
    el.turnBanner.textContent = engine.gameState.replaceAll("_", " ");
    el.turnBanner.classList.add("terminal");
  }
}

function renderBlindAndDealer() {
  const humanButton = engine.button === HUMAN;
  el.humanDealer.classList.toggle("visible", humanButton);
  el.aiDealer.classList.toggle("visible", !humanButton);
  el.humanBlind.textContent = humanButton ? "SB" : "BB";
  el.aiBlind.textContent = humanButton ? "BB" : "SB";
  el.humanBlind.classList.add("visible");
  el.aiBlind.classList.add("visible");
}

function renderPrimaryActions() {
  el.primaryActions.replaceChildren();
  const mask = engine.legalActionMask(HUMAN);
  const plan = engine.bettingPlan(HUMAN);
  const canAct = engine.canPlayerAct(HUMAN) && !uiState.aiThinking && !uiState.animating && !uiState.actionInFlight;
  const toCall = plan.amountToCall;
  const raiseActions = legalRaiseActions(HUMAN);
  const selectedIsCustom = typeof uiState.selectedRaiseAction === "object" && uiState.selectedRaiseAction?.type === CUSTOM_BET_TO;
  if (!selectedIsCustom && (!uiState.selectedRaiseAction || !plan.options[uiState.selectedRaiseAction])) {
    uiState.selectedRaiseAction = raiseActions[raiseActions.length - 1] ?? null;
  }
  const selectedTarget = selectedIsCustom ? uiState.selectedRaiseAmount : uiState.selectedRaiseAction ? actionTarget(uiState.selectedRaiseAction) : 0;
  const actions = toCall > 0 ? [FOLD, CHECK_CALL] : [CHECK_CALL];
  if (selectedTarget > 0 && plan.canRaise) actions.push({ type: CUSTOM_BET_TO, targetTo: selectedTarget });
  if (mask[ALL_IN] && (!plan.canRaise || selectedTarget !== plan.allIn.targetTo)) actions.push(ALL_IN);

  actions.forEach((action) => {
    if (typeof action === "number" && action !== ALL_IN && !mask[action]) return;
    const button = document.createElement("button");
    button.type = "button";
    const isCustom = typeof action === "object" && action?.type === CUSTOM_BET_TO;
    button.className = [
      "action-button",
      action === FOLD ? "fold" : "",
      action === CHECK_CALL ? "call" : "",
      action === ALL_IN ? "all-in" : "",
      isCustom ? "raise" : "",
    ].filter(Boolean).join(" ");
    button.disabled = !canAct;
    const cost = actionCost(action);
    const title = actionVerb(action);
    const target = actionTarget(action);
    let titleText = title;
    let detail = "";
    if (action === CHECK_CALL) titleText = cost > 0 ? "Call" : "Check";
    if (isCustom) titleText = toCall > 0 ? "Raise to" : "Bet";
    if (action === ALL_IN) titleText = "All In";
    if (action === FOLD) titleText = "Fold";
    if (action === CHECK_CALL && cost > 0) detail = `${cost} BB`;
    else if (isCustom) detail = `${target} BB`;
    else if (action === ALL_IN) detail = `${cost} BB`;
    button.innerHTML = `<span>${titleText}</span>${detail ? `<small>${detail}</small>` : ""}`;
    button.addEventListener("click", () => humanAction(action));
    el.primaryActions.appendChild(button);
  });
}

function renderBetBox() {
  const canAct = engine.canPlayerAct(HUMAN) && !uiState.aiThinking && !uiState.animating && !uiState.actionInFlight;
  const plan = engine.bettingPlan(HUMAN);
  const raiseActions = legalRaiseActions(HUMAN);
  const canRaise = raiseActions.length > 0;
  el.betBox.hidden = !canRaise;
  if (!canRaise) return;

  const toCall = toCallFor(HUMAN);
  const minAmount = toCall > 0 ? plan.minRaiseTo : plan.minBetTo;
  const maxAmount = plan.maxBetTo;
  const selectedIsCustom = typeof uiState.selectedRaiseAction === "object" && uiState.selectedRaiseAction?.type === CUSTOM_BET_TO;
  if (!selectedIsCustom && (!uiState.selectedRaiseAction || !plan.options[uiState.selectedRaiseAction])) {
    uiState.selectedRaiseAction = raiseActions[raiseActions.length - 1];
  }
  uiState.selectedRaiseAmount = selectedIsCustom ? uiState.selectedRaiseAmount : actionTarget(uiState.selectedRaiseAction);
  uiState.selectedRaiseAmount = Math.min(maxAmount, Math.max(minAmount, uiState.selectedRaiseAmount));
  el.betMode.textContent = toCall > 0 ? "Raise sizing" : "Bet sizing";
  el.betSlider.min = minAmount;
  el.betSlider.max = maxAmount;
  el.betSlider.value = Math.min(maxAmount, Math.max(minAmount, uiState.selectedRaiseAmount));
  el.selectedBet.textContent = `${Number(el.betSlider.value)} bb`;
  el.confirmBet.textContent = `${toCall > 0 ? "Raise to" : "Bet"} ${Number(el.betSlider.value)} BB`;
  el.confirmBet.disabled = !canAct;

  el.quickBets.replaceChildren();
  QUICK_BETS.forEach(({ short, action }) => {
    const option = plan.options[action];
    if (!option) return;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${short} ${option.targetTo}`;
    button.disabled = !canAct;
    button.classList.toggle("active", actionTarget(uiState.selectedRaiseAction) === option.targetTo);
    button.addEventListener("click", () => {
      uiState.selectedRaiseAction = action;
      uiState.selectedRaiseAmount = option.targetTo;
      el.betSlider.value = uiState.selectedRaiseAmount;
      renderBetBox();
      renderPrimaryActions();
    });
    el.quickBets.appendChild(button);
  });
}

function renderAiProbabilities() {
  el.aiProbabilities.replaceChildren();
  const percentages = uiState.lastAiMix ?? ACTIONS.map(() => 0);
  ACTIONS.forEach((name, action) => {
    const row = document.createElement("div");
    row.className = "prob-row";
    const pct = Math.round((percentages[action] ?? 0) * 100);
    row.innerHTML = `<span>${name.replace("_", " ")}</span><div class="prob-bar"><span style="width:${pct}%"></span></div><strong>${pct}%</strong>`;
    el.aiProbabilities.appendChild(row);
  });
}

function renderDebugPanel() {
  if (!el.debugState) return;
  const snapshot = engine.debugSnapshot(engine.currentPlayer ?? HUMAN);
  el.debugState.textContent = JSON.stringify({
    ...snapshot,
    animationRunning: uiState.animating || uiState.actionInFlight,
    aiThinking: uiState.aiThinking,
    aiTimerActive: uiState.aiRunning,
  }, null, 2);
}

function render() {
  const humanObs = engine.observation(HUMAN);
  const boardFreshFrom = engine.board.length > uiState.previousBoardCount ? uiState.previousBoardCount : Infinity;
  const winnerIsHuman = engine.terminal && engine.winner === HUMAN;
  const winnerIsAi = engine.terminal && engine.winner === AI;

  renderCards(el.board, engine.board, { slots: 5, freshFrom: boardFreshFrom, winning: engine.terminal && engine.showdown });
  renderCards(el.humanCards, engine.players[HUMAN].hole, { winning: winnerIsHuman });
  renderCards(el.aiCards, engine.players[AI].hole, { hidden: !(engine.terminal && engine.showdown), winning: winnerIsAi });
  uiState.previousBoardCount = engine.board.length;

  el.pot.textContent = engine.pot;
  el.street.textContent = formatStreet(humanObs.street);
  el.toCall.textContent = humanObs.toCall;
  el.lastAction.textContent = uiState.lastAction;
  el.humanStack.textContent = engine.players[HUMAN].stack;
  el.aiStack.textContent = engine.players[AI].stack;
  el.humanCommitted.textContent = engine.players[HUMAN].committed;
  el.aiCommitted.textContent = engine.players[AI].committed;
  el.modelStatus.textContent = ai.status;
  el.stats.textContent = `${stats.hands} hands | You ${stats.humanWins} | AI ${stats.aiWins} | Showdowns ${stats.showdowns}`;
  el.equity.textContent = `${Math.round(humanObs.equity * 100)}%`;
  el.handNumber.textContent = `Hand ${uiState.handNumber}`;
  el.aiThinking.classList.toggle("visible", uiState.aiThinking);

  const humanActive = engine.canPlayerAct(HUMAN) && !uiState.aiThinking && !uiState.animating && !uiState.actionInFlight;
  const aiActive = !engine.terminal && (engine.currentPlayer === AI || uiState.aiThinking);
  el.humanSeat.classList.toggle("active", humanActive);
  el.aiSeat.classList.toggle("active", aiActive);
  el.humanSeat.classList.toggle("inactive", !humanActive && !winnerIsHuman);
  el.aiSeat.classList.toggle("inactive", !aiActive && !winnerIsAi);
  el.humanSeat.classList.toggle("winner", winnerIsHuman);
  el.aiSeat.classList.toggle("winner", winnerIsAi);
  el.actionPanel.classList.toggle("locked", !humanActive || uiState.animating);

  setBadge(el.humanStatus, humanActive ? "Acting" : uiState.playerStatus[HUMAN]);
  setBadge(el.aiStatus, aiActive ? "Acting" : uiState.playerStatus[AI]);
  renderTurnState();
  renderBlindAndDealer();
  renderBetBox();
  renderPrimaryActions();
  renderAiProbabilities();
  renderDebugPanel();
}

function maybeRecordHand() {
  if (!engine.terminal || engine.recorded) return;
  engine.recorded = true;
  stats.hands += 1;
  stats.humanWins += engine.winner === HUMAN ? 1 : 0;
  stats.aiWins += engine.winner === AI ? 1 : 0;
  stats.showdowns += engine.showdown ? 1 : 0;
}

function showStreetFlash(text) {
  if (!text) return;
  el.streetFlash.textContent = text;
  el.streetFlash.classList.remove("visible");
  void el.streetFlash.offsetWidth;
  el.streetFlash.classList.add("visible");
}

function showBetPop(actor, amount) {
  if (amount <= 0) return;
  const pop = actor === HUMAN ? el.humanBetPop : el.aiBetPop;
  pop.textContent = `+${amount} bb`;
  pop.classList.remove("visible");
  void pop.offsetWidth;
  pop.classList.add("visible");
}

function animateChips(actor, amount) {
  if (amount <= 0) return sleep(0);
  const from = (actor === HUMAN ? el.humanSeat : el.aiSeat).getBoundingClientRect();
  const to = el.potDisplay.getBoundingClientRect();
  const chip = document.createElement("div");
  chip.className = [
    "chip-flight",
    actor === AI ? "ai-flight" : "",
    amount >= engine.startingStack / 2 ? "big" : "",
  ].filter(Boolean).join(" ");
  chip.textContent = amount;
  chip.style.setProperty("--from-x", `${from.left + from.width / 2}px`);
  chip.style.setProperty("--from-y", `${from.top + from.height / 2}px`);
  chip.style.setProperty("--to-x", `${to.left + to.width / 2}px`);
  chip.style.setProperty("--to-y", `${to.top + to.height / 2}px`);
  document.body.appendChild(chip);
  return new Promise((resolve) => {
    chip.addEventListener("animationend", () => {
      chip.remove();
      el.potDisplay.classList.remove("pulse");
      void el.potDisplay.offsetWidth;
      el.potDisplay.classList.add("pulse");
      resolve();
    }, { once: true });
  });
}

async function applyAction(action) {
  if (uiState.actionInFlight || !engine.isBettingState()) return false;
  const actor = engine.currentPlayer;
  const normalized = engine.normalizeAction(action, actor);
  if (!normalized) {
    render();
    return false;
  }
  const contributed = actionCost(action, actor);
  const targetCommitment = actionTarget(action, actor);
  const beforeToCall = toCallFor(actor);
  const beforeBoard = engine.board.length;
  const beforePot = engine.pot + (action === FOLD ? 0 : contributed);
  uiState.actionInFlight = true;
  uiState.animating = true;
  uiState.playerStatus[actor] = statusForAction(action, contributed, targetCommitment, beforeToCall);
  setLastAction(actionMessage(actor, action, contributed, targetCommitment, beforeToCall));
  showBetPop(actor, contributed);
  render();
  await animateChips(actor, contributed);
  const result = engine.step(engineAction(action, actor), actor);
  if (!result.ok) {
    uiState.animating = false;
    uiState.actionInFlight = false;
    render();
    return false;
  }
  const street = streetNameForBoard(beforeBoard, engine.board.length);
  if (street) {
    setLastAction(`${street} dealt`);
    showStreetFlash(street);
  }
  if (engine.terminal) {
    const terminal = terminalActionMessage(beforePot);
    if (terminal) {
      setLastAction(terminal);
      if (engine.showdown) showStreetFlash("Showdown");
    }
  }
  maybeRecordHand();
  uiState.animating = false;
  uiState.actionInFlight = false;
  render();
  return true;
}

async function humanAction(action) {
  if (!engine.canPlayerAct(HUMAN) || uiState.aiThinking || uiState.animating || uiState.actionInFlight) return;
  const acted = await applyAction(action);
  if (acted) await runAI();
}

async function runAI() {
  if (uiState.aiRunning || uiState.animating || uiState.actionInFlight) return;
  uiState.aiRunning = true;
  while (engine.canPlayerAct(AI) && engine.isBettingState() && !uiState.animating && !uiState.actionInFlight) {
    uiState.aiThinking = true;
    uiState.playerStatus[AI] = "Acting";
    render();
    await sleep(950 + Math.round(Math.random() * 850));
    if (!engine.canPlayerAct(AI) || !engine.isBettingState() || uiState.animating || uiState.actionInFlight) break;
    const obs = engine.observation(AI);
    uiState.lastAiMix = ai.actionPercentages(obs);
    const action = ai.chooseAction(obs);
    uiState.aiThinking = false;
    await applyAction(action);
    await sleep(520);
  }
  uiState.aiThinking = false;
  uiState.aiRunning = false;
  render();
}

async function legalStartupAnimations() {
  uiState.animating = true;
  render();
  const smallBlindActor = engine.button;
  const bigBlindActor = 1 - engine.button;
  const smallBlindPaid = engine.players[smallBlindActor].committed;
  const bigBlindPaid = engine.players[bigBlindActor].committed;
  showBetPop(smallBlindActor, smallBlindPaid);
  showBetPop(bigBlindActor, bigBlindPaid);
  await Promise.all([
    animateChips(smallBlindActor, smallBlindPaid),
    sleep(120).then(() => animateChips(bigBlindActor, bigBlindPaid)),
  ]);
  uiState.animating = false;
  render();
}

el.betSlider.addEventListener("input", () => {
  uiState.selectedRaiseAction = exactActionFromSlider();
  uiState.selectedRaiseAmount = actionTarget(uiState.selectedRaiseAction);
  el.selectedBet.textContent = `${uiState.selectedRaiseAmount} bb`;
  el.confirmBet.textContent = `${toCallFor(HUMAN) > 0 ? "Raise to" : "Bet"} ${uiState.selectedRaiseAmount} bb`;
  renderPrimaryActions();
});

el.confirmBet.addEventListener("click", () => {
  const action = exactActionFromSlider();
  if (action !== null) humanAction(action);
});

el.newHand.addEventListener("click", async () => {
  if (uiState.animating || uiState.aiThinking || uiState.actionInFlight) return;
  uiState.handNumber += 1;
  engine.resetHand(true);
  resetHandUi("New hand starting");
  render();
  await legalStartupAnimations();
  await runAI();
});

el.resetGame.addEventListener("click", async () => {
  if (uiState.animating || uiState.aiThinking || uiState.actionInFlight) return;
  stats.hands = stats.humanWins = stats.aiWins = stats.showdowns = 0;
  uiState.handNumber = 1;
  engine.resetGame();
  resetHandUi("New session starting");
  render();
  await legalStartupAnimations();
  await runAI();
});

await ai.load();
resetHandUi("New hand starting");
render();
await legalStartupAnimations();
await runAI();
