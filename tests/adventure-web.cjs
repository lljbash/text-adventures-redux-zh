// Run from the repository root: node --test tests/adventure-web.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
for (const file of ['data', 'events', 'verbs', 'words', 'handbook', 'hints', 'guide', 'engine']) require(`../adventure/web/${file}.js`);
const game = () => CaveGame.create(1);
const play = (g, ...words) => words.forEach(w => assert.ok(g.command(w), `${w} at ${g.s.loc}`));
const moves = g => g.view().moves.map(x => x.word);
const tools = g => g.view().tools.map(x => x.word);
const commands = fs.readFileSync(path.join(__dirname, 'adventure-win.commands'), 'utf8').trim().split('\n');

// Check against the original source independently of the Python converter. Files
// with blank prose and the mixed space/tab separators in glorkz matter here.
test('all ordered travel rules, vocabulary and score thresholds survive conversion', () => {
  const lines = fs.readFileSync(path.join(__dirname, '../adventure/glorkz'), 'ascii').split('\n');
  const sections = {};
  let section = 0;
  for (const line of lines) {
    if (!section) {
      section = Number(line); if (!section) break;
      sections[section] = []; continue;
    }
    const [n, ...rest] = line.trim().split(/\s+/);
    if (n === '-1') { section = 0; continue; }
    sections[section].push([Number(n), ...rest]);
  }
  const travel = {}, vocab = {};
  for (const [room, encoded, ...motions] of sections[3]) {
    (travel[room] ??= []).push({c: Math.floor(encoded / 1000), d: encoded % 1000, v: motions.map(Number)});
  }
  for (const [code, word] of sections[4]) (vocab[word.toLowerCase()] ??= []).push(code);
  assert.deepEqual(CaveData.travel, travel);
  assert.deepEqual(CaveData.vocab, vocab);
  assert.deepEqual(CaveData.ranks.map(rank => rank[0]), [...new Set(sections[10].map(r => r[0]))]);
  assert.deepEqual(CaveData.start, Object.fromEntries(sections[7].map(([id, p, f]) => [id, [+p, Number(f || 0)]])));
  for (const [n, table] of [[1,'long'],[2,'short'],[6,'messages']]) {
    const ids = [...new Set(sections[n].map(r => r[0]))];
    assert.deepEqual(Object.keys(CaveData[table]).map(Number), ids);
    for (const id of ids) {
      const [zh, en] = CaveData[table][id]; assert.equal(Boolean(zh), Boolean(en), `${table} ${id}`);
    }
  }
  assert.equal(Object.keys(travel).length, 140);
  assert.deepEqual(CaveData.long[31], [null,null]); // intentionally silent forced room
  for (const [base, dictionary] of [[0,CaveWords.motions],[1000,CaveWords.nouns],[2000,CaveWords.verbs]]) {
    for (const [id, entry] of Object.entries(dictionary)) {
      if (!Number(id)) continue;
      for (const w of typeof entry === 'string' ? [entry] : entry.map(v => v.word)) {
        assert.ok(vocab[w.slice(0, 5)]?.includes(base + Number(id)), `${w} is not input for ${base}+${id}`);
      }
    }
  }
});

test('every cave location has its own fixed map cell, with the well house east of the road', () => {
  require('../adventure/web/layout.js');
  const cells = Object.keys(CaveData.travel).map(id => CaveAtlasLayout.cell(Number(id)));
  assert.ok(cells.every(p => p && Number.isInteger(p.x) && Number.isInteger(p.y)));
  assert.equal(new Set(cells.map(({x,y}) => `${x}:${y}`)).size, cells.length);
  const road = CaveAtlasLayout.cell(1), house = CaveAtlasLayout.cell(3);
  assert.ok(house.x > road.x); assert.equal(house.y, road.y);
});

test('one-way discovery groups local aliases; random forest trips are not fast travel', () => {
  const g = game();
  assert.ok(moves(g).includes('building')); // The well house is visible from the road.
  assert.ok(!moves(g).includes('depression')); // The distant depression isn't.
  play(g, 'building'); assert.deepEqual(g.view().known, []);
  play(g, 'back');
  const [house] = g.view().known;
  assert.deepEqual(house.words.sort(), ['building','east','enter','in']);
  assert.ok(moves(g).every(w => !house.words.includes(w)));
  play(g, house.command); assert.equal(g.view().loc, 3); assert.equal(g.s.turns, 3);
  play(g, 'out','forest','north'); assert.equal(g.s.loc, 6);
  play(g, 'forest'); assert.equal(g.s.loc, 5);
  assert.equal(g.view().known.find(r => r.to === 6).command, null);
  assert.ok(moves(g).includes('north'));
});

