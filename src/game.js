// Economy, production buildings, orders, saving and the management panels.
export const ITEMS = {
  wheat:  { name: 'Wheat',   value: 1 },
  feed:   { name: 'Feed',    value: 2 },
  egg:    { name: 'Eggs',    value: 4 },
  bread:  { name: 'Bread',   value: 9 },
  cookie: { name: 'Cookies', value: 10 },
  cake:   { name: 'Cake',    value: 26 },
};

export const ICONS = {
  wheat: `<svg viewBox="0 0 24 24"><path d="M12 22V6" stroke="#9a7a2c" stroke-width="1.6" fill="none" stroke-linecap="round"/><g fill="#f2c14e" stroke="#b8892a" stroke-width=".6"><ellipse cx="12" cy="4.5" rx="1.7" ry="2.6"/><ellipse cx="9.4" cy="8.5" rx="1.6" ry="2.5" transform="rotate(-30 9.4 8.5)"/><ellipse cx="14.6" cy="8.5" rx="1.6" ry="2.5" transform="rotate(30 14.6 8.5)"/><ellipse cx="9.4" cy="13" rx="1.6" ry="2.5" transform="rotate(-30 9.4 13)"/><ellipse cx="14.6" cy="13" rx="1.6" ry="2.5" transform="rotate(30 14.6 13)"/></g></svg>`,
  feed: `<svg viewBox="0 0 24 24"><path d="M7 7c-2 4-3 9-1 13 3 2 9 2 12 0 2-4 1-9-1-13z" fill="#d9bf8c" stroke="#8a6a3a" stroke-width="1"/><path d="M8 7l2-3h4l2 3z" fill="#c4a56e" stroke="#8a6a3a" stroke-width="1"/><path d="M8.5 7h7" stroke="#6b4a2a" stroke-width="1.4"/><circle cx="12" cy="14" r="2.4" fill="#7fae4a"/></svg>`,
  egg: `<svg viewBox="0 0 24 24"><ellipse cx="12" cy="13.5" rx="6.2" ry="7.8" fill="#fbf3e4" stroke="#c9b28a" stroke-width="1"/><ellipse cx="9.8" cy="10.5" rx="1.6" ry="2.4" fill="#fff" opacity=".8"/></svg>`,
  bread: `<svg viewBox="0 0 24 24"><path d="M3 15c0-5 4-8 9-8s9 3 9 8c0 2-1 3-3 3H6c-2 0-3-1-3-3z" fill="#d79a4e" stroke="#8a5a2a" stroke-width="1"/><path d="M8 10l2 4M12 9l2 4M16 10l1.5 3.5" stroke="#f3d29a" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  cookie: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="#e0b06a" stroke="#9a6a32" stroke-width="1"/><g fill="#5a3418"><circle cx="9" cy="9" r="1.3"/><circle cx="14.5" cy="10" r="1.1"/><circle cx="11" cy="14.5" r="1.3"/><circle cx="15.5" cy="15" r="1"/></g></svg>`,
  cake: `<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="9" rx="2" fill="#f6d3dc" stroke="#b9707f" stroke-width="1"/><path d="M4 14c2 1.5 4-1 6 .5s4-1 6 .5 4-1 4-1" stroke="#fff" stroke-width="1.6" fill="none"/><rect x="11" y="5" width="2" height="6" fill="#fff3c4" stroke="#c9a14e" stroke-width=".6"/><path d="M12 2.5c1 1 1 2 0 2.6-1-.6-1-1.6 0-2.6z" fill="#ff9b3d"/></svg>`,
  coin: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#f4c542" stroke="#b8860b" stroke-width="1.2"/><circle cx="12" cy="12" r="6" fill="none" stroke="#fff3b0" stroke-width="1.2" opacity=".8"/><path d="M12 8v8M10 10h3.2a1.6 1.6 0 010 3.2H10.8a1.6 1.6 0 000 3.2H14" stroke="#9a6d06" stroke-width="1.3" fill="none" stroke-linecap="round" transform="translate(0 -1.6) scale(1 .9)"/></svg>`,
  star: `<svg viewBox="0 0 24 24"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" fill="#7cc6ff" stroke="#3a7fb8" stroke-width="1"/></svg>`,
  hen: `<svg viewBox="0 0 24 24"><ellipse cx="11" cy="14" rx="7" ry="5.5" fill="#fbf7ef" stroke="#b9a582" stroke-width="1"/><circle cx="16.5" cy="8.5" r="3" fill="#fbf7ef" stroke="#b9a582" stroke-width="1"/><path d="M15.5 5.2l1-1.6 1 1.6 1-1.4.4 2" fill="#e0362c"/><path d="M19.4 8.6l2 .6-2 .7z" fill="#f2a33a"/><circle cx="17.2" cy="8.2" r=".6"/></svg>`,
};

