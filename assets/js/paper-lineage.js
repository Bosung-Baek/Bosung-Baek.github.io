// 논문 계보: Notes 목록 위의 미리보기와 /notes/map/ 화면이 함께 쓴다.
// 줄기 하나를 연도 순 세로 연표로 그리고, 이어받은 관계는 글자와 겹치지 않게 왼쪽 여백에 호로 잇는다.
(() => {
  let data, posts = new Map();
  try {
    data = JSON.parse(document.getElementById('lineage-data').textContent);
    String(JSON.parse(document.getElementById('lineage-posts').textContent) || '').split(',').forEach(pair => {
      const [id, url] = pair.split('|'); if (id && url) posts.set(id.trim(), url.trim());
    });
  } catch { return; }
  const threads = data.threads || [], papers = data.papers || [];
  if (!threads.length) return;
  const byId = new Map(papers.map(p => [p.id, p]));
  const NS = 'http://www.w3.org/2000/svg';
  const query = new URLSearchParams(location.search);

  // 움직임: 기기에서 '움직임 줄이기'를 켰으면 위치 이동 없이 서서히 나타나기만 한다 (?motion=full|gentle|none 으로 시험)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion = ['full', 'gentle', 'none'].includes(query.get('motion')) ? query.get('motion') : (reduce ? 'gentle' : 'full');
  document.documentElement.classList.add('motion-' + motion);

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
  const byYear = (a, b) => a.year - b.year || a.id.localeCompare(b.id);
  const membersOf = thread => papers.filter(p => (p.threads || []).includes(thread.id)).sort(byYear);
  const reviewedIn = thread => membersOf(thread).filter(p => posts.has(p.id)).length;
  const span = list => { const y = list.map(p => p.year); return y.length ? Math.min(...y) + '–' + Math.max(...y) : ''; };

  // ── 줄기 하나를 그린다 ──
  function renderThread(host, thread, opts) {
    const all = membersOf(thread), inside = new Set(all.map(p => p.id));
    const edges = [];
    all.forEach(p => (p.builds_on || []).forEach(e => { if (inside.has(e.id)) edges.push({from: e.id, to: p.id, state: e.state === 'confirmed' ? 'confirmed' : 'expected'}); }));
    let rows = all;
    if (opts.limit && all.length > opts.limit) {            // 미리보기: 리뷰한 논문과 선이 있는 논문을 먼저 남긴다
      const linked = new Set(edges.flatMap(e => [e.from, e.to]));
      const rank = p => (posts.has(p.id) ? 0 : 2) + (linked.has(p.id) ? 0 : 1);
      rows = [...all].sort((a, b) => rank(a) - rank(b) || byYear(a, b)).slice(0, opts.limit).sort(byYear);
    }
    const shown = new Set(rows.map(p => p.id));
    const lines = edges.filter(e => shown.has(e.from) && shown.has(e.to));
    const wrap = el('div', 'lin' + (opts.compact ? ' is-compact' : '') + (lines.length ? '' : ' no-arcs') + (opts.animate ? ' is-playing' : ''));
    const arcs = svgEl('svg', {class: 'lin-arcs', 'aria-hidden': 'true'});
    const axis = el('span', 'lin-axis');
    const list = el('ol', 'lin-rows');
    const dots = new Map(), items = new Map();
    let year = null;
    rows.forEach((p, i) => {
      const url = posts.get(p.id);
      const li = el('li', 'lin-row ' + (url ? 'is-read' : 'is-plan'));
      li.id = opts.compact ? '' : 'paper-' + p.id; if (!li.id) li.removeAttribute('id');
      li.dataset.id = p.id; li.style.setProperty('--i', i);
      li.append(el('span', 'lin-year', p.year !== year ? p.year : ''));
      year = p.year;
      li.append(el('span', 'lin-gap'));
      const dot = el('span', 'lin-dot'); li.append(dot); dots.set(p.id, dot);
      const body = el('div', 'lin-body'), head = el('p', 'lin-head');
      let name;
      if (url) { name = el('a', 'lin-name', p.short); name.href = url; }
      else if (opts.compact && opts.mapUrl) { name = el('a', 'lin-name', p.short); name.href = opts.mapUrl + '?t=' + encodeURIComponent(thread.id) + '#paper-' + encodeURIComponent(p.id); }
      else name = el('span', 'lin-name', p.short);
      name.title = p.title + (p.venue ? ' (' + p.venue + ')' : '');
      head.append(name);
      if (p.venue) head.append(el('span', 'lin-venue', p.venue));
      if (url) head.append(el('span', 'lin-tag', '리뷰'));
      body.append(head);
      if (!opts.compact) {
        if (p.title && p.title !== p.short) body.append(el('p', 'lin-title', p.title));
        const why = (p.builds_on || []).filter(e => byId.has(e.id));
        if (why.length) {
          const ul = el('ul', 'lin-why');
          why.forEach(e => {
            const item = el('li', e.state === 'confirmed' ? 'is-confirmed' : 'is-expected');
            item.append(el('b', '', '← ' + byId.get(e.id).short), document.createTextNode(' ' + (e.why || '')));
            const notes = [];
            if (e.state !== 'confirmed') notes.push('읽기 전 예상');
            if (!inside.has(e.id)) notes.push('다른 줄기의 논문');
            if (notes.length) item.append(el('small', '', notes.join(' · ')));
            ul.append(item);
          });
          body.append(ul);
        }
      }
      li.append(body); list.append(li); items.set(p.id, li);
    });
    if (rows.length < all.length) {
      const more = el('li', 'lin-row lin-more'); more.style.setProperty('--i', rows.length);
      more.append(el('span', 'lin-year'), el('span', 'lin-gap'), el('span'));
      const a = el('a', 'lin-venue', '외 ' + (all.length - rows.length) + '편 더 보기'); if (opts.mapUrl) a.href = opts.mapUrl + '?t=' + encodeURIComponent(thread.id);
      more.append(a); list.append(more);
    }
    wrap.append(arcs, axis, list);
    host.textContent = ''; host.append(wrap);

    function draw() {
      const frame = wrap.getBoundingClientRect();
      const at = id => { const r = dots.get(id).getBoundingClientRect(); return {x: r.left - frame.left + r.width / 2, y: r.top - frame.top + r.height / 2, r: r.width / 2}; };
      const first = at(rows[0].id), last = at(rows[rows.length - 1].id);
      axis.style.left = (first.x - 1) + 'px'; axis.style.top = first.y + 'px'; axis.style.height = Math.max(0, last.y - first.y) + 'px';
      axis.style.setProperty('--span', Math.min(1600, rows.length * 90 + 300) + 'ms');
      arcs.textContent = '';
      const gutter = parseFloat(getComputedStyle(wrap).getPropertyValue('--gutter')) || 0;
      const index = new Map(rows.map((p, i) => [p.id, i]));
      // 짧은 호는 안쪽, 긴 호는 바깥쪽을 돌게 해서 서로 겹치지 않게 한다
      const reachOf = e => index.get(e.to) - index.get(e.from);
      const longest = Math.max(1, ...lines.map(reachOf)), inner = 16, outer = Math.max(inner, gutter - 6);
      [...lines].sort((a, b) => reachOf(a) - reachOf(b)).forEach(e => {
        const a = at(e.from), b = at(e.to), reach = reachOf(e);
        const x = a.x - a.r - 3, bulge = longest === 1 ? inner + 6 : inner + (outer - inner) * (reach - 1) / (longest - 1);
        const path = svgEl('path', {d: `M${x} ${a.y}C${x - bulge} ${a.y} ${x - bulge} ${b.y} ${x - 5} ${b.y}`, class: 'lin-arc is-' + e.state});
        if (e.state === 'confirmed') path.setAttribute('pathLength', '1');
        const tip = svgEl('path', {d: `M${x + 1} ${b.y}l-7 -4v8z`, class: 'lin-arc lin-tip is-' + e.state});
        [path, tip].forEach(s => { s.dataset.from = e.from; s.dataset.to = e.to; s.style.setProperty('--i', index.get(e.to)); arcs.append(s); });
      });
    }
    requestAnimationFrame(draw);
    let width = 0;
    if ('ResizeObserver' in window) new ResizeObserver(() => {
      if (Math.abs(wrap.clientWidth - width) < 2) return;
      const firstTime = !width; width = wrap.clientWidth;
      if (!firstTime) { wrap.classList.remove('is-playing'); draw(); }    // 폭이 바뀌면 선만 다시 그린다 (다시 재생하지 않음)
    }).observe(wrap);

    // 논문에 마우스를 올리면 그 논문과 이어진 선·논문만 진하게
    const light = id => {
      const kin = new Set([id]);
      lines.forEach(e => { if (e.from === id) kin.add(e.to); if (e.to === id) kin.add(e.from); });
      const on = Boolean(id) && kin.size > 1;
      wrap.classList.toggle('has-hot', on);
      items.forEach((li, key) => li.classList.toggle('is-kin', on && kin.has(key)));
      arcs.querySelectorAll('.lin-arc').forEach(s => s.classList.toggle('is-hot', on && (s.dataset.from === id || s.dataset.to === id)));
    };
    items.forEach((li, id) => {
      li.addEventListener('mouseenter', () => light(id)); li.addEventListener('mouseleave', () => light(''));
      li.addEventListener('focusin', () => light(id)); li.addEventListener('focusout', () => light(''));
    });
    return {rows, total: all.length, items};
  }

  // ── Notes 목록 위의 미리보기 ──
  document.querySelectorAll('[data-lineage-teaser]').forEach(root => {
    const $ = name => root.querySelector('[data-' + name + ']');
    const mapUrl = root.dataset.mapUrl;
    // 리뷰한 논문이 둘 이상인 줄기만, 많은 순서로
    let list = threads.map(t => ({t, n: reviewedIn(t)})).filter(x => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 6).map(x => x.t);
    if (!list.length) list = threads.slice(0, 1);
    const HOLD = 8000;
    let current = -1, stopped = false, timer = 0, swap = 0;
    function paint(i) {
      current = i;
      const thread = list[i], all = membersOf(thread);
      $('title').textContent = thread.name;
      $('about').textContent = thread.about || '';
      $('count').textContent = all.length + '편 · 리뷰 ' + reviewedIn(thread) + '편 · ' + span(all);
      $('link').href = mapUrl + '?t=' + encodeURIComponent(thread.id);
      [...$('tabs').children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      renderThread($('stage'), thread, {compact: true, limit: 8, mapUrl, animate: motion !== 'none'});
      root.classList.remove('is-leaving');
      const bar = $('bar'); bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
      clearTimeout(timer);
      if (motion === 'gentle' && list.length > 1 && !stopped) timer = setTimeout(tick, HOLD);
    }
    function tick() {                                       // '움직임 줄이기'에서는 막대 없이 시간으로 넘긴다
      if (stopped) return;
      if (document.hidden || root.matches(':hover, :focus-within')) { timer = setTimeout(tick, 1500); return; }
      show(current + 1);
    }
    function show(i) {
      const next = (i + list.length) % list.length;
      clearTimeout(swap); clearTimeout(timer);
      if (current < 0 || motion === 'none') { paint(next); return; }
      root.classList.add('is-leaving');
      swap = setTimeout(() => paint(next), 260);
    }
    list.forEach((thread, i) => {
      const b = el('button', '', thread.name); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => show(i)); $('tabs').append(b);
    });
    if (list.length > 1 && motion !== 'none') {
      root.dataset.auto = 'true';
      $('bar').addEventListener('animationend', () => { if (!stopped) { if (document.hidden) paint(current); else show(current + 1); } });
      const pause = $('pause'); pause.hidden = false;
      pause.addEventListener('click', () => {
        stopped = !stopped; root.dataset.stopped = String(stopped); pause.textContent = stopped ? '자동 넘김 켜기' : '자동 넘김 멈춤';
        clearTimeout(timer); if (!stopped) show(current + 1);
      });
    }
    root.hidden = false;
    paint(0);
  });

  // ── /notes/map/ 화면 ──
  document.querySelectorAll('[data-lineage-page]').forEach(root => {
    const $ = name => root.querySelector('[data-' + name + ']');
    const tabs = $('tabs'), threadView = $('thread-view'), allView = $('all-view');
    const threadName = new Map(threads.map(t => [t.id, t.name]));
    const setUrl = (search, hash) => { try { history.replaceState(null, '', location.pathname + search + (hash || '')); } catch { /* not essential */ } };

    function openThread(id, target) {
      const thread = threads.find(t => t.id === id) || threads[0], all = membersOf(thread);
      tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.thread === thread.id)));
      allView.hidden = true; threadView.hidden = false;
      $('title').textContent = thread.name; $('about').textContent = thread.about || '';
      $('count').textContent = all.length + '편 · 리뷰 ' + reviewedIn(thread) + '편 · ' + span(all);
      const drawn = renderThread($('host'), thread, {compact: false, animate: motion !== 'none'});
      setUrl('?t=' + encodeURIComponent(thread.id), target ? '#paper-' + target : '');
      if (target && drawn.items.has(target)) { const li = drawn.items.get(target); li.classList.add('is-target'); li.scrollIntoView({block: 'center'}); }
    }

    // 모든 논문: 검색해서 찾는 목록
    const allList = $('all-list'), search = $('query'), onlyRead = $('read-only');
    let built = false;
    function buildAll() {
      if (built) return; built = true;
      [...papers].sort((a, b) => b.year - a.year || a.short.localeCompare(b.short)).forEach(p => {
        const url = posts.get(p.id), li = el('li', 'all-row ' + (url ? 'is-read' : 'is-plan'));
        li.dataset.hay = [p.short, p.title, p.venue, ...(p.keywords || []), ...(p.threads || []).map(t => threadName.get(t) || '')].join(' ').toLowerCase();
        li.dataset.read = url ? '1' : '';
        const body = el('div'), head = el('p', 'lin-head');
        const name = url ? el('a', 'lin-name', p.short) : el('span', 'lin-name', p.short); if (url) name.href = url;
        head.append(name); if (p.venue) head.append(el('span', 'lin-venue', p.venue)); if (url) head.append(el('span', 'lin-tag', '리뷰'));
        body.append(head);
        if (p.title && p.title !== p.short) body.append(el('p', 'lin-title', p.title));
        const where = el('p', 'all-threads');
        (p.threads || []).forEach(t => { const b = el('button', 'link-button', threadName.get(t) || t); b.type = 'button'; b.addEventListener('click', () => openThread(t, p.id)); where.append(b); });
        body.append(where);
        li.append(el('span', 'lin-year', p.year), body); allList.append(li);
      });
    }
    function filterAll() {
      const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean), read = onlyRead.getAttribute('aria-pressed') === 'true';
      let n = 0;
      allList.querySelectorAll('.all-row').forEach(li => { const ok = (!read || li.dataset.read) && words.every(w => li.dataset.hay.includes(w)); li.hidden = !ok; if (ok) n++; });
      $('all-count').textContent = papers.length + '편 가운데 ' + n + '편';
      $('no-match').hidden = n > 0;
    }
    function openAll() {
      buildAll();
      tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.thread === '*')));
      threadView.hidden = true; allView.hidden = false; filterAll(); setUrl('?t=all');
    }
    search.addEventListener('input', filterAll);
    onlyRead.addEventListener('click', () => { onlyRead.setAttribute('aria-pressed', String(onlyRead.getAttribute('aria-pressed') !== 'true')); filterAll(); });

    threads.forEach(thread => {
      const b = el('button', '', thread.name); b.type = 'button'; b.dataset.thread = thread.id; b.setAttribute('aria-pressed', 'false');
      b.append(el('small', '', membersOf(thread).length));
      b.addEventListener('click', () => openThread(thread.id)); tabs.append(b);
    });
    const allTab = el('button', '', '모든 논문'); allTab.type = 'button'; allTab.dataset.thread = '*'; allTab.setAttribute('aria-pressed', 'false');
    allTab.append(el('small', '', papers.length)); allTab.addEventListener('click', openAll); tabs.append(allTab);

    const wanted = query.get('t'), target = decodeURIComponent(location.hash.replace(/^#paper-/, '').replace(/^#/, ''));
    root.querySelector('[data-control]').hidden = false;
    if (wanted === 'all') openAll();
    else if (wanted && threadName.has(wanted)) openThread(wanted, byId.has(target) ? target : '');
    else if (byId.has(target)) openThread((byId.get(target).threads || [threads[0].id])[0], target);
    else openThread(threads[0].id);
  });
})();