test('Y2 unlocks from native origins, without suggesting an unseen name or drawing unwalked edges', () => {
  let g = game();
  const shortcut = word => g.view().known.find(r => r.words.includes(word));
  const edge = (from,to) => g.map().edges.some(e => e.from===from && e.to===to);
  play(g,'building','take lamp','light lamp','take keys','out','south','south','south','open grate','down');
  assert.ok(!moves(g).includes('pit') && !moves(g).includes('debris'));
  assert.ok(!g.map().nodes.find(n => n.id===9).untried.some(x => ['pit','debris'].includes(x.word)));
  play(g,'west','take cage','west','west','west','take bird','west');
  assert.equal(g.s.loc,14); assert.ok(moves(g).includes('pit')); // The pit is now at our feet.
  play(g,'down','north','drop bird','north');
  assert.equal(g.s.loc,28); assert.ok(moves(g).includes('north'));
  assert.ok(!JSON.stringify([g.view().moves,g.view().known,g.map()]).toLowerCase().includes('y2'));
  play(g,'north','west'); assert.equal(g.s.loc,35);
  assert.deepEqual([shortcut('y2').to,shortcut('y2').command],[33,'y2']);
  assert.ok(!edge(35,33)); assert.ok(!moves(g).includes('y2'));
  g = CaveGame.importSave(g.exportSave()); assert.ok(!edge(35,33));
  const turns = g.s.turns; play(g,shortcut('y2').command);
  assert.equal(g.s.loc,33); assert.equal(g.s.turns,turns+1); assert.ok(edge(35,33));
  play(g,'east','up'); assert.equal(g.s.loc,15);
  assert.equal(shortcut('y2').to,34); // Here 'y2' lands short, in the jumble, not in 33.
  play(g,shortcut('y2').command); assert.equal(g.s.loc,34);
});

test('pit and entrance shortcuts merge by the current stop and obey the grate', () => {
  const g = game(), cards = () => g.view().known;
  const route = w => cards().filter(r => r.words.includes(w));
  play(g,'building','take keys','take lamp','light lamp','out','south','south','south','open grate','in','west','west');
  assert.equal(g.s.loc,11); assert.deepEqual(route('entrance').map(r => r.to),[9]);
  assert.deepEqual(route('depression').map(r => r.to),[8]); assert.deepEqual(route('pit'),[]);
  play(g,'entrance','lock grate','debris');
  assert.equal(g.s.loc,11); assert.deepEqual(route('depression').map(r => r.to),[9]);
  assert.ok(route('depression')[0].words.includes('entrance'));
  assert.equal(cards().filter(r => r.to===9 && r.command).length,1);
  play(g,'depression','open grate','debris');
  assert.deepEqual(route('entrance').map(r => r.to),[9]); assert.deepEqual(route('depression').map(r => r.to),[8]);
  play(g,'west','west','west','east','east','east');
  assert.equal(g.s.loc,11); assert.deepEqual(route('pit').map(r => r.to),[14]);
  assert.ok(!g.map().edges.some(e => e.from===11 && e.to===14));
  play(g,route('pit')[0].command); assert.equal(g.s.loc,14);
});

