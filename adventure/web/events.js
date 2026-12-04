/* Ported from the BSD Adventure. See LICENSE.txt for copyright and license. */
globalThis.CaveEvents = (() => {
  'use strict';

  const KEYS = 1, LAMP = 2, GRATE = 3, CAGE = 4, ROD = 5, ROD2 = 6;
  const BIRD = 8, PILLOW = 10, SNAKE = 11, FISSURE = 12, OYSTER = 15;
  const MAGAZINE = 16, DWARF = 17, BOTTLE = 20, WATER = 21, OIL = 22;
  const MIRROR = 23, PLANT = 24, AXE = 28, CHASM = 32, TROLL = 33, TROLL2 = 34;
  const BEAR = 35, MESSAGE = 36, BATTERIES = 39, CHEST = 55, EMERALD = 59;
  const PYRAMID = 60, CHAIN = 64;
  const FIRST_TREASURE = 50, LAST_TREASURE = 79;
  const PIRATE = 6, PIRATE_HIDEOUT = 114, PIRATE_NOTE = 140;
  const DWARF_ALTERNATE = 18, TROLL_WEST = 117, TROLL_EAST = 122;
  const WELL_HOUSE = 3, REPOSITORY_NE = 115, REPOSITORY_SW = 116;
  const PIRATE_EXCEPTIONS = [100, 101]; // Starting rooms of the emerald and pyramid.

  function init(g) {
    const { s } = g;
    Object.assign(s, {
      dflag: 0, dloc: [0, 19, 27, 33, 44, 64, PIRATE_HIDEOUT], odloc: Array(7).fill(0),
      dseen: Array(7).fill(false), dkill: 0, knfloc: 0,
      clock1: 30, clock2: 50, closing: false, closed: false, panic: false,
      foobar: 0, bonus: 0, limit: 330, lmwarn: false, numdie: 0, maxdie: 3,
      gaveup: false, scorng: false, hinted: Array(20).fill(false), hintlc: Array(20).fill(0),
      tally2: 0, wzdark: false, ended: false, finalScore: null
    });
  }

  function forced(loc) {
    return CaveData.cond[loc] === 2 || CaveData.travel[loc]?.[0]?.v[0] === 1;
  }

  function hasRoomBit(loc, bit) {
    return !!(CaveData.cond[loc] & (1 << bit));
  }

  function pirate(g) {
    const { s } = g;
    if (s.loc === PIRATE_HIDEOUT || s.prop[CHEST] >= 0) return;

    let treasureHere = false;
    let steal = false;
    const protectPyramid = PIRATE_EXCEPTIONS.includes(s.loc);
    for (let id = FIRST_TREASURE; id <= LAST_TREASURE; id++) {
      if (!(protectPyramid && id === PYRAMID) && g.held(id)) {
        steal = true;
        break;
      }
      if (g.here(id)) treasureHere = true;
    }
    if (steal) {
      g.msg(128);
      if (s.place[MESSAGE] === 0) g.drop(CHEST, PIRATE_HIDEOUT);
      g.drop(MESSAGE, PIRATE_NOTE);
      for (let id = FIRST_TREASURE; id <= LAST_TREASURE; id++) {
        if (protectPyramid && id === PYRAMID) continue;
        if (g.at(id) && s.fixed[id] === 0) g.carry(id);
        if (g.held(id)) g.drop(id, PIRATE_HIDEOUT);
      }
    } else if (s.tally === s.tally2 + 1 && !treasureHere && s.place[CHEST] === 0 &&
               g.here(LAMP) && s.prop[LAMP] === 1) {
      g.msg(186);
      g.drop(CHEST, PIRATE_HIDEOUT);
      g.drop(MESSAGE, PIRATE_NOTE);
    } else {
      if (s.odloc[PIRATE] !== s.dloc[PIRATE] && g.rand(100) < 20) g.msg(127);
      return;
    }
    s.dloc[PIRATE] = s.odloc[PIRATE] = PIRATE_HIDEOUT;
    s.dseen[PIRATE] = false;
  }

  function dwarves(g, to) {
    const { s } = g;
    if (to !== s.loc && !forced(s.loc) && !hasRoomBit(s.loc, 3)) {
      for (let i = 1; i < PIRATE; i++) {
        if (s.odloc[i] !== to || !s.dseen[i]) continue;
        to = s.loc;
        g.msg(2);
        break;
      }
    }
    s.loc = to;
    if (to === 0) {
      g.die(99);
      return null;
    }
    if (forced(to) || hasRoomBit(to, 3)) return to;
    if (s.dflag === 0) {
      if (to >= 15) s.dflag = 1;
      return to;
    }
    // Browser games start in the normal (not wizard-restricted) mode.
    const normalPlay = (s.saved ?? -1) === -1;
    if (s.dflag === 1) {
      if (to < 15 || g.rand(100) < 95) return to;
      s.dflag = 2;
      for (let i = 0; i < 2; i++) {
        const dwarf = 1 + g.rand(5);
        if (g.rand(100) < 50 && normalPlay) s.dloc[dwarf] = 0;
      }
      for (let i = 1; i < PIRATE; i++) {
        if (s.dloc[i] === to) s.dloc[i] = DWARF_ALTERNATE;
        s.odloc[i] = s.dloc[i];
      }
      g.msg(3);
      g.drop(AXE, to);
      return to;
    }

    let total = 0, attacks = 0, hits = 0;
    for (let i = 1; i <= PIRATE; i++) {
      const from = s.dloc[i];
      if (from === 0) continue;
      const choices = [];
      for (const { c, d } of CaveData.travel[from] ?? []) {
        if (choices.length === 19) break;
        if (d > 300 || d < 15 || d === s.odloc[i] || d === choices[choices.length - 1] ||
            d === from || forced(d) || (i === PIRATE && hasRoomBit(d, 3)) || c === 100) continue;
        choices.push(d);
      }
      if (choices.length === 0) choices.push(s.odloc[i]);
      s.odloc[i] = from;
      s.dloc[i] = choices[g.rand(choices.length)];
      s.dseen[i] = (s.dseen[i] && to >= 15) || s.dloc[i] === to || from === to;
      if (!s.dseen[i]) continue;
      s.dloc[i] = to;
      if (i === PIRATE) {
        pirate(g);
        continue;
      }
      total++;
      if (from !== to) continue;
      attacks++;
      if (s.knfloc >= 0) s.knfloc = to;
      if (g.rand(1000) < 95 * (s.dflag - 2)) hits++;
    }
    if (total === 1) g.msg(4);
    if (total > 1) {
      g.print(`房间里有 ${total} 个对你虎视眈眈的小矮人（dwarf）。`,
        `There are ${total} threatening little dwarves in the room with you.`);
    }
    if (attacks === 0) return to;
    if (s.dflag === 2) s.dflag = 3;
    if (!normalPlay) s.dflag = 20;
    if (attacks === 1) g.msg(5);
    else g.print(`其中有 ${attacks} 个小矮人（dwarf）向你扔刀（knife）！`,
      `${attacks} of them throw knives at you!`);
    if (hits <= 1) g.msg((attacks === 1 ? 52 : 6) + hits);
    else g.print(`其中有 ${hits} 把刀（knife）击中了你！`, `${hits} of them get you!`);
    if (hits === 0) return to;
    s.oldlc2 = to;
    g.die(99);
    return null;
  }

  function roomEmpty(s, room) {
    return room === 0 || (!s.place.includes(room) && !s.fixed.includes(room));
  }

  function hintApplies(g, hint) {
    const { s } = g;
    switch (hint) {
      case 4: return s.prop[GRATE] === 0 && !g.here(KEYS);
      case 5: return g.here(BIRD) && g.held(ROD) && s.obj === BIRD;
      case 6: return g.here(SNAKE) && !g.here(BIRD);
      case 7: return g.holding() > 1 && [s.loc, s.oldloc, s.oldlc2].every(room => roomEmpty(s, room));
      case 8: return s.prop[EMERALD] !== -1 && s.prop[PYRAMID] === -1;
      case 9: return true;
      default: return false;
    }
  }

  function hints(g) {
    const { s } = g;
    function nextHint(first) {
      for (let id = first; id <= 9; id++) {
        const hint = CaveData.hints[id];
        if (!hint || s.hinted[id]) continue;
        const [turns, penalty, question, message] = hint;
        if (!hasRoomBit(s.loc, id)) s.hintlc[id] = -1;
        if (++s.hintlc[id] < turns) continue;
        const applies = hintApplies(g, id);
        if (!applies && id === 5) continue; // Keep counting until the player tries the bird.
        s.hintlc[id] = 0;
        if (!applies) continue;
        g.ask(question, yes => {
          if (!yes) {
            g.msg(54);
            nextHint(id + 1);
            return;
          }
          g.print(`我可以给你一个提示，但要扣掉你 ${penalty} 分。`,
            `I am prepared to give you a hint, but it will cost you ${penalty} points.`);
          g.ask(175, accepted => {
            s.hinted[id] = accepted;
            g.msg(accepted ? message : 54);
            nextHint(id + 1);
          });
        });
        return;
      }
      if (s.closed) {
        if (s.prop[OYSTER] < 0 && g.held(OYSTER)) g.object(OYSTER, 1);
        for (let id = 1; id < 100; id++) {
          if (g.held(id) && s.prop[id] < 0) s.prop[id] = -1 - s.prop[id];
        }
      }
      s.wzdark = g.dark();
      if (s.knfloc > 0 && s.knfloc !== s.loc) s.knfloc = 1;
    }
    if (!s.ended) nextHint(4);
  }

  function closing(g) {
    const { s } = g;
    s.prop[GRATE] = s.prop[FISSURE] = 0;
    s.dseen.fill(false);
    s.dloc.fill(0);
    g.destroy(TROLL);
    s.fixed[TROLL] = 0;
    g.drop(TROLL2, TROLL_WEST);
    s.fixed[TROLL2] = TROLL_EAST;
    g.juggle(CHASM);
    if (s.prop[BEAR] !== 3) g.destroy(BEAR);
    s.prop[CHAIN] = s.fixed[CHAIN] = s.prop[AXE] = s.fixed[AXE] = 0;
    g.msg(129);
    s.clock1 = -1;
    s.closing = true;
  }

  function caveclose(g) {
    const { s } = g;
    s.prop[BOTTLE] = g.put(BOTTLE, REPOSITORY_NE, 1);
    for (const id of [PLANT, OYSTER, LAMP, ROD, DWARF, MIRROR]) {
      s.prop[id] = g.put(id, REPOSITORY_NE, 0);
    }
    g.put(GRATE, REPOSITORY_SW, 0);
    for (const id of [SNAKE, BIRD, CAGE, ROD2, PILLOW]) {
      s.prop[id] = g.put(id, REPOSITORY_SW, id === SNAKE || id === BIRD ? 1 : 0);
    }
    s.fixed[MIRROR] = REPOSITORY_SW;
    for (let id = 1; id <= 100; id++) {
      if (g.held(id)) g.destroy(id);
    }
    g.msg(132);
    s.closed = true;
    s.oldloc = REPOSITORY_NE;
    g.arrive(REPOSITORY_NE);
  }

  function tick(g) {
    const { s } = g;
    if (s.ended) return true;
    s.foobar = s.foobar > 0 ? -s.foobar : 0;
    if (s.demo && s.turns >= 50) {
      g.finish(1);
      return true;
    }
    if (s.tally === 0 && s.loc >= 15 && s.loc !== 33) s.clock1--;
    if (s.clock1 === 0) {
      closing(g);
      return false;
    }
    if (s.clock1 < 0) s.clock2--;
    if (s.clock2 === 0) {
      caveclose(g);
      return true;
    }
    // Exploration assistance pauses only the lamp, never the cave's closing clocks.
    if (g.relaxed) return false;
    if (s.prop[LAMP] === 1) s.limit--;
    if (s.limit <= 30 && g.here(BATTERIES) && s.prop[BATTERIES] === 0 && g.here(LAMP)) {
      g.msg(188);
      s.prop[BATTERIES] = 1;
      if (g.held(BATTERIES)) g.drop(BATTERIES, s.loc);
      s.limit += 2500;
      s.lmwarn = false;
      return false;
    }
    if (s.limit === 0) {
      s.limit = -1;
      s.prop[LAMP] = 0;
      g.msg(184);
      return false;
    }
    if (s.limit < 0 && s.loc <= 8) {
      g.msg(185);
      s.gaveup = true;
      g.finish(2);
      return true;
    }
    if (s.limit <= 30 && !s.lmwarn && g.here(LAMP)) {
      s.lmwarn = true;
      g.msg(s.prop[BATTERIES] === 1 ? 189 : s.place[BATTERIES] === 0 ? 183 : 187);
    }
    return false;
  }

  function die(g, entry) {
    const { s } = g;
    if (entry !== 99) {
      g.msg(23);
      s.oldlc2 = s.loc;
    }
    if (s.closing) {
      g.msg(131);
      s.numdie++;
      g.finish(2);
      return;
    }
    const question = 81 + s.numdie * 2;
    g.ask(question, yes => {
      g.msg(yes ? question + 1 : 54);
      s.numdie++;
      if (s.numdie >= s.maxdie || !yes) {
        g.finish(2);
        return;
      }
      s.place[WATER] = s.place[OIL] = 0;
      if (g.held(LAMP)) s.prop[LAMP] = 0;
      for (let id = 100; id >= 1; id--) {
        if (g.held(id)) g.drop(id, id === LAMP ? 1 : s.oldlc2);
      }
      s.oldloc = WELL_HOUSE;
      g.arrive(WELL_HOUSE);
    });
  }

  function score(g) {
    const { s } = g;
    let points = (s.maxdie - s.numdie) * 10 + 2;
    let maximum = s.maxdie * 10 + 4 + 25 + 25 + 45 + 1 + 2;
    for (let id = FIRST_TREASURE; id <= LAST_TREASURE; id++) {
      if (!CaveData.objects[id]?.[0]) continue;
      const value = id < CHEST ? 12 : id === CHEST ? 14 : 16;
      if (s.prop[id] >= 0) points += 2;
      if (s.place[id] === WELL_HOUSE && s.prop[id] === 0) points += value - 2;
      maximum += value;
    }
    if (!s.scorng && !s.gaveup) points += 4;
    if (s.dflag !== 0) points += 25;
    if (s.closing) points += 25;
    if (s.closed) points += ({ 0: 10, 135: 25, 134: 30, 133: 45 })[s.bonus] ?? 0;
    if (s.place[MAGAZINE] === 108) points++;
    for (let id = 1; id < s.hinted.length; id++) {
      if (s.hinted[id]) points -= CaveData.hints[id]?.[1] ?? 0;
    }
    s.mxscor = maximum;
    return points;
  }

  function finish(g, entry) {
    const { s } = g;
    if (s.ended) return;
    if (entry === 1) {
      g.print('你面前腾起一大团绿烟。烟雾散去，一个高大的灰袍巫师现出身形。\n他冷冷地盯着你，说：“这场探险拖得太久了。”他双手一挥，\n你周围的一切便消失在一片灰蒙蒙的虚无之中。',
        'A large cloud of green smoke appears in front of you. It clears away to reveal a tall wizard, clothed in grey. He fixes you with a steely glare and declares, "This adventure has lasted too long." With that he makes a single pass over you with his hands, and everything around you fades away into a grey nothingness.');
    }
    if (entry === 3) g.msg(136);
    const points = score(g);
    s.ended = true;
    s.finalScore = points;
    g.print(`你用了 ${s.turns} 回合，获得 ${points} 分，满分为 ${s.mxscor} 分。`,
      `You scored ${points} out of a possible ${s.mxscor} using ${s.turns} turns.`);
    const ranks = CaveData.ranks;
    const index = ranks.findIndex(rank => rank?.[0] >= points);
    if (index === -1) {
      g.print('你的得分超出我的评级范围了！！！', 'You just went off my scale!!!');
      return;
    }
    const [max, zh, en] = ranks[index];
    g.print(zh, en);
    if (index === ranks.length - 1) {
      g.print('要再升一级，可得有点真本事！\n\n恭喜！！',
        'To achieve the next higher rating would be a neat trick!\n\nCongratulations!!');
    } else {
      const more = max + 1 - points;
      g.print(`你还差 ${more} 分就能升到下一级。`,
        `To achieve the next higher rating, you need ${more} more point${more === 1 ? '' : 's'}.`);
    }
  }

  return { init, tick, dwarves, hints, die, finish, score };
})();
