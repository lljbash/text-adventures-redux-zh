/* Adventure rules for unlocking handbook pages and suggesting them in context. See LICENSE.txt. */
globalThis.CaveHintRules = (() => {
  'use strict';

  const grate = 3, cage = 4, rod = 5, bird = 8, door = 9, snake = 11;
  const fissure = 12, clam = 14, plant = 24, dragon = 31, chasm = 32, troll = 33;
  const bear = 35, emerald = 59, chain = 64;

  const looseBird = g => g.at(bird) && !g.held(bird) && g.s.prop[bird] === 0;
  const burdened = g => g.holding() > (g.held(emerald) ? 1 : 0);
  // Keys link to handbook pages and saved reveal progress, never to display text.
  // Only an empty rule is available by default; events and spells need a witnessed cue.
  const rules = {
    goal: {},
    fieldnotes: {},
    actions: {}, turns: {}, carrying: {}, directions: {}, save: {}, assistance: {},
    keys: {itemId: 1}, cage: {itemId: 4}, rod: {itemId: 5}, 'marked-rod': {itemId: 6},
    steps: {itemId: 7}, pillow: {itemId: 10}, tablet: {itemId: 13}, oyster: {itemId: 15},
    magazine: {itemId: 16}, knife: {itemId: 18}, food: {itemId: 19}, bottle: {itemId: 20},
    water: {itemId: 21}, oil: {itemId: 22}, mirror: {itemId: 23}, stalactite: {itemId: 26},
    shadow: {itemId: 27}, axe: {itemId: 28}, drawings: {itemId: 29}, chasm: {itemId: 32},
    message: {itemId: 36}, volcano: {itemId: 37}, machine: {itemId: 38}, batteries: {itemId: 39},
    carpet: {itemId: 40}, gold: {itemId: 50}, diamonds: {itemId: 51}, silver: {itemId: 52},
    jewelry: {itemId: 53}, coins: {itemId: 54}, chest: {itemId: 55}, trident: {itemId: 57},
    vase: {itemId: 58}, emerald: {itemId: 59}, pyramid: {itemId: 60}, pearl: {itemId: 61},
    rug: {itemId: 62}, spices: {itemId: 63},
    house: {rooms: [3]}, forest: {rooms: [5,6]}, mist: {rooms: [15,17,27,41]},
    pits: {rooms: [23,24,25,67]}, windows: {rooms: [35,110]},
    'maze-alike': {rooms: [42,43,44,45,49,50,51,52,53,55,57,80,83,84,87]},
    'maze-different': {rooms: [107,112,131,132,133,134,135,136,137,138,139]},
    bedquilt: {rooms: [65]}, cheese: {rooms: [66]}, witt: {rooms: [108]},
    y2: {rooms: [33]}, reservoir: {rooms: [113]}, canyon: {rooms: [69,70,71,74,75,76,119,120,121]},
    xyzzy: {spell: 'xyzzy'}, plugh: {spell: 'plugh'}, plover: {spell: 'plover'}, chant: {spell: 'fee'},
    dwarf: {itemId: 17, messages: [2,3,4,5]}, pirate: {messages: [128,186]},
    rustling: {messages: [127,186]}, darkness: {messages: [16]}, revival: {messages: [81,83,85]},
    closing: {messages: [129]}, repository: {rooms: [115,116]},
    lamp: {itemId: 2},
    eggs: {itemId: 56},
    grate: {
      itemId: grate, rooms: [8, 9],
      blocked: g => g.at(grate) && !g.s.prop[grate] && !g.s.closing
    },
    'bird-rod': {
      itemId: bird, rooms: [13], blocked: g => looseBird(g) && g.held(rod)
    },
    'bird-cage': {
      itemId: bird, rooms: [13], blocked: g => looseBird(g) && !g.held(rod) && !g.held(cage)
    },
    fissure: {
      itemId: fissure, rooms: [17, 27], blocked: g => g.at(fissure) && !g.s.prop[fissure] && !g.s.closing
    },
    snake: {itemId: snake, rooms: [19], blocked: g => g.at(snake) && !g.s.prop[snake]},
    plant: {itemId: plant, rooms: [25], blocked: g => g.at(plant) && g.s.prop[plant] !== 4},
    door: {itemId: door, rooms: [94], blocked: g => g.at(door) && !g.s.prop[door]},
    'narrow-passage': {rooms: [99, 100], blocked: burdened},
    'surface-slit': {rooms: [7], blocked: () => true},
    clam: {itemId: clam, rooms: [103], blocked: g => g.here(clam)},
    dragon: {itemId: dragon, rooms: [119, 121], blocked: g => g.at(dragon) && !g.s.prop[dragon]},
    troll: {itemId: troll, rooms: [117, 122], blocked: g => g.at(troll) && !g.s.prop[troll] && !g.s.prop[chasm]},
    bear: {itemId: bear, rooms: [130], blocked: g => g.at(bear) && !g.s.prop[bear]},
    chain: {itemId: chain, rooms: [130], blocked: g => g.at(chain) && g.s.prop[chain] && g.s.prop[bear] === 1}
  };

  function discovered(g, id) {
    if (!Object.hasOwn(rules, id)) return false;
    const {itemId, rooms, spell, messages} = rules[id];
    if (messages?.some(number => g.heardMessages.has(number))) return true;
    if (itemId) return g.seenObjects.has(itemId);
    if (messages) return false;
    if (spell) return !!g.s.learned[spell];
    return !rooms || rooms.some(loc => g.s.seen.has(loc));
  }

  function itemId(id) { return rules[id]?.itemId ?? null; }

  // Two blocked moves print a forced-room description instead of a numbered reply.
  const forcedRoom = {32: 'snake', 89: 'plant'};

  // These replies come from travel or verb handling, not the original hint dialog.
  const byMessage = {
    26: 'bird-rod', 27: 'bird-cage', 41: 'bear', 46: 'snake', 93: 'grate',
    95: 'surface-slit', 97: 'fissure', 111: 'door', 112: 'plant', 113: 'door',
    115: 'plant', 117: 'narrow-passage', 120: 'clam', 122: 'clam', 150: 'clam',
    152: 'dragon', 153: 'dragon', 157: 'troll', 158: 'troll', 160: 'troll',
    164: 'bear', 165: 'bear', 169: 'chain', 170: 'chain', 182: 'troll'
  };

  function opening(input) {
    const [first, second] = input.toLowerCase().split(' ');
    const a = CaveData.vocab[first.slice(0, 5)] || [];
    return a.includes(2004) || (a.some(code => code >= 1000 && code < 2000) &&
      (CaveData.vocab[second?.slice(0, 5)] || []).includes(2004));
  }

  function applicable(g, id) {
    const rule = Object.hasOwn(rules, id) && rules[id];
    return !!(rule && !g.s.ended && !g.s.closed && !g.dark() &&
      rule.rooms?.includes(g.s.loc) && rule.blocked?.(g));
  }

  function match(g, messageIds, input) {
    if (!input || /^(y|n|yes|no)$/i.test(input)) return null;
    for (const message of messageIds) {
      let id = byMessage[message];
      if (message === 31 && opening(input)) {
        // OPEN without a noun infers the local lock but leaves obj at zero.
        if (!g.s.obj) id = g.at(grate) ? 'grate' : 'chain';
        else if (g.s.obj === grate) id = 'grate';
        else if (g.s.obj === chain) id = 'chain';
      } else if (message === 102) {
        if (g.s.obj === snake) id = 'snake';
        else if (g.s.obj === bear) id = 'bear';
      } else if (message === 150 && g.s.obj && g.s.obj !== clam) {
        // ATTACK on either shell uses the same reply, even if both are here.
        id = null;
      }
      if (id && applicable(g, id)) return id;
    }
    return null;
  }

  return {match, applicable, discovered, itemId, forForcedRoom: loc => forcedRoom[loc]};
})();