test('the map records directed footsteps, not the cave travel table', () => {
  const g = game();
  const initial = g.map();
  assert.equal(initial.current, 1);
  assert.deepEqual(initial.nodes.map(({id,title}) => [id,title]), [[1,CaveWords.title(1)]]);
  assert.deepEqual(initial.edges, []);
  play(g, 'east');
  const {edges} = g.map();
  assert.equal(edges.length, 1);
  assert.deepEqual([edges[0].from, edges[0].to, edges[0].chance], [1, 3, false]);
  assert.deepEqual(edges[0].words.map(w => w.word).sort(), ['building','east','enter','in']);
  play(g, 'back','enter','out','forest','north');
  const traveled = g.map();
  assert.equal(traveled.edges.filter(e => e.from === 1 && e.to === 3).length, 1);
  assert.ok(traveled.edges.some(e => e.from === 3 && e.to === 1));
  const trail = traveled.edges.find(e => e.from === 5 && e.to === 6);
  assert.equal(trail.chance, true);
  assert.deepEqual(trail.words.map(w => w.word), ['north']);
  const restored = CaveGame.importSave(g.exportSave());
  assert.deepEqual(restored.map(), traveled);
  assert.equal(g.s.turns, 6);
  play(g, 'north'); play(restored, 'north');
  assert.deepEqual(g.map(), restored.map());
});

test('spell records require witnessed travel in each direction, including after save replay', () => {
  const g = game(), shortcuts = () => g.map().edges.filter(e => e.spell);
  const path = () => shortcuts().map(e => [e.spell, e.from, e.to]);
  play(g, 'enter','take keys','take lamp','light lamp','out','depression','open grate','down','west','west');
  assert.ok(tools(g).includes('xyzzy'));
  assert.deepEqual(path(), []); // Reading the inscription is not a trip.
  play(g, 'xyzzy');
  assert.deepEqual(path(), [['xyzzy',11,3]]);
  play(g, 'out','xyzzy'); // No effect here: neither a link nor a destination.
  assert.deepEqual(path(), [['xyzzy',11,3]]);
  play(g, 'in','say xyzzy','xyzzy');
  assert.deepEqual(path(), [['xyzzy',11,3],['xyzzy',3,11]]);
  assert.deepEqual(CaveGame.importSave(g.exportSave()).map(), g.map());
});

test('lighting the destination reveals a route; entering the dark does not', () => {
  const g = game();
  play(g, 'enter','take keys','take lamp','back','depression','open grate','down','west');
  const before = g.map();
  play(g, 'west');
  const inDark = g.map();
  assert.equal(inDark.current, null);
  assert.deepEqual(inDark.edges, before.edges);
  assert.deepEqual(inDark.nodes.map(n => n.id), before.nodes.map(n => n.id));
  // The departure was witnessed but the dark destination and its contents were not.
  assert.ok(!inDark.nodes.some(n => n.id === 11 || n.items.some(i => i.word === 'rod')));
  const restoredInDark = CaveGame.importSave(g.exportSave());
  play(restoredInDark, 'light lamp');
  const lit = restoredInDark.map();
  assert.equal(lit.current, 11);
  assert.ok(lit.nodes.some(n => n.id === 11));
  assert.ok(lit.edges.some(e => e.from === 10 && e.to === 11));
  assert.ok(!lit.edges.some(e => e.from === 11));
  // Previously identified rooms must not make an unobserved trip visible.
  play(restoredInDark, 'extinguish lamp','east');
  assert.ok(!restoredInDark.map().edges.some(e => e.from === 11));
});

test('room notes remember visible ground, not belongings or changes out of sight', () => {
  const g = game(), room = id => g.map().nodes.find(n => n.id === id);
  const items = id => room(id).items.map(i => i.word);
  assert.deepEqual(items(1), []);
  assert.deepEqual(room(1).features.map(i => i.word), ['water']);
  play(g, 'enter');
  assert.deepEqual(items(3), ['keys','lamp','food','bottle']);
  play(g, 'take lamp','out','drop lamp');
  assert.ok(!items(3).includes('lamp'));
  assert.deepEqual(items(1), ['lamp']);
  assert.deepEqual(CaveGame.importSave(g.exportSave()).map(), g.map());
  // Simulate a world event, like a treasure being moved by the pirate.
  g.drop(50,3);
  assert.ok(!items(3).includes('gold'));
  play(g, 'enter');
  assert.ok(items(3).includes('gold'));
});

