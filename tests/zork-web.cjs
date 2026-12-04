const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const vm = require('node:vm');

// Use the same classic scripts and interpreter that load from file://, without a DOM.
const context = vm.createContext({atob, Uint8Array});
for (const name of ['story','runtime/zvm.min','runtime/adapter','zh','controls','travel','game']) {
  vm.runInContext(readFileSync(join(__dirname, `../zork/web/${name}.js`), 'utf8'), context, {filename:name});
}
const commands = readFileSync(join(__dirname, 'zork-win.commands'), 'utf8').trim().split('\n');
const has = (list, word) => list.some(item => item.word === word);
function play(save) {
  let turn;
  const receive = t => {turn=t;};
  const game = save ? context.ZorkGame.importSave(save, receive) : context.ZorkGame.start(receive, {seed:7});
  return {game, get turn() {return turn;}, send(command) {assert.ok(game.send(command), command); return turn;}};
}

test('original release and parser drive the Chinese clickable opening and next room', () => {
  const bytes = Buffer.from(context.ZorkStory, 'base64');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '37084966477dff679282de42974b2077156b1bd68fad92a65d4ea94d8eb64d79');
  const g=play();
  assert.match(g.turn.text, /Release 119 \/ Serial number 880429/);
  assert.equal(g.turn.roomZh, '白房子西侧');
  assert.equal(g.turn.atlas.nodes.length,1);
  assert.equal(has(g.turn.nearby,'leaflet'),false);
  assert.match(g.send('take leaflet').chinese,/看不到「传单」/);
  assert.match(g.send('open mailbox').chinese,/发现.*传单/);
  assert.ok(has(g.turn.nearby,'leaflet'));
  assert.equal(has(g.send('close mailbox').nearby,'leaflet'),false);
  g.send('open mailbox');
  assert.match(g.send('read leaflet').text,/\(Taken\)/);
  assert.match(g.turn.chinese,/欢迎来到 ZORK！/);
  assert.ok(has(g.turn.inventory,'leaflet'));
  assert.match(g.send('north').chinese,/白房子北侧/);
  assert.equal(g.turn.atlas.edges.length,1);
  assert.equal(g.turn.atlas.edges[0].word,'north');
  g.send('restart');
  assert.ok(has(g.turn.answers,'yes'));
  g.send('yes');
  assert.equal(g.turn.atlas.nodes.length,1);
  assert.equal(g.turn.atlas.edges.length,0);
});

test('hidden contents and dark destinations are not exposed by the controls', () => {
  const g=play();
  for (const cmd of commands.slice(0,17)) g.send(cmd);
  assert.ok(has(g.turn.inventory,'egg'));
  assert.equal(has(g.turn.inventory,'canary'),false);
  assert.equal(has(g.turn.nearby,'canary'),false);
  for (const cmd of commands.slice(17,27)) g.send(cmd);
  g.send('turn off lamp');
  const before=g.turn.atlas, n=before.nodes.length;
  g.send('down');
  assert.ok(g.turn.dark);
  assert.equal(g.turn.atlas.current,null);
  assert.equal(g.turn.atlas.nodes.length,n);
  assert.equal(g.turn.atlas.edges.length,before.edges.length);
  assert.equal(g.turn.nearby.length,0);
  assert.ok(has(g.turn.inventory,'lamp'));
  g.send('turn on lamp');
  assert.equal(g.turn.room,'Cellar');
  assert.equal(g.turn.atlas.nodes.length,n+1);
  const passage=g.turn.atlas.edges.find(e=>e.from===before.current && e.to===g.turn.atlas.current);
  assert.equal(passage.word,'down'); // Lighting up identifies that arrival, not a route through other dark rooms.
  assert.equal(passage.spatial,false);
});

test('portable save, one-step undo, and invalid import preserve the right session', () => {
  const g=play();
  g.send('open mailbox');
  g.game.setRelaxed(true);
  assert.ok(g.turn.assisted && !g.turn.canUndo);
  g.send('take leaflet');
  const restored=play(g.game.exportSave());
  assert.ok(restored.turn.canUndo && has(restored.turn.inventory,'leaflet'));
  assert.ok(restored.game.undo());
  assert.equal(restored.game.undo(),false);
  assert.ok(!has(restored.turn.inventory,'leaflet') && has(restored.turn.nearby,'leaflet'));
  restored.game.setRelaxed(false);
  assert.ok(restored.turn.assisted && !restored.turn.relaxed);
  const save=JSON.parse(restored.game.exportSave());
  save.replay.story='wrong-release';
  let emitted=0;
  assert.throws(()=>context.ZorkGame.importSave(JSON.stringify(save),()=>emitted++));
  assert.equal(emitted,0);
  assert.ok(restored.send('look').ready);
});

test('relaxed lamp pauses only its battery and replays midgame switches', () => {
  const g=play();
  for(const cmd of commands.slice(0,8)) g.send(cmd);
  for(let i=0;i<129;i++) g.send('wait'); // three native clock ticks per WAIT
  const nearlyEmpty=g.game.exportSave();
  assert.equal(JSON.parse(nearlyEmpty).replay.format,'zork-replay-v1');
  const classic=play(nearlyEmpty);
  classic.send('wait');
  assert.match(classic.send('examine lamp').text,/has burned out/);

  g.game.setRelaxed(true);
  const start=g.turn.moves;
  for(let i=0;i<132;i++) g.send('wait');
  assert.equal(g.turn.moves-start,396);
  assert.match(g.send('examine lamp').text,/lamp is on/);
  const restored=play(g.game.exportSave());
  assert.match(restored.turn.text,/lamp is on/);
  assert.match(restored.send('turn off lamp').text,/off/i);
  assert.ok(restored.game.undo());
  assert.match(restored.send('examine lamp').text,/lamp is on/);
  restored.game.setRelaxed(false);
  restored.send('wait');
  assert.match(restored.send('examine lamp').text,/has burned out/); // original remaining charge

  const dead=play(classic.game.exportSave());
  dead.game.setRelaxed(true);
  dead.send('turn on lamp');
  assert.match(dead.send('examine lamp').text,/lamp is on/);
  dead.send('throw lamp');
  assert.equal(has(dead.turn.nearby,'broken lantern'),true);
  assert.equal(has(dead.send('look').inventory,'lamp'),false);
  assert.equal(has(dead.turn.nearby,'lamp'),false);
});

