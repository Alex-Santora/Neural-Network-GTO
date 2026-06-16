import { RANKS, SUITS, compareHands, estimateEquity, evaluateSeven, makeDeck } from "./handEvaluator.js";

export const ACTIONS = ["fold", "check_call", "raise_33", "raise_50", "raise_75", "raise_125", "all_in"];
export const FOLD = 0;
export const CHECK_CALL = 1;
export const RAISE_33 = 2;
export const RAISE_50 = 3;
export const RAISE_75 = 4;
export const RAISE_125 = 5;
export const ALL_IN = 6;

export const GAME_STATES = Object.freeze({
  WAITING_TO_START: "WAITING_TO_START",
  POSTING_BLINDS: "POSTING_BLINDS",
  PREFLOP_BETTING: "PREFLOP_BETTING",
  DEALING_FLOP: "DEALING_FLOP",
  FLOP_BETTING: "FLOP_BETTING",
  DEALING_TURN: "DEALING_TURN",
  TURN_BETTING: "TURN_BETTING",
  DEALING_RIVER: "DEALING_RIVER",
  RIVER_BETTING: "RIVER_BETTING",
  SHOWDOWN: "SHOWDOWN",
  HAND_COMPLETE: "HAND_COMPLETE",
  STARTING_NEXT_HAND: "STARTING_NEXT_HAND",
});

const BETTING_STATES = new Set([
  GAME_STATES.PREFLOP_BETTING,
  GAME_STATES.FLOP_BETTING,
  GAME_STATES.TURN_BETTING,
  GAME_STATES.RIVER_BETTING,
]);
const DEALING_STATES = [
  GAME_STATES.DEALING_FLOP,
  GAME_STATES.DEALING_TURN,
  GAME_STATES.DEALING_RIVER,
];
const STREET_BETTING_STATES = [
  GAME_STATES.PREFLOP_BETTING,
  GAME_STATES.FLOP_BETTING,
  GAME_STATES.TURN_BETTING,
  GAME_STATES.RIVER_BETTING,
];
const STREETS = ["preflop", "flop", "turn", "river"];
const BET_FRACTIONS = {
  [RAISE_33]: 0.33,
  [RAISE_50]: 0.50,
  [RAISE_75]: 0.75,
  [RAISE_125]: 1.25,
};

export const POT_RAISE = "pot";
export const CUSTOM_BET_TO = "custom_bet_to";

function roundToChip(amount) {
  return Math.max(0, Math.round(Number(amount) || 0));
}

function rankValue(card) {
  return RANKS.indexOf(card[0]) + 2;
}

function countBy(items) {
  const counts = new Map();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return counts;
}

export class PokerEngine {
  constructor({ startingStack = 100, smallBlind = 1, bigBlind = 2 } = {}) {
    this.startingStack = startingStack;
    this.smallBlind = smallBlind;
    this.bigBlind = bigBlind;
    this.button = 0;
    this.players = this.freshPlayers();
    this.gameState = GAME_STATES.WAITING_TO_START;
    this.resetGame();
  }

  freshPlayers(stacks = [this.startingStack, this.startingStack]) {
    return stacks.map((stack) => ({
      stack,
      hole: [],
      committed: 0,
      totalCommitted: 0,
      folded: false,
      allIn: false,
    }));
  }

  resetGame() {
    this.button = 0;
    this.players = this.freshPlayers();
    this.resetHand(false);
  }

  resetHand(rotate = true) {
    this.gameState = GAME_STATES.STARTING_NEXT_HAND;
    if (rotate) this.button = 1 - this.button;
    const stacks = this.players.map((p) => Math.max(0, p.stack || this.startingStack));
    if (stacks.some((s) => s <= 0)) {
      stacks[0] = this.startingStack;
      stacks[1] = this.startingStack;
    }

    this.players = this.freshPlayers(stacks);
    this.handStartStacks = [...stacks];
    this.deck = makeDeck().sort(() => Math.random() - 0.5);
    this.board = [];
    this.pot = 0;
    this.streetIndex = 0;
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.acted = [false, false];
    this.currentPlayer = null;
    this.terminal = false;
    this.winner = null;
    this.showdown = false;
    this.potAwarded = false;
    this.previousAction = 0;
    this.actionCounts = ACTIONS.map(() => 0);

    for (let i = 0; i < 2; i++) for (const player of this.players) player.hole.push(this.deck.pop());
    this.postBlinds();
  }

  smallBlindPlayer() {
    return this.button;
  }

  bigBlindPlayer() {
    return 1 - this.button;
  }

