// 논문 계보 화면: 필터, 선택한 논문의 앞뒤 계보 표시, 논문 사이의 선 그리기.
(() => {
  const root = document.querySelector('[data-paper-map]');
  if (!root) return;
  const read = id => { try { return JSON.parse(document.getElementById(id).textContent); } catch { return []; } };
  const papers = read('pm-data');
  const taskName = new Map(read('pm-tasks').map(t => [t.id, t.name]));
  const byId = new Map(papers.map(p => [p.id, p]));
  const nodes = new Map([...root.querySelectorAll('[data-node]')].map(n => [n.dataset.id, n]));
  const body = root.querySelector('[data-body]');
  const svg = root.querySelector('[data-lines]');
  const panel = root.querySelector('[data-panel]');
  const count = root.querySelector('[data-count]');
  const noMatch = root.querySelector('[data-no-match]');
  const query = root.querySelector('[data-query]');
  const NS = 'http://www.w3.org/2000/svg';

  // edge: from the earlier paper to the paper that builds on it
  const edges = [];
  papers.forEach(p => (p.builds_on || []).forEach(e => {
    if (byId.has(e.id) && nodes.has(e.id) && nodes.has(p.id)) edges.push({from: e.id, to: p.id, state: e.state === 'confirmed' ? 'confirmed' : 'expected', why: e.why || ''});
  }));
  const state = {task: '', keyword: '', text: '', readOnly: false, selected: ''};

  function lineage(id) {
    const seen = new Set([id]);
    const walk = (start, next) => { const todo = [start]; while (todo.length) { const cur = todo.pop(); next(cur).forEach(n => { if (!seen.has(n)) { seen.add(n); todo.push(n); } }); } };
    walk(id, cur => edges.filter(e => e.to === cur).map(e => e.from));     // what it builds on, all the way back
    walk(id, cur => edges.filter(e => e.from === cur).map(e => e.to));     // what builds on it, all the way forward
    return seen;
  }

  function matches(p, node) {
    if (state.task && p.task !== state.task) return false;
    if (state.keyword && !(p.keywords || []).includes(state.keyword)) return false;
    if (state.readOnly && node.dataset.state !== 'read') return false;
    if (state.text) {
      const hay = [p.id, p.short, p.title, p.venue, taskName.get(p.task) || '', ...(p.keywords || [])].join(' ').toLowerCase();
      if (!state.text.split(/\s+/).every(word => hay.includes(word))) return false;
    }
    return true;
  }

  function apply() {
    let shown = 0, reviewed = 0;
    const matched = new Set();
    nodes.forEach((node, id) => { if (matches(byId.get(id), node)) matched.add(id); });
    // With a task or keyword chosen, keep the earlier papers the matches build on, so a branch stays connected to its roots.
    const context = new Set();
    if ((state.task || state.keyword) && !state.readOnly) {
      const todo = [...matched];
      while (todo.length) {
        const cur = todo.pop();
        edges.filter(e => e.to === cur).forEach(e => { if (!matched.has(e.from) && !context.has(e.from)) { context.add(e.from); todo.push(e.from); } });
      }
    }
    nodes.forEach((node, id) => {
      const ok = matched.has(id);
      node.hidden = !ok && !context.has(id);
      node.classList.toggle('is-context', context.has(id));
      if (ok) { shown++; if (node.dataset.state === 'read') reviewed++; }
    });
    root.querySelectorAll('[data-row]').forEach(row => { row.hidden = !row.querySelector('[data-node]:not([hidden])'); });
    const filtered = Boolean(state.task || state.keyword || state.text || state.readOnly);
    root.dataset.filtered = String(filtered);
    noMatch.hidden = shown > 0;
    const visibleEdges = edges.filter(e => !nodes.get(e.from).hidden && !nodes.get(e.to).hidden).length;
    count.textContent = (filtered ? papers.length + '편 가운데 ' + shown + '편' + (context.size ? ' (이어받은 앞 논문 ' + context.size + '편 함께 표시)' : '') : papers.length + '편')
      + ' · 리뷰 ' + reviewed + '편 · 연결 ' + visibleEdges + '개';
    if (state.selected && nodes.get(state.selected).hidden) state.selected = '';
    mark();
    renderPanel();
    draw();
  }

  function mark() {
    const kin = state.selected ? lineage(state.selected) : null;
    nodes.forEach((node, id) => {
      node.classList.toggle('is-on', id === state.selected);
      node.classList.toggle('is-dim', Boolean(kin) && !kin.has(id));
      node.setAttribute('aria-pressed', String(id === state.selected));
    });
    root.dataset.selected = state.selected ? 'true' : 'false';
  }

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function linkList(title, items) {
    const box = el('div', 'pm-links');
    box.append(el('h3', '', title));
    const list = el('ul');
    items.forEach(({id, edge}) => {
      const p = byId.get(id);
      const li = el('li');
      const go = el('button', 'link-button', p.short + ' (' + p.year + ')');
      go.type = 'button';
      go.addEventListener('click', () => select(id, true));
      li.append(go, el('span', 'badge', edge.state === 'confirmed' ? '읽고 확인' : '읽기 전 예상'));
      if (edge.why) li.append(el('p', '', edge.why));
      list.append(li);
    });
    box.append(list);
    return box;
  }

  function renderPanel() {
    panel.textContent = '';
    if (!state.selected) { panel.hidden = true; return; }
    const p = byId.get(state.selected), node = nodes.get(state.selected);
    const label = {read: '리뷰 있음', seminar: '세미나에서 다룸', plan: '읽을 예정'}[node.dataset.state] || '';
    const head = el('div', 'pm-panel-head');
    const kicker = el('p', 'kicker');
    kicker.append(el('span', '', label), el('span', '', p.venue || String(p.year)), el('span', '', taskName.get(p.task) || ''));
    const close = el('button', 'link-button', '닫기');
    close.type = 'button';
    close.addEventListener('click', () => select('', false));
    head.append(kicker, close);
    panel.append(head, el('h2', '', p.title));
    if ((p.keywords || []).length) { const tags = el('ul', 'tags'); p.keywords.forEach(k => tags.append(el('li', '', k))); panel.append(tags); }
    if (node.dataset.url) { const a = el('a', 'more', '리뷰 읽기'); a.href = node.dataset.url; panel.append(a); }
    const before = edges.filter(e => e.to === p.id && !nodes.get(e.from).hidden).map(e => ({id: e.from, edge: e}));
    const after = edges.filter(e => e.from === p.id && !nodes.get(e.to).hidden).map(e => ({id: e.to, edge: e}));
    if (before.length) panel.append(linkList('이어받은 논문', before));
    if (after.length) panel.append(linkList('여기서 이어지는 논문', after));
    if (!before.length && !after.length) panel.append(el('p', 'hint', '아직 정리된 연결이 없습니다.'));
    panel.hidden = false;
  }

  function select(id, reveal) {
    state.selected = state.selected === id ? '' : id;
    mark(); renderPanel(); draw();
    try { history.replaceState(null, '', state.selected ? '#' + state.selected : location.pathname + location.search); } catch { /* not essential */ }
    if (reveal && state.selected) nodes.get(state.selected).scrollIntoView({block: 'center', behavior: 'smooth'});
  }

  function draw() {
    svg.textContent = '';
    const frame = body.getBoundingClientRect();
    svg.setAttribute('width', frame.width); svg.setAttribute('height', frame.height);
    svg.setAttribute('viewBox', '0 0 ' + frame.width + ' ' + frame.height);
    const kin = state.selected ? lineage(state.selected) : null;
    const box = id => { const r = nodes.get(id).getBoundingClientRect(); return {l: r.left - frame.left, r: r.right - frame.left, t: r.top - frame.top, b: r.bottom - frame.top, cx: r.left - frame.left + r.width / 2, cy: r.top - frame.top + r.height / 2}; };
    const order = e => (kin && kin.has(e.from) && kin.has(e.to) ? 1 : 0);
    const shown = edges.filter(e => !nodes.get(e.from).hidden && !nodes.get(e.to).hidden);
    // Several lines leaving or reaching one paper get their own point along its edge, so they do not run on top of each other.
    const boxes = new Map(), outs = new Map(), ins = new Map();
    const push = (map, key, e) => { if (!map.has(key)) map.set(key, []); map.get(key).push(e); };
    shown.forEach(e => { [e.from, e.to].forEach(id => { if (!boxes.has(id)) boxes.set(id, box(id)); }); push(outs, e.from, e); push(ins, e.to, e); });
    outs.forEach(list => list.sort((x, y) => boxes.get(x.to).cx - boxes.get(y.to).cx || boxes.get(y.to).t - boxes.get(x.to).t));
    ins.forEach(list => list.sort((x, y) => boxes.get(x.from).cx - boxes.get(y.from).cx || boxes.get(x.from).t - boxes.get(y.from).t));
    const slot = (list, e, r) => r.l + (r.r - r.l) * (list.indexOf(e) + 1) / (list.length + 1);
    shown.sort((a, b) => order(a) - order(b)).forEach(e => {
      const a = boxes.get(e.from), b = boxes.get(e.to);
      let d, tip;
      if (b.t >= a.b - 1) {                     // the later paper sits in a lower row
        const x1 = slot(outs.get(e.from), e, a), x2 = slot(ins.get(e.to), e, b);
        const bend = Math.max(16, (b.t - a.b) / 2);
        d = `M${x1} ${a.b}C${x1} ${a.b + bend} ${x2} ${b.t - bend} ${x2} ${b.t - 5}`;
        tip = `M${x2} ${b.t}l-4 -7h8z`;
      } else {                                  // same row: go sideways
        const right = b.cx >= a.cx, x1 = right ? a.r : a.l, x2 = right ? b.l : b.r, dir = right ? 1 : -1;
        const bend = Math.max(12, Math.abs(x2 - x1) / 2);
        d = `M${x1} ${a.cy}C${x1 + dir * bend} ${a.cy} ${x2 - dir * bend} ${b.cy} ${x2 - dir * 5} ${b.cy}`;
        tip = `M${x2} ${b.cy}l${-dir * 7} -4v8z`;
      }
      const hot = kin && kin.has(e.from) && kin.has(e.to);
      const cls = 'pm-line' + (e.state === 'expected' ? ' is-expected' : '') + (hot ? ' is-hot' : '') + (kin && !hot ? ' is-faint' : '');
      const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); path.setAttribute('class', cls);
      const head = document.createElementNS(NS, 'path'); head.setAttribute('d', tip); head.setAttribute('class', cls + ' pm-tip');
      svg.append(path, head);
    });
  }

  // keyword buttons: the ones shared by three or more papers; the rest are found through the search box
  const tally = new Map();
  papers.forEach(p => (p.keywords || []).forEach(k => tally.set(k, (tally.get(k) || 0) + 1)));
  const keywordRow = root.querySelector('[data-keywords]');
  [...tally].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).forEach(([k]) => {
    const b = el('button', '', k); b.type = 'button'; b.dataset.keyword = k; b.setAttribute('aria-pressed', 'false');
    keywordRow.append(b);
  });
  keywordRow.hidden = !keywordRow.children.length;

  const press = (selector, test) => root.querySelectorAll(selector).forEach(b => b.setAttribute('aria-pressed', String(test(b))));
  root.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.hasAttribute('data-node')) { select(target.dataset.id, false); return; }
    if (target.hasAttribute('data-task-filter')) { state.task = target.dataset.taskFilter; press('[data-task-filter]', b => b.dataset.taskFilter === state.task); apply(); return; }
    if (target.hasAttribute('data-keyword')) { state.keyword = state.keyword === target.dataset.keyword ? '' : target.dataset.keyword; press('[data-keyword]', b => b.dataset.keyword === state.keyword); apply(); return; }
    if (target.hasAttribute('data-read-only')) { state.readOnly = !state.readOnly; target.setAttribute('aria-pressed', String(state.readOnly)); apply(); return; }
    if (target.hasAttribute('data-clear')) {
      Object.assign(state, {task: '', keyword: '', text: '', readOnly: false}); query.value = '';
      press('[data-task-filter]', b => b.dataset.taskFilter === ''); press('[data-keyword]', () => false); press('[data-read-only]', () => false);
      apply();
    }
  });
  query.addEventListener('input', () => { state.text = query.value.trim().toLowerCase(); apply(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && state.selected) select('', false); });

  let pending = 0;
  const redraw = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(draw); };
  if ('ResizeObserver' in window) new ResizeObserver(redraw).observe(body); else window.addEventListener('resize', redraw);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);

  root.querySelector('[data-control]').hidden = false;
  // /notes/map/?k=키워드 로 들어오면 그 키워드가 골라진 상태로 연다 (Notes 목록의 미리보기에서 넘어올 때)
  const asked = new URLSearchParams(location.search).get('k');
  if (asked && tally.has(asked)) { state.keyword = asked; press('[data-keyword]', b => b.dataset.keyword === asked); }
  const wanted = decodeURIComponent(location.hash.slice(1));
  apply();
  if (nodes.has(wanted)) select(wanted, true);
})();
