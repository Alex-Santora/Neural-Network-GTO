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

It does **not currently contain training metadata** such as total hands trained, source checkpoint path, export time, or opponent checkpoint. That means the website can verify that a 7-action model loaded successfully, but the JSON alone cannot prove whether it came from a 500k-hand, 1M-hand, or resumed checkpoint.

To verify the source model, compare it against the training folder that produced it:

```text
../poker-rl-training/<saved_model_folder>/dqn.pt
../poker-rl-training/<saved_model_folder>/metrics.json
```

The training metrics currently record hands per run. For resumed training, lifetime hands may need to be calculated from the starting checkpoint plus the resumed run.

## How To Run Locally

From this folder:

```bash
python -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

Use a local server instead of opening `index.html` directly so the browser can load JavaScript modules and `model/model.json` correctly.

## How To Verify The Model Loaded

Start the local server and open the site. In the **Session** panel, check the model status:

```text
loaded 7-action model
```

That means the browser loaded `model/model.json` and is using the neural-network policy.

If the panel shows:

```text
fallback equity policy
```

then the model failed to load and the browser is using the fallback heuristic policy from `aiModel.js`.

After replacing `model/model.json`, hard-refresh the browser:

```text
Ctrl + F5
```

This helps avoid testing an older cached model.

## How To Export A New Model Into The Website

Run the exporter from the training folder:

```bash
cd ../poker-rl-training
python export_model.py --checkpoint saved_model_200mc/dqn.pt --output ../website/model/model.json
```

Replace `saved_model_200mc/dqn.pt` with the checkpoint you want to deploy.

For a resumed 1M lifetime model, make sure you export the final resumed checkpoint, for example:

```bash
python export_model.py --checkpoint saved_model_200mc_1mill/dqn.pt --output ../website/model/model.json
```

Then restart or refresh the browser demo.

## How To Build The Standalone File

After exporting the desired model:

```bash
python build_standalone.py
```

This creates or updates:

```text
standalone.html
```

Rebuild `standalone.html` every time `model/model.json` changes. Otherwise, the standalone file may still contain an older embedded model.

## Deployment

This folder is GitHub Pages-compatible. To deploy the browser demo, publish the contents of `website/` to a static host.

Important deployment checks:

- `index.html` is present at the site root
- `style.css`, `game.js`, `pokerEngine.js`, `handEvaluator.js`, and `aiModel.js` are served correctly
- `model/model.json` is included
- The Session panel reports `loaded 7-action model`
- The browser console has no missing-file errors

## Technical Highlights

### Browser Poker Engine

`pokerEngine.js` implements the browser game rules and state machine. It tracks stacks, blinds, current player, current bet, min raise, committed chips, pot size, board cards, hole cards, folded players, all-in players, terminal states, and showdown outcomes.

It also normalizes requested actions before execution, rejects illegal actions, handles custom bet targets, updates betting rounds, deals streets, refunds uncalled all-ins, awards pots, splits pots, and exposes observations for AI decisions.

### Browser AI Inference

`aiModel.js` loads the exported JSON model and runs a small feed-forward neural network directly in JavaScript. It applies ReLU and linear layers, masks illegal actions, converts scores into a softmax-style probability distribution, and samples an action.

If the model file cannot be loaded, the AI uses a heuristic equity policy so the game remains playable.

### UI And Interaction Design

`game.js` coordinates rendering and player interaction. It updates cards, stacks, pot, betting controls, action history, model status, AI probabilities, debug output, and session record. It also manages turn flow, action locking, AI thinking delays, chip animations, street messages, and new-hand/reset behavior.

The CSS in `style.css` creates the poker-table layout and visual feedback: responsive page structure, seat states, card styling, action panels, bet controls, event log, AI thinking animation, pot pulse, chip movement, card reveal, and street transition effects.

## Limitations

- The browser app runs inference only; training happens in Python.
- The current model JSON does not include total training hands or source-checkpoint metadata.
- The browser engine and Python training environment are separate implementations, so parity testing matters.
- The action space is still simplified compared with full no-limit poker.
- The AI is not a professional poker solver and is not guaranteed to be GTO.
- The fallback policy is a heuristic, not the trained neural-network model.

## Recommended Improvements

- Add export metadata to `model/model.json`, including `training_hands`, `lifetime_hands`, `source_checkpoint`, `opponent_checkpoint`, and `exported_at`
- Show the model hand count and checkpoint label in the Session panel
- Add an explicit model-version badge to the UI
- Add a screenshot or GIF of the deployed demo
- Add parity tests comparing Python and JavaScript engine behavior
- Add browser tests that verify model loading, legal actions, and a complete hand flow
- Improve mobile controls for smaller screens
- Add a live GitHub Pages link after deployment