test('map notes count local ways, not synonyms, secret destinations or failed attempts as trips', () => {
  const g = game(), notes = id => g.map().nodes.find(n => n.id === id);
  const ways = notes(1).untried;
  play(g, 'building','take keys','out');
  assert.equal(notes(1).untried.length, ways.length - 1);
  assert.ok(!notes(1).untried.some(x => ['east','enter','building','in'].includes(x.word)));
  assert.ok(!notes(3).untried.some(x => x.word === 'plugh' || x.word === 'xyzzy'));
  play(g, 'depression','down');
  assert.deepEqual(notes(8).features.map(x => x.word), ['grate']);
  assert.deepEqual(notes(8).items, []);
  assert.match(notes(8).triedBlocked.find(x => x.word === 'down').note, /锁着/);
  assert.ok(!g.map().edges.some(e => e.from === 8));
  play(g, 'open grate','in');
  assert.deepEqual(notes(8).triedBlocked, []);
  const woods = CaveGame.create(3);
  play(woods, 'forest', 'forest');
  assert.ok(woods.map().edges.some(e => e.from === 5 && e.to === 5 && e.chance));
  assert.deepEqual(woods.map().nodes.find(n => n.id === 5).triedBlocked, []);
});

test('local water and the portable bottle share the native drink/fill rules', () => {
  const g = game();
  assert.equal(g.view().ground.find(x => x.word === 'water').name, '水');
  play(g, 'enter','drink water'); assert.equal(g.s.prop[20], 1);
  assert.ok(g.choices(21).some(x => x.command === 'fill bottle'));
  play(g, 'fill bottle','take bottle','out','west','drink water');
  assert.equal(g.s.prop[20], 1); assert.equal(g.s.place[21], 0); assert.ok(g.held(20));
});

test('blocked routes can be retried; a room in darkness does not teach its inscription', () => {
  const g = game();
  play(g, 'depression','down');
  assert.ok(g.view().moves.find(m => m.word === 'down').note);
  play(g, 'building','enter','take keys','take lamp','back','depression','open grate','down','west','west');
  assert.equal(g.view().loc, null); assert.ok(!tools(g).includes('xyzzy'));
  assert.ok(!g.view().ground.some(x => x.word === 'rod'));
  play(g, 'light lamp'); assert.equal(g.view().loc, 11); assert.ok(tools(g).includes('xyzzy'));
  play(g, 'xyzzy'); assert.equal(g.s.loc, 3);
  play(g, 'out','depression','down','up','lock grate');
  assert.ok(g.view().known.find(r => r.to === 9).locked);
  play(g, 'open grate');assert.ok(!g.view().known.find(r => r.to === 9).locked);
});

test('save replay preserves pending questions, future randomness and finished games', () => {
  const g = game(); play(g, 'enter','take lamp','score');
  const copy = CaveGame.importSave(g.exportSave());
  assert.equal(copy.view().prompt, true); assert.equal(copy.command('west'), false);
  for (const current of [g, copy]) play(current, 'no','out','forest','north','quit','yes');
  assert.deepEqual(g.view(), copy.view());assert.equal(g.s.finalScore, 32);
  assert.deepEqual(CaveGame.importSave(g.exportSave()).view(), g.view());
  assert.throws(() => CaveGame.importSave('not json'));
  assert.throws(() => CaveGame.importSave('{"version":99}'));
  assert.throws(() => CaveGame.importSave(g.exportSave().replace('"enter"','null')));
});

test('relaxed lamp can rescue a dim or spent lamp without refilling the classic battery', () => {
  const g = game();
  play(g, 'enter','take keys','take lamp','light lamp','out','depression','open grate','in','west','west');
  while (g.s.limit > 1) play(g, 'wait');
  const legacy = g.exportSave();
  assert.equal(JSON.parse(legacy).version, 1);
  const assisted = CaveGame.importSave(legacy), turns = assisted.s.turns;
  assisted.setRelaxed(true);
  assert.equal(assisted.s.turns, turns);
  play(assisted, 'wait','wait','wait');
  assert.equal(assisted.s.limit, 1); assert.equal(assisted.dark(), false);
  const resumed = CaveGame.importSave(assisted.exportSave());
  assert.equal(resumed.s.limit, 1); assert.deepEqual(resumed.view(), assisted.view());
  resumed.setRelaxed(false);
  play(resumed, 'wait'); assert.equal(resumed.dark(), true);
  play(g, 'wait'); assert.equal(g.dark(), true);
  assert.equal(g.s.limit, -1);
  g.setRelaxed(true); assert.equal(g.dark(), true); // No light until the player switches it on.
  play(g, 'light lamp','wait'); assert.equal(g.dark(), false);
  g.setRelaxed(false); assert.equal(g.dark(), true); assert.equal(g.view().assisted, true);
  assert.deepEqual(CaveGame.importSave(g.exportSave()).view(), g.view());
});

