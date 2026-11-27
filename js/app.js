(() => {
  const S = window.STATS, P = window.PLACES, I = window.I18N, SIGHTS = window.SIGHTS || {};
  const KZ = S.republicofkazakhstan;
  const params = new URLSearchParams(location.search);
  const state = {
    lang: params.get('lang') || localGet('lang') || browserLang(),
    q: Number(params.get('q') ?? Math.floor(new Date().getMonth() / 3)),
    type: 'all', sort: 'calm', sel: params.get('city') || 'astanacity', nights: 2, people: 2,
  };
  if (!I[state.lang]) state.lang = 'ru';
  if (!(state.q >= 0 && state.q <= 3)) state.q = 0;
  const t = () => I[state.lang];
  const fmt = (n) => Math.round(n).toLocaleString(state.lang === 'zh' ? 'zh-CN' : state.lang === 'en' ? 'en-US' : 'ru-RU');
  const fill = (s, n) => s.replace('{n}', n);
  function browserLang() { const l = (navigator.language || 'ru').slice(0, 2).toLowerCase(); return { kk: 'kk', ru: 'ru', en: 'en', zh: 'zh' }[l] || (l === 'uk' || l === 'be' ? 'ru' : 'en'); }
  function localGet(k) { try { return localStorage.getItem('qp.' + k); } catch { return null; } }
  function localSet(k, v) { try { localStorage.setItem('qp.' + k, v); } catch { /* private mode */ } }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const places = P.filter((p) => S[p.key]).map((p) => ({ ...p, s: S[p.key] }));
  const byKey = Object.fromEntries(places.map((p) => [p.key, p]));
  const vis = (p, q = state.q) => p.s.q[q].visitors;
  const price = (p) => p.s.year.price;
  // Crowd level = tourists who stayed in the region this season (BNS). Thresholds split the 20 regions roughly in quarters.
  const LV = [60000, 110000, 200000];
  const level = (v) => (v < LV[0] ? 0 : v < LV[1] ? 1 : v < LV[2] ? 2 : 3);
  const COLORS = ['#2E9E6B', '#E0B33A', '#E3793B', '#C9423A'];
  const FILLS = ['#CBE8D6', '#F5E3AE', '#F6CDB0', '#EDB0AA'];
  const visible = (p) => state.type === 'all' || p.types.includes(state.type);
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };

  // ---------- chrome ----------
  function renderChrome() {
    document.documentElement.lang = state.lang;
    $('tagline').textContent = t().tagline;
    const btns = (box, items, on, click) => $(box).replaceChildren(...items.map(([k, v]) => { const b = el('button', { className: k === on ? 'on' : '', textContent: v }); b.onclick = () => click(k); return b; }));
    btns('langs', [['kk', 'Қаз'], ['ru', 'Рус'], ['en', 'Eng'], ['zh', '中文']], state.lang, (l) => { state.lang = l; localSet('lang', l); renderAll(); });
    btns('seasons', t().seasons.map((s, i) => [i, s]), state.q, (i) => { state.q = i; syncUrl(); renderAll(); });
    btns('types', Object.entries(t().types), state.type, (k) => { state.type = k; renderAll(); });
    btns('sorts', [['calm', t().sortCalm], ['busy', t().sortBusy], ['cheap', t().sortCheap]], state.sort, (k) => { state.sort = k; renderChrome(); renderList(); });
    document.title = 'Qala Pulse — ' + t().tagline;
    $('src').innerHTML = t().src;
    $('dataNote').textContent = t().dataNote;
    for (const id of ['listTitle', 'planTitle', 'planWhen', 'planWhat', 'planBudget', 'how', 'howText']) $(id).textContent = t()[id];
    $('legend').innerHTML = `<b>${t().busyHow}</b>` + t().levels.map((l, i) => `<span><i style="background:${FILLS[i]};border-color:${COLORS[i]}"></i>${l}</span>`).join('');
  }

  function renderKpis() {
    const vs = places.filter(visible);
    const most = [...vs].sort((a, b) => vis(b) - vis(a))[0];
    const least = [...vs].sort((a, b) => vis(a) - vis(b))[0];
    const cheapest = [...vs].sort((a, b) => price(a) - price(b))[0];
    const k = (big, small, p) => `<div class="kpi" ${p ? `data-key="${p.key}"` : ''}><b>${big}</b><span>${small}</span></div>`;
    $('kpis').innerHTML =
      k(fmt(KZ.q[state.q].visitors), t().kTourists) +
      k(fmt(vis(most)), `${t().kBusiest}: <em>${most.name[state.lang]}</em>`, most) +
      k(fmt(vis(least)), `${t().kCalmest}: <em>${least.name[state.lang]}</em>`, least) +
      k(`${fmt(price(cheapest))} ₸`, `${t().kCheapest}: <em>${cheapest.name[state.lang]}</em>`, cheapest);
    $('kpis').querySelectorAll('[data-key]').forEach((d) => { d.onclick = () => select(d.dataset.key); });
  }

  // ---------- first screen: where to go now (calmest regions this season with something to see) ----------
  function renderGoNow() {
    $('goTitle').textContent = fill(t().goTitle, t().seasonNames[state.q]);
    const top3 = [...places].sort((a, b) => vis(b) - vis(a)).slice(0, 3);
    const share = Math.round(100 * top3.reduce((x, p) => x + vis(p), 0) / KZ.q[state.q].visitors);
    $('goShare').textContent = t().loadShare.replace('{a}', top3.map((p) => p.name[state.lang].split(' · ')[0]).join(', ')).replace('{p}', share);
    const pick = places.filter((p) => visible(p) && p.s.year.places >= 60).sort((a, b) => vis(a) - vis(b)).slice(0, 4);
    const busiest = places.filter(visible).sort((a, b) => vis(b) - vis(a))[0];
    $('goNow').innerHTML = pick.map((p) => {
      const s = [...p.sights].sort((a, b) => (b.n || 0) - (a.n || 0)).map((x) => ({ x, i: sightInfo(x) })).find((o) => o.i.img) || { x: p.sights[0], i: {} };
      const img = s.i.img ? s.i.img : '';
      return `<button class="go" data-key="${p.key}" ${img ? `style="background-image:linear-gradient(180deg,rgba(0,0,0,0) 30%,rgba(0,0,0,.75)),url('${esc(img)}')"` : ''}>
        <span class="gotag">${fill(t().goFewer, (vis(busiest) / Math.max(vis(p), 1)).toFixed(0))}</span>
        <b>${p.name[state.lang]}</b><span>${esc(s.x[state.lang])}${s.x.n ? ' · 🏞' : ''}</span><span>${fmt(vis(p))} · ${fmt(price(p))} ${t().perNight}</span></button>`;
    }).join('');
    $('goNow').querySelectorAll('.go').forEach((b) => { b.onclick = () => select(b.dataset.key); });
  }

  // ---------- map: regions as coloured areas, city names on top ----------
  const svg = d3.select('#map');
  let proj, path, regions = null;
  async function initMap() {
    const W = 960, H = 560;
    try {
      const [world, reg] = await Promise.all([
        fetch('data/countries-50m.json').then((r) => r.json()).catch(() => null),
        fetch('data/regions.geojson').then((r) => r.json()),
      ]);
      regions = reg.features;
      proj = d3.geoMercator().fitExtent([[20, 20], [W - 20, H - 30]], reg);
      path = d3.geoPath(proj);
      if (world) {
        const nb = topojson.feature(world, world.objects.countries).features.filter((f) => f.id !== '398');
        svg.append('g').selectAll('path').data(nb).join('path').attr('class', 'nb').attr('d', path);
      }
      svg.append('g').attr('class', 'regs');
      svg.append('g').attr('class', 'towns');
      renderMap();
    } catch (e) {
      svg.append('text').attr('x', 480).attr('y', 280).attr('text-anchor', 'middle').text('map failed to load');
    }
  }
  function renderMap() {
    if (!regions) return;
    svg.select('g.regs').selectAll('path').data(regions, (d) => d.properties.key).join('path')
      .attr('d', path)
      .attr('class', (d) => 'reg' + (d.properties.key === state.sel ? ' sel' : '') + (byKey[d.properties.key] && !visible(byKey[d.properties.key]) ? ' dim' : ''))
      .style('fill', (d) => { const p = byKey[d.properties.key]; return p ? FILLS[level(vis(p))] : '#eee'; })
      .style('stroke', (d) => { const p = byKey[d.properties.key]; return d.properties.key === state.sel ? '#1C2B2D' : p ? COLORS[level(vis(p))] : '#ccc'; })
      .on('click', (_, d) => select(d.properties.key))
      .selectAll('title').data((d) => [d]).join('title')
      .text((d) => { const p = byKey[d.properties.key]; return p ? `${p.region[state.lang]} · ${fmt(vis(p))} · ${fmt(price(p))} ₸` : ''; });
    // keep the selected outline on top
    svg.select('g.regs').selectAll('path.sel').raise();
    const towns = svg.select('g.towns').selectAll('g').data(places, (d) => d.key).join((en) => {
      const g = en.append('g').attr('class', 'town');
      g.append('circle').attr('r', 3.5);
      g.append('text');
      return g;
    });
    towns.attr('transform', (d) => `translate(${proj([d.lon, d.lat])})`)
      .attr('class', (d) => 'town' + (visible(d) ? '' : ' dim') + (d.key === state.sel ? ' sel' : ''))
      .on('click', (_, d) => select(d.key));
    towns.select('text').attr('x', (d) => (['almatycity', 'shymkentcity'].includes(d.key) ? -7 : 7)).attr('text-anchor', (d) => (['almatycity', 'shymkentcity'].includes(d.key) ? 'end' : 'start'))
      .attr('y', 4).text((d) => d.name[state.lang].split(' · ')[0]);
  }

  // ---------- ranking ----------
  function renderList() {
    const vs = places.filter(visible);
    const key = { calm: (a, b) => vis(a) - vis(b), busy: (a, b) => vis(b) - vis(a), cheap: (a, b) => price(a) - price(b) }[state.sort];
    const max = Math.max(...places.map((p) => vis(p)));
    $('rank').replaceChildren(...vs.sort(key).map((p, i) => {
      const li = el('li', { className: p.key === state.sel ? 'sel' : '' },
        `<span class="n">${i + 1}</span><span class="nm">${p.name[state.lang]}</span><span class="bar"><i style="width:${Math.max(3, vis(p) / max * 100)}%;background:${COLORS[level(vis(p))]}"></i></span><span class="v">${state.sort === 'cheap' ? fmt(price(p)) + ' ₸' : fmt(vis(p))}</span>`);
      li.onclick = () => select(p.key);
      return li;
    }));
  }

  // ---------- city card ----------
  const wxCache = {};
  async function weather(p) {
    if (wxCache[p.key]) return wxCache[p.key];
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 6000);
    try {
      const j = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`, { signal: ac.signal }).then((r) => r.json());
      if (!j || !j.current || typeof j.current.temperature_2m !== 'number') throw new Error('bad weather reply');
      return (wxCache[p.key] = j.current);
    } finally { clearTimeout(timer); }
  }
  const wxIcon = (c) => (c === 0 ? '☀️' : c <= 3 ? '⛅' : c <= 48 ? '🌫️' : c <= 67 ? '🌧️' : c <= 77 ? '❄️' : c <= 82 ? '🌦️' : c <= 86 ? '🌨️' : '⛈️');

  function alternatives(p) {
    return places.filter((o) => o.key !== p.key && o.s.year.places >= 60 && o.types.some((x) => p.types.includes(x)) && vis(o) <= vis(p) * 0.6 && price(o) <= price(p) - 1000)
      .sort((a, b) => (price(a) - price(b))).slice(0, 3);
  }
  // Wikipedia search matched a different object for these (checked by hand): hide photo and text rather than mislead.
  const BAD = new Set(['Старый город', 'Дендропарк', 'Скала Окжетпес', 'Нацпарк Алтын-Эмель', 'Озеро Бурабай', 'Караван-Сарай', 'Плато Ассы']);
  function sightInfo(s) {
    const w = SIGHTS[s.ru];
    if (!w || BAD.has(s.ru)) return { img: null, text: '', url: null };
    const by = w.by || {};
    // kk readers read Russian; for en/zh we show nothing rather than Cyrillic
    const loc = by[state.lang] || (state.lang === 'kk' ? by.ru : state.lang === 'zh' ? by.en : null) || {};
    let text = (loc.text || '').replace(/\s*\([^)]{0,120}\)/g, '');
    if (text.length > 260) text = text.slice(0, 260).replace(/[\s,;:][^\s]*$/, '') + '…';
    return { img: w.img, text, url: loc.url || (by.ru || {}).url, en: (by.en || {}).title };
  }

  const mapLink = (s, p) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.en + ', ' + p.name.en.split(' · ')[0] + ', Kazakhstan');
  const compact = (n) => new Intl.NumberFormat({ zh: 'zh-CN', en: 'en-US', kk: 'kk-KZ', ru: 'ru-RU' }[state.lang], { notation: 'compact', maximumFractionDigits: 0 }).format(n);
  const times = (x) => (x >= 2 ? String(Math.round(x)) : x.toFixed(1).replace('.', ','));
  function renderDetail() {
    const box = $('detail');
    const p = byKey[state.sel];
    if (!p) { box.innerHTML = `<p class="empty">${t().pick}</p>`; return; }
    const v = vis(p), lv = level(v);
    const maxV = Math.max(...p.s.q.map((x) => x.visitors), 1);
    const alts = alternatives(p);
    const few = p.s.year.places < 60;
    const stay = price(p) * state.nights * state.people;
    const hero = p.sights.map(sightInfo).find((x) => x.img);
    box.innerHTML = `
      <div class="hero" ${hero ? `style="background-image:linear-gradient(180deg,rgba(0,0,0,.05),rgba(0,0,0,.65)),url('${esc(hero.img.replace(/\/\d+px-/, '/960px-'))}')"` : ''}>
        <small>${p.region[state.lang]}</small><h2>${p.name[state.lang]}</h2>
        <span class="badge" style="background:${COLORS[lv]}">${t().levels[lv]} · ${t().seasonNames[state.q]}</span>
        <span class="badge" style="background:rgba(0,0,0,.45)">${fill(t().seasonX, (v / (p.s.q.reduce((x, y) => x + y.visitors, 0) / 4)).toFixed(1).replace('.', state.lang === 'en' || state.lang === 'zh' ? '.' : ','))}</span>
        <button class="share" id="share">🔗 ${t().share}</button>
        <div class="wx" id="wx"></div>
      </div>
      ${few ? `<p class="warn">${fill(t().fewHotels, p.s.year.places)}</p>` : ''}
      <div class="stats3">
        <div><b>${fmt(v)}</b><span>${t().tourists}</span></div>
        <div><b>${fmt(price(p))} ₸</b><span>${t().night}<br>${fill(t().vsKzT, fmt(KZ.year.price) + ' ₸')}</span></div>
        <div><b>${fmt(p.s.year.places)}</b><span>${{ ru: 'гостиниц и баз', kk: 'қонақүй мен база', en: 'hotels and resorts', zh: '住宿设施' }[state.lang]}</span></div>
      </div>
      <div><p class="sub">${t().sights}</p><div class="sights">${[...p.sights].sort((a, b) => (b.n || 0) - (a.n || 0)).map((s) => { const i = sightInfo(s); return `
        <article class="sight">${i.img ? `<img src="${esc(i.img)}" alt="${esc(s[state.lang])}" loading="lazy">` : '<div class="noimg">📍</div>'}
          <div><h3>${esc(s[state.lang])}${s.n ? ` <span class="kind">🏞 ${t().natureTag}</span>` : ''}</h3><p>${esc(i.text) || t().noText}</p><p class="links">${i.url ? `<a href="${esc(i.url)}" target="_blank" rel="noopener">${t().more} ↗</a>` : ''}<a href="${mapLink(s, p)}" target="_blank" rel="noopener">${t().onMap} ↗</a></p></div></article>`; }).join('')}</div></div>
      <div class="tripbox"><p class="sub">${t().trip}</p>
        <div class="tripctl"><label><input type="range" id="tN" min="1" max="7" value="${state.nights}"> <b>${state.nights}</b> ${t().nights}</label>
        <label><input type="range" id="tP" min="1" max="6" value="${state.people}"> <b>${state.people}</b> ${t().people}</label></div>
        <p class="total"><b>${fmt(stay)} ₸</b> <span>= ${fmt(price(p))} × ${state.nights} × ${state.people}</span></p>
        <p class="note">${t().tripNote}</p></div>
      <div><p class="sub">${t().season}</p><div class="bars">${p.s.q.map((x, i) => `<div class="${i === state.q ? 'on' : ''}"><span>${compact(x.visitors)}</span><i style="height:${(x.visitors / maxV) * 70}px;background:${COLORS[level(x.visitors)]}"></i><span>${t().seasons[i]}</span></div>`).join('')}</div></div>
      <div><p class="sub">${t().alt}</p><p class="note" style="margin:-2px 0 6px">${t().altRule}</p>${alts.length ? `<ul class="alts">${alts.map((a) => `<li data-key="${a.key}"><div><b>${a.name[state.lang]}</b><span>${fmt(vis(a))} · ${fill(t().altFewer, times(v / Math.max(vis(a), 1)))}</span></div><span class="save">${fill(t().altSave, fmt(price(p) - price(a)))}</span></li>`).join('')}</ul>` : `<p class="empty" style="margin:0">${t().noAlt}</p>`}</div>`;
    box.querySelectorAll('.alts li').forEach((li) => { li.onclick = () => select(li.dataset.key); });
    $('share').onclick = async () => { try { await navigator.clipboard.writeText(location.href); $('share').textContent = '✓ ' + t().copied; } catch { prompt('', location.href); } };
    $('tN').oninput = (e) => { state.nights = Number(e.target.value); renderDetail(); };
    $('tP').oninput = (e) => { state.people = Number(e.target.value); renderDetail(); };
    weather(p).then((w) => {
      if (state.sel !== p.key || !$('wx')) return;
      $('wx').innerHTML = `${wxIcon(w.weather_code)} <b>${Math.round(w.temperature_2m)}°C</b> · ${Math.round(w.wind_speed_10m)} ${t().kmh}`;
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
      const res = places.filter((p) => (ty === 'all' || p.types.includes(ty)) && price(p) <= b && p.s.year.places >= 60).sort((a, c) => vis(a, q) - vis(c, q)).slice(0, 3);
      $('planOut').innerHTML = res.length ? res.map((p) => `<li data-key="${p.key}" data-q="${q}"><b>${p.name[state.lang]}</b><span>${fmt(vis(p, q))} · ${t().levels[level(vis(p, q))]} · ${fmt(price(p))} ${t().perNight}</span><br><span>${p.sights.slice(0, 2).map((s) => s[state.lang]).join(', ')}</span></li>`).join('') : `<li class="none">${t().planNone}</li>`;
      $('planOut').querySelectorAll('li[data-key]').forEach((li) => { li.onclick = () => { state.q = Number(li.dataset.q); select(li.dataset.key); }; });
    };
    when.onchange = what.onchange = bud.oninput = run;
    run();
  }

  function syncUrl() {
    const u = new URL(location.href); u.searchParams.set('city', state.sel); u.searchParams.set('q', state.q); u.searchParams.set('lang', state.lang);
    history.replaceState(null, '', u);
  }
  function select(key) {
    state.sel = key; syncUrl(); renderAll();
    if (window.innerWidth < 980) $('detail').scrollIntoView({ behavior: 'smooth' });
  }
  function renderAll() { renderChrome(); renderGoNow(); renderKpis(); renderMap(); renderList(); renderDetail(); renderPlan(); }

  renderAll();
  initMap();
})();
