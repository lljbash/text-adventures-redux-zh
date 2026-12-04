# Working on the two browser games

The root `index.html` is a launcher. Each game's `web/` directory is also a standalone release: a player can copy it elsewhere and open its `index.html` via `file://`. Keep assets inside that directory and use relative URLs. The pages load classic scripts with `defer` in dependency order; put a new script before its first consumer.

## Adventure: change the source, not the bundle

- Edit `adventure/glorkz` for world data and `adventure/zh-*.h` for Chinese room, object, message, and rank text. Preserve numeric IDs and travel-row order: when several rows match a move, the engine tries them in order.
- After changing those inputs, run `python3 adventure/tools/build-web-data.py` and include the regenerated `adventure/web/data.js` in the same change. Use `--check` to detect drift without writing the file.
- In `adventure/web/`, change movement and turn handling in `engine.js`, object interactions in `verbs.js`, and clocks, encounters, or scoring in `events.js`. Keep those decisions out of the click handlers.
- For handbook wording or search aliases, edit `handbook.js`. For what the player must witness to unlock an entry, edit `hints.js`. Keep the entry ID when renaming a topic: saves use it to restore revealed hints.

## Zork I: let the original parser decide

- `zork/web/story.js` wraps the pinned original story; `zork/web/runtime/zvm.min.js` is the vendored interpreter. Add clickable actions in `zork/web/controls.js` by composing commands for the parser. Derive results from VM callbacks in `zork/web/game.js` rather than updating a second copy of the world.
- Translation keys in `zork/web/zh.js` are **output fragments**, sometimes only half a sentence. When a translated line reads oddly, inspect the turn's `parts` before adding a key for the whole English sentence. Object IDs and properties are specific to the bundled story; see the [runtime notes](zork/web/runtime/README.md) before changing the adapter.

## Quality-of-life design

- **Reduce repeated work.** When a player chooses a known destination, follow only routes they have walked in that direction. Execute each move through the game, spend its normal turn, and stop at a blocked exit, a new danger, or a prompt that needs a decision.
- **Help players remember what they discovered.** Mark an item's last sighting, even if it has since moved out of sight. Offer puzzle hints in layers: opening a topic lets the player choose how much to reveal, up to the solution.
- **Separate convenience from assistance.** Searching notes and resuming a save are ordinary play. Let players explicitly choose features that change a constraint (unlimited lamp power) or revise a decision (rewind), and mark the run as assisted when they use them.

## Saves and player-facing copy

- Both games restore progress by replaying inputs from a seed. A change to random draws, turn costs, or prompt handling can change an old save's outcome. For changes in those areas, import a save exported **before** the change and check the next action as well as the restored scene.
- Keep Chinese narration first and the original English available. Keep natural negatives that explain rules or consequences. Trim an appended denial only when it answers an imagined misunderstanding and adds nothing the player can act on.

## Focused verification

Run from the repository root; neither game needs an npm install.

| Change | Check |
| --- | --- |
| Adventure rules or handbook | `node --test tests/adventure-web.cjs` |
| Adventure data or generator | `python3 adventure/tools/build-web-data.py --check` and the Adventure tests |
| Zork controls, translation, or runtime | `node --test tests/zork-web.cjs` |
| Asset loading or click handlers | Copy the affected `web/` directory on its own, open its `index.html` in a browser, and play the changed interaction via `file://`. The Node tests exercise the engines, not the DOM. |

The `tests/*-win.commands` files are full-solution replay fixtures. Keep them out of player-facing hints and examples.
