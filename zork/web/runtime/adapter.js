/* Headless Glk host for ifvms.js ZVM 1.1.6. The story handles parsing and world state. */
(function () {
  'use strict';

  const noop = () => {};
  const SAVE_FORMAT = 'zork-replay-v1';
  const ASSISTED_FORMAT = 'zork-replay-v2';
  const MAX_SAVE_LENGTH = 1024 * 1024;
  const MAX_COMMANDS = 4096;
  const MAX_COMMAND_LENGTH = 254; // V3's one-byte buffer size includes a terminator.
  const MAX_REPLAY_WORK = 4_000_000;
  const ZORK1_R119 = 'z3-86838-86dd6346';
  const ZORK1_LIT_GLOBAL = 51;

  function readStory(base64) {
    const bytes = Uint8Array.from(atob(base64), (byte) => byte.charCodeAt(0));
    if (bytes.length < 64 || bytes[0] !== 3) throw new Error('Expected a Z-machine v3 story');
    // Identify the bundled story for replay compatibility, not authentication.
    let hash = 2166136261;
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
    return { bytes, id: `z3-${bytes.length}-${(hash >>> 0).toString(16).padStart(8, '0')}` };
  }

  function validSeed(seed) {
    return Number.isInteger(seed) && seed > 0 && seed <= 0xffffffff;
  }

  function newSeed() {
    if (globalThis.crypto?.getRandomValues) {
      return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    }
    return (Math.random() * 0x100000000 >>> 0) || 1;
  }

  function validCommand(command) {
    return typeof command === 'string' && !/[\r\n]/.test(command);
  }

  class RefBox {
    set_value(value) { this.value = value; }
    get_value() { return this.value; }
  }

  class RefStruct {
    constructor() { this.fields = []; }
    push_field(value) { this.fields.push(value); }
    get_field(index) { return this.fields[index]; }
  }

  function createSession(story, seed, onTurn, replay, onHistory) {
    let parts = [];
    let input = null;
    let journal = [];
    let randomState = seed;
    let replaying = Boolean(replay);
    let work = 0;
    function spendWork(amount) {
      work += amount;
      if (replaying && work > MAX_REPLAY_WORK) throw new Error('Save replay exceeds the work limit');
    }
    const Glk = {
      RefBox,
      RefStruct,
      glk_window_open: (_split, _method, rows, type) => ({ rows: type === 3 ? 24 : rows }),
      glk_window_get_size(window, width, height) {
        if (width) width.set_value(80);
        if (height) height.set_value(window.rows);
      },
      glk_window_get_parent: (window) => window,
      glk_window_set_arrangement(window, _method, rows) { window.rows = rows; },
      glk_window_get_stream: (window) => window,
      glk_window_move_cursor: noop,
      glk_window_clear: noop,
      glk_window_close: noop,
      glk_set_window: noop,
      glk_set_style: noop,
      glk_stylehint_set: noop,
      glk_stylehint_clear: noop,
      glk_gestalt: () => 0,
      glk_put_jstring(value) {
        spendWork(value.length + 1);
        parts.push(value);
      },
      // The block of text for the V3 status grid is exposed separately by inspect().
      glk_put_jstring_stream: noop,
      glk_request_line_event_uni(window, buffer) { input = { window, buffer }; },
      glk_request_char_event_uni(window) { input = { window }; },
      glk_fileref_create_by_prompt: noop,
      glk_select: noop,
      glk_exit: noop,
      update: noop,
      fatal_error(error) { throw error; },
    };

    const vm = new globalThis.ZVM();
    const vmRandom = vm.random;
    vm.random = function (range) {
      if (range <= 0 || this.xorshift_seed) return vmRandom.call(this, range);
      randomState ^= randomState << 13;
      randomState ^= randomState >>> 17;
      randomState ^= randomState << 5;
      return 1 + (randomState >>> 0) % range;
    };
    // This pinned ZVM looks up each compiled block through its JIT cache.
    vm.jit = new Proxy(vm.jit, {
      get(target, key) {
        spendWork(1);
        return target[key];
      },
    });
    vm.prepare(story.bytes, { Glk });
    vm.init();

    // Each V3 entry takes nine bytes; the first property block bounds the object table.
    const table = vm.objects + 9;
    const names = [''];
    let end = vm.staticmem;
    for (let entry = table; entry + 9 <= end && names.length <= 255; entry += 9) {
      const properties = vm.m.getUint16(entry + 7);
      if (properties < entry + 9 || properties >= vm.staticmem) break;
      end = Math.min(end, properties);
      const words = vm.m.getUint8(properties);
      names.push(words ? String(vm.decode(properties + 1, words * 2)) : '');
    }
    // Zork's ADVENTURER object is distinct from the parser synonym “you” (ME).
    const playerId = names.indexOf('cretin');

    function inspect() {
      const memory = vm.m;
      const roomId = memory.getUint16(vm.globals);
      const entries = memory.getUint8Array(table, (names.length - 1) * 9);
      return Object.freeze({
        room: names[roomId],
        roomId,
        playerId: playerId > 0 ? playerId : null,
        score: memory.getInt16(vm.globals + 2),
        moves: memory.getUint16(vm.globals + 4),
        objectCount: names.length - 1,
        dark: story.id === ZORK1_R119 ? memory.getUint16(vm.globals + 2 * ZORK1_LIT_GLOBAL) === 0 : null,
        object(id) {
          if (!Number.isInteger(id) || id < 1 || id >= names.length) return null;
          const offset = (id - 1) * 9;
          return Object.freeze({
            id,
            name: names[id],
            parentId: entries[offset + 4],
            siblingId: entries[offset + 5],
            childId: entries[offset + 6],
            hasAttribute(bit) {
              return Number.isInteger(bit) && bit >= 0 && bit < 32 &&
                Boolean(entries[offset + (bit >> 3)] & (0x80 >> (bit & 7)));
            },
          });
        },
      });
    }

    function boundary() {
      // The host owns portable saves, not the VM's native file dialogs.
      while (vm.glk_blocking_call) vm.resume(null);
      const info = inspect();
      const turn = { text: parts.join(''), parts, room: info.room, info, ended: Boolean(vm.quit) };
      parts = [];
      return turn;
    }

    // Release 119's I-LANTERN event: GCLOCK skips a zero C-TICK without
    // disabling the event. Freeze only this word, even for multi-turn WAIT;
    // LANTERN may still switch off, break, or move normally during the command.
    function resumeWithLamp() {
      const memory = vm.m;
      const tick = 0x2446, lamp = table + (146 - 1) * 9;
      if (story.id !== ZORK1_R119 || !memory.getUint8(lamp + 4)) { vm.resume(); return; }
      const flags = memory.getUint8(lamp + 3);
      if (flags & 0x80) { // RMUNGBIT: drained, not the separate broken-lantern object.
        memory.setUint8(lamp + 3, flags & 0x7f);
        memory.setUint16(vm.globals + 2 * 58, 0x4bba); // initial LAMP-TABLE warning stage
        memory.setUint16(tick, 200); // initial charge before the first warning
      }
      const remaining = memory.getUint16(tick);
      memory.setUint16(tick, 0);
      vm.resume();
      // RESTART can install fresh story memory and its own initial timer.
      if (vm.m === memory && memory.getUint16(tick) === 0) memory.setUint16(tick, remaining);
    }

    function advance(command, infiniteLamp) {
      if (!input || vm.quit) return null;
      const { window, buffer } = input;
      const effective = command.slice(0, buffer ? buffer.length : 1);
      if (replaying && command !== effective) throw new Error('Invalid command in save');
      input = null;
      const event = vm.glk_event;
      if (buffer) {
        const length = effective.length;
        for (let i = 0; i < length; i++) buffer[i] = effective.charCodeAt(i);
        event.push_field(3); // Glk line input
        event.push_field(window);
        event.push_field(length);
        event.push_field(0);
      } else {
        event.push_field(2); // Glk character input
        event.push_field(window);
        event.push_field(effective.length ? effective.charCodeAt(0) : 0xfffffffa);
        event.push_field(0);
      }
      if (infiniteLamp) resumeWithLamp(); else vm.resume();
      const turn = boundary();
      turn.command = effective; // Also use the accepted (possibly truncated) input for live history.
      if (journal) {
        if (journal.length === MAX_COMMANDS) journal = null;
        else journal.push(infiniteLamp ? {command: effective, infiniteLamp: true} : effective);
      }
      return turn;
    }

    function send(command, {infiniteLamp = false} = {}) {
      if (!input || vm.quit) return false;
      if (!validCommand(command)) throw new TypeError('Expected one command line');
      onTurn(advance(command, infiniteLamp));
      return true;
    }

    function exportSave() {
      if (!journal || work > MAX_REPLAY_WORK) throw new Error('Session exceeds the save replay limit');
      const format = journal.some(entry => typeof entry !== 'string') ? ASSISTED_FORMAT : SAVE_FORMAT;
      const serialized = JSON.stringify({ format, story: story.id, seed, commands: journal });
      if (serialized.length > MAX_SAVE_LENGTH) throw new Error('Session exceeds the save size limit');
      return serialized;
    }

    let turn = boundary();
    if (replay) {
      const history = onHistory ? [[turn, '']] : null;
      for (const entry of replay) {
        const assisted = typeof entry !== 'string';
        const command = assisted ? entry.command : entry;
        turn = advance(command, assisted);
        if (!turn) throw new Error('Save contains input after the story ended');
        if (history) history.push([turn, command]);
      }
      replaying = false;
      // Keep both callbacks silent until the entire candidate has succeeded.
      if (history) for (const [past, command] of history) onHistory(past, command);
    }
    onTurn(turn);
    return Object.freeze({ send, inspect, exportSave });
  }

  function start(base64, onTurn, { seed = newSeed() } = {}) {
    if (typeof onTurn !== 'function') throw new TypeError('A turn callback is required');
    if (!validSeed(seed)) throw new TypeError('Expected a nonzero uint32 seed');
    return createSession(readStory(base64), seed, onTurn);
  }

  function importSave(base64, serialized, onTurn, onHistory) {
    if (typeof onTurn !== 'function') throw new TypeError('A turn callback is required');
    if (onHistory !== undefined && typeof onHistory !== 'function') {
      throw new TypeError('Expected a history callback');
    }
    if (typeof serialized !== 'string' || serialized.length > MAX_SAVE_LENGTH) {
      throw new Error('Invalid Zork save size');
    }
    const save = JSON.parse(serialized);
    const story = readStory(base64);
    if (!save || typeof save !== 'object' || Object.keys(save).length !== 4 ||
        ![SAVE_FORMAT, ASSISTED_FORMAT].includes(save.format) || save.story !== story.id || !validSeed(save.seed) ||
        !Array.isArray(save.commands) || save.commands.length > MAX_COMMANDS ||
        !save.commands.every(entry => {
          if (typeof entry === 'string') return validCommand(entry) && entry.length <= MAX_COMMAND_LENGTH;
          return save.format === ASSISTED_FORMAT && story.id === ZORK1_R119 && entry?.infiniteLamp === true &&
            Object.keys(entry).length === 2 && validCommand(entry.command) && entry.command.length <= MAX_COMMAND_LENGTH;
        })) {
      throw new Error('Invalid or incompatible Zork save');
    }
    return createSession(story, save.seed, onTurn, save.commands, onHistory);
  }

  globalThis.ZorkRuntime = Object.freeze({ start, importSave });
}());
