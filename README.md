# Heads-Up Hold'em Browser Demo

A static browser-based heads-up Texas Hold'em poker game where a human player can play against an AI opponent powered by an exported neural-network policy.

This folder contains the deployable frontend for the project. It is designed to run without a backend, which makes it easy to demo through GitHub Pages, a local static server, or the generated standalone HTML file.

## Overview

The website is the playable product layer for the poker RL project. It connects a custom JavaScript poker engine, real-time game-state rendering, browser-side neural-network inference, and a polished poker-table interface into a static web app.

The AI model is trained offline in the Python pipeline under `../poker-rl-training/`, exported to JSON, and loaded by the browser from `model/model.json`. During gameplay, the frontend builds an observation from the current game state, applies legal-action masking, runs the model, converts action scores into a probability mix, and samples an AI action.

Because the site is static, the demo is simple to host and review. There is no database, API server, or runtime training process inside the browser. The browser app only runs gameplay, state updates, UI rendering, and model inference.

## Key Features

- Playable heads-up Texas Hold'em against an AI opponent
- Static HTML, CSS, and JavaScript deployment
- Custom JavaScript poker engine with game-state management
- Browser-side model loading from `model/model.json`
- Client-side neural-network inference with a fallback equity policy
- Legal action validation for fold, check/call, raises, pot-sized betting, custom bet sizing, and all-in decisions
- Dealer/button rotation, blind posting, betting rounds, street advancement, pot tracking, stack tracking, all-in handling, showdown resolution, and split-pot handling
- Real-time poker-table UI with player seats, board cards, stack badges, bet badges, pot display, and turn indicators
- Dynamic action panel with legal buttons, quick bet sizes, custom slider sizing, and all-in controls
- Session panel showing model status, record, hand equity, action history, AI action mix, and debug state
- Gameplay animations for chip movement, pot updates, card reveals, street transitions, AI thinking, and bet feedback
- Standalone build script for creating a single-file `standalone.html`

## What Runs In The Browser

```text
index.html
  -> game.js
  -> pokerEngine.js
  -> handEvaluator.js
  -> aiModel.js
  -> model/model.json
  -> style.css
```

Runtime flow:

```text
User Action / AI Action
  -> Legal Action Check
  -> Poker Engine State Update
  -> Observation Encoding
  -> AI Model Inference
  -> UI Render
  -> Animation + History Update
```

## File Structure

```text
website/
  index.html            # Static app shell
  style.css             # Poker table layout, responsive styling, and animations
  game.js               # UI rendering, event handling, and human/AI game loop
  pokerEngine.js        # Browser poker engine, legal actions, betting, and state encoder
  handEvaluator.js      # Browser hand evaluator
  aiModel.js            # JSON model loader, neural-network inference, and fallback policy
  engineFlowTests.js    # Browser engine behavior tests
  build_standalone.py   # Builds a single-file demo
  standalone.html       # Generated standalone version
  package.json          # Minimal package metadata
  model/
    model.json          # Exported DQN model used by the browser
```

## Model File

The current browser AI is loaded from:

```text
website/model/model.json
```

The model JSON contains:

- `format`
- `state_size`
- `actions`
- `layers`

Trained on over 2 Million reinforced learning hands.

## Limitations

- The browser app runs inference only; training happens in Python.
- The current model JSON does not include total training hands or source-checkpoint metadata.
- The browser engine and Python training environment are separate implementations, so parity testing matters.
- The action space is still simplified compared with full no-limit poker.
- The AI is not a professional poker solver and is not guaranteed to be GTO.
- The fallback policy is a heuristic, not the trained neural-network model.

