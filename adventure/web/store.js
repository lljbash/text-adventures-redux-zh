// Local autosave is one atomic write: never separate a rewind from its recovery branch.
globalThis.CaveSessionStore = (() => {
  'use strict';
  function open() {
    const key = 'bsd-adventure:session:' + location.pathname;
    let last, writable = false;
    function load() {
      writable = false;
      last = localStorage.getItem(key);
      if (last === null) { writable = true; return null; }
      const record = JSON.parse(last);
      if (record?.version !== 1 || (record.previous !== null && typeof record.previous !== 'string')) throw Error('无法读取自动存档');
      const game = CaveGame.importSave(record.current);
      if (record.previous !== null) CaveGame.importSave(record.previous);
      writable = true;
      return {game, previous:record.previous};
    }
    function write(game, previous, replace) {
      try {
        if (!replace && (!writable || localStorage.getItem(key) !== last)) return false;
        const next = JSON.stringify({version:1,current:game.exportSave(),previous:previous ?? null});
        localStorage.setItem(key,next);
        last = next; writable = true;
        return true;
      } catch { return false; } // Quota or blocked storage: the portable export still works.
    }
    return {load, save:(game,previous)=>write(game,previous,false), replace:(game,previous)=>write(game,previous,true)};
  }
  return {open};
})();
