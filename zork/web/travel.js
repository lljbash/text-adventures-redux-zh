(() => {
  'use strict';

  const directions = new Map(Object.entries({
    n: 'north', ne: 'northeast', e: 'east', se: 'southeast', s: 'south',
    sw: 'southwest', w: 'west', nw: 'northwest', u: 'up', d: 'down', in: 'in', out: 'out',
  }));
  for (const word of [...directions.values()]) directions.set(word, word);

  function command(input) {
    if (typeof input !== 'string' || !/^[ a-z]+$/i.test(input)) return null;
    const word = input.trim().toLowerCase().replace(/ +/g, ' ');
    if (word === 'enter window' || word === 'enter the window') return 'enter window';
    return directions.get(word.replace(/^go /, '')) ?? null;
  }

  const compass = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  const offsets = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];

  // Place a room once, on first sight. Near a collision, fan out on the same
  // side of the origin instead of moving older pins to make a straight line.
  function nextCell(nodes, from, move) {
    if (!nodes.size) return {x:0, y:0};
    const origin = nodes.get(from) ?? {x:0, y:0};
    const taken = new Set(Array.from(nodes.values(), n => `${n.x},${n.y}`));
    const bearing = compass.indexOf(move);
    const start = bearing >= 0 ? bearing : move === 'up' ? 0 : move === 'down' ? 4 : 2;
    const spread = bearing >= 0 ? [0,1,-1] : [0,1,-1,2,-2,3,-3,4];
    for (let radius = 1; ; radius++) {
      for (const angle of spread) {
        const [dx,dy] = offsets[(start+angle+8)%8];
        const x = origin.x + dx*radius, y = origin.y + dy*radius;
        if (!taken.has(`${x},${y}`)) return {x,y};
      }
    }
  }

  function paths(current, edges) {
    const routes = new Map();
    if (current == null) return routes;
    const departures = new Map();
    for (const edge of edges) {
      const word = command(edge.word);
      if (!word || edge.from == null || edge.to == null) continue;
      if (!departures.has(edge.from)) departures.set(edge.from, new Map());
      const commands = departures.get(edge.from);
      if (!commands.has(word)) commands.set(word, new Set());
      commands.get(word).add(edge.to);
    }

    const queue = [current];
    for (let i = 0; i < queue.length; i++) {
      const from = queue[i];
      for (const [word, destinations] of departures.get(from) ?? []) {
        if (destinations.size !== 1) continue;
        const [to] = destinations;
        if (to === current || to === from || routes.has(to)) continue;
        routes.set(to, [...(routes.get(from) ?? []), {from, to, word}]);
        queue.push(to);
      }
    }
    return routes;
  }

  const hazards = new Set(['troll', 'thief', 'cyclops', 'bat', 'ghosts', 'grue', 'leak']);
  const hazardousRooms = new Set(['Darkness', 'Inside the Barrow', 'Gas Room', 'Frigid River',
    'Stream', 'Reservoir', 'Sandy Cave']);
  const promptText = /\?|\(Y is affirmative\)|\b(?:type RESTART|what do you want|which .+ do you mean|how about the|please (?:answer|choose|specify))\b/i;
  const persistentWarning = /\byou (?:are|have been) (?:dead|killed|unconscious)\b|\bas a ghost\b|\byour sword (?:is glowing|has begun to glow)\b|\b(?:water level|level of the stream)\b[^\n]*\bris(?:e[sn]?|ing)\b/i;
  const responseText = (turn) => turn.text.replace(/\s*>\s*$/, '').trim();

  function startBlocked(turn) {
    if (!turn?.ready || turn.ended || turn.dark || turn.answers?.length || !turn.room ||
        turn.atlas?.current === null || typeof turn.text !== 'string' || hazardousRooms.has(turn.room)) return true;
    if (turn.nearby?.some(({word}) => hazards.has(word)) ||
        turn.quick?.some(({word}) => word === 'get out of boat' || word === 'launch')) return true;
    const text = responseText(turn);
    return text.includes('>') || promptText.test(text) || persistentWarning.test(text);
  }

  // These fixed object descriptions are printed even on brief revisits.
  const familiarListings = new Set([
    'There is a small mailbox here.',
    'A small leaflet is on the ground.',
    'On the ground is a pile of leaves.',
    'On the table is an elongated brown sack, smelling of hot peppers.',
    'A bottle is sitting on the table.',
    'Above the trophy case hangs an elvish sword of great antiquity.',
    'There is a brass lantern (battery-powered) here.',
    'A battery-powered brass lantern is on the trophy case.',
  ]);

  function simpleListing(line, nearby) {
    if (familiarListings.has(line)) return true;
    const item = /^(?:There (?:is|are) (?:an? |some )?([a-z][a-z' -]*) here|(?:An?|Some|The) ([a-z][a-z' -]*) (?:is|are) here)\.$/.exec(line);
    return !!item && !!nearby?.some(({word}) => word === (item[1] || item[2]));
  }

  function stop(turn) {
    if (startBlocked(turn)) return true;
    const [heading, ...body] = responseText(turn).split('\n');
    // Any text we cannot positively recognize as part of a brief arrival stops the walk.
    if (heading.trim() !== turn.room) return true;
    for (let i = 0; i < body.length; i++) {
      const line = body[i].trim();
      if (line === 'The glass bottle contains:' && /^ +A quantity of water\s*$/.test(body[i + 1] ?? '')) {
        i++;
      } else if (line && !simpleListing(line, turn.nearby)) return true;
    }
    return false;
  }

  globalThis.ZorkTravel = Object.freeze({command, nextCell, paths, startBlocked, stop});
})();
