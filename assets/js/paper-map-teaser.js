// Notes 목록 위의 논문 계보 미리보기.
// 키워드마다 그 갈래의 논문을 연도 축 위에 차례로 놓고, 이어받은 관계를 선으로 그린 뒤 다음 갈래로 넘어간다.
(() => {
  const root = document.querySelector('[data-pm-teaser]');
  if (!root) return;
  let papers = [];
  try { papers = JSON.parse(document.getElementById('pm-teaser-data').textContent) || []; } catch { return; }
  const byId = new Map(papers.map(p => [p.id, p]));
  const reviewed = new Set((root.dataset.reviewed || '').split(',').filter(Boolean));
  const $ = name => root.querySelector('[data-teaser-' + name + ']');
  const stage = $('stage'), cols = $('cols'), svg = $('lines'), title = $('title'), count = $('count'), link = $('link'), tabs = $('tabs'), pause = $('pause'), bar = $('bar');
  const NS = 'http://www.w3.org/2000/svg';
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const STEP = 120;                    // ms between one paper appearing and the next
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const shape = (tag, attrs, cls) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (cls) e.setAttribute('class', cls); return e; };

  const edges = [];
  papers.forEach(p => (p.builds_on || []).forEach(e => { if (byId.has(e.id)) edges.push({from: e.id, to: p.id, state: e.state === 'confirmed' ? 'confirmed' : 'expected'}); }));

  // A branch = the papers that carry one keyword, plus the earlier papers they build on.
  const tally = new Map();
  papers.forEach(p => (p.keywords || []).forEach(k => tally.set(k, (tally.get(k) || 0) + 1)));
  const stateOf = p => (reviewed.has(p.id) ? 'read' : p.source === 'seminar' ? 'seminar' : 'plan');
  const branches = [];
  tally.forEach((n, keyword) => {
    if (n < 3) return;
    const ids = new Set(papers.filter(p => (p.keywords || []).includes(keyword)).map(p => p.id));
    const todo = [...ids];
    while (todo.length) { const cur = todo.pop(); edges.filter(e => e.to === cur).forEach(e => { if (!ids.has(e.from)) { ids.add(e.from); todo.push(e.from); } }); }
    const inside = edges.filter(e => ids.has(e.from) && ids.has(e.to));
    if (inside.length < 2) return;
    const known = [...ids].filter(id => stateOf(byId.get(id)) !== 'plan').length;
    branches.push({keyword, ids, edges: inside, known});
  });
  // branches with more papers already reviewed come first
  branches.sort((a, b) => b.known - a.known || b.edges.length - a.edges.length || a.keyword.localeCompare(b.keyword, 'ko'));
  branches.splice(6);
  if (!branches.length) return;

  function pick(branch, limit) {
    const linked = new Set(branch.edges.flatMap(e => [e.from, e.to]));
    const rank = p => (linked.has(p.id) ? 0 : 2) + (stateOf(p) === 'plan' ? 1 : 0);
    const chosen = [...branch.ids].map(id => byId.get(id)).sort((x, y) => rank(x) - rank(y) || x.year - y.year).slice(0, limit);
    // by year; inside one year the papers that have lines come first, so they sit in the top row
    return {chosen: chosen.sort((x, y) => x.year - y.year || rank(x) - rank(y) || x.id.localeCompare(y.id)), left: branch.ids.size - chosen.length};
  }

  function build(branch, limit) {
    const {chosen, left} = pick(branch, limit);
    cols.textContent = '';
    const nodes = new Map(), order = new Map(), place = new Map(), columns = [];
    let column = null, year = null, i = 0, col = -1, row = 0, skipped = 0;
    chosen.forEach(p => {
      if (p.year === year && row >= 4) { skipped++; return; }    // at most four papers under one year, so the card keeps its height
      if (p.year !== year) {
        year = p.year; col++; row = 0;
        column = make('div', 'pm-teaser-col');
        const label = make('span', 'pm-teaser-year', year);
        label.style.setProperty('--i', i);
        column.append(label); cols.append(column); columns.push({label, first: i});
      }
      const a = make('a', 'pm-node', p.short);
      a.dataset.state = stateOf(p); a.href = root.dataset.mapUrl + '#' + encodeURIComponent(p.id);
      a.title = p.title + (p.venue ? ' (' + p.venue + ')' : ''); a.style.setProperty('--i', i);
      column.append(a); nodes.set(p.id, a); order.set(p.id, i++); place.set(p.id, {col, row: row++});
    });
    if (left + skipped > 0) { const more = make('span', 'pm-teaser-more', '외 ' + (left + skipped) + '편'); more.style.setProperty('--i', i); cols.append(more); }
    return {nodes, order, place, columns, count: chosen.length};
  }

  function draw(branch, built) {
    const {nodes, order, place, columns} = built;
    svg.textContent = '';
    const frame = stage.getBoundingClientRect();
    const w = Math.max(stage.scrollWidth, frame.width), h = Math.max(stage.scrollHeight, frame.height);
    svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const rect = el => { const r = el.getBoundingClientRect(); const x = r.left - frame.left + stage.scrollLeft, y = r.top - frame.top + stage.scrollTop; return {l: x, r: x + r.width, t: y, b: y + r.height, cx: x + r.width / 2, cy: y + r.height / 2}; };

    // the year axis: a line that grows from the first year to the last, with a dot at each year
    const marks = columns.map(c => ({...rect(c.label), first: c.first}));
    const y = marks[0].t - 9, x0 = marks[0].l + 3, x1 = Math.max(marks[marks.length - 1].r + 28, x0 + 40);
    const axis = shape('path', {d: `M${x0} ${y}H${x1}`, pathLength: 1}, 'pm-axis');
    axis.style.setProperty('--t', (marks[marks.length - 1].first + 2) * STEP + 'ms');
    svg.append(axis);
    marks.forEach(m => { const dot = shape('circle', {cx: m.l + 3, cy: y, r: 3}, 'pm-axis-dot'); dot.style.setProperty('--d', m.first * STEP + 'ms'); svg.append(dot); });

    const shown = branch.edges.filter(e => nodes.has(e.from) && nodes.has(e.to));
    const leaving = new Map(), used = new Map();
    shown.forEach(e => leaving.set(e.from, (leaving.get(e.from) || 0) + 1));
    shown.sort((a, b) => place.get(a.to).col - place.get(b.to).col).forEach((e, index) => {
      const a = rect(nodes.get(e.from)), b = rect(nodes.get(e.to)), pa = place.get(e.from), pb = place.get(e.to), gap = pb.col - pa.col;
      let d, tip;
      if (gap === 0) {                                          // same year: one below the other
        const down = b.t >= a.b, y1 = down ? a.b : a.t, y2 = down ? b.t : b.b, dir = down ? 1 : -1, x = Math.min(a.r, b.r) - 10;
        d = `M${x} ${y1}L${x} ${y2 - dir * 5}`;
        tip = `M${x} ${y2}l-4 ${-dir * 7}h8z`;
      } else if (pa.row === 0 && pb.row === 0 && gap > 1) {      // top row, with papers in between: arch over them
        const n = leaving.get(e.from), k = used.get(e.from) || 0; used.set(e.from, k + 1);
        const x1e = a.cx + (n > 1 ? (k - (n - 1) / 2) * Math.min(9, (a.r - a.l - 12) / n) : 0), x2e = b.cx - 6;
        const lift = Math.min(34, 12 + 6 * gap);
        d = `M${x1e} ${a.t}C${x1e} ${a.t - lift} ${x2e} ${b.t - lift} ${x2e} ${b.t - 5}`;
        tip = `M${x2e} ${b.t}l-4 -7h8z`;
      } else {                                                   // next year over, or a lower row: straight across
        const bend = Math.max(12, (b.l - a.r) / 2);
        d = `M${a.r} ${a.cy}C${a.r + bend} ${a.cy} ${b.l - bend} ${b.cy} ${b.l - 5} ${b.cy}`;
        tip = `M${b.l} ${b.cy}l-7 -4v8z`;
      }
      const cls = 'pm-line' + (e.state === 'expected' ? ' is-expected' : '');
      const delay = (order.get(e.to) + 1) * STEP;
      const path = shape('path', {d}, cls);
      if (e.state !== 'expected') path.setAttribute('pathLength', '1');   // a solid line is drawn in; a dashed one fades in
      const head = shape('path', {d: tip}, cls + ' pm-tip');
      [path, head].forEach(el => el.style.setProperty('--d', delay + 'ms'));
      svg.append(path, head);
      if (!still && index < 8) {                                 // a small light that keeps travelling along the line
        const begin = (delay + 900 + index * 260) + 'ms', dur = (2.2 + (index % 3) * 0.35).toFixed(2) + 's';
        const dot = shape('circle', {r: 2.4, opacity: 0}, 'pm-flow');
        dot.append(shape('animateMotion', {dur, begin, repeatCount: 'indefinite', path: d}));
        dot.append(shape('animate', {attributeName: 'opacity', values: '0;1;1;0', keyTimes: '0;0.15;0.8;1', dur, begin, repeatCount: 'indefinite'}));
        svg.append(dot);
      }
    });
  }

  let current = -1, stopped = false, swapping = 0;
  function paint(index) {
    current = index;
    const branch = branches[current];
    const years = [...branch.ids].map(id => byId.get(id).year);
    title.textContent = branch.keyword;
    count.textContent = branch.ids.size + '편 · ' + Math.min(...years) + '–' + Math.max(...years);
    link.href = root.dataset.mapUrl + '?k=' + encodeURIComponent(branch.keyword);
    [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === current)));
    // as many papers as fit the width without scrolling (at least four)
    let limit = stage.clientWidth < 600 ? 8 : 12, built = build(branch, limit);
    while (cols.scrollWidth > stage.clientWidth && built.count > 4) built = build(branch, --limit);
    svg.textContent = '';
    root.classList.remove('is-leaving');
    title.classList.remove('is-in'); void title.offsetWidth; title.classList.add('is-in');
    requestAnimationFrame(() => draw(branch, built));
    bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';   // restart the countdown
  }
  function show(index) {
    const next = (index + branches.length) % branches.length;
    clearTimeout(swapping);
    if (current < 0 || still) { paint(next); return; }
    root.classList.add('is-leaving');                            // fade the old branch out, then bring the new one in
    swapping = setTimeout(() => paint(next), 240);
  }

  branches.forEach((branch, i) => {
    const b = make('button', '', branch.keyword);
    b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => show(i));
    tabs.append(b);
  });
  if (!still && branches.length > 1) {
    root.dataset.auto = 'true';
    bar.addEventListener('animationend', () => { if (stopped) return; if (document.hidden) paint(current); else show(current + 1); });
    pause.hidden = false;
    pause.addEventListener('click', () => { stopped = !stopped; root.dataset.stopped = String(stopped); pause.textContent = stopped ? '자동 넘김 켜기' : '멈춤'; if (!stopped) show(current + 1); });
  }
  let pending = 0, width = 0;
  if ('ResizeObserver' in window) new ResizeObserver(() => {
    if (Math.abs(stage.clientWidth - width) < 2) return;         // only when the width really changes
    width = stage.clientWidth; cancelAnimationFrame(pending); pending = requestAnimationFrame(() => paint(current < 0 ? 0 : current));
  }).observe(stage);
  root.hidden = false;
  width = stage.clientWidth;
  paint(0);
})();
