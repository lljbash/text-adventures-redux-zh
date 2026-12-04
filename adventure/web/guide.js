// Guided walks only replay directed, witnessed trips through normal turns.
globalThis.CaveGuide = (() => {
  'use strict';

  const DWARF = '遇到矮人，已停止引路。';
  const PIRATE = '附近有海盗出没，已停止引路。';
  const CLOSING = '洞穴正在关闭，已停止引路。';
  const CHANGED = '已走过的路线目前无法通行。';
  const dwarfMessages = new Set([2, 3, 4, 5, 6, 7, 52, 53]);
  const pirateMessages = new Set([127, 128, 186]);
  const lampMessages = new Set([183, 184, 185, 187, 188, 189]);

  function stop(g) {
    const {s} = g;
    if (s.ended) return '冒险已经结束，已停止引路。';
    if (g.pending) return '请先回答当前问题，引路已停止。';
    if (s.closing || s.closed) return CLOSING;
    if (g.dark() || !s.seen.has(s.loc)) return '看不清周围，已停止引路。';
    // Multiple dwarves and knife throws may be printed directly by the engine.
    if (g.dwarfHere()) return DWARF;
    if (g.at(11) || g.at(33) || [31, 35].some(id => g.at(id) && s.prop[id] === 0)) {
      return '眼前有危险，已停止引路。';
    }
    return '';
  }

  function sideEffect(g, {from,to,motion}) {
    // The troll crossing changes its state and can collapse with the bear.
    if ((from === 117 && to === 122) || (from === 122 && to === 117)) return true;
    // The Plover spell between these rooms silently drops a carried emerald.
    return motion === 71 && (from === 33 || from === 100) && g.held(59);
  }

  function matches(g, trip) {
    return trip.from === g.s.loc && !sideEffect(g, trip) &&
      g.expectedStop(g.s.loc, trip.motion) === trip.to;
  }

  function paths(g) {
    const {loc, seen, routes} = g.s;
    const departures = new Map();
    for (const trip of Object.values(routes)) {
      const {from,to,word,motion} = trip;
      if (!seen.has(from) || !seen.has(to) || !/^[a-z0-9]+$/.test(word)) continue;
      // Use only the recorded word, and make sure it still parses as this motion.
      const codes = CaveData.vocab[word.slice(0,5)] || [];
      if (motion === 8 || codes.find(code => code < 1000) !== motion ||
          codes.some(code => code >= 2000 && code < 3000)) continue;
      if (!departures.has(from)) departures.set(from, new Map());
      const words = departures.get(from);
      if (!words.has(word)) words.set(word, []);
      words.get(word).push(trip);
    }

    const paths = new Map([[loc, []]]);
    const queue = [loc];
    for (let i = 0; i < queue.length; i++) {
      const from = queue[i];
      for (const trips of departures.get(from)?.values() ?? []) {
        // Reject a word with conflicting witnessed outcomes, even if one was direct.
        if (trips.length !== 1) continue;
        const [trip] = trips;
        if (!trip.direct || paths.has(trip.to) || sideEffect(g, trip)) continue;
        // expectedStop checks conditions at the player's location, not at a
        // remote origin. Recheck each later leg only after actually getting there.
        if (from === loc && !matches(g, trip)) continue;
        paths.set(trip.to, [...paths.get(from), trip]);
        queue.push(trip.to);
      }
    }
    paths.delete(loc);
    return paths;
  }

  function options(g) {
    if (stop(g)) return [];
    return [...paths(g)].map(([id, path]) => ({id, steps:path.length}));
  }

  function walk(g, id) {
    let steps = 0;
    const finish = reason => ({steps, reason});
    const blocked = stop(g);
    if (blocked) return finish(blocked);
    const path = paths(g).get(id);
    if (!path) return finish(CHANGED);
    for (const trip of path) {
      if (!matches(g, trip) || !g.command(trip.word)) return finish(CHANGED);
      steps++;
      const messages = g.messageIds;
      if (messages.some(id => lampMessages.has(id))) return finish('油灯发出警告，已停止引路。');
      if (messages.some(id => pirateMessages.has(id))) return finish(PIRATE);
      if (messages.some(id => dwarfMessages.has(id))) return finish(DWARF);
      const interrupted = stop(g);
      if (interrupted) return finish(interrupted);
      if (g.s.loc !== trip.to) return finish(CHANGED);
    }
    return finish('已到达目的地。');
  }

  return Object.freeze({options, walk});
})();
