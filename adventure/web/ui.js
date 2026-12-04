(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const engine = globalThis.CaveGame;
  if (!engine) {
    byId('load-error').hidden = false;
    return;
  }

  let game = engine.create();
  let previousSave = null;
  let store = null;
  let autoState = 'ready';
  let restoredOnLoad = false;
  try {
    store = globalThis.CaveSessionStore.open();
    const saved = store.load();
    if (saved) {
      game = saved.game;
      previousSave = saved.previous;
      restoredOnLoad = true;
      autoState = 'saved';
    }
  } catch {
    autoState = store ? 'protected' : 'unavailable';
  }
  let view;
  let selected = null;
  let responseSource = null;
  let importRequest = 0;
  let historyEntries = null;
  let historyTarget = 0;
  const historyPageSize = 20;
  let notebookEntries = null;
  let walkOptions = null;
  let currentHint = null;
  let handbookId = null;
  let handbookOrigin = null;
  const atlas = globalThis.CaveAtlas.create({walkSteps, onWalk: walkTo});
  const directionLabels = {
    north: '向北', n: '向北', east: '向东', e: '向东', south: '向南', s: '向南', west: '向西', w: '向西',
    up: '向上', u: '向上', down: '向下', d: '向下', northeast: '向东北', ne: '向东北', northwest: '向西北', nw: '向西北',
    southeast: '向东南', se: '向东南', southwest: '向西南', sw: '向西南'
  };
  const storyLabels = {
    road: ['道路', '路'], building: ['小屋'], forest: ['树林'], stream: ['小溪'], gully: ['沟谷'], valley: ['深谷', '山谷'],
    hill: ['小山', '山顶'], depression: ['洼地'], slit: ['石缝', '岩缝'], bed: ['溪床', '河床'],
    canyon: ['岩峡'], cobbles: ['卵石'], passage: ['通道'], crawl: ['爬过去'], pit: ['小坑'],
    north: ['往北', '北去'], south: ['往南'], east: ['往东', '东端'], west: ['往西', '西端'], upstream: ['上游'], downstream: ['下游'],
    grate: ['铁栅门', '钢栅门', '钢栅', '栅门'], steps: ['石阶'], water: ['溪水', '泉水', '大泉', '急流', '水'],
    keys: ['钥匙'], lamp: ['黄铜灯', '提灯', '灯'], cage: ['柳条笼', '笼子', '笼'], bottle: ['瓶子', '空瓶', '瓶'],
    oil: ['油'], bird: ['小鸟'], chasm: ['深壑', '深渊'], plant: ['小苗', '豆茎', '豆苗', '植物']
  };
  const artNames = new Set(['road', 'hill', 'house', 'valley', 'forest', 'woods', 'slit', 'depression', 'chamber', 'cobbles', 'debris', 'cave']);
  const spells = new Set(['xyzzy', 'plugh', 'plover', 'plove', 'fee', 'fie', 'foe', 'foo', 'fum']);
  const chineseWords = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN', {granularity: 'word'}) : null;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  const lower = word => word.trim().toLowerCase();
  const stem = word => /^[a-z]+$/.test(word) ? word.slice(0, 5) : word;
  const key = word => lower(word).replace(/[^a-z0-9]+/g, '-');
  const quote = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function term(word) {
    const label = element('span', 'term');
    const english = element('span', null, word);
    english.lang = 'en';
    label.append('（', english, '）');
    return label;
  }

  function button(label, word, id, onClick, className = 'word') {
    const control = element('button', className);
    control.type = 'button';
    control.id = id;
    control.append(element('span', 'word-label', label));
    if (word && lower(label) !== lower(word)) control.append(term(word));
    control.addEventListener('click', onClick);
    return control;
  }

  function markAttempt(control, note) {
    if (!note) return control;
    const name = element('span', 'exploration-label');
    const mark = element('span', 'attempt-mark', note);
    name.id = `${control.id}-label`;
    mark.id = `${control.id}-attempt`;
    name.append(...control.childNodes);
    control.append(name, mark);
    control.dataset.attempted = 'true';
    control.setAttribute('aria-labelledby', name.id);
    control.setAttribute('aria-describedby', mark.id);
    return control;
  }

  function commandButton(option, id, source, displayWord = option.word) {
    const control = button(option.label, displayWord, id, () => dispatch(option.command, source, id));
    if (source === 'travel' && id.startsWith('way-')) control.classList.add('exit-word');
    return markAttempt(control, option.note);
  }

  function entityButton(item, label, word, id, source, owner = item.id) {
    const control = button(label, word, id, () => {
      selected = selected?.control === id ? null : {id: item.id, control: id, source, owner};
      render(responseSource, view);
      byId(id)?.focus({preventScroll: true});
    });
    control.dataset.itemId = item.id;
    control.dataset.word = item.word;
    control.setAttribute('aria-pressed', String(selected?.control === id));
    return control;
  }

  function actionRow(choices, item) {
    if (!selected || !item || (!choices.length && currentHint?.itemId !== item.id)) return null;
    const actions = element('div', 'action-row');
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', `${itemName(item)}的操作`);
    choices.forEach((choice, index) => {
      const suffix = choices.findIndex(other => other.word === choice.word) === index ? '' : `-${index}`;
      const id = `action-${key(choice.word || choice.label)}${suffix}`;
      const className = /^(on|off|light|extinguish)$/.test(lower(choice.word)) ? 'lamp-action' : null;
      const action = button(choice.label, choice.word, id, () => dispatch(choice.command, selected.source, id), className || 'action');
      action.dataset.command = choice.command;
      actions.append(action);
    });
    if (currentHint?.itemId === item.id) actions.append(hintControl('item'));
    return actions;
  }

  function itemName(item) {
    return item.name.replace(/^\*/, '').replace(/（[a-z][\w' -]*）/gi, '').trim() || item.word;
  }

  function matchWord(entries, word) {
    const token = lower(word);
    return entries.find(entry => lower(entry.word) === token) ??
      entries.find(entry => stem(lower(entry.word)) === stem(token));
  }

  function labelsFor(entry) {
    const word = lower(entry.word);
    return [entry.item ? itemName(entry.item) : entry.label, ...(storyLabels[word] ?? storyLabels[stem(word)] ?? [])]
      .filter(label => label && /\p{Script=Han}/u.test(label));
  }

  function precedingLabel(before, entry) {
    const suffix = labelsFor(entry).sort((a, b) => b.length - a.length).find(label => before.endsWith(label));
    if (suffix) return suffix;
    const last = /\p{Script=Han}+$/u.exec(before)?.[0];
    if (!last) return '';
    return chineseWords ? Array.from(chineseWords.segment(last)).at(-1).segment : [...last].at(-1);
  }

  function inlineText(text, source, entries, owner) {
    const output = [];
    const prefix = source === 'scene' ? 'story' : `ground-${owner}`;
    const names = new Map();
    for (const entry of entries) {
      const word = lower(entry.word);
      if (entry.spell) {
        names.set(word, entry);
        names.set(stem(word), entry);
        if (word === 'plove') names.set('plover', entry);
      } else {
        // Annotations are authoritative; only recognize clear, visible labels in prose.
        for (const label of labelsFor(entry)) {
          if (label.length > 1 && !names.has(label)) names.set(label, entry);
        }
      }
    }
    const alternatives = [...names.keys()].sort((a, b) => b.length - a.length).map(label =>
      /^[a-z]+$/i.test(label) ? `\\b${quote(label)}\\b` : quote(label));
    const pattern = alternatives.length ? new RegExp(alternatives.join('|'), 'gi') : null;
    let n = 0;
    let hasOwner = false;
    const seenSpell = new Set();
    const appendLink = (entry, label, word) => {
      n++;
      if (entry.item) {
        const primary = source === 'ground' && entry.item.id === owner && !hasOwner;
        const id = primary ? `ground-${owner}` : `${prefix}-noun-${n}`;
        hasOwner ||= primary;
        output.push(entityButton(entry.item, label, word, id, source, owner));
      } else {
        const spell = entry.spell && !seenSpell.has(entry.word);
        if (spell) seenSpell.add(entry.word);
        const id = spell ? `${prefix}-${key(entry.word)}` : `${prefix}-way-${n}`;
        // The inscription already spells out the command; don't print it twice.
        const control = commandButton({...entry, label, note: null}, id, source, word);
        control.dataset.word = entry.word;
        if (entry.spell) control.lang = 'en';
        output.push(control);
      }
    };
    const appendPlain = chunk => {
      let cursor = 0;
      if (pattern) {
        for (const match of chunk.matchAll(pattern)) {
          const entry = names.get(lower(match[0]));
          if (!entry) continue;
          output.push(chunk.slice(cursor, match.index));
          appendLink(entry, match[0], null);
          cursor = match.index + match[0].length;
        }
      }
      output.push(chunk.slice(cursor));
    };
    let cursor = 0;
    for (const match of text.matchAll(/（([a-z][a-z0-9' -]*)）/gi)) {
      const before = text.slice(cursor, match.index);
      const entry = matchWord(entries, match[1]);
      if (entry) {
        const label = precedingLabel(before, entry);
        appendPlain(before.slice(0, before.length - label.length));
        appendLink(entry, label || match[0], label ? match[1] : null);
      } else {
        appendPlain(before);
        output.push(match[0]);
      }
      cursor = match.index + match[0].length;
    }
    appendPlain(text.slice(cursor));
    return {output, hasOwner};
  }

  function destination(route, index) {
    const entry = element('li');
    const ready = Boolean(route.command) && !route.locked;
    entry.dataset.routeState = route.locked ? 'locked' : ready ? 'ready' : 'history';
    const card = element(ready ? 'button' : 'div', 'destination-card');
    const heading = element('span', 'destination-heading');
    const name = element('span', 'destination-name', route.title);
    heading.append(name);
    if (!ready) heading.append(element('span', route.locked ? 'route-mark is-locked' : 'route-mark', route.locked ? '暂时不通' : '曾到过'));
    const words = element('span', 'route-words');
    words.append(route.command || route.locked ? '同一路：' : '当时用词：');
    route.words.forEach((word, n) => {
      if (n) words.append('、');
      const alias = element('span', 'route-command');
      const label = route.labels?.[n];
      if (label && lower(label) !== lower(word)) alias.append(label, term(word));
      else {
        alias.lang = 'en';
        alias.textContent = word;
      }
      words.append(alias);
    });
    card.append(heading);
    if (route.words.length) card.append(words);
    if (ready) {
      card.type = 'button';
      card.id = `destination-${route.to ?? index}`;
      name.id = `${card.id}-label`;
      words.id = `${card.id}-words`;
      card.setAttribute('aria-labelledby', name.id);
      if (route.words.length) card.setAttribute('aria-describedby', words.id);
      card.addEventListener('click', () => dispatch(route.command, 'travel', card.id));
    }
    entry.append(card);
    return entry;
  }

  function renderTravel(moves, tools, routes, playing) {
    byId('travel').hidden = !playing || !(moves.length || tools.length || routes.length);
    byId('known-travel').hidden = !routes.length;
    byId('known-destinations').replaceChildren(...routes.map(destination));
    byId('explore-travel').hidden = !moves.length;
    byId('exploration-moves').replaceChildren(...moves.map(option => commandButton(option, `way-${key(option.word)}`, 'travel')));
    byId('travel-tools').replaceChildren(...tools.map(option => commandButton(option, `command-${key(option.word)}`, 'travel')));
  }

  function renderStory(entries, choices, things) {
    const story = byId('description');
    const description = view.dark || view.ended ? '' : (view.description?.[0] ?? '');
    story.hidden = !description;
    if (description && entries.length) story.replaceChildren(...inlineText(description, 'scene', entries).output);
    else story.textContent = description;
    const actions = selected?.source === 'scene' && actionRow(choices.get(selected.id) ?? [], things.get(selected.id));
    byId('scene-actions').hidden = !actions;
    byId('scene-actions').replaceChildren(...(actions ? [actions] : []));
  }

  function itemRow(item, source, choices, entries, things) {
    const row = element('li');
    row.dataset.itemId = item.id;
    row.dataset.word = item.word;
    const text = source === 'ground' && !view.dark ? item.text[0] : '';
    const line = element('p', 'item-copy');
    const id = `${source}-${item.id}`;
    const available = choices.get(item.id)?.length || currentHint?.itemId === item.id;
    if (text) {
      // Some rooms have two different props with the same input word (e.g. rods).
      const local = [...entries.filter(entry => entry.item.id === item.id), ...entries.filter(entry => entry.item.id !== item.id)];
      const {output, hasOwner} = inlineText(text, source, local, item.id);
      if (available && !hasOwner) {
        line.append(entityButton(item, itemName(item), item.word, id, source));
        const detail = element('span', 'item-detail');
        detail.append(...output);
        line.append(detail);
      } else line.append(...output);
    } else if (available) {
      line.append(entityButton(item, itemName(item), item.word, id, source));
    } else {
      line.append(itemName(item));
      if (item.word) line.append(term(item.word));
    }
    row.append(line);
    if (selected?.source === source && selected.owner === item.id) {
      const actions = actionRow(choices.get(selected.id) ?? [], things.get(selected.id));
      if (actions) row.append(actions);
    }
    return row;
  }

  function renderItems(ground, choices, nouns, things) {
    const held = view.bag;
    byId('ground').hidden = !ground.length;
    byId('ground-items').replaceChildren(...ground.map(item => itemRow(item, 'ground', choices, nouns, things)));
    byId('bag-empty').hidden = !!held.length;
    byId('bag-items').hidden = !held.length;
    byId('bag-items').replaceChildren(...held.map(item => itemRow(item, 'bag', choices, [], things)));
    byId('bag-count').textContent = held.length;
  }

  const sceneTitle = () => byId(view.dark ? 'dark-title' : 'room-title');

  function renderScene() {
    const scene = byId('scene');
    scene.toggleAttribute('data-dark', view.dark);
    if (view.dark) scene.removeAttribute('data-room');
    else {
      const art = view.art === 'streambed' ? 'slit' : view.art;
      scene.dataset.room = artNames.has(art) ? art : 'cave';
    }
    const title = sceneTitle();
    scene.setAttribute('aria-labelledby', title.id);
    byId('skip-scene').setAttribute('href', `#${title.id}`);
    byId('scene-art').toggleAttribute('hidden', view.dark);
    byId('lit-caption').hidden = view.dark;
    byId('dark-warning').hidden = !view.dark;
    byId('room-number').textContent = view.dark ? '' : String(view.loc).padStart(2, '0');
    byId('room-title').textContent = view.dark ? '' : view.title;
    scene.classList.toggle('has-long-title', !view.dark && [...view.title].length > 13);
    byId('room-english').textContent = view.dark ? '' : view.subtitle;
    byId('page-title').textContent = view.dark ? '黑暗中' : '眼前所见';
    byId('turn-count').textContent = view.turns;
  }

  function lines(parent, texts) {
    parent.replaceChildren(...texts.filter(Boolean).map(text => element('p', null, text)));
  }

  function renderResponse(source, ground) {
    const pairs = view.feedback;
    const message = pairs.map(pair => pair[0]).filter(Boolean);
    const english = pairs.map(pair => pair[1]).filter(Boolean);
    const response = byId('response');
    const near = byId(`${source}-response`);
    if (near && !view.prompt && !view.ended && !byId(source).hidden) near.append(response);
    else byId('page-title').closest('.page-heading').after(response);
    response.hidden = !message.length;
    lines(byId('feedback'), message);
    byId('prompt').hidden = !view.prompt || view.ended;
    byId('ending').hidden = !view.ended;
    const scored = view.ended && view.score != null;
    byId('final-score').hidden = !scored;
    byId('score-value').textContent = scored ? view.score : '';
    if (scored) byId('ending-title').setAttribute('aria-describedby', 'final-score');
    else byId('ending-title').removeAttribute('aria-describedby');
    const originalRoom = view.dark || view.ended ? '' : (view.description?.[1] ?? '');
    const originalItems = view.dark || view.ended ? [] : ground.map(item => item.text[1]).filter(Boolean);
    byId('original-room').textContent = originalRoom;
    byId('original-room').hidden = !originalRoom;
    byId('original-items').replaceChildren(...originalItems.map(text => element('li', null, text)));
    byId('original-items').hidden = !originalItems.length;
    lines(byId('original-feedback-lines'), english);
    byId('original-feedback').hidden = !english.length;
    byId('original').hidden = !(originalRoom || originalItems.length || english.length);
  }

  function hintControl(source) {
    const origin = `hint-${source}-toggle`;
    const articleId = currentHint.id;
    const control = button('洞穴提示', null, origin, () => openHandbook(articleId, origin), 'paper-button hint-toggle');
    control.setAttribute('aria-controls', 'handbook-article');
    return control;
  }

  function renderOpening() {
    const goal = view.turns === 0 && view.loc === 1 && !view.ended ? game.article('goal') : null;
    byId('opening-guide').hidden = !goal;
    byId('opening-goal').textContent = goal?.intro ?? '';
    byId('scene').toggleAttribute('data-opening', Boolean(goal));
  }

  function renderHandbookList() {
    const query = byId('handbook-search').value.trim();
    const matches = game.articles(query);
    const results = byId('handbook-results');
    const activeId = results.contains(document.activeElement) ? document.activeElement.id : null;
    results.replaceChildren(...matches.map(({id, title}) => {
      const row = element('li');
      const control = button(title, null, `handbook-result-${id}`, () => openHandbook(id), 'handbook-result');
      control.setAttribute('aria-controls', 'handbook-article');
      row.append(control);
      return row;
    }));
    const status = byId('handbook-status');
    const message = matches.length ? `${query ? '找到' : '可阅读'} ${matches.length} 个主题` : '没有找到匹配的主题。试试其他词。';
    if (status.textContent !== message) status.textContent = message;
    if (activeId) (byId(activeId) ?? byId('handbook-search')).focus({preventScroll: true});
  }

  function renderHandbook() {
    const article = handbookId && game.article(handbookId);
    const panel = byId('handbook-article');
    byId('handbook-return').hidden = !handbookOrigin;
    panel.hidden = !article;
    byId('handbook-list').hidden = Boolean(article);
    const title = byId('handbook-title');
    const intro = byId('handbook-intro');
    const tiers = byId('handbook-tiers');
    if (!article) {
      handbookId = null;
      delete panel.dataset.articleId;
      title.textContent = '';
      intro.textContent = '';
      tiers.replaceChildren();
      renderHandbookList();
      return;
    }

    panel.dataset.articleId = article.id;
    title.textContent = article.title;
    intro.textContent = article.intro;
    if (!article.total) {
      tiers.replaceChildren(element('p', 'field-note handbook-free', '免费说明 · 不扣分 · 不标记辅助'));
      return;
    }
    const count = article.lines.length;
    tiers.replaceChildren(element('p', 'field-note handbook-progress', `已揭开 ${count} / ${article.total} 层`));
    if (count) {
      const revealed = element('ol', 'handbook-lines');
      article.lines.forEach((line, index) => {
        const entry = element('li', null, line);
        entry.id = `handbook-level-${index + 1}`;
        entry.tabIndex = -1;
        revealed.append(entry);
      });
      tiers.append(revealed);
    }
    if (count === article.total) return;

    const notice = element('p', 'field-note handbook-reveal-note', '不同于原版提示。揭开不占回合，也不扣分。首次揭开会标记「使用过辅助」。');
    notice.id = 'handbook-reveal-note';
    const label = count === 0 ? '查看第一条提示' : count + 1 === article.total ? '查看最终答案' : '查看下一条提示';
    const next = button(label, null, 'handbook-next', () => {
      if (!game.revealArticle(article.id)) return;
      recordMutation();
      render(responseSource);
      renderHandbook();
      (byId(`handbook-level-${count + 1}`) ?? title).focus();
    }, 'paper-button');
    next.setAttribute('aria-describedby', notice.id);
    tiers.append(notice, next);
  }

  function openHandbook(id, origin) {
    if (!game.article(id)) return;
    if (origin) handbookOrigin = origin;
    handbookId = id;
    byId('handbook').open = true;
    renderHandbook();
    byId('handbook-title').focus();
  }

  function browseHandbook(focus = 'handbook-search') {
    handbookId = null;
    renderHandbook();
    byId(focus).focus();
  }

  function resetHandbook() {
    handbookId = handbookOrigin = null;
    byId('handbook').open = false;
    byId('handbook-search').value = '';
    renderHandbook();
  }

  function renderAssist() {
    const scored = view.ended && view.score != null;
    byId('relaxed-toggle').setAttribute('aria-pressed', String(view.relaxed));
    byId('relaxed-state').textContent = view.relaxed ? '开' : '关';
    byId('undo-step').disabled = !view.canUndo;
    byId('assist-used').hidden = !view.assisted || scored;
    byId('score-assist').hidden = !view.assisted || !scored;
    byId('history-restore').hidden = !previousSave;
    byId('scene-hint').hidden = !currentHint;
    byId('scene-hint').replaceChildren(...(currentHint ? [hintControl('scene')] : []));
  }

  function render(source, current = game.view()) {
    view = current;
    responseSource = source;
    const playing = !view.prompt && !view.ended;
    currentHint = playing ? game.hint() : null;
    const visibleGround = view.dark ? view.ground.filter(item => stem(lower(item.word)) === 'lamp') : view.ground;
    const ground = view.ended ? [] : visibleGround;
    const things = new Map([...ground, ...view.bag].map(item => [item.id, item]));
    const choices = new Map();
    if (playing) {
      for (const item of things.values()) choices.set(item.id, game.choices(item.id));
    }
    const canSelect = id => choices.get(id)?.length || currentHint?.itemId === id;
    if (selected && (!canSelect(selected.id) ||
      (selected.source === 'scene' && view.dark) ||
      (selected.source === 'bag' && !view.bag.some(item => item.id === selected.owner)) ||
      (selected.source === 'ground' && !ground.some(item => item.id === selected.owner)))) selected = null;
    const nouns = playing ? [...things.values()].filter(item => canSelect(item.id)).map(item => ({word: item.word, item})) : [];
    const moves = !playing ? [] : view.dark ? view.moves.flatMap(option => {
      const label = directionLabels[lower(option.word)];
      return label ? [{...option, label}] : [];
    }) : view.moves;
    const tools = playing ? view.tools : [];
    const routes = playing && !view.dark ? view.known : [];
    const routeAliases = routes.filter(route => route.command && !route.locked).flatMap(route =>
      route.words.map((word, i) => ({word, label: route.labels?.[i], command: route.command})));
    const magic = tools.filter(tool => spells.has(lower(tool.word))).map(tool => ({...tool, spell: true}));
    renderScene();
    renderOpening();
    renderStory([...nouns, ...moves, ...routeAliases, ...magic], choices, things);
    renderTravel(moves, tools, routes, playing);
    renderItems(ground, choices, nouns, things);
    byId('how-to').hidden = !playing;
    renderResponse(source, ground);
    renderAssist();
    atlas.update(game.map());
    if (!historyEntries && byId('history-tools').open) renderHistory();
    if (!notebookEntries && byId('item-notebook').open) renderNotebook();
    if (!handbookId && byId('handbook').open) renderHandbookList();
  }

  function focusView() {
    (view.ended ? byId('ending-title') : view.prompt ? byId('prompt-title') : sceneTitle()).focus();
  }

  function announce(extra) {
    const text = [...view.feedback.map(pair => pair[0]), extra].filter(Boolean).join(' ');
    byId('announcement').textContent = text;
  }

  function dispatch(command, source, control) {
    const before = view;
    if (game.command(command)) recordMutation();
    const current = game.view();
    const moved = current.loc !== before.loc || current.dark !== before.dark;
    if (moved) selected = null;
    render(moved || before.prompt ? null : source, current);
    if (moved || view.prompt || before.prompt || view.ended) {
      focusView();
    } else {
      const candidate = byId(control) ?? byId(selected?.control) ??
        (source === 'bag' ? byId('bag').querySelector('summary') : null) ?? byId('page-title');
      candidate.focus({preventScroll: candidate !== byId('page-title')});
      if (source === 'travel' || source === 'ground' || source === 'bag') {
        if (!byId('response').hidden) byId('response').scrollIntoView({block: 'nearest'});
      }
    }
    announce(moved && view.dark ? '现在一片漆黑。' : '');
  }

  function historyLabel(entry) {
    const command = entry.command ?? '';
    if (entry.index === 0) return '探险开始';
    if (command === '@relaxed') return '开启悠闲探索';
    if (command === '@classic') return '关闭悠闲探索';
    if (command.startsWith('@clue:')) return '查看洞穴提示';
    if (command.startsWith('@')) return '探险辅助';
    return command;
  }

  function previewHistory() {
    const entry = historyEntries[historyTarget];
    if (!entry) return;
    const command = element('strong', null, historyLabel(entry));
    if (entry.command && !entry.command.startsWith('@') && entry.index !== 0) command.lang = 'en';
    const latest = historyTarget === historyEntries.length - 1;
    byId('history-preview').replaceChildren(command, ` · ${entry.room} · 第 ${entry.turns} 回合${latest ? '（当前记录）' : ''}`);
    byId('history-jump').setCustomValidity('');
    byId('history-jump').value = entry.index;
    byId('history-rewind').disabled = latest;
  }

  function renderHistory(target = null) {
    if (!historyEntries) {
      historyEntries = game.timeline();
      historyTarget = Math.max(0, historyEntries.length - 2);
    }
    if (target != null) historyTarget = target;
    const start = Math.floor(historyTarget / historyPageSize) * historyPageSize;
    const end = Math.min(start + historyPageSize, historyEntries.length);
    const options = historyEntries.slice(start, end).reverse().map(entry => {
      const option = element('option', null, `#${entry.index} · ${historyLabel(entry)} · ${entry.room}`);
      option.value = entry.index;
      return option;
    });
    const picker = byId('history-step');
    picker.replaceChildren(...options);
    picker.value = historyEntries[historyTarget].index;
    byId('history-older').disabled = start === 0;
    byId('history-newer').disabled = end === historyEntries.length;
    const paged = historyEntries.length > historyPageSize;
    byId('history-paging').hidden = !paged;
    byId('history-jump-form').hidden = !paged;
    byId('history-jump').max = historyEntries.at(-1).index;
    byId('history-range').textContent = `#${historyEntries[start].index}–${historyEntries[end - 1].index}`;
    previewHistory();
  }

  function changeHistoryPage(delta, control) {
    const page = Math.floor(historyTarget / historyPageSize) + delta;
    renderHistory(Math.min((page + 1) * historyPageSize, historyEntries.length) - 1);
    if (control.disabled) byId('history-step').focus();
  }

  function renderNotebook() {
    notebookEntries ??= game.notebook();
    const query = lower(byId('notebook-search').value.normalize('NFKC'));
    const matches = notebookEntries.filter(item => lower(`${item.name} ${item.word ?? ''}`.normalize('NFKC')).includes(query));
    const rows = matches.map(item => {
      const row = element('li', 'notebook-item');
      row.dataset.itemId = item.id;
      const name = element('p', 'notebook-name', itemName(item));
      if (item.word) name.append(term(item.word));
      const location = item.held ? '在行囊里' : item.here && item.room ? `在眼前 · ${item.room}` :
        item.room ? `上次所见：${item.room}${item.absent ? '（后来未再见到）' : ''}` : '位置不明';
      row.append(name, element('p', 'field-note', location));
      if (item.roomId != null && atlas.hasRoom(item.roomId)) {
        const locate = button('地图定位', null, `notebook-locate-${item.id}`, () => atlas.inspectRoom(item.roomId), 'paper-button');
        locate.setAttribute('aria-label', `地图定位：${itemName(item)}${item.room ? `，${item.room}` : ''}`);
        row.append(locate);
      }
      return row;
    });
    byId('notebook-items').replaceChildren(...rows);
    byId('notebook-status').textContent = matches.length ? `${matches.length} 件物品` : query ? '没有找到匹配的物品。' : '还没有物品记录。';
  }

  function walkSteps(id) {
    if (view.prompt || view.ended) return null;
    walkOptions ??= new Map(game.walkOptions().map(option => [option.id, option.steps]));
    return walkOptions.get(id);
  }

  function walkTo(id) {
    const before = view;
    const result = game.walkTo(id);
    const after = game.view();
    if (result.steps || after.turns !== before.turns || after.prompt !== before.prompt || after.ended !== before.ended) recordMutation();
    atlas.finishWalk();
    selected = null;
    render(null, after);
    byId('walk-status').textContent = `${result.steps ? `走了 ${result.steps} 步。` : ''}${result.reason}`;
    focusView();
  }

  function renderAutoState() {
    const messages = {
      ready: '行动后会自动保存到此浏览器。',
      saved: '当前进度已自动保存到此浏览器。',
      protected: '无法读取本机存档。为保留原文件，已暂停自动保存。你仍可下载或导入存档。',
      unavailable: '此浏览器不能自动保存。请下载存档以保留进度。',
      failed: '未能自动保存当前进度。可重试，或下载存档以保留进度。'
    };
    const warning = !['ready', 'saved'].includes(autoState);
    byId('autosave-warning').hidden = !warning;
    byId('autosave-message').textContent = warning ? messages[autoState] : '';
    byId('autosave-replace').hidden = autoState !== 'protected';
    byId('autosave-retry').hidden = autoState !== 'failed';
    byId('autosave-status').textContent = warning ? '自动保存未启用。' : messages[autoState];
  }

  function persist(replace = false) {
    if (!store || (autoState === 'protected' && !replace)) return false;
    let ok;
    try {
      ok = replace ? store.replace(game, previousSave) : store.save(game, previousSave);
    } catch {
      ok = false;
    }
    const nextState = ok ? 'saved' : replace ? 'protected' : 'failed';
    if (nextState !== autoState) {
      autoState = nextState;
      renderAutoState();
    }
    return Boolean(ok);
  }

  function recordMutation() {
    historyEntries = notebookEntries = walkOptions = null;
    byId('walk-status').textContent = '';
    byId('assist-status').textContent = '';
    persist();
  }

  function switchBranch(next, message) {
    try {
      previousSave = game.exportSave();
    } catch {
      byId('assist-status').textContent = '无法保留当前进度，未切换行动记录。';
      return;
    }
    ++importRequest;
    replaceGame(next, undefined, message);
  }

  function saveStatus(text) {
    byId('save-status').textContent = text;
  }

  function downloadSave() {
    try {
      const file = new Blob([game.exportSave()], {type: 'application/json'});
      const url = URL.createObjectURL(file);
      try {
        const link = element('a');
        link.href = url;
        link.download = 'colossal-cave-save.json';
        link.hidden = true;
        document.body.append(link);
        try { link.click(); } finally { link.remove(); }
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      saveStatus('已发起下载。');
    } catch {
      saveStatus('未能下载存档，请重试。');
    }
  }

  function replaceGame(next, current, extra) {
    game = next;
    selected = null;
    resetHandbook();
    atlas.reset();
    recordMutation();
    render(null, current);
    focusView();
    byId('assist-status').textContent = '';
    announce(extra);
  }

  async function importSave(file) {
    const request = ++importRequest;
    saveStatus('正在读取存档……');
    let next;
    let current;
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error('Save file too large');
      const text = await file.text();
      if (request !== importRequest) return;
      next = engine.importSave(text);
      current = next.view();
    } catch {
      if (request === importRequest) saveStatus('无法导入此存档。当前进度未改变。');
      return;
    }
    previousSave = null;
    replaceGame(next, current, '已导入存档。');
    saveStatus('已导入存档。');
  }

  byId('answer-yes').addEventListener('click', () => dispatch('yes', 'prompt', 'answer-yes'));
  byId('answer-no').addEventListener('click', () => dispatch('no', 'prompt', 'answer-no'));
  byId('relaxed-toggle').addEventListener('click', () => {
    const wasDark = view.dark;
    if (game.setRelaxed(!view.relaxed)) recordMutation();
    render(responseSource);
    const status = view.relaxed ? '已开启悠闲探索。' : '已关闭悠闲探索，灯恢复原规则。';
    byId('assist-status').textContent = status + (!wasDark && view.dark ? '现在一片漆黑。' : '');
  });
  byId('undo-step').addEventListener('click', () => {
    const previous = game.undo();
    if (previous) switchBranch(previous, '已撤销上一步。');
  });
  byId('history-tools').addEventListener('toggle', event => {
    if (event.currentTarget.open && !historyEntries) renderHistory();
  });
  byId('history-step').addEventListener('change', event => {
    historyTarget = historyEntries.findIndex(entry => entry.index === Number(event.currentTarget.value));
    previewHistory();
  });
  byId('history-older').addEventListener('click', event => changeHistoryPage(-1, event.currentTarget));
  byId('history-newer').addEventListener('click', event => changeHistoryPage(1, event.currentTarget));
  byId('history-jump-form').addEventListener('submit', event => {
    event.preventDefault();
    const input = byId('history-jump');
    const offset = historyEntries.findIndex(entry => entry.index === input.valueAsNumber);
    if (offset === -1) {
      input.setCustomValidity('没有这个编号的行动记录。');
      input.reportValidity();
      return;
    }
    renderHistory(offset);
    byId('history-step').focus();
  });
  byId('history-jump').addEventListener('input', event => event.currentTarget.setCustomValidity(''));
  byId('history-rewind').addEventListener('click', () => {
    const next = game.rewind(historyEntries[historyTarget].index);
    if (next) switchBranch(next, '已回到选中的行动记录。');
    else byId('assist-status').textContent = '无法回到这条行动记录。当前进度未改变。';
  });
  byId('history-restore').addEventListener('click', () => {
    if (!previousSave) return;
    let next;
    try { next = engine.importSave(previousSave); }
    catch {
      byId('assist-status').textContent = '无法恢复保留的进度。当前进度未改变。';
      return;
    }
    switchBranch(next, '已恢复保留的进度。');
  });
  byId('item-notebook').addEventListener('toggle', event => {
    if (event.currentTarget.open && !notebookEntries) renderNotebook();
  });
  byId('notebook-search').addEventListener('input', renderNotebook);
  byId('opening-handbook').addEventListener('click', () => openHandbook('goal', 'opening-handbook'));
  byId('handbook-jump').addEventListener('click', () => {
    handbookOrigin = 'handbook-jump';
    byId('handbook').open = true;
    browseHandbook('handbook-summary');
  });
  byId('handbook').addEventListener('toggle', event => {
    if (event.currentTarget.open && !handbookId) renderHandbook();
  });
  function searchHandbook(event) {
    if (event.isComposing) return;
    handbookId = null;
    renderHandbook();
  }
  byId('handbook-search').addEventListener('input', searchHandbook);
  byId('handbook-search').addEventListener('compositionend', searchHandbook);
  byId('handbook-browse').addEventListener('click', () => browseHandbook());
  byId('handbook-return').addEventListener('click', () => {
    const origin = byId(handbookOrigin);
    handbookOrigin = null;
    byId('handbook').open = false;
    byId('handbook-return').hidden = true;
    if (origin?.getClientRects().length) origin.focus();
    else focusView();
  });
  byId('autosave-replace').addEventListener('click', () => {
    if (persist(true)) focusView();
    else byId('autosave-message').textContent = '无法替换本机存档。自动保存仍已暂停，请下载当前进度。';
  });
  byId('autosave-retry').addEventListener('click', () => {
    if (persist()) focusView();
    else byId('autosave-message').textContent = '重试后仍未能自动保存。请下载存档以保留进度。';
  });
  byId('save-export').addEventListener('click', downloadSave);
  const fileInput = byId('save-file');
  byId('save-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (file) importSave(file);
  });
  const restart = byId('restart-dialog');
  byId('restart').addEventListener('click', () => {
    restart.returnValue = '';
    restart.showModal();
  });
  restart.addEventListener('close', () => {
    if (restart.returnValue !== 'restart') return;
    ++importRequest;
    previousSave = null;
    replaceGame(engine.create(), undefined, '已重新开始探险。');
    saveStatus('已重新开始探险。');
  });

  byId('adventure').hidden = false;
  renderAutoState();
  render();
  if (view.prompt) focusView();
  if (restoredOnLoad) announce('已继续本机保存的探险。');
})();