test('undo rolls back a fatal action including replies and RNG, even from an imported ending', () => {
  const g = CaveGame.create(2);
  play(g, 'enter','take keys','take lamp','out','depression','open grate','in','west','west','west');
  const before = g.exportSave();
  play(g, 'west'); assert.match(g.feedback[0][1], /fell into a pit/);
  play(g, 'no'); assert.equal(g.s.ended, true);
  const ended = CaveGame.importSave(g.exportSave());
  assert.equal(ended.undo(), null);
  ended.setRelaxed(true);
  const restored = ended.undo(), expected = CaveGame.importSave(before);
  expected.setRelaxed(true);
  assert.deepEqual(restored.s, expected.s); assert.deepEqual(restored.map(), expected.map());
  assert.equal(restored.view().prompt, false); assert.equal(restored.view().canUndo, false);
  const resumed = CaveGame.importSave(restored.exportSave());
  resumed.setRelaxed(false); resumed.setRelaxed(true); assert.equal(resumed.undo(), null);
  play(resumed, 'west'); assert.match(resumed.feedback[0][1], /fell into a pit/);
  const pending = CaveGame.importSave(resumed.exportSave());
  assert.equal(pending.view().canUndo, true); assert.equal(pending.undo().s.turns, expected.s.turns);
});

test('undo removes newly discovered map edges; assistance does not change score or stop cave closure', () => {
  const g = game(); g.setRelaxed(true); play(g, 'east');
  const reset = g.undo(); assert.deepEqual(reset.map(), game().map());
  play(reset, ...commands.slice(1));
  assert.equal(reset.s.closed, true); assert.equal(reset.view().score, 350); assert.equal(reset.s.turns, 297);
  reset.setRelaxed(false);
  const result = CaveGame.importSave(reset.exportSave()).view();
  assert.equal(result.relaxed, false); assert.equal(result.assisted, true); assert.equal(result.score, 350);
});

test('optional clues share three deliberate reveals, keep the score, and disappear when solved', () => {
  const g=game(); play(g,'enter','take keys','out','depression');
  assert.equal(g.hint(),null);
  play(g,'down'); const score=g.score(), turns=g.s.turns;
  assert.equal(g.hint().itemId,3); assert.deepEqual(g.hint().lines,[]);
  assert.equal(g.assisted,false);
  for(let i=1;i<=3;i++){assert.ok(g.revealHint());assert.equal(g.hint().lines.length,i);}
  assert.ok(!g.revealHint()); assert.equal(g.score(),score); assert.equal(g.s.turns,turns);
  const copy=CaveGame.importSave(g.exportSave()); assert.deepEqual(copy.hint(),g.hint());
  assert.ok(copy.assisted && !copy.relaxed);
  play(copy,'open grate'); assert.equal(copy.hint(),null);
  const branch=copy.rewind(g.timeline().at(-1).index);
  assert.deepEqual(branch.hint().lines,[]); assert.ok(branch.assisted && !branch.relaxed);
  assert.throws(()=>CaveGame.importSave(g.exportSave().replace('@clue:grate','@clue:bird-rod')));
});

test('the handbook explains the goal for free and indexes only witnessed puzzles', () => {
  const g=game(), pristine=g.exportSave();
  assert.deepEqual(g.articles('井房').map(p=>p.id),['goal']);
  assert.match(g.article('goal').intro,/宝物.*井房.*放下/);
  assert.ok(!g.revealArticle('goal')); assert.ok(!g.revealArticle('eggs'));
  assert.deepEqual(g.articles('鸟巢'),[]); assert.equal(g.article('eggs'),null);
  assert.equal(g.exportSave(),pristine);
  play(g,'enter');
  for (const query of ['灯变暗了','快没电','电池',' ＬＡＭＰ ']) assert.deepEqual(g.articles(query).map(p=>p.id),['lamp']);
  play(g,'out','depression'); assert.equal(g.hint(),null);
  assert.ok(g.revealArticle('grate')); // Seeing the obstacle suffices before any failed attempt.
  play(g,'down'); assert.deepEqual(g.hint(),g.article('grate'));
  assert.ok(g.revealHint()); assert.equal(g.article('grate').lines.length,2);
});