test('notebook and selectable history rebuild only what this branch witnessed', () => {
  let g=play();
  const note=(word)=>g.turn.notebook.find(i=>i.word===word);
  assert.equal(note('leaflet'),undefined);
  g.send('open mailbox');
  assert.ok(note('leaflet').here);
  g.send('take leaflet');
  assert.ok(note('leaflet').held);
  g.send('north');
  g.send('drop leaflet');
  const north=g.turn.roomZh;
  g.send('west');
  assert.equal(note('leaflet').room,north);
  assert.ok(!note('leaflet').here && !note('leaflet').held);
  const before=g.game.exportSave();
  g=play(before);
  assert.equal(g.turn.history[4].command,'drop leaflet');
  assert.equal(note('leaflet').room,north);
  assert.equal(g.game.rewind(99),false);
  assert.ok(g.game.rewind(0));
  assert.equal(g.turn.history.length,1);
  assert.equal(note('leaflet'),undefined);
  assert.equal(g.turn.atlas.nodes.length,1);
  assert.ok(g.turn.assisted && !g.turn.relaxed);
  g.send('south');
  assert.equal(g.turn.history.length,2);
  assert.equal(play(before).turn.history.length,6);
});

test('discovered atlas pins keep their bearings and positions across walks, saves and rewind', () => {
  let g=play();
  const pins=()=>g.turn.atlas.nodes;
  const pin=()=>pins().find(n=>n.id===g.turn.atlas.current);
  const opening=pin();
  assert.equal(pins().length,1);
  g.send('s');
  const south=pin();
  assert.equal(south.x,opening.x);
  assert.ok(south.y>opening.y);
  g.send('east');
  assert.ok(pin().x>south.x);
  assert.equal(pin().y,south.y);
  const firstThree=JSON.stringify(pins());
  g.send('open window');g.send('enter window');g.send('west');
  assert.equal(JSON.stringify(pins().slice(0,3)),firstThree);
  assert.equal(new Set(pins().map(n=>`${n.x},${n.y}`)).size,pins().length);
  const five=JSON.stringify(pins());
  g=play(g.game.exportSave());
  assert.equal(JSON.stringify(pins()),five);
  g.send('east');
  assert.equal(JSON.stringify(pins()),five);
  assert.ok(g.game.rewind(2));
  assert.equal(JSON.stringify(pins()),firstThree);
});

test('guided travel replays only witnessed exits and stops at a changed window', () => {
  const g=play();
  const opening=g.turn.atlas.current;
  g.send('south');
  assert.ok(!g.turn.atlas.destinations.some(d=>d.id===opening));
  for(const cmd of ['east','open window','enter window','west']) g.send(cmd);
  const home=g.turn.atlas.current;
  for(const cmd of ['east','out','south','west']) g.send(cmd);
  assert.equal(g.turn.atlas.current,opening);
  const count=g.turn.history.length;
  assert.equal(g.turn.atlas.destinations.find(d=>d.id===home).steps,4);
  assert.equal(g.game.walkTo(home).steps,4);
  assert.equal(g.turn.atlas.current,home);
  assert.equal(g.turn.history.slice(count).map(h=>h.command).join(','),'south,east,enter window,west');
  g.send('east');g.send('out');g.send('close window');
  const behind=g.turn.atlas.current;
  assert.equal(g.game.walkTo(home).steps,1);
  assert.equal(g.turn.atlas.current,behind);
  assert.match(g.turn.text,/closed/);
  g.send('examine'); // incomplete native command waits for an object, not movement
  assert.equal(g.game.walkTo(home).steps,0);
});

test('new game, midgame save and original 350/350 ending in 506 moves', () => {
  let g=play();
  const halfway=Math.floor(commands.length/2);
  for (const [i,cmd] of commands.entries()) {
    if(i===halfway) {
      const save=g.game.exportSave(), before=g.turn;
      g=play(save);
      assert.equal(g.turn.chinese,before.chinese);
      assert.equal(JSON.stringify(g.turn.atlas),JSON.stringify(before.atlas));
    }
    g.send(cmd);
    if (g.turn.text.trim().replace('>','').trim()) assert.ok(g.turn.chinese.trim(),`No translation for ${cmd}`);
  }
  assert.match(g.turn.text,/Inside the Barrow\n/);
  assert.match(g.turn.chinese,/成功通关了 ZORK 三部曲的第一部/);
  assert.match(g.turn.text,/Master Adventurer/);
  assert.equal(g.turn.roomZh,'石冢之内');
  assert.equal(g.turn.atlas.nodes.find(n=>n.id===g.turn.atlas.current).label,g.turn.roomZh);
  assert.ok(has(g.turn.answers,'restore'));
  assert.deepEqual([g.turn.score,g.turn.moves],[350,506]);
});