  postBlinds() {
    this.gameState = GAME_STATES.POSTING_BLINDS;
    this.postBlind(this.smallBlindPlayer(), this.smallBlind);
    this.postBlind(this.bigBlindPlayer(), this.bigBlind);
    this.currentBet = Math.max(this.players[0].committed, this.players[1].committed);
    this.minRaise = this.bigBlind;
    this.acted = [false, false];

    // Heads-up exception: the button is the small blind and acts first preflop.
    // On every postflop street the big blind, which is the non-button player, acts first.
    this.currentPlayer = this.smallBlindPlayer();
    this.gameState = GAME_STATES.PREFLOP_BETTING;
    this.advanceAfterForcedBets();
  }

  postBlind(id, amount) {
    return this.commit(id, amount);
  }

  isBettingState(state = this.gameState) {
    return BETTING_STATES.has(state);
  }

  playerCanTakeDecision(id) {
    const player = this.players[id];
    return this.isBettingState() && !this.terminal && Boolean(player && !player.folded && !player.allIn);
  }

  canPlayerAct(id = this.currentPlayer) {
    return id === this.currentPlayer && this.playerCanTakeDecision(id);
  }

  amountToCall(id = this.currentPlayer) {
    if (id === null || id === undefined) return 0;
    return Math.max(0, this.currentBet - this.players[id].committed);
  }

  bettingPlan(id = this.currentPlayer) {
    const safeId = id ?? 0;
    const player = this.players[safeId];
    const opponent = this.players[1 - safeId];
    const amountToCall = this.amountToCall(safeId);
    const callAmount = Math.min(amountToCall, player.stack);
    const maxBetTo = player.committed + player.stack;
    const minBetTo = this.bigBlind;
    const minRaiseTo = this.currentBet + this.minRaise;
    const canRaise = this.canPlayerAct(safeId)
      && player.stack > amountToCall
      && !opponent.allIn
      && maxBetTo >= (amountToCall > 0 ? minRaiseTo : minBetTo);
    const options = {};

    const addOption = (action, targetTo) => {
      const cappedTarget = Math.min(maxBetTo, roundToChip(targetTo));
      const isAllIn = cappedTarget === maxBetTo && player.stack > 0;
      const legalTarget = amountToCall > 0
        ? cappedTarget >= minRaiseTo || isAllIn
        : cappedTarget >= minBetTo || isAllIn;
      if (!canRaise || cappedTarget <= player.committed || !legalTarget) return;
      options[action] = {
        action,
        targetTo: cappedTarget,
        cost: Math.max(0, cappedTarget - player.committed),
        isAllIn,
        isRaise: amountToCall > 0,
      };
    };

    if (amountToCall === 0) {
      for (const [action, fraction] of Object.entries(BET_FRACTIONS)) {
        addOption(Number(action), Math.max(this.bigBlind, this.pot * fraction));
      }
      addOption(POT_RAISE, Math.max(this.bigBlind, this.pot));
    } else {
      const potAfterCall = this.pot + amountToCall;
      for (const [action, fraction] of Object.entries(BET_FRACTIONS)) {
        addOption(Number(action), player.committed + amountToCall + Math.max(this.minRaise, potAfterCall * fraction));
      }
      addOption(POT_RAISE, player.committed + amountToCall + potAfterCall);
    }

    return {
      playerStack: player.stack,
      opponentStack: opponent.stack,
      playerCurrentStreetBet: player.committed,
      opponentCurrentStreetBet: opponent.committed,
      pot: this.pot,
      currentBet: this.currentBet,
      amountToCall,
      callAmount,
      minRaise: this.minRaise,
      bigBlind: this.bigBlind,
      minBetTo,
      minRaiseTo,
      maxBetTo,
      canRaise,
      options,
      allIn: {
        action: ALL_IN,
        targetTo: maxBetTo,
        cost: player.stack,
        isAllIn: true,
        isRaise: maxBetTo > this.currentBet,
      },
    };
  }

  legalActionMask(id = this.currentPlayer) {
    if (!this.canPlayerAct(id)) return ACTIONS.map(() => false);
    const player = this.players[id];
    const plan = this.bettingPlan(id);
    return [
      plan.amountToCall > 0,
      true,
      Boolean(plan.options[RAISE_33]),
      Boolean(plan.options[RAISE_50]),
      Boolean(plan.options[RAISE_75]),
      Boolean(plan.options[RAISE_125]),
      player.stack > 0,
    ];
  }

  legalActions(id = this.currentPlayer) {
    const mask = this.legalActionMask(id);
    return ACTIONS.map((name, action) => ({ action, name, legal: mask[action] })).filter((entry) => entry.legal);
  }

