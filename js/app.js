(() => {
  const S = window.STATS, P = window.PLACES, I = window.I18N;
  const KZ = S.republicofkazakhstan;
  const params = new URLSearchParams(location.search);
  const state = {
    lang: params.get('lang') || (localGet('lang')) || 'ru',
    q: Number(params.get('q') ?? defaultQuarter()),
    type: 'all', sort: 'calm', sel: params.get('city') || null,
  };
  if (!I[state.lang]) state.lang = 'ru';
  const t = () => I[state.lang];
  const fmt = (n) => Math.round(n).toLocaleString(state.lang === 'zh' ? 'zh-CN' : state.lang === 'en' ? 'en-US' : 'ru-RU');
  const fill = (s, n) => s.replace('{n}', n);

  function localGet(k) { try { return localStorage.getItem('qp.' + k); } catch { return null; } }
  function localSet(k, v) { try { localStorage.setItem('qp.' + k, v); } catch { /* private mode */ } }
  function defaultQuarter() { return Math.floor(new Date().getMonth() / 3); }

  // Merge stats into places once.
  const places = P.filter((p) => S[p.key]).map((p) => ({ ...p, s: S[p.key] }));
  const occ = (p, q = state.q) => p.s.q[q].occ;
  const vis = (p, q = state.q) => p.s.q[q].visitors;
  const price = (p) => p.s.year.price;
  const level = (o) => (o < 25 ? 0 : o < 35 ? 1 : o < 45 ? 2 : 3);
  const COLORS = ['var(--calm)', 'var(--mid)', 'var(--busy)', 'var(--hot)'];
  const color = (o) => COLORS[level(o)];
  const visible = (p) => state.type === 'all' || p.types.includes(state.type);

  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };

  // ---------- static chrome ----------
  function renderChrome() {
    document.documentElement.lang = state.lang;
    $('tagline').textContent = t().tagline;
    $('langs').replaceChildren(...['kk', 'ru', 'en', 'zh'].map((l) => {
      const b = el('button', { className: l === state.lang ? 'on' : '', textContent: { kk: 'Қаз', ru: 'Рус', en: 'Eng', zh: '中文' }[l] });
      b.onclick = () => { state.lang = l; localSet('lang', l); renderAll(); };
      return b;
    }));
    $('seasons').replaceChildren(...t().seasons.map((s, i) => {
      const b = el('button', { className: i === state.q ? 'on' : '', textContent: s });
      b.onclick = () => { state.q = i; renderAll(); };
      return b;
    }));
    $('types').replaceChildren(...Object.entries(t().types).map(([k, v]) => {
      const b = el('button', { className: k === state.type ? 'on' : '', textContent: v });
      b.onclick = () => { state.type = k; renderAll(); };
      return b;
    }));
    $('sorts').replaceChildren(...[['calm', t().sortCalm], ['busy', t().sortBusy], ['cheap', t().sortCheap]].map(([k, v]) => {
      const b = el('button', { className: k === state.sort ? 'on' : '', textContent: v });
      b.onclick = () => { state.sort = k; renderList(); renderChrome(); };
      return b;
    }));
    $('listTitle').textContent = t().listTitle;
    $('planTitle').textContent = t().planTitle;
    $('planWhen').textContent = t().planWhen;
    $('planWhat').textContent = t().planWhat;
    $('planBudget').textContent = t().planBudget;
    $('how').textContent = t().how;
    $('howText').textContent = t().howText;
    $('legend').innerHTML = t().levels.map((l, i) => `<span><i style="background:${COLORS[i]}"></i>${l}</span>`).join('');
  }

  // ---------- KPIs ----------
  function renderKpis() {
    const vs = places.filter(visible);
    const busiest = [...vs].sort((a, b) => occ(b) - occ(a))[0];
    const calmest = [...vs].sort((a, b) => occ(a) - occ(b))[0];
    const cheapest = [...vs].sort((a, b) => price(a) - price(b))[0];
    const total = vs.reduce((s, p) => s + vis(p), 0);
    const k = (key, big, small, p) => `<div class="kpi" ${p ? `data-key="${p.key}"` : ''}><b>${big}</b><span>${small}</span></div>`;
    $('kpis').innerHTML =
      k('t', fmt(total), t().kTourists) +
      k('b', `${occ(busiest)}%`, `${t().kBusiest}: <em>${busiest.name[state.lang]}</em>`, busiest) +
      k('c', `${occ(calmest)}%`, `${t().kCalmest}: <em>${calmest.name[state.lang]}</em>`, calmest) +
      k('p', `${fmt(price(cheapest))} ₸`, `${t().kCheapest}: <em>${cheapest.name[state.lang]}</em>`, cheapest);
    $('kpis').querySelectorAll('[data-key]').forEach((d) => { d.onclick = () => select(d.dataset.key); });
  }

  // ---------- map ----------
  const svg = d3.select('#map');
  let proj = null, mapReady = false;
  async function initMap() {
    const W = 960, H = 560;
    proj = d3.geoMercator().center([67, 48.2]).scale(1220).translate([W / 2, H / 2]);
    try {
      const world = await fetch('data/countries-50m.json').then((r) => r.json());
      const all = topojson.feature(world, world.objects.countries).features;
      const kz = all.find((f) => f.id === '398');
      proj.fitExtent([[30, 30], [W - 30, H - 40]], kz);
      const path = d3.geoPath(proj);
      svg.insert('g', ':first-child').selectAll('path').data(all.filter((f) => f.id !== '398')).join('path').attr('class', 'nb').attr('d', path);
      svg.insert('path', 'g.dots').datum(kz).attr('class', 'land').attr('d', path);
    } catch (e) { /* offline: dots on a blank field are still readable */ }
    svg.append('g').attr('class', 'dots');
    svg.append('g').attr('class', 'labels');
    mapReady = true;
    renderMap();
  }
  function renderMap() {
    if (!mapReady) return;
    const r = d3.scaleSqrt().domain([0, 750000]).range([4, 40]);
    const xy = (p) => proj([p.lon, p.lat]);
    const sorted = [...places].sort((a, b) => vis(b) - vis(a));
    svg.select('g.dots').selectAll('circle').data(sorted, (d) => d.key).join('circle')
      .attr('class', (d) => 'dot' + (visible(d) ? '' : ' dim') + (d.key === state.sel ? ' sel' : ''))
      .attr('cx', (d) => xy(d)[0]).attr('cy', (d) => xy(d)[1])
      .attr('r', (d) => r(vis(d))).style('fill', (d) => color(occ(d)))
      .on('click', (_, d) => select(d.key))
      .selectAll('title').data((d) => [d]).join('title').text((d) => `${d.name[state.lang]} · ${occ(d)}% · ${fmt(vis(d))}`);
    const lg = svg.select('g.labels').selectAll('g').data(sorted, (d) => d.key).join((enter) => {
      const g = enter.append('g');
      g.append('text').attr('class', 'lbl');
      g.append('text').attr('class', 'pct');
      return g;
    });
    lg.select('.lbl').attr('class', (d) => 'lbl' + (visible(d) ? '' : ' dim'))
      .attr('x', (d) => xy(d)[0] + r(vis(d)) + 4).attr('y', (d) => xy(d)[1] + 4)
      .text((d) => d.name[state.lang].split(' · ')[0]);
    lg.select('.pct').attr('x', (d) => xy(d)[0]).attr('y', (d) => xy(d)[1] + 4)
      .text((d) => (r(vis(d)) > 15 && visible(d) ? occ(d) + '%' : ''));
  }

  // ---------- ranking ----------
  function renderList() {
    const vs = places.filter(visible);
    const key = { calm: (a, b) => occ(a) - occ(b), busy: (a, b) => occ(b) - occ(a), cheap: (a, b) => price(a) - price(b) }[state.sort];
    $('rank').replaceChildren(...vs.sort(key).map((p, i) => {
      const li = el('li', { className: p.key === state.sel ? 'sel' : '' },
        `<span class="n">${i + 1}</span><span class="nm">${p.name[state.lang]}</span><span class="bar"><i style="width:${Math.min(100, occ(p) / 60 * 100)}%;background:${color(occ(p))}"></i></span><span class="v">${state.sort === 'cheap' ? fmt(price(p) / 1000) + 'k ₸' : occ(p) + '%'}</span>`);
      li.onclick = () => select(p.key);
      return li;
    }));
  }

  // ---------- detail ----------
  const wxCache = {};
  async function weather(p) {
    if (wxCache[p.key]) return wxCache[p.key];
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`;
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 6000);
    try {
      const j = await fetch(url, { signal: ac.signal }).then((r) => r.json());
      wxCache[p.key] = j.current; return j.current;
    } finally { clearTimeout(timer); }
  }
  const wxIcon = (c) => (c === 0 ? '☀️' : c <= 3 ? '⛅' : c <= 48 ? '🌫️' : c <= 67 ? '🌧️' : c <= 77 ? '❄️' : c <= 82 ? '🌦️' : c <= 86 ? '🌨️' : '⛈️');

  function alternatives(p) {
    return places.filter((o) => o.key !== p.key && o.types.some((x) => p.types.includes(x)) && occ(o) <= occ(p) - 5 && price(o) <= price(p) - 1000)
      .sort((a, b) => (occ(a) + price(a) / 1000) - (occ(b) + price(b) / 1000)).slice(0, 3);
  }

  function renderDetail() {
    const box = $('detail');
    const p = places.find((x) => x.key === state.sel);
    if (!p) { box.innerHTML = `<p class="empty">${t().pick}</p>`; return; }
    const o = occ(p), lv = level(o);
    const maxO = Math.max(...p.s.q.map((x) => x.occ), 1);
    const alts = alternatives(p);
    box.innerHTML = `
      <div class="dhead"><small>${p.region[state.lang]}</small><h2>${p.name[state.lang]}</h2>
        <span class="badge" style="background:${color(o)}">${t().levels[lv]} · ${t().seasonNames[state.q]}</span></div>
      <div class="stats3">
        <div><b>${o}%</b><span>${t().occ}<br>${fill(t().vsKz, KZ.q[state.q].occ)}</span></div>
        <div><b>${fmt(vis(p))}</b><span>${t().tourists}</span></div>
        <div><b>${fmt(price(p))}</b><span>${t().perNight}<br>${t().vsKz.replace('{n}%', fmt(KZ.year.price) + ' ₸')}</span></div>
      </div>
      <div><p class="sub">${t().season}</p><div class="bars">${p.s.q.map((x, i) => `<div class="${i === state.q ? 'on' : ''}"><span>${x.occ}%</span><i style="height:${(x.occ / maxO) * 70}px;background:${color(x.occ)}"></i><span>${t().seasons[i]}</span></div>`).join('')}</div></div>
      <div><p class="sub">${t().weather}</p><div class="wx" id="wx">…</div></div>
      <div><p class="sub">${t().sights}</p><ul class="sights">${p.sights.map((s) => `<li>${s[state.lang]}</li>`).join('')}</ul></div>
      <div><p class="sub">${t().alt}</p>${alts.length ? `<ul class="alts">${alts.map((a) => `<li data-key="${a.key}"><div><b>${a.name[state.lang]}</b><span>${occ(a)}% · ${fill(t().altLess, Math.round(o - occ(a)))}</span></div><span class="save">${fill(t().altSave, fmt(price(p) - price(a)))}</span></li>`).join('')}</ul>` : `<p class="empty" style="margin:0">${t().noAlt}</p>`}</div>`;
    box.querySelectorAll('.alts li').forEach((li) => { li.onclick = () => select(li.dataset.key); });
    weather(p).then((w) => {
      if (state.sel !== p.key) return;
      $('wx').innerHTML = `<span style="font-size:26px">${wxIcon(w.weather_code)}</span><b>${Math.round(w.temperature_2m)}°C</b><span>${Math.round(w.wind_speed_10m)} km/h</span>`;
    }).catch(() => { if ($('wx')) $('wx').textContent = t().weatherFail; });
  }

  // ---------- trip finder ----------
  function renderPlan() {
    const when = $('pWhen'), what = $('pWhat'), bud = $('pBudget');
    const keepWhen = when.value || String(state.q), keepWhat = what.value || 'nature';
    when.innerHTML = t().seasons.map((s, i) => `<option value="${i}">${s} · ${t().seasonNames[i]}</option>`).join('');
    what.innerHTML = Object.entries(t().types).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    when.value = keepWhen; what.value = keepWhat;
    const run = () => {
      $('pBudgetV').textContent = fmt(Number(bud.value)) + ' ₸';
      const q = Number(when.value), ty = what.value, b = Number(bud.value);
      const res = places.filter((p) => (ty === 'all' || p.types.includes(ty)) && price(p) <= b)
        .sort((a, b2) => occ(a, q) - occ(b2, q)).slice(0, 3);
      $('planOut').innerHTML = res.length ? res.map((p) => `<li data-key="${p.key}" data-q="${q}"><b>${p.name[state.lang]}</b><span>${occ(p, q)}% · ${t().levels[level(occ(p, q))]} · ${fmt(price(p))} ${t().perNight}</span><br><span>${p.sights.slice(0, 2).map((s) => s[state.lang]).join(', ')}</span></li>`).join('') : `<li class="none">${t().planNone}</li>`;
      $('planOut').querySelectorAll('li[data-key]').forEach((li) => { li.onclick = () => { state.q = Number(li.dataset.q); select(li.dataset.key); }; });
    };
    when.onchange = what.onchange = bud.oninput = run;
    run();
  }

  function select(key) {
    state.sel = key;
    const u = new URL(location.href); u.searchParams.set('city', key); u.searchParams.set('q', state.q); history.replaceState(null, '', u);
    renderAll();
    if (window.innerWidth < 980) $('detail').scrollIntoView({ behavior: 'smooth' });
  }

  function renderAll() { renderChrome(); renderKpis(); renderMap(); renderList(); renderDetail(); renderPlan(); }

  if (!state.sel) state.sel = 'almatycity';
  renderAll();
  initMap();
})();