test('golden eggs have one persistent article before pickup or offering; unrevealed answers are not search terms', () => {
  const g=game();
  for(const word of commands.slice(1)) { play(g,word); if(g.article('eggs')) break; }
  assert.equal(g.s.loc,92); assert.ok(!g.held(56));
  const p=g.article('eggs'), turn=g.s.turns, score=g.score(), arrival=g.timeline().at(-1).index;
  assert.deepEqual(p.lines,[]); assert.equal(p.total,3);
  for(const query of ['金蛋','鸟巢','EGGS','nest','蛋 eggs']) assert.deepEqual(g.articles(query),[{id:'eggs',title:p.title}]);
  assert.ok(!g.articles('巨魔').some(r=>r.id==='eggs')); assert.deepEqual(g.articles('foe').map(r=>r.id),['chant']); // The word was seen on the wall, not indexed as an answer to eggs.
  assert.ok(!g.assisted); assert.ok(g.revealArticle('eggs'));
  play(g,'east'); const h=CaveGame.importSave(g.exportSave());
  assert.deepEqual(h.article('eggs').lines,g.article('eggs').lines); assert.equal(h.article('eggs').lines.length,1);
  assert.ok(h.revealArticle('eggs')); assert.ok(h.revealArticle('eggs')); assert.ok(!h.revealArticle('eggs'));
  assert.match(h.article('eggs').lines[2],/fee.*fie.*foe.*foo/); assert.equal(h.s.turns,turn+1); assert.equal(h.score(),score);
  const prior=h.rewind(arrival-1); assert.equal(prior.article('eggs'),null);
});

test('handbook covers the native object words and keeps puzzle pages out of the opening index', () => {
  const g=game();
  assert.deepEqual(g.articles('海盗'),[]); assert.equal(g.article('plugh'),null);
  assert.equal(g.article('vase'),null); assert.equal(g.article('repository'),null);
  assert.ok(g.articles('换设备').some(p=>p.id==='save'));
  play(g,'enter'); assert.ok(g.articles('瓶子').some(p=>p.id==='bottle'));
  assert.equal(g.article('oil'),null); assert.equal(g.article('batteries'),null);
  // Give the catalogue a reader who has observed everything: each native object word
  // should return a page about that object, not just a coincidental substring match.
  for(let i=1;i<=140;i++){g.s.seen.add(i);g.seenObjects.add(i);}
  for(let i=1;i<=205;i++)g.heardMessages.add(i);
  for(const w of ['xyzzy','plugh','plover','fee'])g.s.learned[w]=true;
  function indexesObject(word,id) {
    const primary=id===25 ? 24 : id===34 ? 33 : id;
    assert.ok(g.articles(word).some(p=>id===30 ? p.id==='pirate' : g.article(p.id).itemId===primary),`missing ${id}: ${word}`);
  }
  for(const [id,word] of CaveWords.nouns.entries()) if(id && word) indexesObject(word,id);
  for(const [word,codes] of Object.entries(CaveData.vocab)) {
    for(const code of codes) if(code>1000 && code<2000) indexesObject(word,code-1000);
  }
  for(const id of Object.keys(CaveHandbook)) {
    const p=g.article(id);assert.ok(p,`unreachable handbook page ${id}`);
    assert.ok(p.total===3 || (p.total===0 && p.intro),`incomplete page ${id}`);
  }
});

test('heard encounters and learned words unlock independently; replay restores only firsthand discoveries', () => {
  const g=game();g.msg(127); // The story names only a sound, not its source.
  assert.ok(g.article('rustling'));assert.equal(g.article('pirate'),null);
  g.s.seen.add(33);assert.ok(g.article('y2'));assert.equal(g.article('plugh'),null);
  const h=game();let previous;
  for(const cmd of commands.slice(1)) {
    if(h.article('pirate'))break;
    previous=h.timeline().at(-1).index;play(h,cmd);
  }
  assert.ok(h.article('pirate'));assert.ok(h.article('plugh'));assert.equal(h.article('repository'),null);
  assert.ok(h.revealArticle('pirate'));const saved=CaveGame.importSave(h.exportSave());
  assert.deepEqual(saved.article('pirate'),h.article('pirate'));assert.equal(saved.rewind(previous).article('pirate'),null);
});