  normalizeAction(action, id = this.currentPlayer) {
    if (!this.canPlayerAct(id)) return null;
    const plan = this.bettingPlan(id);
    const customTarget = typeof action === "object" && action?.type === CUSTOM_BET_TO
      ? roundToChip(action.targetTo)
      : null;
    if (customTarget !== null) action = CUSTOM_BET_TO;
    const mask = this.legalActionMask(id);
    if (typeof action === "number" && !mask[action]) return null;

    if (action === FOLD) return { kind: FOLD };
    if (action === CHECK_CALL) return { kind: CHECK_CALL, targetTo: this.players[id].committed + plan.callAmount };
    if (action === ALL_IN) return { kind: ALL_IN, targetTo: plan.allIn.targetTo };
    if ([RAISE_33, RAISE_50, RAISE_75, RAISE_125].includes(action) && plan.options[action]) {
      return { kind: action, targetTo: plan.options[action].targetTo };
    }
    if (action === CUSTOM_BET_TO) {
      const player = this.players[id];
      const isLegal = plan.canRaise
        && customTarget <= plan.maxBetTo
        && customTarget > player.committed
        && (plan.amountToCall > 0
          ? customTarget >= plan.minRaiseTo || customTarget === plan.maxBetTo
          : customTarget >= plan.minBetTo || customTarget === plan.maxBetTo);
      return isLegal ? { kind: CUSTOM_BET_TO, targetTo: customTarget } : null;
    }
    return null;
  }

  step(action, id = this.currentPlayer) {
    if (id !== this.currentPlayer) return { ok: false, reason: "not_player_turn", chipsMoved: 0 };
    const normalized = this.normalizeAction(action, id);
    if (!normalized) return { ok: false, reason: "illegal_action", chipsMoved: 0 };

    const beforeStack = this.players[id].stack;
    const countedAction = typeof normalized.kind === "number" ? normalized.kind : RAISE_75;
    this.actionCounts[countedAction] += 1;
    this.previousAction = countedAction + 1;

    if (normalized.kind === FOLD) {
      this.players[id].folded = true;
      this.finishHand(1 - id, false);
      return { ok: true, reason: "fold", chipsMoved: 0 };
    }

    if (normalized.kind === CHECK_CALL) {
      this.applyBetTo(id, normalized.targetTo);
      this.acted[id] = true;
      this.advance();
      return { ok: true, chipsMoved: beforeStack - this.players[id].stack };
    }

    const previousBet = this.currentBet;
    this.applyBetTo(id, normalized.targetTo);
    if (this.players[id].committed > previousBet) this.acted = [false, false];
    this.acted[id] = true;
    this.advance();
    return { ok: true, chipsMoved: beforeStack - this.players[id].stack };
  }

  applyBetTo(id, targetTo) {
    const player = this.players[id];
    const previousBet = this.currentBet;
    const target = Math.max(player.committed, Math.min(player.committed + player.stack, roundToChip(targetTo)));
    this.commit(id, target - player.committed);
    if (player.committed > previousBet) {
      const raiseSize = player.committed - previousBet;
      if (raiseSize >= this.minRaise) this.minRaise = raiseSize;
      this.currentBet = player.committed;
    }
  }

  commit(id, amount) {
    const player = this.players[id];
    const paid = Math.min(Math.max(0, roundToChip(amount)), player.stack);
    player.stack -= paid;
    player.committed += paid;
    player.totalCommitted += paid;
    this.pot += paid;
    if (player.stack === 0) player.allIn = true;
    return paid;
  }

  roundClosed() {
    const activeIds = [0, 1].filter((id) => !this.players[id].folded);
    if (activeIds.length <= 1) return true;
    const decisionIds = activeIds.filter((id) => !this.players[id].allIn);
    if (decisionIds.length === 0) return true;
    return decisionIds.every((id) => this.acted[id] && this.players[id].committed === this.currentBet);
  }

  advanceAfterForcedBets() {
    if (!this.canPlayerAct(this.currentPlayer)) this.advance();
  }

  advance() {
    if (this.terminal || this.players.some((p) => p.folded)) return;
    if (this.roundClosed()) {
      if (this.players.some((p) => p.allIn)) {
        this.dealRemainingBoard();
        this.doShowdown();
        return;
      }
      if (this.streetIndex === 3) {
        this.doShowdown();
        return;
      }
      this.dealNextStreet();
      return;
    }

    const next = 1 - this.currentPlayer;
    if (this.playerCanTakeDecision(next)) this.currentPlayer = next;
    else if (this.playerCanTakeDecision(this.currentPlayer)) return;
    else {
      this.dealRemainingBoard();
      this.doShowdown();
    }
  }