const RECIPES = {
  mill:   [{ out: 'feed', n: 3, need: { wheat: 2 }, time: 15, lvl: 1 }],
  bakery: [
    { out: 'bread',  n: 1, need: { wheat: 3 },          time: 25, lvl: 1 },
    { out: 'cookie', n: 2, need: { wheat: 1, egg: 1 },  time: 35, lvl: 2 },
    { out: 'cake',   n: 1, need: { wheat: 2, egg: 2 },  time: 55, lvl: 3 },
  ],
};
const GROW_TIME = 40, LAY_TIME = 30, MAX_PLOTS = 6, MAX_HENS = 6, QUEUE = 3;

const TUTORIAL = [
  { text: 'Walk to the <b>wheat field</b> and harvest the golden wheat.', target: 'field' },
  { text: 'Plant new seeds in the empty plots of the <b>wheat field</b>.', target: 'field' },
  { text: 'Grind wheat into feed at the <b>Feed Mill</b> windmill.', target: 'mill' },
  { text: 'Feed the hens at the <b>Chicken Coop</b>.', target: 'coop' },
  { text: 'Bake a loaf of bread at the <b>Bakery</b>.', target: 'bakery' },
  { text: 'Deliver an order at the <b>Market</b> for coins.', target: 'market' },
  { text: 'Tap <b>Map</b> to see your whole village from above.', target: null },
];

