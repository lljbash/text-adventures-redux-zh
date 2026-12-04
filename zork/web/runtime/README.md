# Zork browser runtime

`zvm.min.js` is the unmodified `dist/zvm.min.js` from the npm package
[`ifvms@1.1.6`](https://www.npmjs.com/package/ifvms/v/1.1.6), upstream
[`curiousdannii/ifvms.js` at `89b4c2961c11003f21336031caebd17dc882258f`](https://github.com/curiousdannii/ifvms.js/tree/89b4c2961c11003f21336031caebd17dc882258f).
It is distributed under the MIT license in `LICENSE.ifvms`. The bundle's
SHA-256 (base64) is `O+G1pZOQJz4msBtoozCCQETmcOOGDcdxXI6w9nroWdc=`.

Load `zvm.min.js` and then `adapter.js` as classic scripts. Pass the trusted
bundled story to `ZorkRuntime.start(base64, onTurn[, {seed}])`. The optional
nonzero uint32 seed makes sessions reproducible. The callback runs synchronously
at the opening and after each `session.send(command)`, with
`{text, parts, room, info, ended}`. `parts` contains the story's original Glk
text fragments; `text` joins them without trimming, including the story's
prompt when present.

`info` (also available through `session.inspect()`) is a detached snapshot of the
V3 room, score, moves and object table (`objectCount`, `object(id)`). For the
bundled Zork I release 119/880429, `dark` reads the story's `LIT` global; for
other stories it is `null`. Object IDs are story-specific.

## Portable saves

`session.exportSave()` returns a JSON string. Call
`ZorkRuntime.importSave(base64, serialized, onTurn[, onHistory])` to create a new
session. A successful import emits the restored input boundary once through
`onTurn`; `onHistory(turn, command)` optionally receives every replayed boundary
first, including the opening with command `''`. Invalid or incompatible saves
throw without invoking either callback or changing an existing session. The
adapter does not persist anything; route UI SAVE and RESTORE through these
methods. It cancels the VM's native file dialogs.

Save files contain a version, story fingerprint, session seed and input
journal—not executable code, RAM or a Z-machine stack. Import replays inputs
through the bundled interpreter and story, keeping random state and pending
parser replies reproducible without accepting untrusted Quetzal VM state.
The format is independent of browser storage, origin and file path. Saves are
limited to 4,096 inputs and 1 Mi characters of JSON, with an additional replay
work limit. Classic command journals remain v1. If the web host sends a command
with `{infiniteLamp: true}`, v2 records the assist on that input so import and
undo reproduce mid-game switches. Old journals replay without retroactive assistance.