  dealNextStreet() {
    if (!this.isBettingState()) return;
    this.gameState = DEALING_STATES[this.streetIndex];
    if (this.streetIndex === 0) this.board.push(this.deck.pop(), this.deck.pop(), this.deck.pop());
    else if (this.streetIndex === 1 || this.streetIndex === 2) this.board.push(this.deck.pop());
    this.streetIndex += 1;
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.acted = [false, false];
    for (const player of this.players) player.committed = 0;

    // Postflop heads-up order is the opposite of preflop: the big blind acts first,
    // and the button/small blind has position and acts last.
    this.currentPlayer = this.bigBlindPlayer();
    this.gameState = STREET_BETTING_STATES[this.streetIndex];
    if (!this.playerCanTakeDecision(this.currentPlayer)) this.advance();
  }

  dealRemainingBoard() {
    while (this.board.length < 5) {
      if (this.board.length < 3) this.board.push(this.deck.pop(), this.deck.pop(), this.deck.pop());
      else this.board.push(this.deck.pop());
    }
    this.streetIndex = 3;
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.acted = [false, false];
    for (const player of this.players) player.committed = 0;
  }

  doShowdown() {
    if (this.terminal) return;
    this.gameState = GAME_STATES.SHOWDOWN;
    this.refundUncalledAllIn();
    const result = compareHands(this.players[0].hole, this.players[1].hole, this.board);
    if (result > 0) this.finishHand(0, true);
    else if (result < 0) this.finishHand(1, true);
    else this.splitPot();
  }

  refundUncalledAllIn() {
    const excess = this.players[0].totalCommitted - this.players[1].totalCommitted;
    if (excess > 0) {
      this.players[0].stack += excess;
      this.pot -= excess;
      this.players[0].totalCommitted -= excess;
    } else if (excess < 0) {
      this.players[1].stack += -excess;
      this.pot -= -excess;
      this.players[1].totalCommitted += excess;
    }
  }

  awardPot(winner) {
    if (this.potAwarded) return;
    this.players[winner].stack += this.pot;
    this.pot = 0;
    this.potAwarded = true;
  }

  splitPot() {
    if (this.potAwarded) return;
    const half = Math.floor(this.pot / 2);
    this.players[0].stack += half;
    this.players[1].stack += this.pot - half;
    this.pot = 0;
    this.winner = null;
    this.showdown = true;
    this.terminal = true;
    this.potAwarded = true;
    this.currentPlayer = null;
    this.gameState = GAME_STATES.HAND_COMPLETE;
  }

  finishHand(winner, showdown) {
    this.awardPot(winner);
    this.winner = winner;
    this.showdown = showdown;
    this.terminal = true;
    this.currentPlayer = null;
    this.gameState = GAME_STATES.HAND_COMPLETE;
  }

  stateVector(id, equity = null) {
    const player = this.players[id];
    const opp = this.players[1 - id];
    const cards = [...player.hole, ...this.board];
    const encoded = [];
    for (let i = 0; i < 7; i++) {
      if (cards[i]) encoded.push((RANKS.indexOf(cards[i][0])) / 12, SUITS.indexOf(cards[i][1]) / 3);
      else encoded.push(0, 0);
    }
    const street = [0, 0, 0, 0];
    street[this.streetIndex] = 1;
    const toCall = this.amountToCall(id);
    const totalActions = Math.max(1, this.actionCounts.reduce((a, b) => a + b, 0));
    const history = this.actionCounts.map((count) => count / totalActions);
    const eq = equity ?? estimateEquity(player.hole, this.board, 120);
    return [
      ...encoded,
      ...street,
      this.pot / (this.startingStack * 2),
      player.stack / this.startingStack,
      opp.stack / this.startingStack,
      toCall / this.startingStack,
      id === this.button ? 1 : 0,
      player.stack / Math.max(1, this.pot),
      toCall / Math.max(1, this.pot + toCall),
      this.previousAction / ACTIONS.length,
      ...history,
      ...this.handFeatures(id),
      eq,
    ];
  }