const now = () => Date.now() / 1000;
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`; };
const xpNeed = (l) => 20 + l * 25;
const icon = (k, cls = 'ic') => `<span class="${cls}">${ICONS[k]}</span>`;

const SAVE_KEY = 'meadowvale-save-v1';
function defaultState() {
  const t = now();
  return {
    coins: 30, xp: 0, level: 1,
    inv: { wheat: 4, feed: 0, egg: 0, bread: 0, cookie: 0, cake: 0 },
    plots: Array.from({ length: MAX_PLOTS }, (_, i) => ({ owned: i < 4, planted: i < 2 ? t - GROW_TIME - 1 : null })),
    hens: Array.from({ length: MAX_HENS }, (_, i) => ({ owned: i < 3, fedAt: null })),
    queues: { mill: [], bakery: [] },
    orders: [], tut: 0, made: 0, created: t,
  };
}

export function createGame(ui) {
  let S;
  try { S = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { S = null; }
  if (!S || !S.inv) S = defaultState();
  const listeners = [];
  const emit = (type, data) => listeners.forEach((f) => f(type, data));

  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* storage may be unavailable */ } }

  // ------------------------------------------------ helpers
  const unlocked = () => Object.keys(ITEMS).filter((k) => {
    if (k === 'cookie') return S.level >= 2;
    if (k === 'cake') return S.level >= 3;
    return true;
  });
  function addXP(n) {
    S.xp += n;
    while (S.xp >= xpNeed(S.level)) { S.xp -= xpNeed(S.level); S.level++; emit('levelup', S.level); }
  }
  function has(need) { return Object.entries(need).every(([k, v]) => S.inv[k] >= v); }
  function take(need) { for (const [k, v] of Object.entries(need)) S.inv[k] -= v; }
  function advanceTut(step) { if (S.tut === step) { S.tut++; emit('tut', S.tut); } }

  function makeOrder() {
    const pool = unlocked().filter((k) => k !== 'wheat' || S.level < 3);
    const items = {};
    const kinds = 1 + Math.floor(Math.random() * Math.min(3, 1 + Math.floor(S.level / 2)));
    for (let i = 0; i < kinds; i++) {
      const k = pool[Math.floor(Math.random() * pool.length)];
      const max = ITEMS[k].value > 15 ? 1 : ITEMS[k].value > 5 ? 2 : 4;
      items[k] = (items[k] || 0) + 1 + Math.floor(Math.random() * max);
    }
    const base = Object.entries(items).reduce((a, [k, v]) => a + ITEMS[k].value * v, 0);
    const names = ['Old Tom', 'Mira', 'The Innkeeper', 'Pip & Posy', 'Farmer Hale', 'Granny Wren', 'Baker\'s guild', 'Little Juno'];
    return { id: Math.random().toString(36).slice(2), who: names[Math.floor(Math.random() * names.length)], items, coins: Math.round(base * 1.6 + 4), xp: Math.round(base * 0.8 + 3) };
  }
  while (S.orders.length < 3) S.orders.push(makeOrder());

  // ------------------------------------------------ actions
  const A = {
    plant(i) {
      const p = S.plots[i]; if (!p.owned || p.planted) return;
      p.planted = now(); advanceTut(1); emit('sfx', 'plant');
    },
    plantAll() { S.plots.forEach((p, i) => { if (p.owned && !p.planted) A.plant(i); }); },
    harvest(i) {
      const p = S.plots[i]; if (!p.planted || now() - p.planted < GROW_TIME) return;
      p.planted = null; S.inv.wheat += 2; addXP(1); advanceTut(0);
      emit('gain', { item: 'wheat', n: 2 });
    },
    harvestAll() { let n = 0; S.plots.forEach((p, i) => { if (p.planted && now() - p.planted >= GROW_TIME) { A.harvest(i); n++; } }); return n; },
    make(b, ri) {
      const r = RECIPES[b][ri]; const q = S.queues[b];
      if (S.level < r.lvl || q.length >= QUEUE || !has(r.need)) return;
      take(r.need);
      const start = Math.max(now(), q.length ? q[q.length - 1].end : 0);
      q.push({ out: r.out, n: r.n, start, end: start + r.time });
      if (b === 'mill') advanceTut(2);
      if (b === 'bakery' && r.out === 'bread') advanceTut(4);
      emit('sfx', 'start');
    },
    collect(b) {
      const q = S.queues[b]; const t = now();
      let got = 0;
      while (q.length && q[0].end <= t) { const j = q.shift(); S.inv[j.out] += j.n; addXP(Math.ceil(ITEMS[j.out].value * j.n * 0.5)); got++; emit('gain', { item: j.out, n: j.n }); }
      return got;
    },
    feed(i) {
      const h = S.hens[i]; if (!h.owned || h.fedAt || S.inv.feed < 1) return;
      S.inv.feed--; h.fedAt = now(); advanceTut(3); emit('sfx', 'cluck');
    },
    feedAll() { S.hens.forEach((h, i) => A.feed(i)); },
    collectEggs() {
      let n = 0; const t = now();
      S.hens.forEach((h) => { if (h.fedAt && t - h.fedAt >= LAY_TIME) { h.fedAt = null; n++; } });
      if (n) { S.inv.egg += n; addXP(n * 2); emit('gain', { item: 'egg', n }); }
    },
    deliver(id) {
      const o = S.orders.find((x) => x.id === id); if (!o || !has(o.items)) return;
      take(o.items); S.coins += o.coins; addXP(o.xp); S.made++;
      S.orders = S.orders.map((x) => (x.id === id ? makeOrder() : x));
      advanceTut(5);
      emit('gain', { item: 'coin', n: o.coins });
    },
    skip(id) { S.orders = S.orders.map((x) => (x.id === id ? makeOrder() : x)); },
    sell(k) { if (S.inv[k] < 1) return; S.inv[k]--; S.coins += ITEMS[k].value; emit('gain', { item: 'coin', n: ITEMS[k].value }); },
    buyPlot() {
      const i = S.plots.findIndex((p) => !p.owned); if (i < 0) return;
      const cost = plotCost(); if (S.coins < cost) return;
      S.coins -= cost; S.plots[i].owned = true; emit('sfx', 'build');
    },
    buyHen() {
      const i = S.hens.findIndex((h) => !h.owned); if (i < 0) return;
      const cost = henCost(); if (S.coins < cost) return;
      S.coins -= cost; S.hens[i].owned = true; emit('sfx', 'cluck');
    },
    reset() { S = defaultState(); while (S.orders.length < 3) S.orders.push(makeOrder()); },
  };
  const plotCost = () => 40 + (S.plots.filter((p) => p.owned).length - 4) * 35;
  const henCost = () => 50 + (S.hens.filter((h) => h.owned).length - 3) * 40;

  // ------------------------------------------------ status (map labels & world)
  function status(id) {
    const t = now();
    if (id === 'field') {
      const owned = S.plots.filter((p) => p.owned);
      const ready = owned.filter((p) => p.planted && t - p.planted >= GROW_TIME).length;
      const growing = owned.filter((p) => p.planted && t - p.planted < GROW_TIME);
      const empty = owned.filter((p) => !p.planted).length;
      const soonest = growing.reduce((m, p) => Math.min(m, GROW_TIME - (t - p.planted)), 1e9);
      const pct = growing.length ? 1 - soonest / GROW_TIME : ready ? 1 : 0;
      const parts = [];
      if (ready) parts.push(`${ready} ready`);
      if (growing.length) parts.push(`${growing.length} growing`);
      if (empty) parts.push(`${empty} empty`);
      return { line: parts.join(' · ') || 'Idle', ready: ready > 0, idle: empty > 0 && !growing.length && !ready, pct, eta: growing.length ? soonest : 0 };
    }
    if (id === 'mill' || id === 'bakery') {
      const q = S.queues[id];
      const ready = q.filter((j) => j.end <= t).length;
      const active = q.find((j) => j.end > t);
      if (!q.length) return { line: 'Idle — tap to produce', idle: true, pct: 0 };
      const line = [ready ? `${ready} ready` : '', active ? `${ITEMS[active.out].name} ${fmt(active.end - t)}` : ''].filter(Boolean).join(' · ');
      return { line, ready: ready > 0, busy: !!active, pct: active ? (t - active.start) / (active.end - active.start) : 1, eta: active ? active.end - t : 0 };
    }
    if (id === 'coop') {
      const hens = S.hens.filter((h) => h.owned);
      const ready = hens.filter((h) => h.fedAt && t - h.fedAt >= LAY_TIME).length;
      const laying = hens.filter((h) => h.fedAt && t - h.fedAt < LAY_TIME);
      const hungry = hens.filter((h) => !h.fedAt).length;
      const soonest = laying.reduce((m, h) => Math.min(m, LAY_TIME - (t - h.fedAt)), 1e9);
      const parts = [];
      if (ready) parts.push(`${ready} eggs`);
      if (laying.length) parts.push(`${laying.length} laying`);
      if (hungry) parts.push(`${hungry} hungry`);
      return { line: parts.join(' · '), ready: ready > 0, idle: hungry === hens.length, pct: laying.length ? 1 - soonest / LAY_TIME : ready ? 1 : 0, eta: laying.length ? soonest : 0 };
    }
    if (id === 'market') {
      const can = S.orders.filter((o) => has(o.items)).length;
      return { line: can ? `${can} order${can > 1 ? 's' : ''} ready to deliver` : `${S.orders.length} orders waiting`, ready: can > 0, pct: 0 };
    }
    if (id === 'farmhouse') return { line: `Level ${S.level} · ${S.made} orders delivered`, pct: S.xp / xpNeed(S.level) };
    return { line: '' };
  }

  // ------------------------------------------------ HUD
  function renderHUD() {
    ui.coins.innerHTML = `${icon('coin')}<b>${S.coins}</b>`;
    ui.level.innerHTML = `${icon('star')}<b>${S.level}</b><i style="--p:${(S.xp / xpNeed(S.level)) * 100}%"></i>`;
    ui.inv.innerHTML = unlocked().map((k) => `<span class="chip sm">${icon(k)}<b>${S.inv[k]}</b></span>`).join('');
    const step = TUTORIAL[S.tut];
    ui.hint.innerHTML = step ? step.text : '';
    ui.hint.hidden = !step;
  }

  // ------------------------------------------------ panels
  const need = (n) => Object.entries(n).map(([k, v]) => `<span class="need ${S.inv[k] >= v ? '' : 'short'}">${icon(k)}${v}</span>`).join('');
  const bar = (p) => `<span class="bar"><i style="width:${Math.max(0, Math.min(1, p)) * 100}%"></i></span>`;

  function panelHTML(id) {
    const t = now();
    if (id === 'field') {
      const cells = S.plots.map((p, i) => {
        if (!p.owned) return `<div class="plot locked"><span>Locked</span><small>Buy at the Farmhouse</small></div>`;
        if (!p.planted) return `<button class="plot" data-a="plant" data-i="${i}">${icon('wheat')}<span>Plant</span><small>free seeds</small></button>`;
        const g = (t - p.planted) / GROW_TIME;
        if (g >= 1) return `<button class="plot ready" data-a="harvest" data-i="${i}">${icon('wheat')}<span>Harvest</span><small>+2 wheat</small></button>`;
        return `<div class="plot growing">${icon('wheat', 'ic grow')}<span>${fmt(GROW_TIME - (t - p.planted))}</span>${bar(g)}</div>`;
      }).join('');
      return `<p class="lead">Golden wheat feeds the whole village. Each plot gives 2 wheat after ${GROW_TIME}s.</p>
        <div class="plots">${cells}</div>
        <div class="row"><button class="btn" data-a="plantAll">Plant all</button><button class="btn primary" data-a="harvestAll">Harvest all</button></div>`;
    }
    if (id === 'mill' || id === 'bakery') {
      const q = S.queues[id];
      const recipes = RECIPES[id].map((r, ri) => {
        const locked = S.level < r.lvl;
        const ok = !locked && has(r.need) && q.length < QUEUE;
        return `<div class="recipe ${locked ? 'locked' : ''}">${icon(r.out, 'ic big')}<div class="rinfo"><b>${r.n > 1 ? r.n + '× ' : ''}${ITEMS[r.out].name}</b><span class="needs">${locked ? `Unlocks at level ${r.lvl}` : need(r.need) + `<span class="time">${fmt(r.time)}</span>`}</span></div>
          <button class="btn ${ok ? 'primary' : ''}" data-a="make" data-b="${id}" data-i="${ri}" ${ok ? '' : 'disabled'}>Make</button></div>`;
      }).join('');
      const slots = Array.from({ length: QUEUE }, (_, i) => {
        const j = q[i];
        if (!j) return `<div class="slot empty"></div>`;
        if (j.end <= t) return `<div class="slot done">${icon(j.out)}<small>Ready</small></div>`;
        const p = t < j.start ? 0 : (t - j.start) / (j.end - j.start);
        return `<div class="slot">${icon(j.out)}<small>${t < j.start ? 'queued' : fmt(j.end - t)}</small>${bar(p)}</div>`;
      }).join('');
      const ready = q.filter((j) => j.end <= t).length;
      const blurb = id === 'mill' ? 'The old windmill grinds wheat into chicken feed. Its sails turn while it works.' : 'Warm ovens, flour in the air. Bake goods for the market orders.';
      return `<p class="lead">${blurb}</p>${recipes}<h4>Production</h4><div class="slots">${slots}</div>
        <div class="row"><button class="btn primary" data-a="collect" data-b="${id}" ${ready ? '' : 'disabled'}>Collect ${ready ? ready : ''}</button></div>`;
    }
    if (id === 'coop') {
      const hens = S.hens.map((h, i) => {
        if (!h.owned) return '';
        if (!h.fedAt) return `<button class="hen" data-a="feed" data-i="${i}" ${S.inv.feed ? '' : 'disabled'}>${icon('hen')}<span>Hungry</span><small>${icon('feed', 'ic xs')}1 feed</small></button>`;
        const g = (t - h.fedAt) / LAY_TIME;
        if (g >= 1) return `<button class="hen ready" data-a="collectEggs">${icon('egg')}<span>Egg!</span><small>collect</small></button>`;
        return `<div class="hen">${icon('hen')}<span>${fmt(LAY_TIME - (t - h.fedAt))}</span>${bar(g)}</div>`;
      }).join('');
      return `<p class="lead">Happy hens lay one egg for every scoop of feed (${LAY_TIME}s).</p><div class="plots">${hens}</div>
        <div class="row"><button class="btn" data-a="feedAll" ${S.inv.feed ? '' : 'disabled'}>Feed all</button><button class="btn primary" data-a="collectEggs">Collect eggs</button></div>`;
    }
    if (id === 'market') {
      const orders = S.orders.map((o) => {
        const ok = has(o.items);
        return `<div class="order ${ok ? 'ok' : ''}"><div class="who">${o.who}</div><div class="needs">${need(o.items)}</div>
          <div class="reward">${icon('coin', 'ic xs')}${o.coins} ${icon('star', 'ic xs')}${o.xp}</div>
          <div class="row tight"><button class="btn ${ok ? 'primary' : ''}" data-a="deliver" data-id="${o.id}" ${ok ? '' : 'disabled'}>Deliver</button><button class="btn ghost" data-a="skip" data-id="${o.id}" aria-label="New order">↻</button></div></div>`;
      }).join('');
      const sell = unlocked().map((k) => `<button class="sell" data-a="sell" data-k="${k}" ${S.inv[k] ? '' : 'disabled'}>${icon(k)}<b>${S.inv[k]}</b><small>+${ITEMS[k].value}</small></button>`).join('');
      return `<p class="lead">Villagers pin their orders to the board. Orders pay much better than selling.</p><div class="orders">${orders}</div><h4>Sell one</h4><div class="sells">${sell}</div>`;
    }
    if (id === 'farmhouse') {
      const plotsLeft = S.plots.filter((p) => !p.owned).length, hensLeft = S.hens.filter((h) => !h.owned).length;
      return `<p class="lead">Home sweet home. Grow your farm from here.</p>
        <div class="stat">${icon('star', 'ic big')}<div><b>Level ${S.level}</b>${bar(S.xp / xpNeed(S.level))}<small>${S.xp} / ${xpNeed(S.level)} XP · cookies at level 2, cake at level 3</small></div></div>
        <div class="recipe">${icon('wheat', 'ic big')}<div class="rinfo"><b>New field plot</b><span class="needs">${plotsLeft ? `${icon('coin', 'ic xs')}${plotCost()}` : 'All plots owned'}</span></div><button class="btn ${plotsLeft && S.coins >= plotCost() ? 'primary' : ''}" data-a="buyPlot" ${plotsLeft && S.coins >= plotCost() ? '' : 'disabled'}>Buy</button></div>
        <div class="recipe">${icon('hen', 'ic big')}<div class="rinfo"><b>New hen</b><span class="needs">${hensLeft ? `${icon('coin', 'ic xs')}${henCost()}` : 'Coop is full'}</span></div><button class="btn ${hensLeft && S.coins >= henCost() ? 'primary' : ''}" data-a="buyHen" ${hensLeft && S.coins >= henCost() ? '' : 'disabled'}>Buy</button></div>
        <h4>Your farm</h4><p class="small">${S.made} orders delivered. More buildings — a dairy, sugar mill and a train station — are coming soon.</p>`;
    }
    return '';
  }

  function act(el) {
    const a = el.dataset.a; if (!a || el.disabled) return;
    if (a === 'plant') A.plant(+el.dataset.i);
    else if (a === 'harvest') A.harvest(+el.dataset.i);
    else if (a === 'make') A.make(el.dataset.b, +el.dataset.i);
    else if (a === 'collect') A.collect(el.dataset.b);
    else if (a === 'feed') A.feed(+el.dataset.i);
    else if (a === 'deliver') A.deliver(el.dataset.id);
    else if (a === 'skip') A.skip(el.dataset.id);
    else if (a === 'sell') A.sell(el.dataset.k);
    else if (A[a]) A[a]();
    save(); renderHUD();
    emit('changed');
  }

  return {
    get state() { return S; },
    A, act, status, panelHTML, renderHUD, save,
    on: (f) => listeners.push(f),
    tutTarget: () => TUTORIAL[S.tut]?.target,
    tutStep: () => S.tut,
    passMap: () => advanceTut(6),
    consts: { GROW_TIME, LAY_TIME },
  };
}
