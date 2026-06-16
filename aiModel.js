import { ACTIONS, ALL_IN, CHECK_CALL, FOLD, RAISE_33, RAISE_50, RAISE_75, RAISE_125 } from "./pokerEngine.js";

function relu(values) {
  return values.map((v) => Math.max(0, v));
}

function linear(input, layer) {
  return layer.weight.map((row, i) => row.reduce((sum, weight, j) => sum + weight * input[j], layer.bias[i]));
}

export class PokerAIModel {
  constructor() {
    this.model = null;
    this.status = "not loaded";
  }

  async load(url = "./model/model.json") {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.model = await response.json();
      this.status = `loaded ${this.model.actions?.length ?? 0}-action model`;
    } catch (error) {
      console.warn("Falling back to equity policy:", error);
      this.model = null;
      this.status = "fallback equity policy";
    }
  }

  predict(state) {
    let x = state;
    for (const layer of this.model.layers) {
      if (layer.type === "linear") x = linear(x, layer);
      if (layer.type === "relu") x = relu(x);
    }
    return x;
  }

  actionPercentages(obs) {
    if (!this.model) return this.heuristicPercentages(obs);
    const scores = this.predict(obs.state);
    const legalScores = scores.map((score, action) => (obs.legalMask[action] ? score : -Infinity));
    const maxScore = Math.max(...legalScores.filter(Number.isFinite));
    const weights = legalScores.map((score) => (Number.isFinite(score) ? Math.exp((score - maxScore) / 0.85) : 0));
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    return weights.map((weight) => weight / total);
  }

  chooseAction(obs) {
    const percentages = this.actionPercentages(obs);
    let roll = Math.random();
    for (let action = 0; action < percentages.length; action++) {
      roll -= percentages[action];
      if (roll <= 0 && obs.legalMask[action]) return action;
    }
    return CHECK_CALL;
  }

  heuristicPercentages(obs) {
    const weights = ACTIONS.map((_, action) => (obs.legalMask[action] ? 0.02 : 0));
    const e = obs.equity;
    weights[CHECK_CALL] += 0.45;
    if (obs.toCall > 0 && e + 0.03 < obs.toCall / Math.max(1, obs.pot + obs.toCall) && obs.legalMask[FOLD]) weights[FOLD] += 0.65;
    if (e > 0.52 && obs.legalMask[RAISE_33]) weights[RAISE_33] += 0.25;
    if (e > 0.58 && obs.legalMask[RAISE_50]) weights[RAISE_50] += 0.25;
    if (e > 0.66 && obs.legalMask[RAISE_75]) weights[RAISE_75] += 0.35;
    if (e > 0.76 && obs.legalMask[RAISE_125]) weights[RAISE_125] += 0.35;
    if (e > 0.9 && obs.legalMask[ALL_IN]) weights[ALL_IN] += 0.5;
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    return weights.map((weight) => weight / total);
  }
}