  handFeatures(id) {
    const player = this.players[id];
    const cards = [...player.hole, ...this.board];
    const ranks = cards.map(rankValue);
    const boardRanks = this.board.map(rankValue);
    const rankCounts = [...countBy(ranks).values()];
    const pairCount = rankCounts.filter((count) => count === 2).length;
    const maxCount = Math.max(1, ...rankCounts);
    const madeRank = this.madeHandRank(cards);
    const holeRanks = player.hole.map(rankValue);
    const highHole = holeRanks.length ? Math.max(...holeRanks) : 2;
    const lowHole = holeRanks.length ? Math.min(...holeRanks) : 2;
    const boardHigh = Math.max(0, ...boardRanks);
    const overcards = player.hole.filter((card) => rankValue(card) > boardHigh).length / 2;
    const suitCounts = [...countBy(cards.map((card) => card[1])).values()];
    const boardSuitCounts = [...countBy(this.board.map((card) => card[1])).values()];
    const straightDraw = this.straightDrawType(ranks);

    return [
      this.preflopStrength(player.hole),
      madeRank / 8,
      highHole / 14,
      lowHole / 14,
      Math.min(pairCount, 2) / 2,
      maxCount >= 3 ? 1 : 0,
      madeRank >= 2 ? 1 : 0,
      Math.max(0, ...suitCounts) >= 4 ? 1 : 0,
      Math.max(0, ...suitCounts) >= 5 ? 1 : 0,
      straightDraw === "open" ? 1 : 0,
      straightDraw === "gutshot" ? 1 : 0,
      overcards,
      Math.min(boardRanks.filter((rank, index) => boardRanks.indexOf(rank) === index && boardRanks.filter((r) => r === rank).length >= 2).length, 2) / 2,
      Math.max(0, ...boardSuitCounts) / 5,
      this.straightTexture(boardRanks),
    ];
  }

  madeHandRank(cards) {
    if (cards.length >= 5) return evaluateSeven(cards)[0];
    const rankCounts = [...countBy(cards.map(rankValue)).values()];
    if (Math.max(1, ...rankCounts) >= 3) return 3;
    if (rankCounts.filter((count) => count === 2).length >= 2) return 2;
    if (Math.max(1, ...rankCounts) === 2) return 1;
    return 0;
  }

  preflopStrength(hole) {
    if (hole.length < 2) return 0;
    const values = hole.map(rankValue).sort((a, b) => b - a);
    const suited = hole[0][1] === hole[1][1];
    const pair = values[0] === values[1];
    const gap = Math.abs(values[0] - values[1]);
    let score = (values[0] + values[1]) / 28;
    if (pair) score += 0.32 + values[0] / 70;
    if (suited) score += 0.08;
    if (gap === 1) score += 0.06;
    else if (gap === 2) score += 0.03;
    else if (gap >= 5) score -= 0.05;
    return Math.max(0, Math.min(1, score));
  }

  straightDrawType(ranks) {
    const values = new Set(ranks);
    if (values.has(14)) values.add(1);
    let openEnded = false;
    let gutshot = false;
    for (let start = 1; start <= 10; start++) {
      const window = [start, start + 1, start + 2, start + 3, start + 4];
      const missing = window.filter((value) => !values.has(value));
      if (missing.length === 1) {
        if (missing[0] === start || missing[0] === start + 4) openEnded = true;
        else gutshot = true;
      }
    }
    if (openEnded) return "open";
    if (gutshot) return "gutshot";
    return "none";
  }

  straightTexture(ranks) {
    if (!ranks.length) return 0;
    const values = new Set(ranks);
    if (values.has(14)) values.add(1);
    let best = 0;
    for (let start = 1; start <= 10; start++) {
      let count = 0;
      for (let value = start; value < start + 5; value++) if (values.has(value)) count += 1;
      best = Math.max(best, count);
    }
    return best / 5;
  }

  observation(id) {
    const player = this.players[id];
    const toCall = this.amountToCall(id);
    const equity = estimateEquity(player.hole, this.board, 140);
    return {
      playerId: id,
      state: this.stateVector(id, equity),
      legalMask: this.legalActionMask(id),
      legalActions: this.legalActions(id),
      toCall,
      betting: this.bettingPlan(id),
      street: STREETS[this.streetIndex],
      pot: this.pot,
      equity,
      isButton: id === this.button,
      gameState: this.gameState,
      canAct: this.canPlayerAct(id),
    };
  }

  debugSnapshot(id = this.currentPlayer ?? 0) {
    return {
      gameState: this.gameState,
      activePlayer: this.currentPlayer,
      buttonPlayer: this.button,
      smallBlindPlayer: this.smallBlindPlayer(),
      bigBlindPlayer: this.bigBlindPlayer(),
      pot: this.pot,
      currentBet: this.currentBet,
      currentStreetBet: this.players.map((p) => p.committed),
      amountToCall: this.amountToCall(id),
      minRaise: this.minRaise,
      stacks: this.players.map((p) => p.stack),
      legalActions: this.legalActions(id).map((entry) => entry.name),
      boardCardCount: this.board.length,
      acted: [...this.acted],
      allIn: this.players.map((p) => p.allIn),
    };
  }
}
