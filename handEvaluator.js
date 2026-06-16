export const RANKS = "23456789TJQKA";
export const SUITS = "cdhs";

export function makeDeck() {
  const deck = [];
  for (const rank of RANKS) for (const suit of SUITS) deck.push(rank + suit);
  return deck;
}

export function rankValue(card) {
  return RANKS.indexOf(card[0]) + 2;
}

function straightHigh(values) {
  const unique = [...new Set(values)].sort((a, b) => b - a);
  if (unique.includes(14)) unique.push(1);
  for (let i = 0; i <= unique.length - 5; i++) {
    const window = unique.slice(i, i + 5);
    if (window[0] - window[4] === 4 && new Set(window).size === 5) return window[0] === 5 ? 5 : window[0];
  }
  return 0;
}

function compareScore(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}

export function evaluateFive(cards) {
  const values = cards.map(rankValue).sort((a, b) => b - a);
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = new Set(cards.map((c) => c[1])).size === 1;
  const straight = straightHigh(values);

  if (flush && straight) return [8, straight];
  if (groups[0][1] === 4) return [7, groups[0][0], Math.max(...values.filter((v) => v !== groups[0][0]))];
  if (groups[0][1] === 3 && groups[1]?.[1] === 2) return [6, groups[0][0], groups[1][0]];
  if (flush) return [5, ...values];
  if (straight) return [4, straight];
  if (groups[0][1] === 3) return [3, groups[0][0], ...values.filter((v) => v !== groups[0][0])];
  const pairs = [...counts.entries()].filter(([, count]) => count === 2).map(([value]) => value).sort((a, b) => b - a);
  if (pairs.length === 2) return [2, pairs[0], pairs[1], Math.max(...values.filter((v) => !pairs.includes(v)))];
  if (pairs.length === 1) return [1, pairs[0], ...values.filter((v) => v !== pairs[0])];
  return [0, ...values];
}

function combinations(items, size, start = 0, chosen = [], out = []) {
  if (chosen.length === size) {
    out.push([...chosen]);
    return out;
  }
  for (let i = start; i <= items.length - (size - chosen.length); i++) {
    chosen.push(items[i]);
    combinations(items, size, i + 1, chosen, out);
    chosen.pop();
  }
  return out;
}

export function evaluateSeven(cards) {
  return combinations(cards, 5).reduce((best, hand) => {
    const score = evaluateFive(hand);
    return !best || compareScore(score, best) > 0 ? score : best;
  }, null);
}

export function compareHands(holeA, holeB, board) {
  return Math.sign(compareScore(evaluateSeven([...holeA, ...board]), evaluateSeven([...holeB, ...board])));
}

export function estimateEquity(hole, board, iterations = 180) {
  const known = new Set([...hole, ...board]);
  const deck = makeDeck().filter((card) => !known.has(card));
  let wins = 0;
  for (let i = 0; i < iterations; i++) {
    const sample = [...deck].sort(() => Math.random() - 0.5);
    const opp = sample.slice(0, 2);
    const runout = [...board, ...sample.slice(2, 2 + (5 - board.length))];
    const result = compareHands(hole, opp, runout);
    wins += result > 0 ? 1 : result === 0 ? 0.5 : 0;
  }
  return wins / iterations;
}

export function cardLabel(card) {
  const suit = { c: "♣", d: "♦", h: "♥", s: "♠" }[card[1]];
  return `${card[0]}${suit}`;
}
