/* Ported from the BSD Adventure. See LICENSE.txt for copyright and license. */
globalThis.CaveVerbs = (() => {
  'use strict';

  // Object and motion IDs from glorkz, section 4.
  const keys = 1, lamp = 2, grate = 3, cage = 4, rod = 5, rod2 = 6, bird = 8, door = 9;
  const pillow = 10, snake = 11, fissure = 12, tablet = 13, clam = 14, oyster = 15;
  const magazine = 16, dwarf = 17, food = 19, bottle = 20, water = 21, oil = 22;
  const mirror = 23, plant = 24, plant2 = 25, axe = 28, dragon = 31, chasm = 32;
  const troll = 33, troll2 = 34, bear = 35, message = 36, vending = 38, batteries = 39;
  const coins = 54, eggs = 56, trident = 57, vase = 58, pearl = 61, rug = 62, chain = 64;
  const start = obj => globalThis.CaveData.start[obj];
  const home = obj => start(obj)[0];
  const firstTreasure = 50, lastTreasure = 79, lastObject = 100;
  const nullMotion = 21;
  const magicMotions = { xyzzy: 62, plugh: 65, plove: 71 };
  const chantWords = ['fee', 'fie', 'foe', 'foo', 'fum'];

  const takeVerb = 1, dropVerb = 2, sayVerb = 3, openVerb = 4, nothingVerb = 5,
    lockVerb = 6, onVerb = 7, offVerb = 8, waveVerb = 9, calmVerb = 10,
    killVerb = 12, pourVerb = 13, eatVerb = 14, drinkVerb = 15, rubVerb = 16,
    throwVerb = 17, findVerb = 19, inventoryVerb = 20, feedVerb = 21, fillVerb = 22,
    blastVerb = 23, chantVerb = 25, readVerb = 27, breakVerb = 28, wakeVerb = 29;

  function what(g, en, zh) {
    g.print(`“${zh}”什么？`, `${en} what?`);
  }

  function dwarfIndex(g, activeOnly) {
    const { dflag, dloc, loc } = g.s;
    if (!activeOnly || dflag >= 2) {
      for (let i = 1; i <= 5; i++) if (dloc[i] === loc) return i;
    }
    return 0;
  }

  function onlyTakeTarget(g) {
    const { place, fixed, loc } = g.s;
    let target = 0;
    for (let i = 1; i <= lastObject; i++) {
      if (place[i] !== loc && fixed[i] !== loc) continue;
      if (target || (place[i] === loc && fixed[i] === loc)) return 0;
      target = i;
    }
    return target;
  }

  function take(g, obj, fallback) {
    const { loc, place, fixed, prop } = g.s;
    if (!obj) {
      obj = onlyTakeTarget(g);
      if (!obj || dwarfIndex(g, true)) return what(g, 'Take', '拿');
    }
    if (g.held(obj)) return g.msg(fallback);
    if (fixed[obj]) {
      if (obj === plant && prop[plant] <= 0) return g.msg(115);
      if (obj === bear && prop[bear] === 1) return g.msg(169);
      if (obj === chain && prop[bear] !== 0) return g.msg(170);
      return g.msg(25);
    }
    if (obj === water || obj === oil) {
      if (g.here(bottle) && g.liq() === obj) obj = bottle;
      else if (!g.held(bottle)) return g.msg(104);
      else if (prop[bottle] !== 1) return g.msg(105);
      else return fill(g, bottle, fallback);
    }
    if (g.holding() >= 7) return g.msg(92);
    if (obj === bird && prop[bird] === 0) {
      if (g.held(rod)) return g.msg(26);
      if (!g.held(cage)) return g.msg(27);
      prop[bird] = 1;
    }
    if ((obj === bird || obj === cage) && prop[bird] !== 0) g.carry(bird + cage - obj);
    g.carry(obj);
    if (obj === bottle) {
      const liquid = g.liq();
      if (liquid) place[liquid] = -1;
    }
    return g.msg(54);
  }

  function heldRod(g, obj) {
    return obj === rod && !g.held(rod) && g.held(rod2) ? rod2 : obj;
  }

  function removeTroll(g) {
    g.destroy(troll);
    g.destroy(troll + 100);
    const [west, east] = start(troll);
    g.drop(troll2, west);
    g.drop(troll2 + 100, east);
    g.juggle(chasm);
  }

  function drop(g, obj, fallback) {
    const { loc, place, fixed, prop } = g.s;
    obj = heldRod(g, obj);
    if (!obj) return what(g, 'Drop', '放下');
    if (!g.held(obj)) return g.msg(fallback);
    if (obj === bird && g.here(snake)) {
      g.msg(30);
      if (g.s.closed) return g.finish(3);
      g.destroy(snake);
      prop[snake] = 1;
    } else if (obj === coins && g.here(vending)) {
      g.destroy(coins);
      g.drop(batteries, loc);
      return g.object(batteries, 0);
    } else if (obj === bird && g.at(dragon) && prop[dragon] === 0) {
      g.msg(154);
      g.destroy(bird);
      prop[bird] = 0;
      if (place[snake] === home(snake)) g.s.tally2--;
      return;
    } else if (obj === bear && g.at(troll)) {
      g.msg(163);
      removeTroll(g);
      prop[troll] = 2;
    } else if (obj !== vase || loc === home(pillow)) {
      g.msg(54);
    } else {
      prop[vase] = g.at(pillow) ? 0 : 2;
      g.object(vase, prop[vase] + 1);
      if (prop[vase] !== 0) fixed[vase] = -1;
    }
    const liquid = g.liq();
    if (obj === liquid) obj = bottle;
    if (obj === bottle && liquid) place[liquid] = 0;
    if (obj === cage && prop[bird] !== 0) g.drop(bird, loc);
    if (obj === bird) prop[bird] = 0;
    return g.drop(obj, loc);
  }

  function open(g, verb, obj, fallback) {
    const s = g.s;
    const { loc, fixed, prop } = s;
    const locking = verb === lockVerb;
    if (!obj) {
      if (g.here(clam)) obj = clam;
      if (g.here(oyster)) obj = oyster;
      if (g.at(door)) obj = door;
      if (g.at(grate)) obj = grate;
      if (g.here(chain)) {
        if (obj) return locking ? what(g, 'Lock', '锁上') : what(g, 'Open', '打开');
        obj = chain;
      }
      if (!obj) return g.msg(28);
    }
    if (obj === clam || obj === oyster) {
      if (locking) return g.msg(61);
      const shell = obj === oyster ? 1 : 0;
      if (!g.held(trident)) return g.msg(122 + shell);
      if (g.held(obj)) return g.msg(120 + shell);
      if (obj === oyster) return g.msg(125);
      g.destroy(clam);
      g.drop(oyster, loc);
      g.drop(pearl, 105);
      return g.msg(124);
    }
    if (obj === door) return g.msg(prop[door] === 1 ? 54 : 111);
    if (obj === cage) return g.msg(32);
    if (obj === keys) return g.msg(55);
    if (obj !== grate && obj !== chain) return g.msg(fallback);
    if (!g.here(keys)) return g.msg(31);
    if (obj === chain) {
      if (locking) {
        if (loc !== home(chain)) return g.msg(173);
        if (prop[chain] !== 0) return g.msg(34);
        prop[chain] = 2;
        if (g.held(chain)) g.drop(chain, loc);
        fixed[chain] = -1;
        return g.msg(172);
      }
      if (prop[chain] === 0) return g.msg(37);
      if (prop[bear] === 0) return g.msg(41);
      prop[chain] = 0;
      fixed[chain] = 0;
      if (prop[bear] !== 3) prop[bear] = 2;
      fixed[bear] = 2 - prop[bear];
      return g.msg(171);
    }
    if (s.closing) {
      if (!s.panic) s.clock2 = 15;
      s.panic = true;
      return g.msg(130);
    }
    const prior = prop[grate];
    prop[grate] = locking ? 0 : 1;
    return g.msg(34 + prior + 2 * prop[grate]);
  }

  function kill(g, verb, obj, fallback) {
    const s = g.s;
    const { place, prop } = s;
    if (!obj) {
      const targets = [];
      if (dwarfIndex(g, true)) targets.push(dwarf);
      if (g.here(snake)) targets.push(snake);
      if (g.at(dragon) && prop[dragon] === 0) targets.push(dragon);
      if (g.at(troll)) targets.push(troll);
      if (g.here(bear) && prop[bear] === 0) targets.push(bear);
      if (!targets.length) {
        if (g.here(bird) && verb !== throwVerb) targets.push(bird);
        if (g.here(clam) || g.here(oyster)) targets.push(clam);
      }
      if (targets.length > 1) return what(g, 'Attack', '攻击');
      obj = targets[0] || 0;
    }
    switch (obj) {
      case 0: return g.msg(44);
      case bird:
        if (s.closed) return g.msg(137);
        g.destroy(bird);
        prop[bird] = 0;
        if (place[snake] === home(snake)) s.tally2++;
        return g.msg(45);
      case clam:
      case oyster: return g.msg(150);
      case snake: return g.msg(46);
      case dwarf: return s.closed ? g.finish(3) : g.msg(49);
      case troll: return g.msg(157);
      case bear: return g.msg(165 + Math.floor((prop[bear] + 1) / 2));
      case dragon:
        if (prop[dragon] !== 0) return g.msg(147);
        return g.ask(49, yes => {
          if (!yes) return;
          g.object(dragon, 1);
          prop[dragon] = 2;
          prop[rug] = 0;
          const [from, to] = start(dragon);
          const room = (from + to) / 2;
          g.drop(dragon + 100, -1);
          g.destroy(rug + 100);
          g.drop(dragon, room);
          g.drop(rug, room);
          for (let i = 1; i <= lastObject; i++) {
            if (place[i] === from || place[i] === to) g.drop(i, room);
          }
          g.arrive(room);
        });
      default: return g.msg(fallback);
    }
  }

  function toss(g, obj, fallback) {
    const s = g.s;
    const { loc, prop, fixed } = s;
    obj = heldRod(g, obj);
    if (!obj) return what(g, 'Throw', '扔');
    if (!g.held(obj)) return g.msg(fallback);
    if (obj >= firstTreasure && obj <= lastTreasure && g.at(troll)) {
      g.destroy(obj);
      removeTroll(g);
      return g.msg(159);
    }
    if (obj === food && g.here(bear)) return feed(g, bear, fallback);
    if (obj !== axe) return drop(g, obj, fallback);

    let result;
    const i = dwarfIndex(g, false);
    if (i) {
      result = 48;
      if (g.rand(3) !== 0 && (s.saved ?? -1) === -1) {
        s.dseen[i] = false;
        s.dloc[i] = 0;
        result = ++s.dkill === 1 ? 149 : 47;
      }
    } else if (g.at(dragon) && prop[dragon] === 0) result = 152;
    else if (g.at(troll)) result = 158;
    else if (g.here(bear) && prop[bear] === 0) {
      g.drop(axe, loc);
      fixed[axe] = -1;
      prop[axe] = 1;
      g.juggle(bear);
      return g.msg(164);
    } else return kill(g, throwVerb, 0, fallback);
    g.msg(result);
    g.drop(axe, loc);
    return g.move(nullMotion);
  }

  function feed(g, obj, fallback) {
    const { prop, fixed } = g.s;
    switch (obj) {
      case 0: return what(g, 'Feed', '喂');
      case bird: return g.msg(100);
      case snake:
        if (g.s.closed || !g.here(bird)) return g.msg(102);
        g.destroy(bird);
        prop[bird] = 0;
        g.s.tally2++;
        return g.msg(101);
      case dragon: return g.msg(prop[dragon] !== 0 ? 110 : 102);
      case troll: return g.msg(182);
      case dwarf:
        if (!g.here(food)) return g.msg(fallback);
        g.s.dflag++;
        return g.msg(103);
      case bear:
        if (!g.here(food)) return g.msg(prop[bear] === 0 ? 102 : prop[bear] === 3 ? 110 : fallback);
        g.destroy(food);
        prop[bear] = 1;
        fixed[axe] = 0;
        prop[axe] = 0;
        return g.msg(168);
      default: return g.msg(14);
    }
  }

  function fill(g, obj, fallback) {
    const { loc, prop, fixed, place } = g.s;
    const liquid = g.liquid(loc);
    if (obj === vase) {
      if (!liquid) return g.msg(144);
      if (!g.held(vase)) return g.msg(29);
      g.msg(145);
      prop[vase] = 2;
      fixed[vase] = -1;
      return drop(g, vase, 29);
    }
    if (obj && obj !== bottle) return g.msg(fallback);
    if (!obj && !g.here(bottle)) return what(g, 'Fill', '装满');
    if (g.liq()) return g.msg(105);
    if (!liquid) return g.msg(106);
    prop[bottle] = liquid === oil ? 2 : 0;
    if (g.held(bottle)) place[liquid] = -1;
    return g.msg(liquid === oil ? 108 : 107);
  }

  function chant(g, syllable, fallback) {
    const s = g.s;
    const { place, prop, loc } = s;
    const step = chantWords.indexOf(syllable) + 1;
    if (!step) return g.msg(fallback);
    if (s.foobar !== 1 - step) return g.msg(s.foobar ? 151 : 42);
    s.foobar = step;
    if (step !== 4) return g.msg(54);
    s.foobar = 0;
    const nest = home(eggs);
    if (place[eggs] === nest || (g.held(eggs) && loc === nest)) return g.msg(42);
    if (place[eggs] === 0 && place[troll] === 0 && prop[troll] === 0) prop[troll] = 1;
    const state = loc === nest ? 0 : g.here(eggs) ? 1 : 2;
    g.drop(eggs, nest);
    return g.object(eggs, state);
  }

  function say(g, word) {
    if (!word) return what(g, 'Say', '说');
    const cue = word.toLowerCase().slice(0, 5);
    if (Object.hasOwn(magicMotions, cue)) return g.move(magicMotions[cue]);
    if (chantWords.includes(cue)) return chant(g, cue, 147);
    return g.print(`好吧，“${word}”。`, `Okay, "${word}".`);
  }

  function pour(g, obj, fallback) {
    const { prop, place } = g.s;
    if (!obj || obj === bottle) obj = g.liq();
    if (!obj) return what(g, 'Pour', '倒');
    if (!g.held(obj)) return g.msg(fallback);
    if (obj !== oil && obj !== water) return g.msg(78);
    prop[bottle] = 1;
    place[obj] = 0;
    if (g.at(door)) {
      prop[door] = obj === oil ? 1 : 0;
      return g.msg(113 + prop[door]);
    }
    if (!g.at(plant)) return g.msg(77);
    if (obj !== water) return g.msg(112);
    g.object(plant, prop[plant] + 1);
    prop[plant] = (prop[plant] + 2) % 6;
    prop[plant2] = prop[plant] / 2;
    return g.move(nullMotion);
  }

  function read(g, obj, word, fallback) {
    const { closed, hinted } = g.s;
    if (!obj) {
      const targets = [magazine, tablet, message].filter(id => g.here(id));
      if (closed && g.held(oyster)) obj = oyster;
      else if (!g.dark() && targets.length === 1) obj = targets[0];
      else return what(g, 'Read', '读');
    }
    if (g.dark()) {
      if (!word) return g.msg(16);
      return g.print(`我没在这里看到“${word}”。`, `I see no ${word} here`);
    }
    switch (obj) {
      case magazine: return g.msg(190);
      case tablet: return g.msg(196);
      case message: return g.msg(191);
      case oyster:
        if (!g.held(oyster)) return g.msg(fallback);
        if (hinted[2]) return g.msg(194);
        if (!closed) return g.msg(fallback);
        return g.ask(192, yes => {
          hinted[2] = yes;
          g.msg(yes ? 193 : 54);
        });
      default: return g.msg(fallback);
    }
  }

  function perform(g, verb, obj = 0, word = '') {
    const s = g.s;
    const { prop, fixed, place, loc, closed } = s;
    const fallback = globalThis.CaveData.defaults[verb];
    switch (verb) {
      case takeVerb: return take(g, obj, fallback);
      case dropVerb: return drop(g, obj, fallback);
      case sayVerb: return say(g, word);
      case openVerb:
      case lockVerb: return open(g, verb, obj, fallback);
      case nothingVerb: return g.msg(54);
      case onVerb: {
        if (!g.here(lamp)) return g.msg(fallback);
        if (!g.relaxed && s.limit < 0) return g.msg(184);
        const wasDark = s.wzdark ?? g.dark();
        prop[lamp] = 1;
        g.msg(39);
        if (wasDark) g.describe();
        return;
      }
      case offVerb:
        if (!g.here(lamp)) return g.msg(fallback);
        prop[lamp] = 0;
        g.msg(40);
        if (g.dark()) g.msg(16);
        return;
      case waveVerb:
        if (!obj) return what(g, 'Wave', '挥动');
        if (!g.held(obj) && !g.held(heldRod(g, obj))) return g.msg(29);
        if (obj !== rod || !g.at(fissure) || !g.held(rod) || s.closing) return g.msg(fallback);
        prop[fissure] = 1 - prop[fissure];
        return g.object(fissure, 2 - prop[fissure]);
      case calmVerb: return obj ? g.msg(fallback) : what(g, 'Calm', '安抚');
      case killVerb: return kill(g, verb, obj, fallback);
      case pourVerb: return pour(g, obj, fallback);
      case eatVerb:
        if (!obj) {
          if (!g.here(food)) return what(g, 'Eat', '吃');
          obj = food;
        }
        if (obj === food) {
          g.destroy(food);
          return g.msg(72);
        }
        return g.msg([bird, snake, clam, oyster, dwarf, dragon, troll, bear].includes(obj) ? 71 : fallback);
      case drinkVerb: {
        const bottledWater = g.here(bottle) && g.liq() === water;
        if (!obj && !bottledWater && g.liquid(loc) !== water) return what(g, 'Drink', '喝');
        if (obj && obj !== water) return g.msg(110);
        if (!bottledWater) return g.msg(fallback);
        prop[bottle] = 1;
        place[water] = 0;
        return g.msg(74);
      }
      case rubVerb: return obj ? g.msg(obj === lamp ? fallback : 76) : what(g, 'Rub', '擦');
      case throwVerb: return toss(g, obj, fallback);
      case findVerb:
      case inventoryVerb:
        if (!obj) return what(g, 'Find', '找');
        if (g.held(obj)) return g.msg(24);
        if (closed) return g.msg(138);
        if (g.at(obj) || (g.liq() === obj && g.at(bottle)) || g.liquid(loc) === obj ||
            (obj === dwarf && dwarfIndex(g, true))) return g.msg(94);
        return g.msg(fallback);
      case feedVerb: return feed(g, obj, fallback);
      case fillVerb: return fill(g, obj, fallback);
      case blastVerb:
        if (prop[rod2] < 0 || !closed) return g.msg(fallback);
        s.bonus = g.here(rod2) ? 135 : loc === 115 ? 134 : 133;
        g.msg(s.bonus);
        return g.finish(2);
      case chantVerb: return obj ? g.msg(fallback) : chant(g, word.toLowerCase().trim(), fallback);
      case readVerb: return read(g, obj, word, fallback);
      case breakVerb:
        if (!obj) return what(g, 'Break', '打碎');
        if (obj === vase && prop[vase] === 0) {
          if (g.held(vase)) g.drop(vase, loc);
          prop[vase] = 2;
          fixed[vase] = -1;
          return g.msg(198);
        }
        if (obj !== mirror) return g.msg(fallback);
        if (!closed) return g.msg(148);
        g.msg(197);
        return g.finish(3);
      case wakeVerb:
        if (!obj) return what(g, 'Wake', '唤醒');
        if (obj !== dwarf || !closed) return g.msg(fallback);
        g.msg(199);
        return g.finish(3);
      default: return g.msg(fallback);
    }
  }

  // Keep plausible actions available regardless of whether a puzzle allows them here.
  const animalVerbs = [killVerb, feedVerb, calmVerb, wakeVerb];
  const affordances = {
    [keys]: [openVerb, lockVerb],
    [lamp]: [onVerb, offVerb, rubVerb],
    [grate]: [openVerb, lockVerb],
    [cage]: [openVerb, lockVerb],
    [rod]: [waveVerb, rubVerb, breakVerb],
    [rod2]: [waveVerb, rubVerb, breakVerb],
    [bird]: animalVerbs,
    [door]: [openVerb, lockVerb],
    [snake]: animalVerbs,
    [tablet]: [readVerb],
    [clam]: [openVerb, lockVerb, killVerb],
    [oyster]: [openVerb, lockVerb, killVerb, readVerb],
    [magazine]: [readVerb],
    [dwarf]: animalVerbs,
    [food]: [eatVerb],
    [bottle]: [fillVerb, pourVerb, breakVerb],
    [water]: [drinkVerb, pourVerb],
    [oil]: [drinkVerb, pourVerb],
    [mirror]: [breakVerb, rubVerb],
    [plant]: [breakVerb],
    [plant2]: [breakVerb],
    [axe]: [waveVerb],
    [dragon]: animalVerbs,
    [troll]: animalVerbs,
    [bear]: animalVerbs,
    [message]: [readVerb],
    [vending]: [readVerb, openVerb],
    [vase]: [fillVerb, pourVerb, breakVerb],
    [chain]: [openVerb, lockVerb, breakVerb]
  };

  function choices(g, obj) {
    if (!obj) return [];
    const handling = g.held(obj) ? [dropVerb, throwVerb] : [takeVerb];
    return [...handling, ...(affordances[obj] || []), findVerb];
  }

  return { perform, choices };
})();
