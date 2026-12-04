(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const transcript = $('transcript');
  const commandInput = $('command');
  const composer = $('composer');
  const verb = $('verb');
  const object = $('object');
  const preposition = $('preposition');
  const secondObject = $('second-object');
  const atlas = window.ZorkAtlas.create(travel);
  const separators = [
    ['with', '用'], ['in', '放入'], ['into', '进入'], ['on', '在上面'],
    ['onto', '移到上面'], ['to', '给／向'], ['at', '朝向'], ['from', '从'],
    ['through', '穿过'], ['under', '在下面'], ['over', '越过'], ['of', '的'], ['off', '离开'],
  ];
  const literals = [['all', '全部'], ['it', '它'], ['them', '它们'], ['me', '我']];
  const compass = new Map([
    ['northwest', '↖'], ['north', '↑'], ['northeast', '↗'], ['west', '←'],
    ['east', '→'], ['southwest', '↙'], ['south', '↓'], ['southeast', '↘'],
  ]);

  let session;
  let latest;
  let selectedId = null;
  let commandEcho = '';
  let refreshing = false;
  let importing = false;
  let turnNumber = 0;
  let hintKey = '';
  let hintCount = 0;
  let previousSave = null;
  let preserveAutosave = false;
  let stagedTurn = null;
  let walking = false;
  let historyPage = 0;
  const autosaveKey = `zork-i:autosave:${window.location.pathname}`;
  const historyPageSize = 36;

  const list = (value) => Array.isArray(value) ? value : [];
  const canSend = () => Boolean(session && latest?.ready && !importing && !walking);
  const inPrompt = () => list(latest?.answers).length > 0;
  const canPlay = () => canSend() && !inPrompt();
  const itemKey = (item) => String(item.id);

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function saySave(message, error = false) {
    const status = $('save-status');
    status.dataset.error = String(error);
    status.textContent = message;
  }

  function serializedSession() {
    const data = session.exportSave();
    if (typeof data !== 'string' || !data) throw new Error('Missing save data');
    return data;
  }

  function autosaveStatus(message, error = false) {
    const status = $('autosave-status');
    status.dataset.error = String(error);
    if (status.textContent !== message) status.textContent = message;
    $('replace-autosave').hidden = !preserveAutosave;
  }

  function persistAutosave({replace = false} = {}) {
    if (!session || (preserveAutosave && !replace)) return;
    try {
      const envelope = {version: 1, current: serializedSession(), previous: previousSave};
      window.localStorage.setItem(autosaveKey, JSON.stringify(envelope));
      preserveAutosave = false;
      autosaveStatus('进度已自动保存到此浏览器。');
    } catch {
      autosaveStatus('无法写入浏览器存储，最新进度不会自动恢复。请导出存档。', true);
    }
  }

  function appendTurn(turn) {
    const hasEnglish = Boolean(turn.text?.trim());
    const hasChinese = Boolean(turn.chinese?.trim());
    const command = turn.guidedCommand || commandEcho;
    if (!hasEnglish && !hasChinese && !command) return;
    const entry = element('article', 'turn');
    entry.dataset.turn = String(++turnNumber);
    const boundary = list(turn.history).at(-1)?.index;
    if (Number.isInteger(boundary)) entry.dataset.historyIndex = String(boundary);
    if (turn.guidedCommand) entry.classList.add('turn-guided');
    if (command) {
      const echo = element('p', 'turn-command');
      echo.lang = 'en';
      const prompt = element('span', '', '> ');
      prompt.setAttribute('aria-hidden', 'true');
      echo.append(prompt, command);
      if (turn.guidedCommand) entry.append(element('span', 'guided-label', '沿路线'));
      entry.append(echo);
    }
    function textBlock(text, lang) {
      const block = element('div', 'turn-text', text);
      block.lang = lang;
      return block;
    }
    if (hasChinese) entry.append(textBlock(turn.chinese, 'zh-CN'));
    if (hasEnglish) {
      const original = textBlock(turn.text, 'en');
      if (hasChinese) {
        const details = element('details', 'turn-original');
        details.append(element('summary', '', '英文原文'), original);
        entry.append(details);
      } else {
        entry.append(original);
      }
    }
    transcript.append(entry);
    showResponse(entry);
  }

  function showResponse(entry) {
    // Reveal the start of a response without moving the page away from the controls.
    transcript.scrollTop += entry.getBoundingClientRect().top - transcript.getBoundingClientRect().top;
  }

  function allItems() {
    return Array.from(new Map([...list(latest?.nearby), ...list(latest?.inventory)]
      .map((item) => [itemKey(item), item])).values());
  }

  function selectedItem() {
    return allItems().find((item) => itemKey(item) === selectedId);
  }

  function choice(word, label, action, key, disabled) {
    const button = element('button', 'choice');
    button.type = 'button';
    button.dataset.word = word;
    button.dataset.focusKey = key;
    button.textContent = label || word;
    button.disabled = disabled;
    button.addEventListener('click', action);
    return button;
  }

  function renderCommands(id, entries, disabled, selectCommand = (word) => word) {
    const target = $(id);
    const controls = entries.map(({word, label}) => {
      const button = choice(word, label, () => send(selectCommand(word)), `${id}:${word}`, disabled);
      if (id === 'directions' && compass.has(word)) {
        const arrow = element('span', 'direction-arrow', compass.get(word));
        arrow.setAttribute('aria-hidden', 'true');
        button.prepend(arrow);
      }
      return button;
    });
    target.replaceChildren(...controls);
  }

  function renderItems() {
    const item = selectedItem();
    if (!item) selectedId = null;
    for (const group of ['nearby', 'inventory']) {
      const entries = list(latest[group]);
      $(`${group}-empty`).hidden = entries.length > 0;
      $(group).replaceChildren(...entries.map((entry) => {
        const key = itemKey(entry);
        const button = choice(entry.word, entry.label, () => {
          selectedId = selectedId === key ? null : key;
          renderItems();
          findFocus(`item:${key}`)?.focus({ preventScroll: true });
        }, `item:${key}`, false);
        button.dataset.itemId = key;
        button.setAttribute('aria-controls', 'item-action-panel');
        button.setAttribute('aria-expanded', String(key === selectedId));
        return button;
      }));
    }
    $('item-action-panel').hidden = !item;
    if (!item) return;
    $('item-action-title').textContent = item.label || item.word;
    const held = list(latest.inventory).some((entry) => itemKey(entry) === selectedId);
    const common = held
      ? ['examine', 'drop', 'read', 'open', 'turn on', 'turn off']
      : ['examine', 'take', 'open', 'read', 'close'];
    const actions = Array.isArray(item.actions) ? item.actions : common
      .map((word) => list(latest.verbs).find((entry) => entry.word === word)).filter(Boolean);
    renderCommands('item-actions', actions, !canPlay(), (word) => `${word} ${item.word}`);
  }

  function fillOptions(select, placeholder, entries) {
    const value = select.value;
    const blank = new Option(placeholder, '');
    select.replaceChildren(blank, ...entries.map(([key, label]) => new Option(label, key)));
    if (entries.some(([key]) => key === value)) select.value = value;
  }

  function composerOptions() {
    fillOptions(verb, '选择动作', list(latest.verbs).map(({word, label}) => [word, label || word]));
    const items = allItems().map((item) => [itemKey(item), item.label || item.word]);
    const tokens = literals.map(([word, label]) => [`literal:${word}`, label]);
    fillOptions(object, '不指定', [...items, ...tokens]);
    fillOptions(secondObject, '无', [...items, ...tokens]);
    const extras = list(latest.verbs).map(({prep}) => prep).filter(Boolean)
      .filter((prep) => !separators.some(([word]) => word === prep));
    fillOptions(preposition, '无', [...separators, ...Array.from(new Set(extras), (word) => [word, word])]);
    updateComposer();
  }

  function objectWord(key) {
    if (key.startsWith('literal:')) return key.slice('literal:'.length);
    return allItems().find((item) => itemKey(item) === key)?.word || '';
  }

  function composedCommand() {
    if (!verb.value) return '';
    const target = objectWord(secondObject.value);
    return [verb.value, objectWord(object.value), target && preposition.value, target].filter(Boolean).join(' ');
  }

  function updateComposer() {
    const command = composedCommand();
    $('composed-preview').value = command ? `> ${command}` : '';
    $('send-composed').disabled = !canPlay() || !command;
  }

  function renderHistory() {
    if (!$('history').open) return;
    const history = list(latest.history);
    const pageCount = Math.max(1, Math.ceil(history.length / historyPageSize));
    historyPage = Math.min(historyPage, pageCount - 1);
    const end = history.length - historyPage * historyPageSize;
    const entries = history.slice(Math.max(0, end - historyPageSize), end).reverse();
    const select = $('history-boundary');
    const currentIndex = history.at(-1)?.index;
    const entriesWithLabels = entries.map(({index, command, moves, room}) => {
      const boundary = index === 0 ? '开局' : `第 ${index} 条指令后：${command}`;
      const details = [room, Number.isFinite(moves) ? `${moves} 步` : ''].filter(Boolean).join(' · ');
      return [String(index), `${boundary}${details ? `（${details}）` : ''}${index === currentIndex ? ' · 当前' : ''}`];
    });
    fillOptions(select, '选择位置', entriesWithLabels);
    const selection = $('history-selection');
    selection.textContent = entriesWithLabels.find(([value]) => value === select.value)?.[1] || '';
    selection.hidden = !selection.textContent;
    select.disabled = !entries.length || importing || walking || typeof session?.rewind !== 'function';
    $('rewind-history').disabled = select.disabled || !select.value || select.value === String(currentIndex);
    $('restore-previous').disabled = !previousSave || importing || walking;
    $('history-paging').hidden = pageCount < 2;
    $('history-older').disabled = historyPage >= pageCount - 1;
    $('history-newer').disabled = historyPage === 0;
    const page = $('history-page');
    const pageText = `${historyPage + 1} / ${pageCount} 页`;
    if (page.textContent !== pageText) page.textContent = pageText;
  }

  function renderNotebook() {
    if (!$('notebook').open) return;
    const terms = $('notebook-search').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const entries = list(latest.notebook).filter(({word, label, room}) => {
      const searchText = [word, label, room].filter(Boolean).join(' ').toLocaleLowerCase();
      return terms.every((term) => searchText.includes(term));
    });
    const notebook = $('notebook-items');
    notebook.hidden = !entries.length;
    notebook.replaceChildren(...entries.map(({id, word, label, room, held, here}) => {
      const row = element('li', 'notebook-row');
      row.dataset.itemId = String(id);
      row.append(element('strong', '', label || word));
      if (word && word !== label) {
        const english = element('span', 'notebook-word', word);
        english.lang = 'en';
        row.append(english);
      }
      const location = held ? '随身携带' : here ? '现在就在附近' : room ? `上次见于：${room}` : '未记下地点';
      row.append(element('p', 'quiet', location));
      return row;
    }));
    const status = $('notebook-status');
    const note = entries.length ? `${entries.length} 件物品` : terms.length ? '没有匹配的物品。' : '还没有物品记录。';
    if (status.textContent !== note) status.textContent = note;
  }

  function renderHints() {
    const hints = list(latest.hints);
    const key = JSON.stringify([latest.room, hints]);
    const hintsChanged = key !== hintKey;
    if (hintsChanged) {
      hintKey = key;
      hintCount = 0;
    }
    const revealed = $('hint-list');
    if (hintsChanged || revealed.children.length !== hintCount) {
      revealed.replaceChildren(...hints.slice(0, hintCount).map((hint) => element('li', '', hint)));
    }
    $('hint-note').textContent = hints.length ? '提示从含蓄到具体，按需查看。' : '当前没有可用提示。';
    const button = $('reveal-hint');
    button.disabled = !hints.length || hintCount >= hints.length;
    button.textContent = hintCount ? (button.disabled ? '提示已全部显示' : '显示下一条提示') : '显示提示';
  }

  function render() {
    const turn = latest;
    const heading = $('room-title');
    heading.textContent = turn.roomZh || turn.room || '当前地点';
    heading.lang = turn.roomZh || !turn.room ? 'zh-CN' : 'en';
    const original = $('room-original');
    original.textContent = turn.roomZh && turn.room !== turn.roomZh ? turn.room || '' : '';
    original.hidden = !original.textContent;
    $('scene-plate').dataset.opening = String(!turn.dark && turn.room === 'West of House');
    $('scene-plate').dataset.dark = String(Boolean(turn.dark));
    $('score').textContent = Number.isFinite(turn.score) ? String(turn.score) : '—';
    $('moves').textContent = Number.isFinite(turn.moves) ? String(turn.moves) : '—';

    $('directions').parentElement.hidden = !list(turn.directions).length;
    $('quick-group').hidden = !list(turn.quick).length;
    $('answer-panel').hidden = !inPrompt();
    renderCommands('directions', list(turn.directions), !canPlay());
    renderCommands('quick', list(turn.quick), !canPlay());
    renderCommands('answers', list(turn.answers), !canSend());
    renderItems();
    composerOptions();
    renderNotebook();
    renderHints();
    $('assisted-label').hidden = !turn.assisted;
    updateAvailability();
  }

  function updateAvailability() {
    commandInput.disabled = !canSend();
    $('send-command').disabled = !canSend();
    $('export-save').disabled = !session || importing || walking;
    $('choose-save').disabled = !session || importing || walking;
    $('replace-autosave').disabled = !session || importing || walking;
    $('relaxed-mode').disabled = !session || importing || walking || typeof session.setRelaxed !== 'function';
    $('relaxed-mode').checked = Boolean(latest?.relaxed);
    $('undo-turn').disabled = !latest?.relaxed || !latest.canUndo || importing || walking || typeof session?.undo !== 'function';
    $('compose-item').disabled = !canPlay();
    for (const key of document.querySelectorAll('[data-token]')) key.disabled = !canSend();
    updateComposer();
    updateTokenPreview();
    if (latest) atlas.update(latest, canPlay() && typeof session?.walkTo === 'function');
    renderHistory();
  }

  function findFocus(key) {
    return Array.from(document.querySelectorAll('[data-focus-key]'))
      .find((button) => button.dataset.focusKey === key && !button.disabled);
  }

  function applyTurn(turn, showText = true) {
    const focused = document.activeElement;
    const key = focused?.dataset.focusKey;
    const oldSelection = selectedId;
    const oldPrompt = inPrompt();
    latest = turn;
    $('game').hidden = false;
    $('field-notes').hidden = false;
    $('save-tools').hidden = false;
    if (showText) appendTurn(turn);
    render();
    if (inPrompt() && !oldPrompt && focused !== commandInput && !walking) {
      $('answers').querySelector('button:not(:disabled)')?.focus();
    } else if (key) {
      (findFocus(key) || (oldSelection && findFocus(`item:${oldSelection}`)) || transcript)
        .focus({ preventScroll: true });
    } else if (focused instanceof HTMLButtonElement && focused.disabled && focused.closest('.game')) {
      transcript.focus({ preventScroll: true });
    }
  }

  // Hold the initial callback until the new session is known to be valid. An invalid
  // import must not change the current transcript, live session, or selected controls.
  function prepareSession(start) {
    let initial;
    let candidate;
    const receive = (turn) => {
      if (!candidate) initial = turn;
      else if (session === candidate) {
        if (stagedTurn) stagedTurn.value = turn;
        else applyTurn(turn, !refreshing);
      }
    };
    candidate = start(receive);
    if (!initial || typeof candidate?.send !== 'function' || typeof candidate?.exportSave !== 'function') {
      throw new Error('No Zork session was created');
    }
    return {candidate, initial};
  }

  function resetBranchView(index = null) {
    if (index === null) {
      transcript.replaceChildren();
      turnNumber = 0;
    } else {
      for (const entry of Array.from(transcript.children)) {
        if (entry.dataset.historyIndex === undefined || Number(entry.dataset.historyIndex) > index) entry.remove();
      }
    }
    commandEcho = '';
    hintKey = '';
    hintCount = 0;
    selectedId = null;
    historyPage = 0;
    $('history-boundary').value = '';
    atlas.reset();
    $('history-status').textContent = '';
    $('notebook-search').value = '';
    commandInput.value = '';
    for (const control of [verb, object, preposition, secondObject]) control.value = '';
  }

  function activateSession({candidate, initial}, reset = false) {
    session = candidate;
    if (reset) resetBranchView();
    applyTurn(initial);
  }

  function prepareImport(serialized) {
    return prepareSession((onTurn) => window.ZorkGame.importSave(serialized, onTurn));
  }

  function startSession() {
    let saved;
    try {
      saved = window.localStorage.getItem(autosaveKey);
    } catch {
      activateSession(prepareSession((onTurn) => window.ZorkGame.start(onTurn)));
      autosaveStatus('此浏览器不允许读取本地存储，刷新后可能无法继续。请导出存档。', true);
      return;
    }
    if (saved !== null) {
      let current;
      try {
        const envelope = JSON.parse(saved);
        if (envelope?.version !== 1) throw new Error('Unknown autosave version');
        if (envelope.previous !== null) {
          try {
            prepareImport(envelope.previous);
            previousSave = envelope.previous;
          } catch {
            preserveAutosave = true;
          }
        }
        current = prepareImport(envelope.current);
      } catch {
        preserveAutosave = true;
      }
      if (current) {
        activateSession(current);
        if (preserveAutosave) autosaveStatus('已继续当前进度，但回溯备份损坏。原自动存档未被覆盖。', true);
        else autosaveStatus('已继续此浏览器的自动存档。以往的指令可在历史中查看。');
        return;
      }
    }
    activateSession(prepareSession((onTurn) => window.ZorkGame.start(onTurn)));
    if (preserveAutosave) autosaveStatus('自动存档无法读取，旧存档未被覆盖。可先导出本局。', true);
    else persistAutosave();
  }

  function exportSave() {
    if (!session || importing) return;
    try {
      const serialized = serializedSession();
      const url = URL.createObjectURL(new Blob([serialized], { type: 'application/json;charset=utf-8' }));
      const link = element('a');
      link.href = url;
      link.download = 'zork-i-save.json';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      saySave('已导出存档。');
    } catch {
      saySave('此时无法导出存档。', true);
    }
  }

  async function importSave(file) {
    if (!file || importing) return;
    importing = true;
    updateAvailability();
    try {
      const serialized = await file.text();
      importing = false;
      const restored = prepareImport(serialized);
      previousSave = null;
      activateSession(restored, true);
      persistAutosave();
      saySave('已导入存档。');
      $('choose-save').focus({ preventScroll: true });
    } catch {
      saySave('无法导入此文件，当前进度未更改。', true);
    } finally {
      importing = false;
      updateAvailability();
    }
  }

  function travel(id) {
    if (!canPlay() || typeof session?.walkTo !== 'function' || !list(latest.atlas?.destinations).some(destination => destination.id === id)) return;
    const status = $('travel-status');
    walking = true;
    status.textContent = '';
    try {
      const {steps, reason} = session.walkTo(id);
      status.textContent = reason ? `${steps ? `已走 ${steps} 步。` : ''}${reason}` : `已按路线行走 ${steps} 步。`;
    } catch {
      status.textContent = '路线行走已停止。请查看最新的游戏回复。';
    } finally {
      walking = false;
      render();
      persistAutosave();
      if (inPrompt()) {
        $('answers').querySelector('button:not(:disabled)')?.focus();
      } else {
        atlas.focusAfterWalk();
      }
    }
  }

  function rewindHistory(useUndo = false) {
    const status = $('history-status');
    const selected = $('history-boundary').value;
    if (useUndo ? $('undo-turn').disabled : $('rewind-history').disabled) return;
    const history = list(latest.history);
    const boundary = useUndo ? history.at(-2)?.index : history.find(({index}) => String(index) === selected)?.index;
    if (boundary === undefined || boundary === history.at(-1)?.index) return;
    try {
      const backup = serializedSession();
      const staged = {};
      stagedTurn = staged;
      const changed = useUndo ? session.undo() : session.rewind(boundary);
      if (!changed || !staged.value) throw new Error('No rewind turn received');
      previousSave = backup;
      resetBranchView(boundary);
      $('history').open = true;
      const showText = Number(transcript.lastElementChild?.dataset.historyIndex) !== boundary;
      applyTurn(staged.value, showText);
      if (!showText) showResponse(transcript.lastElementChild);
      persistAutosave();
      const current = list(latest.history).at(-1);
      status.textContent = current?.index ? `已回到第 ${current.index} 条指令之后。` : '已回到开局。';
      if (inPrompt()) $('answers').querySelector('button:not(:disabled)')?.focus();
      else $('restore-previous').focus({ preventScroll: true });
    } catch {
      status.textContent = '无法回到此位置。';
    } finally {
      stagedTurn = null;
    }
  }

  function restorePrevious() {
    if ($('restore-previous').disabled) return;
    const status = $('history-status');
    try {
      const restored = prepareImport(previousSave);
      previousSave = null;
      activateSession(restored, true);
      persistAutosave();
      status.textContent = '已返回回溯前的进度。';
      if (inPrompt()) $('answers').querySelector('button:not(:disabled)')?.focus();
      else $('history-boundary').focus({ preventScroll: true });
    } catch {
      status.textContent = '无法读取回溯前的进度，当前进度未更改。';
    }
  }

  function chooseSave() {
    if (session && !importing) $('import-save').click();
  }

  function send(command) {
    if (!canSend() || !command.trim()) return false;
    const standalone = command.trim().toLowerCase();
    if (!inPrompt() || list(latest.answers).some(answer => answer.word === standalone)) {
      if (standalone === 'save') {
        exportSave();
        return true;
      }
      if (standalone === 'restore') {
        chooseSave();
        return true;
      }
    }
    commandEcho = command;
    try {
      const sent = session.send(command);
      if (sent !== false) persistAutosave();
      return sent !== false;
    } catch {
      saySave('指令未能执行。', true);
      return false;
    } finally {
      commandEcho = '';
    }
  }

  function auxiliary(run, showText) {
    try {
      refreshing = !showText;
      if (run() !== false) persistAutosave();
    } catch {
      saySave('未能更新休闲模式。', true);
    } finally {
      refreshing = false;
      updateAvailability();
    }
  }

  $('composer-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (canPlay()) send(composedCommand());
  });
  verb.addEventListener('change', () => {
    preposition.value = list(latest?.verbs).find(({word}) => word === verb.value)?.prep || '';
    updateComposer();
  });
  for (const control of [object, preposition, secondObject]) control.addEventListener('change', updateComposer);
  $('compose-item').addEventListener('click', () => {
    if (!canPlay() || selectedId === null) return;
    composer.open = true;
    object.value = selectedId;
    updateComposer();
    verb.focus();
  });
  function updateTokenPreview() {
    $('token-preview').value = commandInput.value ? `> ${commandInput.value}` : '';
    $('send-tokens').disabled = !canSend() || !commandInput.value.trim();
  }

  function submitEnglish() {
    if (send(commandInput.value)) commandInput.value = '';
    updateTokenPreview();
  }

  commandInput.addEventListener('input', updateTokenPreview);
  $('command-form').addEventListener('submit', (event) => {
    event.preventDefault();
    submitEnglish();
  });
  $('send-tokens').addEventListener('click', () => {
    submitEnglish();
    if ($('send-tokens').disabled && canSend() && !inPrompt() && document.activeElement === $('send-tokens')) {
      $('token-keys').querySelector('button')?.focus({ preventScroll: true });
    }
  });
  $('token-keys').append(...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', (character) => {
    const key = element('button', 'choice', character);
    key.type = 'button';
    key.lang = 'en';
    key.dataset.token = character;
    return key;
  }));
  $('token-entry').addEventListener('click', (event) => {
    const key = event.target.closest('button[data-token]');
    if (!key || !canSend()) return;
    const token = key.dataset.token;
    if (token === 'clear') commandInput.value = '';
    else if (token === 'backspace') commandInput.value = commandInput.value.slice(0, -1);
    else commandInput.value += token;
    updateTokenPreview();
  });

  $('history').addEventListener('toggle', () => { if (latest) renderHistory(); });
  $('history-boundary').addEventListener('change', renderHistory);
  for (const [id, amount] of [['history-older', 1], ['history-newer', -1]]) {
    $(id).addEventListener('click', () => {
      historyPage += amount;
      renderHistory();
      $('history-boundary').focus({ preventScroll: true });
    });
  }
  $('rewind-history').addEventListener('click', () => rewindHistory());
  $('restore-previous').addEventListener('click', restorePrevious);
  $('notebook').addEventListener('toggle', () => { if (latest) renderNotebook(); });
  $('notebook-search').addEventListener('input', renderNotebook);
  $('replace-autosave').addEventListener('click', () => {
    persistAutosave({replace: true});
    if (!preserveAutosave) $('export-save').focus({ preventScroll: true });
  });
  $('export-save').addEventListener('click', exportSave);
  $('choose-save').addEventListener('click', chooseSave);
  $('import-save').addEventListener('change', (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    importSave(file);
  });
  $('reveal-hint').addEventListener('click', () => {
    if (hintCount < list(latest?.hints).length) {
      hintCount++;
      renderHints();
      if ($('reveal-hint').disabled) {
        const last = $('hint-list').lastElementChild;
        last?.setAttribute('tabindex', '-1');
        last?.focus({ preventScroll: true });
      }
    }
  });
  $('relaxed-mode').addEventListener('change', (event) => {
    if (session && !importing) auxiliary(() => session.setRelaxed(event.target.checked), false);
  });
  $('undo-turn').addEventListener('click', () => rewindHistory(true));

  try {
    startSession();
  } catch {
    const error = $('startup-error');
    error.textContent = '游戏未能启动。请确认网页和游戏文件都在原来的文件夹内，再打开本页。';
    error.hidden = false;
  }
})();
