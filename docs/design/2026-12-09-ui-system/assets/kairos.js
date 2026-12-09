/* Shared behaviour of the mock: sample data, shell, and every microinteraction. */
const K = (() => {
  const STATUS = { proposed: 'Proposal', backlog: 'Backlog', ready: 'Ready', in_progress: 'In progress', in_review: 'In review', done: 'Done', cancelled: 'Cancelled' };
  const t = (id, status, title, extra = {}) => ({ id, status, title, prio: 2, agent: null, met: 0, total: 1, labels: [], due: '', project: 'Kairos', epic: '', type: 'Feature', ...extra });
  const done = ['Set up the Docker volume', 'Create the SQLite schema', 'Chain the events with a hash', 'Add the owner account', 'Limit failed logins', 'Issue agent tokens', 'Serve the MCP endpoint', 'Add the orchestrator tools', 'Draw the app shell', 'Poll while the tab is visible', 'Style the login screen', 'Publish the demo seed'];
  const TASKS = [
    t('t01', 'proposed', 'Add a dark-mode toggle to the settings', { labels: ['ui'] }),
    t('t02', 'backlog', 'Export the board as CSV', { prio: 1, labels: ['ui', 'export'], due: '11 Dec', epic: 'Owner UI' }),
    t('t03', 'backlog', 'Write the onboarding guide', { total: 0, type: 'Chore', epic: 'Owner UI' }),
    t('t04', 'backlog', 'Investigate why the nightly export keeps timing out', { total: 0, project: 'Lab', type: 'Research' }),
    t('t05', 'ready', 'Show the queue size on every agent card', { labels: ['ui'], epic: 'Owner UI' }),
    t('t06', 'in_progress', 'Fix the login redirect loop', { prio: 0, agent: 'a1', met: 1, labels: ['auth'], type: 'Bug' }),
    t('t07', 'in_progress', 'Tidy the migration scripts', { agent: 'a2', due: '6 Dec', epic: 'Dogfood', type: 'Chore' }),
    t('t08', 'in_review', 'Rate-limit the token endpoint', { agent: 'a1', met: 3, total: 3, labels: ['security', 'api'], due: '9 Dec', epic: 'Owner UI' }),
    t('t10', 'cancelled', 'Try a different icon set'),
    t('t11', 'backlog', 'Document the session cookie', { blocked: 't06', type: 'Chore', epic: 'Owner UI' }),
    t('t12', 'backlog', 'Add a login e2e test', { blocked: 't06', labels: ['auth', 'tests'], epic: 'Owner UI' }),
    t('t13', 'backlog', 'Archive old events', { project: 'Lab', type: 'Chore' }),
    t('t14', 'ready', 'Collect the vocabulary list', { project: 'Lab', type: 'Research' }),
    ...done.map((title, i) => t(i ? `t${14 + i}` : 't09', 'done', title, { epic: 'Dogfood' })),
    t('t26', 'proposed', 'Warn before a token expires'),
  ];
  const AGENTS = [{ id: 'o1', kind: 'orchestrator' }, { id: 'a1', kind: 'agent', task: 't06', used: 1, limit: 3 }, { id: 'a2', kind: 'agent', task: 't07', used: 1, limit: 2 }];

  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, still() ? 0 : ms));
  const task = (id) => TASKS.find((x) => x.id === id);
  const url = (x) => `task.html?id=${x.id}`;

  const prio = (p) => `<span class="tag ${p < 2 ? `p${p}` : ''}">P${p}</span>`;
  const st = (s) => `<span class="st ${s}">${STATUS[s]}</span>`;
  const meter = (n, total) => (total ? `<span class="meter" role="img" aria-label="${n} of ${total} criteria met">${Array.from({ length: total }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>` : '');
  const avatar = (id) => `<span class="avatar ${AGENTS.find((a) => a.id === id)?.task ? 'working' : ''}" data-tip="${id}">${id.toUpperCase()}</span>`;
  const link = (x) => `<span class="id">${x.id}</span><a class="cut" href="${url(x)}" data-tip="${esc(x.title)}">${esc(x.title)}</a>`;

  /* ---------- dots ---------- */
  const GLYPHS = ['01110100011001110101110011000101110', '00100011000010000100001000010001110', '01110100010000100110010001000011111', '11110000010000101110000010000111110', '00010001100101010010111110001000010', '11111100001111000001000011000101110', '00110010001000011110100011000101110', '11111000010001000100010000100001000', '01110100011000101110100011000101110', '01110100011000101111000010001001100'];
  function digits(el, value) {
    const text = String(value);
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', text);
    if (el.children.length !== text.length) {
      el.innerHTML = [...text].map(() => `<svg viewBox="0 0 50 70" aria-hidden="true">${Array.from({ length: 35 }, (_, i) => `<circle cx="${5 + (i % 5) * 10}" cy="${5 + Math.floor(i / 5) * 10}" r="3.8" fill-opacity="0" style="transition-delay:${still() ? 0 : (i % 5) * 45 + Math.floor(i / 5) * 25}ms"/>`).join('')}</svg>`).join('');
      el.getBoundingClientRect();
    }
    requestAnimationFrame(() => [...text].forEach((d, n) => $$('circle', el.children[n]).forEach((c, i) => {
      const on = GLYPHS[d][i] === '1';
      c.classList.toggle('on', on);
      c.setAttribute('fill-opacity', on ? '1' : '0');
    })));
  }

  /* A burst of dots: the confirmation of a decision. */
  function burst(from, color = '#f5f5f5') {
    if (still()) return;
    const box = from.getBoundingClientRect();
    for (let i = 0; i < 22; i += 1) {
      const dot = document.createElement('i');
      const a = (i / 22) * Math.PI * 2;
      const d = 34 + (i % 4) * 14;
      dot.style.cssText = `position:fixed;z-index:70;left:${box.x + box.width / 2}px;top:${box.y + box.height / 2}px;width:${3 + (i % 3)}px;height:${3 + (i % 3)}px;border-radius:50%;background:${color};pointer-events:none`;
      document.body.append(dot);
      dot.animate([{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d * 1.6}px,${Math.sin(a) * d}px)`, opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.1,.7,.3,1)' }).onfinish = () => dot.remove();
    }
  }

  /* Particle ribbon: gathers once, then moves only when the pointer pushes it. */
  function ribbon(host) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.prepend(canvas);
    const ctx = canvas.getContext('2d');
    const rnd = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
    let w = 0, h = 0, dots = [], raf = 0, mouse = null;
    const build = () => {
      const words = [...host.children].filter((el) => el !== canvas).map((el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect().right; });
      const left = words.length ? Math.max(...words) - host.getBoundingClientRect().left + 24 : 0;
      canvas.style.width = `${Math.max(0, host.clientWidth - left)}px`;
      const r = devicePixelRatio || 1;
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * r; canvas.height = h * r; ctx.setTransform(r, 0, 0, r, 0, 0);
      dots = Array.from({ length: 1800 }, (_, i) => {
        const u = rnd(i), spread = (rnd(i + 7000) - 0.5) * 2, thick = 4 + 20 * Math.abs(Math.sin(u * 7 + 1));
        const x = u * w, y = h / 2 + Math.sin(u * 11) * h * 0.24 + spread ** 3 * thick;
        return { hx: x, hy: y, x: still() ? x : x + (rnd(i + 1) - 0.5) * 90, y: still() ? y : rnd(i + 2) * h, a: 0.12 + (1 - Math.abs(spread)) * 0.6, s: rnd(i + 3000) > 0.96 ? 2.4 : 1.2 };
      });
      run();
    };
    const frame = () => {
      let moving = false;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#f5f5f5';
      for (const d of dots) {
        let tx = d.hx, ty = d.hy;
        if (mouse) {
          const dx = d.hx - mouse.x, dy = d.hy - mouse.y, far = Math.hypot(dx, dy);
          if (far < 60) { const push = (60 - far) / (far || 1); tx += dx * push; ty += dy * push; }
        }
        d.x += (tx - d.x) * 0.12; d.y += (ty - d.y) * 0.12;
        if (Math.abs(tx - d.x) + Math.abs(ty - d.y) > 0.4) moving = true;
        ctx.globalAlpha = d.a; ctx.fillRect(d.x, d.y, d.s, d.s);
      }
      raf = moving ? requestAnimationFrame(frame) : 0;
    };
    const run = () => { if (!raf) raf = requestAnimationFrame(frame); };
    new ResizeObserver(build).observe(host);
    document.fonts.ready.then(build);
    if (!still()) {
      host.addEventListener('pointermove', (e) => { const b = canvas.getBoundingClientRect(); mouse = { x: e.clientX - b.x, y: e.clientY - b.y }; run(); });
      host.addEventListener('pointerleave', () => { mouse = null; run(); });
    }
  }

  /* ---------- controls ---------- */
  function seg(el, onPick) {
    const marker = document.createElement('span');
    marker.className = 'marker';
    el.prepend(marker);
    const move = () => {
      const b = $('[aria-pressed="true"]', el);
      Object.assign(marker.style, { width: `${b.offsetWidth}px`, height: `${b.offsetHeight}px`, transform: `translate(${b.offsetLeft}px,${b.offsetTop}px)` });
    };
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      $$('button', el).forEach((x) => x.setAttribute('aria-pressed', x === b));
      move();
      onPick(b.dataset.v);
    });
    new ResizeObserver(move).observe(el);
  }

  function toast(text, tone = 'var(--green)') {
    let box = $('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.append(box); }
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span class="sd" style="background:${tone};border-color:${tone}"></span>${esc(text)}`;
    box.append(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 200); }, 3200);
  }

  /* A dialog with a form. Resolves with the form data, or null when dismissed. */
  function ask({ title, body = '', ok = 'Confirm', cancel = 'Cancel', tone = 'primary', needs = null }) {
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'overlay';
      d.innerHTML = `<form method="dialog" class="dialog-in form"><h3>${esc(title)}</h3>${body}<div class="actions">${cancel ? `<button class="btn ghost" value="no" formnovalidate>${cancel}</button>` : ''}<button class="btn ${tone}" value="yes">${ok}</button></div></form>`;
      document.body.append(d);
      const go = $('button[value="yes"]', d);
      const check = () => { go.disabled = needs ? !$(`[name="${needs}"]`, d).value.trim() : false; };
      d.addEventListener('input', check);
      check();
      d.addEventListener('close', () => {
        resolve(d.returnValue === 'yes' ? new FormData($('form', d)) : null);
        setTimeout(() => d.remove(), 250);
      });
      d.showModal();
    });
  }

  async function busy(button, ms = 450) {
    button.classList.add('busy');
    await wait(ms);
    button.classList.remove('busy');
  }

  /* An element leaves its list: slides out, then the gap closes. */
  async function leave(el) {
    el.style.height = `${el.offsetHeight}px`;
    el.getBoundingClientRect();
    el.classList.add('leaving');
    el.style.height = '0px';
    el.style.paddingBlock = '0';
    await wait(380);
    el.remove();
  }

  function menu(anchor, items) {
    $('.menu')?.remove();
    const m = document.createElement('div');
    m.className = 'menu';
    items.forEach(([label, run]) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = () => { m.remove(); run(); };
      m.append(b);
    });
    document.body.append(m);
    const r = anchor.getBoundingClientRect();
    m.style.left = `${Math.min(r.left, innerWidth - 220) + scrollX}px`;
    m.style.top = `${r.bottom + 4 + scrollY}px`;
    $('button', m).focus();
    const close = (e) => {
      if (e.type === 'keydown' ? e.key !== 'Escape' : m.contains(e.target)) return;
      m.remove();
      removeEventListener('pointerdown', close);
      removeEventListener('keydown', close);
    };
    addEventListener('pointerdown', close);
    addEventListener('keydown', close);
  }

  /* ---------- search palette ---------- */
  function palette() {
    if ($('dialog.palette')) return;
    const all = [
      ...TASKS.map((x) => ({ kind: 'Task', id: x.id, title: x.title, href: url(x), extra: x.labels.join(' ') })),
      ...['Kairos', 'Lab'].map((p) => ({ kind: 'Project', id: p.toLowerCase(), title: p, href: 'board.html', extra: '' })),
      ...AGENTS.map((a) => ({ kind: 'Agent', id: a.id, title: a.id, href: 'agents.html', extra: a.kind })),
    ];
    const waiting = ['t06', 't08'];
    const d = document.createElement('dialog');
    d.className = 'overlay palette';
    d.setAttribute('aria-label', 'Search');
    d.innerHTML = '<div style="padding:12px"><input class="field" placeholder="Id, title or label" aria-label="Search tasks, projects and agents" autocomplete="off"></div><p class="label" style="padding:0 16px 8px"></p><ul></ul><p class="keys"><kbd>↑</kbd> <kbd>↓</kbd> move · <kbd>Enter</kbd> open · <kbd>Esc</kbd> close</p>';
    document.body.append(d);
    const input = $('input', d), list = $('ul', d);
    let at = 0;
    const select = () => $$('a', list).forEach((a, i) => { a.setAttribute('aria-selected', i === at); if (i === at) a.scrollIntoView({ block: 'nearest' }); });
    const render = () => {
      const q = input.value.trim().toLowerCase();
      const hits = q ? all.filter((x) => `${x.id} ${x.title} ${x.extra}`.toLowerCase().includes(q)).slice(0, 12) : all.filter((x) => waiting.includes(x.id));
      const mark = (text) => { const i = q ? text.toLowerCase().indexOf(q) : -1; return i < 0 ? esc(text) : `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`; };
      $('.label', d).textContent = q ? `Results · ${hits.length}` : 'Waiting for you';
      list.innerHTML = hits.map((x) => `<li><a href="${x.href}"><span class="id">${mark(x.id)}</span><span class="grow cut">${mark(x.title)}</span><span class="tag kind">${x.kind}</span></a></li>`).join('') || '<li class="empty" style="padding:16px">Nothing matches.</li>';
      at = 0;
      select();
    };
    input.addEventListener('input', render);
    d.addEventListener('keydown', (e) => {
      const links = $$('a', list);
      if (!links.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length; select(); }
      if (e.key === 'Enter') { e.preventDefault(); links[at].click(); }
    });
    list.addEventListener('pointermove', (e) => { const i = $$('a', list).indexOf(e.target.closest('a')); if (i >= 0 && i !== at) { at = i; select(); } });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => setTimeout(() => d.remove(), 200));
    render();
    d.showModal();
  }

  /* ---------- shell ---------- */
  const icon = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    dashboard: '<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>',
    kanban: '<path d="M6 4v16M12 4v11M18 4v7"/>',
    agents: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    others: '<path d="M5 7h9M18 7h1M5 17h3M12 17h7"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>',
  };
  function sphere() {
    let out = '';
    for (let i = 0; i < 130; i += 1) {
      const y = 1 - (i / 129) * 2, ring = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5)), z = Math.sin(a) * ring;
      if (z > -0.1) out += `<circle cx="${Math.cos(a) * ring * 17}" cy="${y * 17}" r="${0.5 + Math.max(z, 0) * 0.9}" opacity="${0.35 + Math.max(z, 0) * 0.65}"/>`;
    }
    return `<svg viewBox="-20 -20 40 40" width="36" height="36" fill="currentColor" aria-hidden="true">${out}</svg>`;
  }
  function shell() {
    const side = $('[data-shell]');
    if (!side) return;
    const here = side.dataset.shell;
    const item = (key, label, href, extra = '') => `<a class="nav-link" href="${href}" ${here === key ? 'aria-current="page"' : ''}>${icon(ICONS[key])}<span class="grow">${label}</span>${extra}</a>`;
    side.className = 'sidebar';
    side.innerHTML = `<a class="brand" href="index.html">${sphere()}<div><strong>Kairos</strong><span>Owner · localhost</span></div></a>
      <button class="nav-link" id="search" style="border:1px dotted var(--line-strong)">${icon(ICONS.search)}<span class="grow">Search</span><kbd>Ctrl K</kbd></button>
      <nav class="nav" aria-label="Main">${item('dashboard', 'Dashboard', 'dashboard.html', '<span class="badge" id="pending">4</span>')}${item('kanban', 'Kanban', 'kanban.html')}${item('agents', 'Agents', 'agents.html')}${item('others', 'Others', 'others.html')}</nav>
      <div class="nav"><h2 class="label">Projects</h2><a class="nav-link" href="board.html"><span class="avatar">K</span><span class="grow">Kairos</span><span class="dim small">23</span></a><a class="nav-link" href="kanban.html"><span class="avatar">L</span><span class="grow">Lab</span><span class="dim small">3</span></a></div>
      <div class="nav"><h2 class="label">Agents</h2>${AGENTS.map((a) => `<a class="nav-link" href="agents.html" data-tip="${a.id}, ${a.task ? `working on ${a.task}` : 'no task'}">${avatar(a.id)}<span class="grow">${a.id}</span><span class="id">${a.task || ''}</span></a>`).join('')}</div>
      <div class="side-foot"><span class="st done" id="sync">Synced 0 s ago</span><a class="btn sm" href="login.html">Log out</a></div>`;
    $('#search', side).onclick = palette;
    let s = 0;
    setInterval(() => { s = (s + 1) % 15; $('#sync').textContent = `Synced ${s} s ago`; }, 1000);
  }

  function tooltips() {
    let tip = null, timer = 0;
    const hide = () => { clearTimeout(timer); tip?.remove(); tip = null; };
    const show = (e) => {
      const el = e.target.closest?.('[data-tip]');
      hide();
      if (!el || (el.classList.contains('cut') && el.scrollWidth <= el.clientWidth)) return;
      timer = setTimeout(() => {
        tip = document.createElement('div');
        tip.className = 'tip';
        tip.textContent = el.dataset.tip;
        (el.closest('dialog') || document.body).append(tip);
        const r = el.getBoundingClientRect();
        tip.style.left = `${Math.max(8, Math.min(r.left, innerWidth - tip.offsetWidth - 8))}px`;
        tip.style.top = `${r.bottom + 6}px`;
      }, 350);
    };
    addEventListener('pointerover', show);
    addEventListener('focusin', show);
    addEventListener('pointerdown', hide);
    addEventListener('scroll', hide, true);
  }

  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); } });
  addEventListener('DOMContentLoaded', () => {
    shell();
    tooltips();
    $$('.title[data-ribbon]').forEach(ribbon);
    $$('main > *, [data-enter]').forEach((el, i) => { el.classList.add('enter'); el.style.setProperty('--i', Math.min(i, 8)); el.addEventListener('animationend', (e) => { if (e.target === el) el.classList.remove('enter'); }); });
  });

  return { STATUS, TASKS, AGENTS, $, $$, esc, task, url, prio, st, meter, avatar, link, digits, burst, seg, toast, ask, busy, leave, menu, wait };
})();
