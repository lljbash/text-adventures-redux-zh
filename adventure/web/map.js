(() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const W = 124, H = 58;
  const observations = [
    {key: 'untried', field: 'untried', label: '未试过的走法', path: 'M0 5V1L-4 -3 M0 1L4 -3 M1 -3H4V0 M-4 0V-3H-1'},
    {key: 'items', field: 'items', label: '可携物品', path: 'M-5 -1H5V5H-5Z M-2 -1V-4H2V-1 M-5 2H5'},
    {key: 'tried', field: 'triedBlocked', label: '试过但没走通', path: 'M4.5 0a4.5 4.5 0 1 1 -9 0a4.5 4.5 0 1 1 9 0Z M-3 3L3 -3'},
    {key: 'features', field: 'features', label: '景物与资源'}
  ];
  const edgeKey = ({from, to, chance}) => `${from}:${to}:${chance ? 1 : 0}`;
  const roomNumber = n => String(n).padStart(2, '0');
  const byId = id => document.getElementById(id);

  function svg(tag, attrs, text) {
    const element = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function labelLines(title) {
    const lines = [''];
    let used = 0;
    for (const char of title) {
      const width = /[\u0000-\u00ff]/.test(char) ? 0.65 : 1;
      if (used + width > 8) {
        if (lines.length === 2) {
          lines[1] = lines[1].trimEnd().slice(0, -1) + '…';
          break;
        }
        lines.push('');
        used = 0;
      }
      lines[lines.length - 1] += char;
      used += width;
    }
    return lines.map(line => line.trim());
  }

  function project(id) {
    const {x, y} = globalThis.CaveAtlasLayout.cell(id);
    return {x: x * 198, y: y * 124, cellX: x, cellY: y};
  }

  const spellKey = ({key, from, to, spell}) => key ?? `${from}:${to}:spell:${spell}`;

  function frame(positions, hasLoop) {
    const points = [...positions.values()];
    const pad = hasLoop ? 44 : 19;
    const bounds = axis => [Math.min(...points.map(point => point[axis])), Math.max(...points.map(point => point[axis]))];
    const [left, right] = bounds('x');
    const [top, bottom] = bounds('y');
    const width = Math.ceil(Math.max(204, right - left + W + 2 * pad));
    const height = Math.ceil(Math.max(156, bottom - top + H + 2 * pad));
    const dx = (width - left - right) / 2;
    const dy = (height - top - bottom) / 2;
    const placed = [...positions].map(([id, point]) => [id, {...point, x: point.x + dx, y: point.y + dy}]);
    return {width, height, dx, dy, points: new Map(placed)};
  }

  function rim(room, control, margin) {
    const dx = control.x - room.x, dy = control.y - room.y;
    const factor = Math.min((W / 2 + margin) / Math.abs(dx), (H / 2 + margin) / Math.abs(dy));
    return {x: room.x + dx * factor, y: room.y + dy * factor};
  }

  function graphPath(start, end, bend, loopSide) {
    let route, tail, tip, center;
    if (start === end) {
      const x = start.x, y = start.y - H / 2;
      const from = x + loopSide * 14;
      tip = {x: x + loopSide * 40, y: y - 4};
      tail = {x: x + loopSide * 66, y: y - 46};
      route = `M${from},${y - 4} C${from},${y - 48} ${tail.x},${tail.y} ${tip.x},${tip.y}`;
      center = {x: x + loopSide * 33, y: y - 34};
    } else {
      const dx = end.x - start.x, dy = end.y - start.y;
      const len = Math.hypot(dx, dy);
      tail = {x: (start.x + end.x) / 2 - bend * dy / len, y: (start.y + end.y) / 2 + bend * dx / len};
      const from = rim(start, tail, 4);
      tip = rim(end, tail, 4);
      route = `M${from.x},${from.y} Q${tail.x},${tail.y} ${tip.x},${tip.y}`;
      center = {x: (from.x + 2 * tail.x + tip.x) / 4, y: (from.y + 2 * tail.y + tip.y) / 4};
    }
    const dx = tip.x - tail.x, dy = tip.y - tail.y;
    const len = Math.hypot(dx, dy);
    const x = tip.x - dx * 7 / len, y = tip.y - dy * 7 / len;
    const ox = dy * 4 / len, oy = -dx * 4 / len;
    return {route, arrow: `M${x + ox},${y + oy} L${tip.x},${tip.y} ${x - ox},${y - oy}`, center};
  }

  function marker({key, path}, attrs = {}) {
    return svg('path', {class: 'map-observation-marker', 'data-marker': key, d: path, ...attrs});
  }

  function station(room, position, current) {
    const {id, title} = room;
    const node = svg('g', {
      class: 'map-node', 'data-room-id': id, 'data-cell-x': position.cellX, 'data-cell-y': position.cellY,
      transform: `translate(${position.x} ${position.y})`
    });
    if (current) node.setAttribute('data-current', '');
    node.append(svg('title', {}, `${title}${current ? '（当前位置）' : ''}`));
    node.append(svg('rect', {class: 'map-node-paper', x: -W / 2, y: -H / 2, width: W, height: H, rx: 4}));
    node.append(svg('rect', {class: 'map-node-outline', x: 4 - W / 2, y: 4 - H / 2, width: W - 8, height: H - 8, rx: 2}));
    node.append(svg('text', {class: 'map-node-number', x: -33, y: -12}, roomNumber(id)));
    if (current) node.append(svg('path', {class: 'map-node-pin', d: 'M-53 -16l4-4 4 4-4 4Z'}));
    const markers = observations.filter(({path, field}) => path && room[field]?.length);
    markers.forEach((item, i) => node.append(marker(item, {transform: `translate(${47 - (markers.length - i - 1) * 16} -15)`})));
    const lines = labelLines(title);
    lines.forEach((line, i) => node.append(svg('text', {class: 'map-node-label', x: 0, y: lines.length === 1 ? 11 : 4 + i * 16}, line)));
    return node;
  }

  function wordList(entries) {
    const words = document.createElement('ul');
    words.className = 'map-words';
    const shown = new Set();
    for (const {word, label, name, note} of entries) {
      const text = (label ?? name ?? '').trim();
      const tokenText = (word ?? '').trim();
      if (!text && !tokenText) continue;
      const key = JSON.stringify([text, tokenText, note]);
      if (shown.has(key)) continue;
      shown.add(key);
      const entry = document.createElement('li');
      const lowerText = text.toLowerCase(), lowerWord = tokenText.toLowerCase();
      const same = lowerText === lowerWord;
      const hasWord = lowerText.endsWith(`（${lowerWord}）`) || lowerText.endsWith(`(${lowerWord})`);
      if (text && !same) entry.append(text);
      if (tokenText && !hasWord) {
        const token = document.createElement('span');
        token.lang = 'en';
        token.textContent = tokenText;
        if (text && !same) entry.append(' ');
        entry.append(token);
      }
      if (note) {
        const attempt = document.createElement('span');
        attempt.className = 'map-word-note';
        attempt.textContent = note;
        entry.append(attempt);
      }
      words.append(entry);
    }
    return words;
  }

  function create({walkSteps, onWalk}) {
    const panel = byId('cave-map');
    const nearby = byId('map-nearby'), all = byId('map-all');
    const canvas = byId('map-scroll'), graph = byId('map-graph');
    const route = byId('map-route'), routeDetail = byId('map-detail');
    const room = byId('map-room'), roomDetail = byId('map-room-detail');
    const status = byId('map-inspection-status');
    const walkTools = byId('map-walk-tools'), walk = byId('map-walk');
    let walkTarget = null;
    const spellTools = byId('map-spell-tools'), spellList = byId('map-spells'), spellDetail = byId('map-spell-detail');
    const locate = byId('map-locate'), panHint = byId('map-pan-hint');
    const toggle = byId('map-toggle'), dockLocation = byId('map-dock-location');
    const mobile = matchMedia('(max-width: 63.999rem)');
    const compact = () => mobile.matches && panel.dataset.dock === 'collapsed';
    const effectiveMode = () => compact() ? 'nearby' : mode;
    for (const item of observations.filter(item => item.path)) {
      const icon = svg('svg', {viewBox: '-7 -7 14 14', focusable: 'false'});
      icon.append(marker(item));
      panel.querySelector(`[data-map-key="${item.key}"]`).append(icon);
    }
    let data, signature, chart, mode = 'nearby', inspection = null;
    let labels = new Map(), drawn = new Map(), stationsById = new Map(), spells = new Map();
    let highlightedEdge, highlightedRoom, highlightedSpell;

    function chartCenter() {
      const origin = graph.getBoundingClientRect(), visible = canvas.getBoundingClientRect();
      return {
        x: visible.left + canvas.clientLeft + canvas.clientWidth / 2 - origin.left,
        y: visible.top + canvas.clientTop + canvas.clientHeight / 2 - origin.top
      };
    }

    function refreshPanHint() {
      const overflow = !compact() && (canvas.scrollWidth > canvas.clientWidth + 1 || canvas.scrollHeight > canvas.clientHeight + 1);
      panHint.hidden = !overflow;
      canvas.tabIndex = overflow ? 0 : -1;
    }

    function centerOn(point) {
      if (compact() || !point || !canvas.clientWidth) return;
      const center = chartCenter();
      canvas.scrollLeft += point.x - center.x;
      canvas.scrollTop += point.y - center.y;
    }

    function edgeLabel(edge) {
      return `${labels.get(edge.from)} → ${labels.get(edge.to)}${edge.chance ? '（偶然）' : ''}`;
    }

    function showRoom({node, station}) {
      station.setAttribute('data-selected', '');
      const current = node.id === data.current;
      const heading = document.createElement('h4');
      heading.className = 'map-passage';
      heading.textContent = labels.get(node.id);
      const stamp = document.createElement('p');
      stamp.className = 'map-snapshot';
      stamp.textContent = current ? '当前位置 · 眼前记录' : '上次看清时的记录';
      roomDetail.dataset.observation = current ? 'current' : 'history';
      roomDetail.replaceChildren(heading, stamp);
      for (const {key, field, label} of observations) {
        const entries = wordList(node[field] ?? []);
        if (!entries.childElementCount) continue;
        const group = document.createElement('div');
        group.className = 'map-observation';
        group.dataset.observationGroup = key;
        const title = document.createElement('p');
        title.className = 'map-observation-title';
        title.textContent = label;
        group.append(title, entries);
        if (key === 'tried') {
          const hint = document.createElement('p');
          hint.className = 'map-observation-note';
          hint.textContent = '这是当时的结果，不代表现在仍走不通。';
          group.append(hint);
        }
        roomDetail.append(group);
      }
      if (roomDetail.childElementCount === 2) {
        const empty = document.createElement('p');
        empty.className = 'map-observation-note';
        empty.textContent = '这处地点还没有其他记录。';
        roomDetail.append(empty);
      }
    }

    function revealSpellEnd(id) {
      if (!chart?.points.has(id)) {
        mode = 'all';
        render();
      }
      centerOn(chart?.points.get(id));
      canvas.focus({preventScroll: true});
      canvas.scrollIntoView({block: 'nearest', inline: 'nearest'});
      status.textContent = `图上地点：${labels.get(id)}。`;
    }

    function showSpell({edge, button}) {
      const {from, to} = edge;
      button.setAttribute('aria-pressed', 'true');
      stationsById.get(from)?.station.setAttribute('data-spell-end', from === to ? 'both' : 'from');
      if (from !== to) stationsById.get(to)?.station.setAttribute('data-spell-end', 'to');
      const stops = document.createElement('div');
      stops.className = 'map-spell-stops';
      for (const [end, id, order] of [['from', from, '起点'], ['to', to, '终点']]) {
        if (end === 'to') {
          const arrow = document.createElement('span');
          arrow.className = 'map-spell-arrow';
          arrow.setAttribute('aria-hidden', 'true');
          arrow.textContent = '→';
          stops.append(arrow);
        }
        const stop = document.createElement('button');
        stop.type = 'button';
        stop.className = 'map-spell-stop';
        stop.dataset.spellStop = end;
        stop.dataset.roomId = id;
        stop.setAttribute('aria-label', `在图上看${order}：${labels.get(id)}`);
        const label = document.createElement('span');
        label.textContent = `${order} · ${roomNumber(id)}`;
        const title = document.createElement('strong');
        title.textContent = labels.get(id);
        stop.append(label, title);
        stop.addEventListener('click', () => revealSpellEnd(id));
        stops.append(stop);
      }
      const hint = document.createElement('p');
      hint.textContent = '只记录走过的方向。点地点可在图上查看。';
      spellDetail.replaceChildren(stops, hint);
    }

    function paintWalk() {
      const id = inspection?.kind === 'room' ? inspection.key : null;
      const steps = id != null && id !== data?.current && stationsById.has(id) && !compact() ? walkSteps(id) : null;
      walkTarget = steps > 0 ? id : null;
      walkTools.hidden = walkTarget == null;
      if (walkTarget != null) {
        walk.textContent = `走到这里 · ${steps} 步`;
        walk.setAttribute('aria-label', `${walk.textContent}，目的地：${labels.get(id)}`);
      }
    }

    function paintInspection(pan = false, announce = false) {
      const raised = graph.querySelector('.map-edge-highlight');
      drawn.get(highlightedEdge)?.group.removeAttribute('data-selected');
      stationsById.get(highlightedRoom)?.station.removeAttribute('data-selected');
      const previousSpell = spells.get(highlightedSpell);
      if (previousSpell) {
        previousSpell.button.setAttribute('aria-pressed', 'false');
        for (const id of [previousSpell.edge.from, previousSpell.edge.to]) {
          stationsById.get(id)?.station.removeAttribute('data-spell-end');
        }
      }
      const sources = {route: drawn, room: stationsById, spell: spells};
      if (inspection && !sources[inspection.kind].has(inspection.key)) inspection = null;
      highlightedEdge = inspection?.kind === 'route' ? inspection.key : '';
      highlightedSpell = inspection?.kind === 'spell' ? inspection.key : '';
      highlightedRoom = inspection?.kind === 'room' ? inspection.key : highlightedEdge ? null : data.current;
      const edge = drawn.get(highlightedEdge);
      const place = stationsById.get(highlightedRoom);
      const magic = spells.get(highlightedSpell);
      spellDetail.hidden = !magic;
      if (magic) showSpell(magic);
      else spellDetail.replaceChildren();
      route.value = highlightedEdge;
      room.value = place ? String(highlightedRoom) : '';
      routeDetail.hidden = !edge;
      roomDetail.hidden = !place;
      if (!place) {
        delete roomDetail.dataset.observation;
        roomDetail.replaceChildren();
      }
      if (!edge) {
        raised.replaceChildren();
        routeDetail.replaceChildren();
      }
      if (place) {
        showRoom(place);
        if (pan && !magic) centerOn(chart.points.get(highlightedRoom));
        if (announce && !magic) status.textContent = `地点详情：${labels.get(highlightedRoom)}。`;
      } else if (edge) {
        edge.group.setAttribute('data-selected', '');
        // Raise the chosen line above crossings without changing pointer hit priority.
        raised.replaceChildren(edge.visual.cloneNode(true));
        const heading = document.createElement('h4');
        heading.className = 'map-passage';
        heading.textContent = edgeLabel(edge.edge);
        const words = wordList(edge.edge.words);
        if (words.childElementCount) routeDetail.replaceChildren(heading, words);
        else {
          const empty = document.createElement('p');
          empty.textContent = '没有记录用词。';
          routeDetail.replaceChildren(heading, empty);
        }
        if (pan) centerOn(edge.center);
        if (announce) status.textContent = `路线详情：${heading.textContent}。`;
      } else if (announce) status.textContent = '';
      if (announce && magic) {
        const {spell, from, to} = magic.edge;
        status.textContent = `咒语 ${spell}：从${labels.get(from)}到${labels.get(to)}。`;
        spellDetail.scrollIntoView({block: 'nearest', inline: 'nearest'});
      }
      paintWalk();
    }

    function select(kind, key, pan = false) {
      inspection = key === '' ? null : {kind, key};
      paintInspection(pan, true);
    }

    function render(panInspection = false, announceInspection = false) {
      const {current, nodes, edges} = data;
      const showAll = effectiveMode() === 'all';
      nearby.setAttribute('aria-pressed', String(!showAll));
      all.setAttribute('aria-pressed', String(showAll));
      panel.dataset.mode = effectiveMode();
      panel.dataset.dark = String(current == null);
      const seen = new Set(nodes.map(node => node.id));
      const relevant = edges.filter(({from, to}) => seen.has(from) && seen.has(to) && (showAll || from === current || to === current));
      const localEdges = relevant.filter(edge => !edge.spell);
      const spellEdges = relevant.filter(edge => edge.spell);
      // Spell endpoints belong at their real cells, not as ordinary neighbors in this window.
      const localIds = new Set([current, ...localEdges.flatMap(edge => [edge.from, edge.to])]);
      const visible = showAll ? nodes : nodes.filter(node => localIds.has(node.id));
      const seenTitles = new Map();
      for (const {title} of nodes) seenTitles.set(title, (seenTitles.get(title) || 0) + 1);
      labels = new Map(nodes.map(({id, title}) => [id, seenTitles.get(title) === 1 ? title : `${title}（${roomNumber(id)}）`]));
      dockLocation.textContent = labels.get(current) ?? '位置不明';
      const neighbors = visible.filter(({id}) => id !== current).map(({id}) => labels.get(id));
      byId('map-dock-neighbors').textContent = neighbors.join('、') || '还没有相邻足迹';
      const overview = byId('map-room-list');
      overview.textContent = current == null ? '看不清当前位置。' : `当前位置：${labels.get(current)}。`;
      if (visible.length) overview.textContent += `图中地点：${visible.map(({id}) => labels.get(id)).join('、')}。`;
      const message = byId('map-empty'), body = byId('map-body');
      message.hidden = !!visible.length;
      body.hidden = !visible.length;
      message.textContent = visible.length ? '' : current == null && !showAll
        ? '四周太黑，看不清当前位置。仍可查看全部足迹。'
        : '还没有留下足迹。';
      if (!visible.length) {
        graph.replaceChildren();
        route.replaceChildren();
        room.replaceChildren();
        routeDetail.replaceChildren();
        roomDetail.replaceChildren();
        routeDetail.hidden = roomDetail.hidden = true;
        delete roomDetail.dataset.observation;
        status.textContent = '';
        byId('map-summary').textContent = '';
        spellTools.hidden = spellDetail.hidden = true;
        spellList.replaceChildren();
        spellDetail.replaceChildren();
        drawn.clear();
        stationsById.clear();
        spells.clear();
        chart = null;
        paintWalk();
        refreshPanHint();
        inspection = null;
        highlightedEdge = highlightedRoom = highlightedSpell = null;
        return;
      }
      const positions = new Map(visible.map(({id}) => [id, project(id)]));
      chart = frame(positions, localEdges.some(edge => edge.from === edge.to));
      const {points} = chart;
      for (const [name, value] of Object.entries({width: chart.width, height: chart.height})) graph.setAttribute(name, value);
      graph.setAttribute('viewBox', `0 0 ${chart.width} ${chart.height}`);
      const lines = svg('g', {class: 'map-edges'});
      const raised = svg('g', {class: 'map-edge-highlight', 'pointer-events': 'none'});
      const stations = svg('g', {class: 'map-stations'});
      const pairs = new Map();
      for (const edge of localEdges) {
        const key = `${edge.from}:${edge.to}`;
        if (!pairs.has(key)) pairs.set(key, []);
        pairs.get(key).push(edge);
      }
      drawn = new Map();
      stationsById = new Map();
      spells = new Map();
      highlightedEdge = highlightedRoom = highlightedSpell = null;
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = '选择一条路线';
      const options = [placeholder];
      for (const edge of localEdges) {
        const {from, to, chance} = edge;
        const key = edgeKey(edge);
        const peers = pairs.get(`${from}:${to}`);
        const otherWay = from !== to && pairs.has(`${to}:${from}`);
        const offset = peers.length === 1 ? 0 : chance ? 1 : -1;
        const bend = otherWay ? 34 + offset * 14 : offset * 21;
        const path = graphPath(points.get(from), points.get(to), bend, chance ? -1 : 1);
        const visual = svg('g', {class: `map-edge-ink${chance ? ' is-chance' : ''}`});
        visual.append(svg('path', {class: 'map-edge-stroke', d: path.route}), svg('path', {class: 'map-edge-arrow', d: path.arrow}));
        const group = svg('g', {class: 'map-edge', 'data-edge': key, 'data-from': from, 'data-to': to, 'data-chance': String(Boolean(chance))});
        group.append(svg('title', {}, edgeLabel(edge)), visual, svg('path', {class: 'map-edge-hit', d: path.route}));
        lines.append(group);
        drawn.set(key, {edge, group, visual, center: path.center});
        const option = document.createElement('option');
        option.value = key;
        option.textContent = edgeLabel(edge);
        options.push(option);
      }
      const roomPlaceholder = document.createElement('option');
      roomPlaceholder.value = '';
      roomPlaceholder.textContent = current == null ? '选择一个地点' : '跟随当前位置';
      const roomOptions = [roomPlaceholder];
      for (const node of visible) {
        const card = station(node, points.get(node.id), node.id === current);
        stations.append(card);
        stationsById.set(node.id, {node, station: card});
        const option = document.createElement('option');
        option.value = String(node.id);
        option.textContent = labels.get(node.id);
        roomOptions.push(option);
      }
      graph.replaceChildren(lines, raised, stations);
      const spellButtons = spellEdges.map(edge => {
        const {spell, from, to} = edge;
        const key = spellKey(edge);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'map-spell';
        Object.assign(button.dataset, {spell, spellKey: key, from, to});
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-controls', 'map-spell-detail');
        const token = document.createElement('span');
        token.lang = 'en';
        token.textContent = spell;
        const stamp = document.createElement('span');
        stamp.className = 'map-spell-stamp';
        stamp.setAttribute('aria-hidden', 'true');
        stamp.textContent = `${roomNumber(from)} → ${roomNumber(to)}`;
        const names = document.createElement('span');
        names.className = 'sr-only';
        names.textContent = `：从${labels.get(from)}到${labels.get(to)}`;
        button.append(token, stamp, names);
        button.title = edgeLabel(edge);
        button.addEventListener('click', () => select('spell', highlightedSpell === key ? '' : key));
        spells.set(key, {edge, button});
        return button;
      });
      spellTools.hidden = !spells.size;
      spellList.replaceChildren(...spellButtons);
      byId('map-summary').textContent = `${visible.length} 处地点 · ${localEdges.length} 条路线`;
      byId('map-current-key').hidden = current == null;
      locate.hidden = !showAll || current == null;
      const noRoutes = byId('map-no-routes');
      noRoutes.hidden = !!drawn.size;
      noRoutes.textContent = spells.size ? '没有普通路线；咒语路线单独列出。' : '图上还没有记录路线。';
      byId('map-route-tools').hidden = !drawn.size;
      route.replaceChildren(...options);
      room.replaceChildren(...roomOptions);
      status.textContent = '';
      paintInspection(panInspection, announceInspection);
      refreshPanHint();
    }

    function setMode(next) {
      if (!data || next === mode) return;
      mode = next;
      render();
      if (data.current != null) centerOn(chart?.points.get(highlightedRoom ?? data.current));
    }

    function syncDock(repaint = true) {
      const isCompact = compact();
      byId('expedition-page').tabIndex = mobile.matches ? 0 : -1;
      canvas.setAttribute('aria-hidden', String(isCompact));
      toggle.setAttribute('aria-expanded', String(!isCompact));
      toggle.textContent = isCompact ? '展开地图' : '收起地图';
      if (isCompact) toggle.setAttribute('aria-describedby', 'map-room-list');
      else toggle.removeAttribute('aria-describedby');
      if (data && repaint) {
        render();
        centerOn(chart?.points.get(highlightedRoom ?? data.current));
      }
    }

    function setDock(expanded, repaint = true) {
      panel.dataset.dock = expanded ? 'expanded' : 'collapsed';
      panel.scrollTop = 0;
      syncDock(repaint);
    }

    walk.addEventListener('click', () => {
      if (walkTarget != null) onWalk(walkTarget);
    });
    toggle.addEventListener('click', () => setDock(compact()));
    panel.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !mobile.matches || compact() || event.defaultPrevented) return;
      event.preventDefault();
      setDock(false);
      toggle.focus({preventScroll: true});
    });
    mobile.addEventListener('change', () => {
      const mapHadFocus = panel.contains(document.activeElement);
      syncDock();
      if (mapHadFocus && compact()) toggle.focus({preventScroll: true});
      else if (mapHadFocus && !mobile.matches && document.activeElement === toggle) byId('map-title').focus({preventScroll: true});
    });
    byId('map-jump').addEventListener('click', event => {
      if (!mobile.matches) return;
      event.preventDefault();
      setDock(true);
      toggle.focus({preventScroll: true});
    });
    syncDock();
    nearby.addEventListener('click', () => setMode('nearby'));
    all.addEventListener('click', () => setMode('all'));
    locate.addEventListener('click', () => centerOn(chart?.points.get(data?.current)));
    route.addEventListener('change', () => select('route', route.value, true));
    room.addEventListener('change', () => select('room', room.value === '' ? '' : Number(room.value), true));
    graph.addEventListener('click', event => {
      const place = event.target.closest('.map-node');
      const hit = event.target.closest('.map-edge-hit');
      if (!place && !hit) return;
      const wasCompact = compact();
      if (wasCompact) {
        mode = 'nearby';
        setDock(true);
        toggle.focus({preventScroll: true});
      }
      if (place) select('room', Number(place.dataset.roomId), wasCompact);
      else select('route', hit.parentElement.dataset.edge, wasCompact);
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(refreshPanHint).observe(canvas);

    return {
      update(next) {
        const token = JSON.stringify(next);
        if (token === signature) {
          paintWalk();
          return;
        }
        signature = token;
        const moved = next.current !== data?.current;
        const follow = effectiveMode() === 'nearby' && moved;
        const oldChart = chart;
        const camera = !follow && oldChart && !compact() ? chartCenter() : null;
        data = next;
        render();
        if (follow) centerOn(chart?.points.get(next.current));
        else if (camera && chart) centerOn({x: camera.x + chart.dx - oldChart.dx, y: camera.y + chart.dy - oldChart.dy});
      },
      hasRoom(id) {
        return data?.nodes.some(node => node.id === id) ?? false;
      },
      inspectRoom(id) {
        if (!this.hasRoom(id)) return false;
        inspection = {kind: 'room', key: id};
        mode = 'all';
        if (mobile.matches) setDock(true, false);
        render(true, true);
        const title = byId('map-inspector-title');
        title.focus({preventScroll: true});
        title.scrollIntoView({block: 'nearest', inline: 'nearest'});
        return true;
      },
      finishWalk() {
        if (mobile.matches && !compact()) {
          setDock(false, false);
          inspection = null;
          signature = null;
        }
      },
      reset() {
        chart = null;
        inspection = null;
        data = signature = null;
        mode = 'nearby';
      }
    };
  }

  globalThis.CaveAtlas = {create};
})();
