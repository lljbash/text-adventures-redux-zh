(() => {
  'use strict';

  const vectors = {
    north: [0, -1], northeast: [1, -1], east: [1, 0], southeast: [1, 1],
    south: [0, 1], southwest: [-1, 1], west: [-1, 0], northwest: [-1, -1],
  };
  const shortcuts = {n: 'north', ne: 'northeast', e: 'east', se: 'southeast', s: 'south',
    sw: 'southwest', w: 'west', nw: 'northwest', u: 'up', d: 'down'};
  const words = {north: '北', northeast: '东北', east: '东', southeast: '东南', south: '南',
    southwest: '西南', west: '西', northwest: '西北', up: '上', down: '下', in: '进入', out: '出去'};
  const compassWord = (word) => {
    const normalized = String(word || '').toLowerCase().replace(/^go\s+/, '');
    return shortcuts[normalized] || normalized;
  };
  const asList = (array) => Array.isArray(array) ? array : [];
  const NS = 'http://www.w3.org/2000/svg';
  const cellX = 108;
  const cellY = 64;
  const gutterX = 62;
  const gutterY = 43;
  const $ = (id) => document.getElementById(id);
  const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };

  function create(onTravel) {
    const panel = $('atlas');
    const map = $('atlas-map');
    const plane = $('atlas-plane');
    const stations = $('atlas-stations');
    const connections = $('atlas-connections');
    const toggle = $('atlas-toggle');
    const center = $('atlas-center');
    const picker = $('atlas-selection');
    const drawer = $('atlas-route-drawer');
    const walk = $('walk-to');
    const status = $('travel-status');
    const roomState = $('atlas-room-state');
    const name = $('atlas-room-name');
    const stepNote = $('atlas-step-note');
    const routes = $('atlas-routes');
    const mobile = window.matchMedia('(max-width: 63.99rem)');
    let nodes = new Map();
    let edges = [];
    let destinations = new Map();
    let buttons = new Map();
    let current = null;
    let selected = null;
    let dark = false;
    let canTravel = false;
    let follow = true;
    let bounds = null;
    let signature = '';
    let routeSignature = '';

    function position(node) {
      return {x: (node.x - bounds.left) * cellX + gutterX, y: (node.y - bounds.top) * cellY + gutterY};
    }

    function centerOn(id) {
      const node = nodes.get(id);
      if (!node || !bounds || !map.clientWidth) return;
      const {x, y} = position(node);
      map.scrollLeft = plane.offsetLeft + x - map.clientWidth / 2;
      map.scrollTop = plane.offsetTop + y - map.clientHeight / 2;
    }

    function drawEdge(from, to, solid, both) {
      const a = position(nodes.get(from));
      const b = position(nodes.get(to));
      const path = document.createElementNS(NS, 'path');
      if (from === to) {
        path.setAttribute('d', `M${a.x - 35} ${a.y - 16} C${a.x - 60} ${a.y - 40}, ${a.x + 60} ${a.y - 40}, ${a.x + 35} ${a.y - 16}`);
      } else {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const trim = Math.min(dx ? 44 / Math.abs(dx) : Infinity, dy ? 24 / Math.abs(dy) : Infinity, .46);
        const bend = solid ? 0 : Math.min(44, Math.hypot(dx, dy) / 4);
        const sx = a.x + dx * trim;
        const sy = a.y + dy * trim;
        const ex = b.x - dx * trim;
        const ey = b.y - dy * trim;
        const distance = Math.hypot(dx, dy) || 1;
        path.setAttribute('d', `M${sx} ${sy} Q${(sx + ex) / 2 - dy / distance * bend} ${(sy + ey) / 2 + dx / distance * bend} ${ex} ${ey}`);
      }
      path.classList.add(solid ? 'atlas-direct' : 'atlas-other');
      path.setAttribute('marker-end', 'url(#atlas-arrow)');
      if (both) path.setAttribute('marker-start', 'url(#atlas-arrow)');
      connections.append(path);
    }

    function layout() {
      const previousBounds = bounds;
      const oldLeft = map.scrollLeft;
      const oldTop = map.scrollTop;
      const planeLeft = plane.offsetLeft;
      const planeTop = plane.offsetTop;
      const points = [...nodes.values()];
      bounds = points.length ? points.reduce((result, {x, y}) => ({
        left: Math.min(result.left, x), top: Math.min(result.top, y),
        right: Math.max(result.right, x), bottom: Math.max(result.bottom, y),
      }), {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity}) : null;
      plane.style.width = bounds ? `${(bounds.right - bounds.left) * cellX + 2 * gutterX}px` : '';
      plane.style.height = bounds ? `${(bounds.bottom - bounds.top) * cellY + 2 * gutterY}px` : '';
      const options = [new Option('选择已到过的地点', '')];
      for (const id of buttons.keys()) {
        if (!nodes.has(id)) {
          if (document.activeElement === buttons.get(id)) map.focus({preventScroll: true});
          buttons.get(id).remove();
          buttons.delete(id);
        }
      }
      for (const [id, node] of nodes) {
        let button = buttons.get(id);
        if (!button) {
          button = document.createElement('button');
          button.type = 'button';
          button.className = 'atlas-station';
          button.dataset.roomId = String(id);
          button.append(document.createElement('span'));
          button.addEventListener('click', () => select(id, false));
          stations.append(button);
          buttons.set(id, button);
        }
        text(button.firstElementChild, node.label);
        const {x, y} = position(node);
        button.style.left = `${x}px`;
        button.style.top = `${y}px`;
        options.push(new Option(node.label, String(id)));
      }
      picker.replaceChildren(...options);
      picker.disabled = !nodes.size;
      connections.replaceChildren();
      const groups = new Map();
      const order = new Map([...nodes.keys()].map((id, index) => [id, index]));
      for (const {from, to, word, spatial} of edges) {
        const a = nodes.get(from);
        const b = nodes.get(to);
        const delta = vectors[compassWord(word)];
        const solid = spatial !== false && Boolean(delta && b.x - a.x === delta[0] && b.y - a.y === delta[1]);
        const reversed = order.get(from) > order.get(to);
        const key = JSON.stringify([reversed ? to : from, reversed ? from : to, solid]);
        const pair = groups.get(key);
        if (!pair) groups.set(key, {from, to, solid, both: false});
        else if (from !== to && from !== pair.from) pair.both = true;
      }
      for (const {from, to, solid, both} of groups.values()) drawEdge(from, to, solid, both);
      if (bounds && previousBounds) {
        map.scrollLeft = oldLeft + (previousBounds.left - bounds.left) * cellX + plane.offsetLeft - planeLeft;
        map.scrollTop = oldTop + (previousBounds.top - bounds.top) * cellY + plane.offsetTop - planeTop;
      }
    }

    function paintInspection() {
      const tabbable = nodes.has(selected) ? selected : nodes.has(current) ? current : nodes.keys().next().value;
      for (const [id, button] of buttons) {
        button.tabIndex = id === tabbable ? 0 : -1;
        const here = id === current;
        const chosen = id === selected;
        const label = nodes.get(id).label;
        button.setAttribute('aria-label', here ? `${label}，当前位置` : label);
        button.setAttribute('aria-pressed', String(chosen));
        if (here) button.setAttribute('aria-current', 'location');
        else button.removeAttribute('aria-current');
        button.title = label;
      }
      picker.value = selected === null ? '' : String(selected);
      const node = nodes.get(selected);
      text(name, node?.label || (dark ? '黑暗中' : '未选择地点'));
      text(roomState, !node ? '地点' : selected === current ? '当前位置' : '正在查看');
      const destination = destinations.get(selected);
      walk.hidden = !destination || !canTravel;
      walk.disabled = walk.hidden;
      stepNote.hidden = walk.hidden;
      text(stepNote, walk.hidden ? '' : `沿已知路线走 ${destination.steps} 步`);
      const adjacent = edges.filter(({from, to}) => from === selected || to === selected);
      const rows = adjacent.map(({from, to, word}) => {
        const outgoing = from === selected;
        const peer = nodes.get(outgoing ? to : from);
        const direction = words[compassWord(word)] || word || '路线';
        return from === to ? `绕回此处：${direction}`
          : outgoing ? `${direction} → ${peer.label}` : `从 ${peer.label} 到达（${direction}）`;
      });
      const stamp = JSON.stringify([selected, rows]);
      if (stamp !== routeSignature) {
        routeSignature = stamp;
        routes.replaceChildren(...(rows.length ? rows : ['还没有记录与此处相连的路线。']).map((row) => {
          const li = document.createElement('li');
          li.textContent = row;
          return li;
        }));
      }
      drawer.hidden = !node;
    }

    function setExpanded(expanded) {
      panel.dataset.expanded = String(expanded);
      toggle.setAttribute('aria-expanded', String(expanded));
      text(toggle, expanded ? '缩小地图' : '展开地图');
      if (follow) centerOn(current);
    }

    function revealInspection() {
      if (mobile.matches) {
        const top = name.getBoundingClientRect().top - panel.getBoundingClientRect().top;
        if (top > panel.clientHeight - 34 || top < 44) panel.scrollTop += top - 54;
      }
      if (mobile.matches) name.focus({preventScroll: true});
    }

    function select(id, pan) {
      if (!nodes.has(id)) return;
      follow = false;
      if (mobile.matches && panel.dataset.expanded !== 'true') {
        setExpanded(true);
        centerOn(id);
      }
      if (selected !== id) text(status, '');
      selected = id;
      drawer.open = true;
      paintInspection();
      if (pan) centerOn(id);
      else revealInspection();
    }

    toggle.addEventListener('click', () => {
      const expanded = panel.dataset.expanded !== 'true';
      setExpanded(expanded);
      if (!expanded) panel.scrollTop = 0;
    });
    center.addEventListener('click', () => {
      if (!nodes.has(current)) return;
      follow = true;
      selected = current;
      paintInspection();
      centerOn(current);
    });
    picker.addEventListener('change', () => {
      const node = [...nodes.values()].find(({id}) => String(id) === picker.value);
      if (node) select(node.id, true);
      else picker.value = selected === null ? '' : String(selected);
    });
    // Native scrolling remains available, but inspecting/panning stops the camera following turns.
    map.addEventListener('wheel', () => { follow = false; }, {passive: true});
    map.addEventListener('pointerdown', () => { follow = false; }, {passive: true});
    map.addEventListener('keydown', (event) => {
      const keys = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
      if (Object.hasOwn(keys, event.key) || ['PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) follow = false;
      const node = [...nodes].find(([id]) => buttons.get(id) === event.target)?.[1];
      if (!node || !Object.hasOwn(keys, event.key)) return;
      const [dx, dy] = keys[event.key];
      const candidates = [...nodes.values()].map(peer => {
        const x = peer.x - node.x;
        const y = peer.y - node.y;
        return {peer, ahead: x * dx + y * dy, across: Math.abs(y * dx + x * dy)};
      }).filter(({ahead}) => ahead > 0);
      if (!candidates.length) return;
      candidates.sort((a, b) => (a.ahead + 2 * a.across) - (b.ahead + 2 * b.across));
      const target = candidates[0].peer.id;
      event.preventDefault();
      centerOn(target);
      buttons.get(target).focus({preventScroll: true});
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => {
      if (follow) centerOn(current);
    }).observe(map);
    walk.addEventListener('click', () => {
      if (canTravel && destinations.has(selected)) onTravel(selected);
    });

    return {
      update(turn, available) {
        panel.hidden = false;
        const atlas = turn.atlas || {};
        const placed = asList(atlas.nodes).filter(({x, y}) => Number.isInteger(x) && Number.isInteger(y));
        const known = new Map(placed.map(node => [node.id, node]));
        const witnessed = asList(atlas.edges).filter(({from, to}) => known.has(from) && known.has(to));
        const nextSignature = JSON.stringify([placed, witnessed]);
        const changed = signature !== nextSignature;
        const id = known.has(atlas.current) && !turn.dark ? atlas.current : null;
        const moved = current !== id;
        current = id;
        dark = Boolean(turn.dark);
        canTravel = available;
        destinations = new Map(asList(atlas.destinations).filter(({id}) => known.has(id)).map(destination => [destination.id, destination]));
        if (changed) {
          signature = nextSignature;
          nodes = known;
          edges = witnessed;
          layout();
        }
        if ((follow && current !== null) || !nodes.has(selected)) selected = current;
        panel.dataset.dark = String(dark);
        panel.dataset.empty = String(!nodes.size);
        text($('atlas-count'), `${nodes.size} 处`);
        const location = $('atlas-location');
        text(location, dark ? '当前位置 · 黑暗中' : nodes.has(current)
          ? `当前位置 · ${nodes.get(current).label}` : '还没有可标记的地点');
        location.title = location.textContent;
        center.disabled = !nodes.has(current);
        paintInspection();
        if (follow && (changed || moved)) centerOn(current);
      },
      reset() {
        selected = null;
        follow = true;
        signature = '';
        drawer.open = false;
        text(status, '');
      },
      focusAfterWalk() {
        if (current !== null) centerOn(current);
        (buttons.get(current) || (!center.disabled && center) || (mobile.matches && toggle) || map).focus({preventScroll: true});
      },
    };
  }

  globalThis.ZorkAtlas = Object.freeze({create});
})();