test('rewind rebuilds only this branch’s sightings, footsteps, and pending answers', () => {
  const g=game(), keys=h=>h.notebook().find(n=>n.word==='keys');
  play(g,'enter','take keys','out','drop keys','south','score','no');
  const last=g.exportSave(), original=g.timeline();
  assert.equal(keys(g).roomId,1); assert.ok(!keys(g).held && !keys(g).here);
  const copy=CaveGame.importSave(last); assert.deepEqual(copy.timeline(),original);
  assert.deepEqual(copy.notebook(),g.notebook());
  const prompt=copy.rewind(original.at(-2).index); assert.ok(prompt.view().prompt);
  play(prompt,'yes'); assert.ok(prompt.s.ended);
  const carrying=prompt.rewind(2); assert.ok(keys(carrying).held);
  const fresh=carrying.rewind(0); assert.deepEqual(fresh.notebook(),[]); assert.deepEqual(fresh.map().edges,[]);
  assert.ok(CaveGame.importSave(fresh.exportSave()).assisted);
  assert.equal(CaveGame.importSave(last).s.turns,g.s.turns);
});

test('guided travel spends real turns on witnessed directed legs; never fabricates a return', () => {
  const g=game(); play(g,'east'); assert.deepEqual(g.walkOptions(),[]);
  play(g,'out','south','north');
  const expected=CaveGame.importSave(g.exportSave()); play(expected,'south');
  assert.equal(g.walkTo(4).steps,1); assert.deepEqual(g.s,expected.s);
  assert.equal(g.walkOptions().find(r=>r.id===3).steps,2);
  const turns=g.s.turns; assert.equal(g.walkTo(3).steps,2); assert.equal(g.s.loc,3);
  assert.equal(g.s.turns,turns+2); assert.ok(!g.assisted);
  play(g,'score'); assert.equal(g.walkTo(4).steps,0); assert.ok(g.pending);
});

test('the guide stops mid-walk at a newly locked grate or a lamp warning', () => {
  const g=game();
  play(g,'east','take keys','take lamp','light lamp','out','south','south','south',
    'open grate','down','up','lock grate','north');
  assert.equal(g.s.loc,7);
  const t=g.s.turns;
  assert.equal(g.walkOptions().find(r=>r.id===9).steps,2);
  const stopped=g.walkTo(9);
  assert.equal(stopped.steps,1); assert.match(stopped.reason,/通行/);
  assert.equal(g.s.loc,8); assert.equal(g.s.turns,t+1);
  play(g,'open grate','north');
  g.s.limit=31; // Next real turn raises the native low-lamp warning.
  assert.match(g.walkTo(9).reason,/灯/); assert.equal(g.s.loc,8);
  assert.equal(g.s.limit,30);
});

test('seed 1: an uninterrupted native Grandmaster route still wins after export and resume', () => {
  let g = game();
  assert.equal(commands[0], 'no'); // native opening question; web defaults to the same 330-turn lamp
  for (const [i, command] of commands.slice(1).entries()) {
    play(g, command);
    if (i === 105) {
      const opening = g.view();g = CaveGame.importSave(g.exportSave());assert.deepEqual(g.view(), opening);
    }
  }
  const spells = g.map().edges.filter(e => e.spell).map(e => `${e.spell}:${e.from}>${e.to}`).sort();
  assert.deepEqual(spells, ['plover:100>33','plover:33>100','plugh:33>3','plugh:3>33','xyzzy:11>3','xyzzy:3>11']);
  assert.ok(g.map().edges.some(e => e.from === 101 && e.to === 100 && !e.spell));
  assert.ok(g.s.closed);assert.equal(g.s.numdie, 0);assert.equal(g.s.bonus, 133);
  assert.deepEqual(g.s.place.slice(50, 65), Array(15).fill(3));
  assert.equal(g.view().score, 350);assert.equal(g.view().turns, 297);
  assert.match(g.view().feedback.map(p => p[1]).join(' '), /Adventurer Grandmaster![\s\S]*Congratulations!!/);
});
