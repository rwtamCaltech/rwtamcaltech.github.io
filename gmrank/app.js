'use strict';
/* NBA GM Rank: static front end. All scoring happens in gmrank/build.py; this renders data/*.json. */

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cls = l => String(l || 'N/A').replace(/[ /]/g, '_');
const pill = l => `<span class="pill ${cls(l)}">${esc(l || 'N/A')}</span>`;
const fmt = (v, d = 1) => v == null ? '–' : (v > 0 ? '+' : '') + Number(v).toFixed(d);
const money = v => v == null ? '–' : '$' + (v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.round(v / 1e3) + 'K');
const monthYear = s => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
const fmtDate = s => { const d = new Date(s + 'T12:00:00'); return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); };
const CATS = { draft: 'Draft', signing: 'Signing', letgo: 'Let go', trade: 'Trade' };
const SUB_ORDER = ['draft', 'signing_initial', 'signing_resolved', 'letgo_initial', 'letgo_resolved', 'trade_initial', 'trade_resolved'];
const SUB_FIELD = { draft: 'headline', signing_initial: 'initial', signing_resolved: 'resolved', letgo_initial: 'initial', letgo_resolved: 'resolved', trade_initial: 'initial', trade_resolved: 'resolved' };
const MAIN_COLS = [['overall', 'Overall'], ['draft', 'Draft'], ['signing', 'Signings'], ['letgo', 'Let go'], ['trade', 'Trades']];

let S = null;              // summary.json
const cache = {};
const state = { metric: 'per_season', sortKey: 'overall', horizon: 'all', teamSort: 'overall', showInitial: false };
try { Object.assign(state, JSON.parse(localStorage.getItem('gmrank-state') || '{}')); } catch (e) { /* storage blocked */ }
const save = () => { try { localStorage.setItem('gmrank-state', JSON.stringify(state)); } catch (e) { /* ignore */ } };

async function getJSON(path) {
  if (!cache[path]) cache[path] = fetch(path, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); });
  return cache[path];
}

/* ---------- theme ---------- */
(function theme() {
  let t = null;
  try { t = localStorage.getItem('gmrank-theme'); } catch (e) { /* ignore */ }
  if (t) document.documentElement.dataset.theme = t;
  $('#theme').addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('gmrank-theme', document.documentElement.dataset.theme); } catch (e) { /* ignore */ }
  });
})();

/* ---------- shared bits ---------- */
function scoreCell(block, metric) {
  if (!block || !block.count) return `<td class="num"><span class="muted">–</span></td>`;
  const v = block[metric];
  return `<td class="num" title="${esc(block.count)} moves · rank ${block.rank}/${block.of}"><div class="cell-score"><span class="strong">${fmt(v, metric === 'per_season' ? 2 : 1)}</span>${pill(block.rating)}</div></td>`;
}

function metricToggle() {
  return `<div class="seg" role="group" aria-label="Score shown">
    <button type="button" data-metric="per_season" class="${state.metric === 'per_season' ? 'on' : ''}">Per season</button>
    <button type="button" data-metric="total" class="${state.metric === 'total' ? 'on' : ''}">Total</button></div>`;
}

function bindMetric(view, rerender) {
  view.querySelectorAll('[data-metric]').forEach(b => b.addEventListener('click', () => { state.metric = b.dataset.metric; save(); rerender(); }));
}

function sortHead(key, label, current) {
  return `<th class="num sortable ${current === key ? 'sorted' : ''}" data-sort="${key}">${label}${current === key ? ' ▾' : ''}</th>`;
}

/* ---------- GM list ---------- */
function renderGMs() {
  const view = $('#view');
  const key = state.sortKey, metric = state.metric;
  const rows = [...S.gms].sort((a, b) => gmSortVal(b, key, metric) - gmSortVal(a, key, metric));
  view.innerHTML = `
    <h2>General managers</h2>
    <p class="lede">The 30 current lead basketball executives, ranked by the value of their moves with their current team (in % of cap × seasons). Click a GM for their full report.</p>
    <div class="toolbar">${metricToggle()}<span class="small muted">Sorted by ${esc(MAIN_COLS.find(c => c[0] === key)[1])}; click a column to sort.</span></div>
    <div class="table-wrap"><table>
      <thead><tr><th>#</th><th>GM</th><th class="hide-sm">Team</th><th class="num hide-sm">Since</th><th class="num hide-sm">Moves</th>
      ${MAIN_COLS.map(([k, l]) => sortHead(k, l, key)).join('')}</tr></thead>
      <tbody>${rows.map((g, i) => `
        <tr class="link" data-href="#gm/${g.team}">
          <td class="rank">${i + 1}</td>
          <td class="name"><a href="#gm/${g.team}">${esc(g.name)}</a><div class="small muted">${esc(g.team_name)}${g.seasons < 3 ? ` · ${g.seasons} seasons` : ''}</div></td>
          <td class="hide-sm"><span class="team-tag">${g.team}</span></td>
          <td class="num hide-sm">${monthYear(g.start_date)}${g.clipped ? '†' : ''}</td>
          <td class="num hide-sm">${g.scores.overall.count}</td>
          ${MAIN_COLS.map(([k]) => scoreCell(g.scores[k], metric)).join('')}
        </tr>`).join('')}</tbody>
    </table></div>
    ${formerTable(key, metric)}
    <p class="small muted">† Tenure began before ${seasonLabel(S.first_season)}; only moves from then on are counted. Per-season scores mix in 3 seasons of league-average performance, and the per-season ranking subtracts an uncertainty penalty that shrinks with tenure, so GMs with short tenures need a clearly strong record to rank high. Ratings compare each score per season with the other GMs. Hover a score for its rank.</p>`;
  bindMetric(view, renderGMs);
  view.querySelectorAll('[data-sort]').forEach(th => th.addEventListener('click', () => { state.sortKey = th.dataset.sort; save(); renderGMs(); }));
  bindRowLinks(view);
}

// Per season: GMs are ranked on the confidence-adjusted score (short tenures need a clearly
// strong record); the cell still shows the per-season score. Total: ranked on the total.
const gmSortVal = (g, key, metric) => g.scores[key][metric === 'per_season' ? 'confidence' : metric] ?? -1e9;

function formerTable(key, metric) {
  const rows = [...(S.former_gms || [])].sort((a, b) => gmSortVal(b, key, metric) - gmSortVal(a, key, metric));
  if (!rows.length) return '';
  const yr = d => d.slice(0, 4);
  return `<h2 style="margin-top:28px">Former GMs</h2>
    <p class="lede">Every finished tenure since ${seasonLabel(S.first_season)}, scored the same way and ranked against each other (one row per team, so a GM who ran two teams appears twice). Same sort and per-season / total toggle as above.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>#</th><th>GM</th><th class="hide-sm">Team</th><th class="num hide-sm">Tenure</th><th class="num hide-sm">Moves</th>
      ${MAIN_COLS.map(([k, l]) => sortHead(k, l, key)).join('')}</tr></thead>
      <tbody>${rows.map((g, i) => `
        <tr class="link" data-href="#former/${g.key}">
          <td class="rank">${i + 1}</td>
          <td class="name"><a href="#former/${g.key}">${esc(g.name)}</a><div class="small muted">${esc(g.team_name)}${g.now_at ? ` · now runs <a href="#gm/${g.now_at}">${g.now_at}</a>` : ''}</div></td>
          <td class="hide-sm"><span class="team-tag">${g.team}</span></td>
          <td class="num hide-sm">${yr(g.start_date)}${g.clipped ? '†' : ''}–${yr(g.end_date)}<div class="rk">${g.seasons} season${g.seasons === 1 ? '' : 's'}</div></td>
          <td class="num hide-sm">${g.scores.overall.count}</td>
          ${MAIN_COLS.map(([k]) => scoreCell(g.scores[k], metric)).join('')}
        </tr>`).join('')}</tbody>
    </table></div>`;
}

function seasonLabel(s) { return `${s - 1}-${String(s).slice(2)}`; }

function bindRowLinks(view) {
  view.querySelectorAll('tr.link').forEach(tr => tr.addEventListener('click', e => { if (!e.target.closest('a')) location.hash = tr.dataset.href; }));
}

/* ---------- current GM / coach links with their rank ---------- */
function gmLink(team) {
  const g = S.gms.find(x => x.team === team);
  if (!g) return '–';
  return `<a href="#gm/${team}">${esc(g.name)}</a> <span class="muted" title="GM rank (score per season)">(#${g.scores.overall.rank}/${g.scores.overall.of})</span>`;
}

function coachLink(team) {
  const c = (S.coaches || []).find(x => x.team === team);
  if (c) return `<a href="#coach/${team}">${esc(c.name)}</a> <span class="muted" title="Coach rank (overachievement)">(#${c.rank}/${c.of})</span>`;
  const n = (S.coaches_new || []).find(x => x.team === team);
  return n ? `${esc(n.name)} <span class="muted" title="No completed season with this team yet">(1st season)</span>` : '–';
}

/* ---------- team list ---------- */
function renderTeams() {
  const view = $('#view');
  const h = state.horizon in S.teams ? state.horizon : 'all';
  const key = state.teamSort, metric = state.metric;
  const rows = [...S.teams[h]].sort((a, b) => (b.scores[key][metric] ?? -1e9) - (a.scores[key][metric] ?? -1e9));
  view.innerHTML = `
    <h2>Teams</h2>
    <p class="lede">Every move by every franchise regardless of who ran it, over the horizon you choose. Click a team to see each move.</p>
    <div class="toolbar">
      <label>Horizon <select id="horizon">${Object.entries(S.horizons).map(([k, l]) => `<option value="${k}" ${k === h ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      ${metricToggle()}</div>
    <div class="table-wrap"><table>
      <thead><tr><th>#</th><th>Team</th><th class="hide-sm">Current GM</th><th class="hide-sm">Current coach</th><th class="num hide-sm">Moves</th>
      ${MAIN_COLS.map(([k, l]) => sortHead(k, l, key)).join('')}</tr></thead>
      <tbody>${rows.map((t, i) => {
        return `<tr class="link" data-href="#team/${t.team}">
          <td class="rank">${i + 1}</td>
          <td class="name"><span class="team-tag">${t.team}</span><a href="#team/${t.team}">${esc(t.team_name)}</a></td>
          <td class="hide-sm nowrap">${gmLink(t.team)}</td>
          <td class="hide-sm nowrap">${coachLink(t.team)}</td>
          <td class="num hide-sm">${t.scores.overall.count}</td>
          ${MAIN_COLS.map(([k]) => scoreCell(t.scores[k], metric)).join('')}</tr>`;
      }).join('')}</tbody>
    </table></div>
    <p class="small muted">Per season divides by the length of the horizon. Ratings compare each team with the other 29 over the same horizon. The number in parentheses is the current GM's rank among GMs and the current coach's rank among coaches.</p>`;
  $('#horizon').addEventListener('change', e => { state.horizon = e.target.value; save(); renderTeams(); });
  bindMetric(view, renderTeams);
  view.querySelectorAll('[data-sort]').forEach(th => th.addEventListener('click', () => { state.teamSort = th.dataset.sort; save(); renderTeams(); }));
  bindRowLinks(view);
}

/* ---------- detail pages ---------- */
function initialToggle() {
  return `<label class="small toggle"><input type="checkbox" id="show-initial" ${state.showInitial ? 'checked' : ''}> Show initial scores</label>`;
}

function bindInitialToggle(view) {
  const apply = () => view.classList.toggle('hide-initial', !state.showInitial);
  $('#show-initial', view).addEventListener('change', e => { state.showInitial = e.target.checked; save(); apply(); });
  apply();
}

function categoryTable(scores) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>Category</th><th class="num">Score</th><th class="num">Per season</th><th class="num">Moves</th><th class="num hide-sm">Avg / move</th><th>Rating</th><th class="num">Rank</th></tr></thead>
    <tbody>${SUB_ORDER.map(k => {
      const b = scores[k];
      return `<tr class="${SUB_FIELD[k] === 'initial' ? 'ini' : ''}"><td>${esc(S.subs[k])}</td><td class="num strong">${fmt(b.total)}</td><td class="num">${fmt(b.per_season, 2)}</td>
        <td class="num">${b.count}</td><td class="num hide-sm">${fmt(b.avg, 2)}</td><td>${pill(b.rating)}</td>
        <td class="num">${b.count ? `${b.rank} / ${b.of}` : '–'}</td></tr>`;
    }).join('')}
    ${scores.overall_resolved ? `<tr class="res-only"><td class="strong">Overall (resolved scores)</td><td class="num strong">${fmt(scores.overall_resolved.total)}</td><td class="num strong">${fmt(scores.overall_resolved.per_season, 2)}</td>
      <td class="num">${scores.overall_resolved.count}</td><td class="hide-sm"></td><td>${pill(scores.overall_resolved.rating)}</td><td class="num strong">${scores.overall_resolved.rank} / ${scores.overall_resolved.of}</td></tr>` : ''}
    <tr class="ini-only"><td class="strong">Overall (headline scores)</td><td class="num strong">${fmt(scores.overall.total)}</td><td class="num strong">${fmt(scores.overall.per_season, 2)}</td>
      <td class="num">${scores.overall.count}</td><td class="hide-sm"></td><td>${pill(scores.overall.rating)}</td><td class="num strong">${scores.overall.rank} / ${scores.overall.of}</td></tr>
    </tbody></table></div>`;
}

function bestWorst(d) {
  return `<div class="bw-grid">${SUB_ORDER.map(k => {
    const li = it => `<li><button type="button" data-goto="${it.id}">${esc(it.title)}</button><span class="s">${pill(it.score_label)}<div class="small num">${fmt(it.score)}</div></span><span class="d">${fmtDate(it.date)}</span></li>`;
    const b = d.best[k] || [], w = d.worst[k] || [];
    return `<div class="card bw ${SUB_FIELD[k] === 'initial' ? 'ini' : ''}"><h4>${esc(S.subs[k])}</h4>
      <div class="col-h">Best 3</div>${b.length ? `<ol>${b.map(li).join('')}</ol>` : '<div class="small muted">None yet</div>'}
      <div class="col-h">Worst 3</div>${w.length ? `<ol>${w.map(li).join('')}</ol>` : '<div class="small muted">None yet</div>'}</div>`;
  }).join('')}</div>`;
}

function movesSection(items) {
  return `<h3>Every move</h3>
    <div class="toolbar">
      <label>Type <select id="f-cat"><option value="">All</option>${Object.entries(CATS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <label>Rating <select id="f-lab"><option value="">All</option>${['VERY GOOD', 'GOOD', 'OK', 'BAD', 'VERY BAD', 'PENDING'].map(l => `<option>${l}</option>`).join('')}</select></label>
      <label>Search <input type="search" id="f-q" placeholder="Player or text"></label>
      <span class="small muted" id="f-count"></span>
    </div>
    <div class="table-wrap"><table id="moves">
      <thead><tr><th>Date</th><th>Type</th><th>Move</th><th class="num ini">Initial</th><th class="num">Resolved</th><th class="num hide-sm">Played out</th><th>Rating</th></tr></thead>
      <tbody></tbody></table></div>`;
}

function moveRow(it) {
  const resHead = it.headline_kind === 'resolved';
  const ini = it.category === 'draft' ? '–' : `<span class="${resHead ? 'dim' : 'strong'}">${fmt(it.initial)}</span>`;
  const res = `<span class="${resHead ? 'strong' : 'dim'}">${fmt(it.resolved)}</span>`;
  return `<tr class="link move" data-id="${it.id}" id="m${it.id}">
    <td class="num">${fmtDate(it.date)}</td><td>${CATS[it.category]}</td>
    <td>${esc(it.title)}${it.exec ? `<div class="small muted">${esc(it.exec)}</div>` : ''}</td>
    <td class="num ini">${ini}</td><td class="num">${res}</td><td class="num hide-sm">${Math.round((it.resolution || 0) * 100)}%</td>
    <td><span class="ini-only">${pill(it.label)}</span><span class="res-only">${pill(it.resolved_label || it.label)}</span></td></tr>`;
}

function seasonRows(rows, title) {
  if (!rows || !rows.length) return '';
  return `<div class="small strong" style="margin-top:6px">${title}</div><table><thead><tr><th>Season</th><th class="num">Fair salary</th><th class="num">Paid</th><th class="num">Share of season</th><th class="num">Surplus</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td class="in">${seasonLabel(r.season)}</td><td class="num in">${r.fair ?? '–'}%</td><td class="num in">${r.salary_pct ?? '–'}%</td><td class="num in">${Math.round(r.share * 100)}%</td><td class="num in">${fmt(r.surplus)}</td></tr>`).join('')}</tbody></table>`;
}

function moveDetail(it) {
  const d = it.detail || {};
  let h = '';
  if (it.category === 'draft') {
    h = `<div class="kv">${d.undrafted ? '<span>Undrafted</span>' : `<span>Pick <b>#${d.pick}</b></span>`}${d.rerank != null ? `<span>Re-ranked <b>#${Math.round(d.rerank)}</b> of ${d.class_size}</span>` : ''}
      ${d.career_value != null ? `<span>Career value ${d.career_value} (cap-% seasons)</span><span>Career WS ${d.career_ws}</span><span>${d.seasons} seasons</span>` : ''}
      ${d.lottery_bonus ? `<span>Lottery bonus +${d.lottery_bonus}</span>` : ''}${d.via_trade ? `<span>Acquired on draft night from ${d.via_trade}</span>` : ''}${d.note ? `<span>${esc(d.note)}</span>` : ''}</div>`;
  } else if (it.category === 'signing') {
    h = `<div class="kv"><span>${esc(d.kind)}</span><span><b>${d.years}</b> yr${d.years > 1 ? 's' : ''}</span><span>AAV ${money(d.aav)} = <b>${d.aav_pct}%</b> of cap</span>
      <span>Fair salary before: <b>${d.fair_pre ?? 'n/a'}${d.fair_pre != null ? '%' : ''}</b></span></div>
      ${d.stats_before && d.stats_before.length ? `<div class="small muted">Before: ${d.stats_before.map(x => `${seasonLabel(x.season)} ${x.mp} min, ${x.ws} WS, ${x.vorp} VORP, BPM ${x.bpm ?? '–'}`).join(' · ')}</div>` : ''}
      ${seasonRows(d.realized, 'With this team')}`;
  } else if (it.category === 'letgo') {
    h = `<div class="kv"><span>${esc(d.kind)}</span><span>Signed with <b>${esc(d.new_team)}</b>: ${d.new_years} yr, ${money(d.new_aav)} (${d.new_aav_pct}% of cap)</span>
      <span>Fair salary when let go: <b>${d.fair_pre}%</b></span></div>${seasonRows(d.realized_elsewhere, 'With the new team')}
      ${d.new_contract_text ? `<div class="src">${esc(d.new_contract_text)}</div>` : ''}`;
  } else if (it.category === 'trade') {
    h = `<table><thead><tr><th></th><th>Asset</th><th class="num ini">Initial</th><th class="num">Resolved</th><th class="num">Played out</th><th class="num">Fair before</th><th class="num">Salary</th><th class="num">Yrs left</th></tr></thead>
      <tbody>${(d.assets || []).map(a => `<tr><td class="in">${a.dir === 'in' ? 'Got' : 'Gave'}</td><td class="in">${esc(a.name)}${a.expiring ? ' <span class="small muted">(expiring)</span>' : ''}${a.note ? `<div class="small muted">${esc(a.note)}</div>` : ''}</td>
        <td class="num in ini">${fmt(a.initial)}</td><td class="num in">${fmt(a.resolved)}</td><td class="num in">${Math.round(a.resolution * 100)}%</td>
        <td class="num in">${a.fair_pre != null ? a.fair_pre + '%' : '–'}</td><td class="num in">${a.salary_pct != null ? a.salary_pct + '%' : '–'}</td><td class="num in">${a.years_left ?? '–'}</td></tr>`).join('')}</tbody></table>`;
  }
  if (d.text) h += `<div class="src">${esc(d.text)}</div>`;
  if (it.initial_label && it.category !== 'draft') h += `<div class="small ini" style="margin-top:6px">Initial: ${pill(it.initial_label)} · Resolved: ${pill(it.resolved_label)} · Headline uses the <b>${it.headline_kind}</b> score (${Math.round((it.resolution || 0) * 100)}% played out; the rest is estimated from the latest production).</div>`;
  return `<tr class="detail-row" data-for="${it.id}"><td colspan="7">${h}</td></tr>`;
}

function bindMoves(view, items) {
  const tbody = $('#moves tbody', view);
  const byId = Object.fromEntries(items.map(i => [i.id, i]));
  const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date));
  const draw = () => {
    const c = $('#f-cat', view).value, l = $('#f-lab', view).value, q = $('#f-q', view).value.trim().toLowerCase();
    const rows = sorted.filter(i => (!c || i.category === c) && (!l || i.label === l) && (!q || (i.title + ' ' + (i.detail?.text || '')).toLowerCase().includes(q)));
    tbody.innerHTML = rows.length ? rows.map(moveRow).join('') : `<tr><td colspan="7" class="empty">No moves match.</td></tr>`;
    $('#f-count', view).textContent = `${rows.length} of ${items.length}`;
  };
  ['#f-cat', '#f-lab'].forEach(s => $(s, view).addEventListener('change', draw));
  $('#f-q', view).addEventListener('input', draw);
  tbody.addEventListener('click', e => {
    const tr = e.target.closest('tr.move');
    if (!tr) return;
    const open = tbody.querySelector(`tr[data-for="${tr.dataset.id}"]`);
    if (open) { open.remove(); return; }
    tr.insertAdjacentHTML('afterend', moveDetail(byId[tr.dataset.id]));
  });
  view.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => {
    $('#f-cat', view).value = ''; $('#f-lab', view).value = ''; $('#f-q', view).value = ''; draw();
    const tr = $(`#m${b.dataset.goto}`, view);
    if (tr) { if (!tbody.querySelector(`tr[data-for="${b.dataset.goto}"]`)) tr.click(); tr.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }));
  draw();
}

/* ---------- roster profile (value set) ---------- */
const zClass = z => z >= 1 ? 'z-vg' : z >= 0.35 ? 'z-g' : z > -0.35 ? 'z-ok' : z > -1 ? 'z-b' : 'z-vb';
function fmtMetric(key, v) {
  if (v == null) return '–';
  if (['ts', 'reb', 'ast', 'blk', '3par'].includes(key)) return (v * 100).toFixed(1) + '%';
  if (key === 'tov') return v.toFixed(1) + '%';
  if (key === 'stl') return v.toFixed(1);
  return v.toFixed(3);
}

function styleSection(d, who = 'GM', peers = 'GMs') {
  const st = d.style, M = S.style_metrics;
  if (!st || !st.seasons || !st.seasons.length) {
    return `<h3>Roster profile</h3><p class="small muted">No completed season under this ${who} yet; the profile appears after their first full season.</p>`;
  }
  const of = st.ranked_of;
  const list = xs => xs.map(x => `<b>${esc(x.noun)}</b> <span class="muted">(#${x.gm_rank}/${of})</span>`).join(', ');
  const head = `<tr><th>Season</th>${M.map(m => `<th class="num" title="${m.higher_better ? 'Higher is better' : 'Lower is better'}">${esc(m.label)}</th>`).join('')}</tr>`;
  const cell = (key, c) => c ? `<td class="num ${zClass(c.z)}" title="z ${c.z >= 0 ? '+' : ''}${c.z} vs league that season">${fmtMetric(key, c.v)}<div class="rk">#${c.rank}</div></td>` : '<td class="num">–</td>';
  const rows = [...st.seasons].reverse().map(r => `<tr><td class="nowrap">${seasonLabel(r.season)}${r.record && r.record[0] != null ? `<div class="rk">${r.record[0]}-${r.record[1]}</div>` : ''}</td>${M.map(m => cell(m.key, r.metrics[m.key])).join('')}</tr>`).join('');
  const avg = `<tr class="sum"><td>Average</td>${M.map(m => { const a = st.avg[m.key]; return a ? `<td class="num ${zClass(a.z)}">${a.z >= 0 ? '+' : ''}${a.z.toFixed(2)}<div class="rk">avg rank ${a.rank_avg}</div></td>` : '<td></td>'; }).join('')}</tr>`;
  const gmr = `<tr class="sum"><td>Rank among ${peers}</td>${M.map(m => { const a = st.avg[m.key]; return a ? `<td class="num strong">${a.gm_rank} / ${a.of}</td>` : '<td></td>'; }).join('')}</tr>`;
  return `<h3>Roster profile (value set)</h3>
    <p class="lede">What this ${who}'s teams were good and bad at, season by season (${st.seasons.length} completed season${st.seasons.length > 1 ? 's' : ''} in charge${who === 'coach' ? ', counting seasons he coached at least half of' : ''}). Strengths and weaknesses are relative to the other ${peers}. Each cell is the team's rate and its league rank that season; colors compare it with the other 29 teams that year (z-score; for turnovers and points allowed, lower is better), so different eras are comparable.</p>
    <div class="stat-tiles" style="margin-bottom:12px">
      <div class="tile"><div class="k">Strengths${d.adjusted ? ' (raw)' : ''}</div><div class="small">${st.strengths.length ? list(st.strengths) : `<span class="muted">none in the top third of ${peers}</span>`}</div></div>
      <div class="tile"><div class="k">Weaknesses${d.adjusted ? ' (raw)' : ''}</div><div class="small">${st.weaknesses.length ? list(st.weaknesses) : `<span class="muted">none in the bottom third of ${peers}</span>`}</div></div>
      ${d.adjusted && d.adjusted.avg && Object.keys(d.adjusted.avg).length ? `
      <div class="tile tile-adj"><div class="k">Normalized strengths <span class="muted">(vs roster expectation)</span></div><div class="small">${(d.adjusted.strengths || []).length ? adjList(d.adjusted.strengths, d.adjusted.of) : `<span class="muted">none in the top third of ${peers}</span>`}</div></div>
      <div class="tile tile-adj"><div class="k">Normalized weaknesses <span class="muted">(vs roster expectation)</span></div><div class="small">${(d.adjusted.weaknesses || []).length ? adjList(d.adjusted.weaknesses, d.adjusted.of) : `<span class="muted">none in the bottom third of ${peers}</span>`}</div></div>` : ''}
      <div class="tile"><div class="k">Overall level</div><div class="v">#${st.level_rank} / ${of}</div><div class="small muted">average z ${st.level >= 0 ? '+' : ''}${st.level}</div></div>
      <div class="tile"><div class="k">Roster balance</div><div class="v">#${st.balance_rank} / ${of}</div><div class="small muted">avg shortfall ${st.shortfall} (0 = no weak spots)</div></div>
      <div class="tile"><div class="k">Specialization</div><div class="v">${st.spread >= 0.8 ? 'Specialist' : st.spread >= 0.5 ? 'Mixed' : 'Generalist'}</div><div class="small muted">spread ${st.spread} · #${st.spec_rank} most specialized</div></div>
    </div>
    <div class="table-wrap"><table class="style-table"><thead>${head}</thead><tbody>${rows}${avg}${gmr}</tbody></table></div>`;
}

/* ---------- roster brittleness (depth beyond the top two) ---------- */
function depthSection(d) {
  const dp = d.depth, M = S.depth_metrics;
  if (!dp || !dp.seasons || !dp.seasons.length) return '';
  const sg = v => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
  const list = xs => xs.map(x => `<b>${esc(x.noun)}</b> <span class="muted">(#${x.gm_rank}/${dp.of})</span>`).join(', ');
  const head = `<tr><th>Season</th><th class="num">Depth score</th>${M.map(m => `<th class="num" title="${m.higher_better ? 'Higher is better' : 'Lower is better'} (z oriented so + is better)">${esc(m.label)}</th>`).join('')}</tr>`;
  const cell = c => c ? `<td class="num ${zClass(c.v * 2)}">${sg(c.v)}<div class="rk">#${c.rank}</div></td>` : '<td class="num">–</td>';
  const pz = (p, k) => { const v = p.z[k]; if (v == null) return '<td class="num">–</td>';
    const cut = p.omitted.includes(k); return `<td class="num ${cut ? 'muted' : zClass(v)}" title="${cut ? 'Top two on the team: left out of the average' : ''}">${cut ? '<s>' + sg(v) + '</s>' : sg(v)}</td>`; };
  const rows = [...dp.seasons].reverse().map((r, i) => `
    <tr class="depth-row" data-i="${i}" style="cursor:pointer"><td class="nowrap">▸ ${seasonLabel(r.season)}${r.record && r.record[0] != null ? `<div class="rk">${r.record[0]}-${r.record[1]}</div>` : ''}</td>
      <td class="num strong ${zClass(r.score * 2)}">${sg(r.score)}<div class="rk">#${r.score_rank}/${r.of}</div></td>${M.map(m => cell(r.cats[m.key])).join('')}</tr>
    <tr class="depth-players" data-i="${i}" hidden><td colspan="${M.length + 2}"><table class="style-table"><thead><tr><th>Player</th><th class="num">G</th><th class="num">Min/g</th>${M.map(m => `<th class="num">${esc(m.label)}</th>`).join('')}</tr></thead><tbody>
      ${r.players.map(p => `<tr><td class="nowrap">${esc(p.name)} <span class="muted small">${esc(p.pos)}</span></td><td class="num">${p.g}</td><td class="num">${p.mpg}</td>${M.map(m => pz(p, m.key)).join('')}</tr>`).join('')}
    </tbody></table></td></tr>`).join('');
  const avg = `<tr class="sum"><td>Average</td><td class="num strong">${sg(dp.score)}<div class="rk">avg rank ${dp.score_rank_avg}</div></td>${M.map(m => { const a = dp.avg[m.key]; return a ? `<td class="num ${zClass(a.v * 2)}">${sg(a.v)}<div class="rk">avg rank ${a.rank_avg}</div></td>` : '<td></td>'; }).join('')}</tr>`;
  const gmr = `<tr class="sum"><td>Rank among GMs</td><td class="num strong">${dp.rank} / ${dp.of}</td>${M.map(m => { const a = dp.avg[m.key]; return a ? `<td class="num strong">${a.gm_rank} / ${a.of}</td>` : '<td></td>'; }).join('')}</tr>`;
  return `<h3>Roster brittleness (non-top-heavy value set)</h3>
    <p class="lede">Can the rest of the roster carry the load when stars get hurt? Each season, every player with 15+ games and 10+ minutes a game for the team is compared with his position group (guards, wings, bigs) league-wide that season (z-score; + is better, so for turnovers and points allowed lower raw numbers score higher). In each category the team's <b>top two players are left out</b> and the rest are averaged; the small number is that average's rank among the 30 teams. The depth score is the mean of the ten. Click a season to see the players (struck-through values are the top two that were left out).</p>
    <div class="stat-tiles" style="margin-bottom:12px">
      <div class="tile"><div class="k">Depth rank</div><div class="v">#${dp.rank} / ${dp.of}</div><div class="small muted">${dp.rank <= dp.of / 3 ? 'deep (least brittle)' : dp.rank > dp.of * 2 / 3 ? 'top-heavy (brittle)' : 'middle of the pack'} · avg ${sg(dp.score)}</div></div>
      <div class="tile"><div class="k">Depth strengths</div><div class="small">${(dp.strengths || []).length ? list(dp.strengths) : '<span class="muted">none in the top third of GMs</span>'}</div></div>
      <div class="tile"><div class="k">Depth weaknesses</div><div class="small">${(dp.weaknesses || []).length ? list(dp.weaknesses) : '<span class="muted">none in the bottom third of GMs</span>'}</div></div>
    </div>
    <div class="table-wrap"><table class="style-table depth-table"><thead>${head}</thead><tbody>${rows}${avg}${gmr}</tbody></table></div>`;
}
function bindDepth(view) {
  view.querySelectorAll('.depth-row').forEach(tr => tr.addEventListener('click', () => {
    const p = view.querySelector(`.depth-players[data-i="${tr.dataset.i}"]`);
    p.hidden = !p.hidden;
    tr.cells[0].innerHTML = tr.cells[0].innerHTML.replace(p.hidden ? '▾' : '▸', p.hidden ? '▸' : '▾');
  }));
}

async function renderGM(team, former = false) {
  const view = $('#view');
  const d = await getJSON(former ? `data/gm/former/${team}.json` : `data/gm/${team}.json`);
  const sc = d.scores;
  view.innerHTML = `<a class="back" href="#gms">← All GMs</a>${former ? ' <span class="small muted">(former GM: ranks are among the other former GMs)</span>' : ''}
    <div class="hero"><div class="who"><h2>${esc(d.name)}</h2>
      <p><span class="team-tag">${d.team}</span><a href="#team/${d.team}">${esc(d.team_name)}</a> · ${d.end_date ? `ran the team ${fmtDate(d.start_date)} – ${fmtDate(d.end_date)}` : `running the team since ${fmtDate(d.start_date)}`}${d.clipped ? ` (counted from ${seasonLabel(S.first_season)})` : ''} · ${d.seasons} season${d.seasons === 1 ? '' : 's'}${d.now_at ? ` · now runs <a href="#gm/${d.now_at}">${d.now_at}</a>` : ''}</p></div>
      <div class="stat-tiles">
        <div class="tile"><div class="k">${d.end_date ? 'Rank among former GMs' : 'GM rank'}</div><div class="v">${sc.overall.rank} / ${sc.overall.of}</div></div>
        <div class="tile"><div class="k">Score / season</div><div class="v">${fmt(sc.overall.per_season, 2)}</div></div>
        <div class="tile"><div class="k">Total score</div><div class="v">${fmt(sc.overall.total)}</div></div>
        <div class="tile"><div class="k">Rating</div><div class="v">${pill(sc.overall.rating)}</div></div>
      </div></div>
    <div class="toolbar">${initialToggle()}<span class="small muted">Off: only resolved scores (what actually happened; unfinished parts estimated from the latest production).</span></div>
    <h3>Scores by category</h3>${categoryTable(sc)}
    ${styleSection(d)}
    ${depthSection(d)}
    <h3>Best and worst moves</h3>${bestWorst(d)}
    ${movesSection(d.items)}`;
  bindMoves(view, d.items);
  bindInitialToggle(view);
  bindDepth(view);
}

async function renderTeam(team) {
  const view = $('#view');
  const d = await getJSON(`data/team/${team}.json`);
  const tiles = Object.entries(S.horizons).map(([h, l]) => {
    const t = S.teams[h].find(x => x.team === team);
    return `<div class="tile"><div class="k">${esc(l)}</div><div class="v">#${t.scores.overall.rank}</div><div class="small">${fmt(t.scores.overall.total)} · ${pill(t.scores.overall.rating)}</div></div>`;
  }).join('');
  const h = state.horizon in S.teams ? state.horizon : 'all';
  const ts = S.teams[h].find(x => x.team === team);
  const pj = S.projection && S.projection.teams.find(x => x.team === team);
  view.innerHTML = `<a class="back" href="#teams">← All teams</a>
    <div class="hero"><div class="who"><h2>${esc(d.team_name)}</h2>
      <p>${d.gm ? `Current GM: ${gmLink(team)}, since ${monthYear(d.gm.start_date)} · ` : ''}Current coach: ${coachLink(team)} · moves since ${S.team_horizon_start}</p></div>
      <div class="stat-tiles">${tiles}${pj ? `<div class="tile"><div class="k">${seasonLabel(S.projection.season)} outlook</div><div class="v"><a href="#outlook/${team}">#${pj.rank}</a></div><div class="small">${sgn(pj.net)} · ${Math.round(pj.wins)}-${82 - Math.round(pj.wins)}</div></div>` : ''}</div></div>
    <div class="toolbar">${initialToggle()}<span class="small muted">Off: only resolved scores (what actually happened; unfinished parts estimated from the latest production).</span></div>
    <h3>Scores by category <span class="small muted">(${esc(S.horizons[h])}; change on the Teams page)</span></h3>${categoryTable(ts.scores)}
    <h3>Best and worst moves since ${S.team_horizon_start}</h3>${bestWorst(d)}
    ${movesSection(d.items)}`;
  bindMoves(view, d.items);
  bindInitialToggle(view);
}

/* ---------- coaches ---------- */
const sgn = (v, d = 2) => v == null ? '–' : (v > 0 ? '+' : '') + Number(v).toFixed(d);
const zCls = v => v >= 3 ? 'z-vg' : v >= 1 ? 'z-g' : v > -1 ? 'z-ok' : v > -3 ? 'z-b' : 'z-vb';

function coachRows(list, linkFn, former) {
  return list.map((c, i) => `
    <tr class="link" data-href="${linkFn(c)}">
      <td class="rank">${i + 1}</td>
      <td class="name"><a href="${linkFn(c)}">${esc(c.name)}</a><div class="small muted">${esc(c.team_name)}</div></td>
      <td class="hide-sm"><span class="team-tag">${c.team}</span></td>
      <td class="num hide-sm">${former ? `${seasonLabel(c.first_season)} – ${seasonLabel(c.last_season)}` : seasonLabel(c.since)}<div class="rk">${c.games} games</div></td>
      <td class="num ${zCls(c.avg)}"><span class="strong">${sgn(c.avg)}</span></td>
      <td class="num hide-sm">${sgn(c.cumulative)}</td>
      <td class="num">${sgn(c.score)}</td>
      <td>${pill(c.rating)}</td>
    </tr>`).join('');
}

function renderCoaches() {
  const view = $('#view');
  const cur = [...(S.coaches || [])].sort((a, b) => a.rank - b.rank);
  const former = [...(S.former_coaches || [])].sort((a, b) => a.rank - b.rank);
  const head = former => `<thead><tr><th>#</th><th>Coach</th><th class="hide-sm">Team</th><th class="num hide-sm">${former ? 'Tenure' : 'Since'}</th>
    <th class="num" title="Games-weighted average overachievement per season (points per 100 possessions above projection)">Avg / season</th>
    <th class="num hide-sm" title="Sum over the tenure, in 82-game seasons">Cumulative</th>
    <th class="num" title="Average shrunk toward 0 by two average seasons; used for the rank">Rank score</th><th>Rating</th></tr></thead>`;
  view.innerHTML = `
    <h2>Coaches</h2>
    <p class="lede">Did the players play better or worse than projected under this coach? Each season, every player's Box Plus/Minus is projected from his last three seasons (with aging and regression) and compared with what he did. The team's minutes-weighted difference is in points per 100 possessions above projection. Ranked by the average over the coach's seasons with his current team.</p>
    <div class="table-wrap"><table>${head(false)}<tbody>${coachRows(cur, c => `#coach/${c.team}`, false)}</tbody></table></div>
    ${(S.coaches_new || []).length ? `<p class="small muted">No completed season with their team yet (not ranked): ${S.coaches_new.map(c => `<b>${esc(c.name)}</b> (${c.team})`).join(', ')}.</p>` : ''}
    <h2 style="margin-top:28px">Former coaches</h2>
    <p class="lede">Every finished coaching run since ${seasonLabel(S.first_season + 1)} with at least 20 games, one row per team, ranked the same way.</p>
    <div class="table-wrap"><table>${head(true)}<tbody>${coachRows(former, c => `#fcoach/${c.key}`, true)}</tbody></table></div>
    <p class="small muted">Rank score = average shrunk toward 0 by two average seasons, so one great year can't top the table. Ratings compare rank scores within each table. See Method for caveats (tanking seasons, mid-season changes, long tenures measured partly against their own earlier work).</p>`;
  bindRowLinks(view);
}

/* coaching-adjusted ("normalized") strengths and weaknesses */
function fmtAdj(key, v) {
  if (v == null) return '–';
  if (key === 'ts' || key === '3par') return (v * 100).toFixed(1) + '%';
  if (key === 'ftr') return v.toFixed(3);
  if (key === 'off' || key === 'def') return sgn(v, 1);
  return v.toFixed(1) + '%';
}

function fmtDelta(key, d) {
  if (d == null) return '–';
  if (key === 'ts' || key === '3par') return sgn(d * 100, 1) + ' pts';
  if (key === 'ftr') return sgn(d, 3);
  if (key === 'off' || key === 'def') return sgn(d, 1);
  return sgn(d, 1) + ' pts';
}

function adjList(xs, of) {
  return xs.map(x => `<b>${esc(x.noun)}</b> <span class="${(x.key === 'tov' ? -x.diff : x.diff) >= 0 ? 'pos' : 'neg'}">${fmtDelta(x.key, x.diff)}</span> <span class="muted">(#${x.rank}/${of})</span>`).join(', ');
}

function adjustedSection(c, peers) {
  const A = c.adjusted, M = S.adjusted_metrics || [];
  if (!A || !A.seasons || !A.seasons.length) return '';
  const of = A.of;
  const list = xs => adjList(xs, of);
  const head = `<tr><th>Season</th>${M.map(m => `<th class="num" title="${m.higher_better ? 'Higher is better' : 'Lower is better'}">${esc(m.label)}</th>`).join('')}</tr>`;
  const cell = (k, v) => v ? `<td class="num ${v.z != null ? zClass(v.z) : ''}" title="Expected ${fmtAdj(k, v.exp)} from these players' past seasons; actual ${fmtAdj(k, v.act)}; z ${v.z ?? '–'} vs the league that season">${fmtAdj(k, v.act)}<div class="rk">exp ${fmtAdj(k, v.exp)} · Δ ${fmtDelta(k, v.diff)}</div></td>` : '<td class="num">–</td>';
  const rows = [...A.seasons].reverse().map(r => `<tr><td class="nowrap">${seasonLabel(r.season)}</td>${M.map(m => cell(m.key, r.metrics[m.key])).join('')}</tr>`).join('');
  const avg = `<tr class="sum"><td>Average change vs expected</td>${M.map(m => { const a = A.avg[m.key]; return a ? `<td class="num ${zClass(a.z)}">${fmtDelta(m.key, a.diff)}<div class="rk">z ${a.z >= 0 ? '+' : ''}${a.z.toFixed(2)} vs league</div></td>` : '<td></td>'; }).join('')}</tr>`;
  const rk = `<tr class="sum"><td>Rank among ${esc(peers)}</td>${M.map(m => { const a = A.avg[m.key]; return a && a.rank ? `<td class="num strong">${a.rank} / ${a.of}</td>` : '<td></td>'; }).join('')}</tr>`;
  return `<h3>Coaching-adjusted strengths and weaknesses (normalized)</h3>
    <p class="lede">The roster profile above partly reflects the players a coach inherited. Here, each season compares the team's <b>actual</b> rates with what <b>the same players</b> were expected to produce, from their previous three seasons (recency-weighted) and the minutes he gave them. The change is compared with all 30 teams that season (z-score), averaged over his seasons and ranked against the other ${esc(peers)}. Shooting stats are usage-weighted; rebound, assist, steal and block rates add up across the five on the floor; offense and defense use offensive and defensive BPM.</p>
    <div class="stat-tiles" style="margin-bottom:12px">
      <div class="tile"><div class="k">Normalized strengths</div><div class="small">${A.strengths && A.strengths.length ? list(A.strengths) : `<span class="muted">none in the top third of ${esc(peers)}</span>`}</div></div>
      <div class="tile"><div class="k">Normalized weaknesses</div><div class="small">${A.weaknesses && A.weaknesses.length ? list(A.weaknesses) : `<span class="muted">none in the bottom third of ${esc(peers)}</span>`}</div></div>
    </div>
    <div class="table-wrap"><table class="style-table"><thead>${head}</thead><tbody>${rows}${avg}${rk}</tbody></table></div>
    <p class="small muted">Each cell: the team's actual rate (big), the rate expected from its players' track records and Δ = actual − expected (small); the color is how that change compares with every team that season. Ranks compare each coach's change with the league's typical change, so a small positive Δ can still rank low if most teams improved more. Only players with NBA history are compared.</p>`;
}

function otherRuns(c) {
  const runs = c.other_runs || [];
  if (!runs.length) return '';
  return `<h2 style="margin-top:32px">${c.end_date || c.key ? 'Other teams' : 'Former teams'}</h2>
    <p class="lede">${esc(c.name)}'s other head-coaching runs since ${seasonLabel(S.first_season + 1)}, each with its overall rating and roster profile (ranked among ${runs.some(r => r.current) ? 'the coaches in that table' : 'former coaches'}).</p>
    ${runs.map(r => {
      const link = r.current ? `#coach/${r.team}` : `#fcoach/${r.key}`;
      return `<div class="card" style="padding:14px 16px;margin-bottom:16px">
        <div class="hero" style="margin-bottom:8px"><div class="who"><h3 style="margin:0"><span class="team-tag">${r.team}</span><a href="${link}">${esc(r.team_name)}</a></h3>
          <p>${seasonLabel(r.first_season)} – ${r.current ? 'present' : seasonLabel(r.last_season)} · ${r.games} games (${r.record[0]}-${r.record[1]})${r.current ? ' · current team' : ''}</p></div>
          <div class="stat-tiles">
            <div class="tile"><div class="k">${r.current ? 'Coach rank' : 'Rank (former)'}</div><div class="v">${r.rank} / ${r.of}</div></div>
            <div class="tile"><div class="k">Avg / season</div><div class="v">${sgn(r.avg)}</div></div>
            <div class="tile"><div class="k">Cumulative</div><div class="v">${sgn(r.cumulative)}</div></div>
            <div class="tile"><div class="k">Rating</div><div class="v">${pill(r.rating)}</div></div>
          </div></div>
        ${styleSection(r, 'coach', r.current ? 'current coaches' : 'former coaches')}
        ${adjustedSection(r, r.current ? 'current coaches' : 'former coaches')}
        <p class="small"><a href="${link}">Season-by-season details for this run →</a></p></div>`;
    }).join('')}`;
}

async function renderCoach(id, former) {
  const view = $('#view');
  const c = await getJSON(former ? `data/coach/former/${id}.json` : `data/coach/${id}.json`);
  const plist = (ps, cls) => ps.length ? ps.map(p => `<div class="${cls}">${esc(p.name)} <span class="muted">${p.mp} min · proj ${sgn(p.proj, 1)} → ${sgn(p.actual, 1)}</span> <b>${sgn(p.contrib)}</b></div>`).join('') : '<span class="muted">–</span>';
  const rows = [...c.rows].reverse().map(r => `<tr>
      <td class="nowrap">${seasonLabel(r.season)}${r.share < 1 ? `<div class="rk">${Math.round(r.share * 100)}% of games</div>` : ''}</td>
      <td class="num">${r.w}-${r.l}</td>
      <td class="num hide-sm">${r.net_rtg != null ? sgn(r.net_rtg, 1) : '–'}</td>
      <td class="num">${sgn(r.proj)}</td><td class="num">${sgn(r.actual)}</td>
      <td class="num ${zCls(r.diff)}"><span class="strong">${sgn(r.diff)}</span></td>
      <td class="small hide-sm">${plist(r.over, '')}</td><td class="small hide-sm">${plist(r.under, '')}</td></tr>`).join('');
  view.innerHTML = `<a class="back" href="#coaches">← All coaches</a>${former ? ' <span class="small muted">(former coach: ranks are among the other former coaches)</span>' : ''}
    <div class="hero"><div class="who"><h2>${esc(c.name)}</h2>
      <p><span class="team-tag">${c.team}</span><a href="#team/${c.team}">${esc(c.team_name)}</a> · ${former ? `coached ${seasonLabel(c.first_season)} – ${seasonLabel(c.last_season)}` : `head coach since ${seasonLabel(c.since)}`} · ${c.games} games (${c.seasons} seasons)</p></div>
      <div class="stat-tiles">
        <div class="tile"><div class="k">${former ? 'Rank (former)' : 'Coach rank'}</div><div class="v">${c.rank} / ${c.of}</div></div>
        <div class="tile"><div class="k">Avg / season</div><div class="v">${sgn(c.avg)}</div></div>
        <div class="tile"><div class="k">Cumulative</div><div class="v">${sgn(c.cumulative)}</div></div>
        <div class="tile"><div class="k">Rating</div><div class="v">${pill(c.rating)}</div></div>
      </div></div>
    <h3>Season by season</h3>
    <p class="lede">Projected and actual are the roster's minutes-weighted Box Plus/Minus × 5 (points per 100 possessions vs. an average team); the difference, centered on the league that season, is the overachievement. Over- and under-achievers show each player's projection → actual BPM and his contribution to the team's difference.</p>
    <div class="table-wrap"><table class="style-table"><thead><tr><th>Season</th><th class="num">Record</th><th class="num hide-sm">Net rating</th>
      <th class="num">Projected</th><th class="num">Actual</th><th class="num">Overachievement</th><th class="hide-sm">Biggest overachievers</th><th class="hide-sm">Biggest underachievers</th></tr></thead>
      <tbody>${rows}
      <tr class="sum"><td>Average</td><td class="num">${c.rows.reduce((a, r) => a + r.w, 0)}-${c.rows.reduce((a, r) => a + r.l, 0)}</td><td class="hide-sm"></td><td></td><td></td>
        <td class="num ${zCls(c.avg)}"><span class="strong">${sgn(c.avg)}</span></td><td class="hide-sm"></td><td class="hide-sm"></td></tr></tbody></table></div>
    ${styleSection(c, 'coach', former ? 'former coaches' : 'current coaches')}
    ${adjustedSection(c, former ? 'former coaches' : 'current coaches')}
    ${otherRuns(c)}`;
}

/* ---------- outlook (this season's expectation score) ---------- */
async function renderOutlook() {
  const view = $('#view');
  const P = S.projection, LU = await lineupsData();
  const eth = (t, k) => { const x = LU[t.team]; return x ? `<td class="num" title="${x.counts[k].ok} of ${x.rotation} rotation players are OK or better (3 or lower on the 1-5 scale); ${x.counts[k].bad} above 3">${x.counts[k].ok}<span class="muted small">/${x.rotation}</span></td>` : '<td class="num">–</td>'; };
  if (!P) { view.innerHTML = '<p class="empty">No roster projection yet.</p>'; return; }
  view.innerHTML = `
    <h2>${seasonLabel(P.season)} Outlook</h2>
    <p class="lede">The <b>expectation score</b> projects each team's net rating (points per 100 possessions vs an average team) from its current roster: every player's projected impact (Box Plus/Minus from his last three seasons, with aging; rookies from their draft slot and college stats) weighted by his projected minutes and games, with each roster summing to the same 19,680 minutes of an 82-game season. Click a team for its projected rotation. <a href="#injuries"><b>Severe injuries →</b></a> who will miss games this season, why, and for how long.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>#</th><th>Team</th><th class="num" title="Projected net rating, points per 100 possessions vs an average team">Expectation score</th><th class="num hide-sm" title="From the projected roster alone">Roster</th><th class="num hide-sm" title="Actual net rating last season (vs league average), weighted 25%">Last season</th><th class="num">Projected wins</th><th class="hide-sm">Top contributors</th><th class="num hide-sm">Roster</th><th class="num" title="Rotation players (15+ projected min/g) who are OK or better on offense (3 or lower on the 1-5 lineup scale)">Off. ethos</th><th class="num" title="The same on defense">Def. ethos</th></tr></thead>
      <tbody>${P.teams.map(t => `<tr class="link" data-href="#outlook/${t.team}">
        <td class="rank">${t.rank}</td>
        <td class="name"><span class="team-tag">${t.team}</span><a href="#outlook/${t.team}">${esc(t.team_name)}</a></td>
        <td class="num ${zCls(t.net / 1.5)}"><span class="strong">${sgn(t.net)}</span></td>
        <td class="num hide-sm">${sgn(t.roster_net)}</td><td class="num hide-sm">${t.last_net == null ? '–' : sgn(t.last_net)}</td>
        <td class="num">${Math.round(t.wins)}-${82 - Math.round(t.wins)}</td>
        <td class="hide-sm small">${t.top.map(esc).join(', ')}</td>
        <td class="num hide-sm">${t.roster_size}</td>${eth(t, 'o')}${eth(t, 'd')}</tr>`).join('')}</tbody></table></div>
    <p class="small muted">Rosters are the current Basketball-Reference team pages (including training-camp players, who mostly project to few minutes). Rookies are projected from draft position plus college stats where available (international players from draft position only); their roles grow where the roster leaves minutes open at their position. See Method for details and the backtest.</p>`;
  bindRowLinks(view);
}

let LINEUPS = null;
let FANT = null;
async function fantasyData() { if (!FANT) { try { FANT = (await getJSON('data/fantasy.json')).players || {}; } catch (e) { FANT = {}; } } return FANT; }
const prodTip = 'Production grade: PER vs a typical rotation player (13) and his own 3-season PER, plus a bonus for beating what his team got last season from his position and starter/bench slot; PER 30+ over 25+ minutes or 60+ fantasy points is an A+. Hover a grade for its parts.';
// plain-language rationale for a box score's Grade / Off / Def (hover)
const tipEsc = t => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const cpList = who => (who || []).map(([n, d]) => `${n} ${sgn(d, 1)}`).join(', ');
const lvl = (v, hi, lo) => v >= hi ? 'Strong' : v >= 0 ? 'Solid' : v > lo ? 'Below-par' : 'Rough';
const statBits = x => [x.pts != null ? `${x.pts} pts` : '', x.trb ? `${x.trb} reb` : '', x.ast ? `${x.ast} ast` : '', x.stl ? `${x.stl} stl` : '', x.blk ? `${x.blk} blk` : '', x.tov ? `${x.tov} TO` : ''].filter(Boolean).join(', ');
const gradeLead = x => { const q = x.parts; const cp = q.cp_who && q.cp_who.length ? (q.counterparts > 1 ? `; his matchup (${q.cp_who.map(c => c[0]).join(', ')}) outplayed expectations, which cost him` : q.counterparts < -1 ? `; he got the better of his matchup (${q.cp_who.map(c => c[0]).join(', ')})` : '') : '';
  return `${lvl(x.score, 3, -3)} game overall (${statBits(x)}): ${q.vs_exp >= 0 ? 'better' : 'worse'} than we expect from him${q.pm_rel >= 3 ? ', and the team did better with him on the floor' : q.pm_rel <= -3 ? ', and the team did worse with him on the floor' : ''}${cp}.`; };
const gradeWhy = x => {
  const q = x.parts;
  if (!q) return 'Under 5 minutes: not graded';
  const L = [gradeLead(x), '', `Box score: game impact ${sgn(q.bpm, 1)} (55% weight) → ${sgn(0.55 * q.bpm, 2)}`,
    `Vs his expectation (${sgn(x.exp, 1)}): ${q.vs_exp >= 0 ? 'beat it' : 'fell short'} by ${Math.abs(q.vs_exp).toFixed(1)} (30%) → ${sgn(0.30 * q.vs_exp, 2)}`,
    `+/− vs his team: ${q.pm_rel >= 0 ? 'better' : 'worse'} than the team margin by ${Math.abs(q.pm_rel).toFixed(1)} per 36 (15%) → ${sgn(0.15 * q.pm_rel, 2)}`];
  if (q.cp_who && q.cp_who.length) L.push(`Counterparts (${cpList(q.cp_who)}) ${q.counterparts > 0 ? 'beat their expectations' : 'were held under their expectations'} by ${Math.abs(q.counterparts).toFixed(1)} on average (20%) → ${q.counterparts > 0 ? 'docked' : 'credited'} ${sgn(-0.20 * q.counterparts, 2)}`);
  else L.push('No positional counterpart with similar minutes: no adjustment');
  if (q.impact != null) {
    const pp = q.prod_parts || {};
    L.push(`= impact score ${sgn(q.impact, 2)} (70% of the grade) → ${sgn(0.7 * q.impact, 2)}`, '',
      `Production: game PER ${pp.per != null ? pp.per.toFixed(1) : '–'}${x.fp != null ? `, ${x.fp} fantasy pts` : ''}`,
      `  vs a typical rotation player (PER 13): ${sgn(pp.typical, 2)}`,
      `  vs his own baseline (PER ${pp.base}, last 3 seasons): ${sgn(pp.own, 2)}`,
      `  vs ${pp.slot_who || "his team's slot last season (same position, starter/bench)"} (PER ${pp.slot_per}): ${pp.slot > 0 ? sgn(pp.slot, 2) : '+0 (upside only: never docked for replacing a better player)'}`,
      `= production ${sgn(q.prod, 2)} on the grade scale (30%) → ${sgn(0.3 * q.prod, 2)}`);
    if (q.prod_floor === 'A+') L.push('Otherworldly line (PER 30+ over 25+ minutes, or 60+ fantasy points): an A+');
    else if (q.prod_floor === 'A-') L.push('Big night (45+ fantasy points, or PER 25+ and 10 over his baseline): an A− at worst');
  }
  if (q.floor || q.bpm >= 12 || (x.gmsc || 0) >= 28) L.push('Monster box score (impact +12 or game score 28+): an A− at worst');
  L.push(`= ${sgn(x.score, 2)} → ${x.grade}`, curveTxt('grade', 'game', x.grade));
  return tipEsc(L.join('\n')).replace(/\n/g, '&#10;');
};
const offWhy = x => x.off == null || x.off_score == null ? '' : tipEsc([`${lvl(x.off_score, 2, -2)} offensive game: ${x.pts ?? 0} points${x.ast ? `, ${x.ast} assist${x.ast === 1 ? '' : 's'}` : ''}${x.tov ? `, ${x.tov} turnover${x.tov === 1 ? '' : 's'}` : ''}, ${x.off >= x.exp_off ? 'above' : 'below'} his usual offense (scoring efficiency, free throws drawn, offensive boards and turnovers all count).`, '', `Offensive impact ${sgn(x.off, 1)} (60%) → ${sgn(0.6 * x.off, 2)}`,
  `Vs his expected offense (${sgn(x.exp_off, 1)}): ${sgn(x.off - x.exp_off, 1)} (40%) → ${sgn(0.4 * (x.off - x.exp_off), 2)}`,
  `= ${sgn(x.off_score, 2)} → ${x.off_grade}`, curveTxt('off_grade', 'game', x.off_grade)].join('\n')).replace(/\n/g, '&#10;');
const defWhy = x => {
  const q = x.def_parts;
  if (!q || x.def_score == null) return '';
  const cpTxt = q.cp_who && q.cp_who.length ? (q.counterparts_off > 1 ? `, but his matchup (${q.cp_who.map(c => c[0]).join(', ')}) scored better than usual on him` : q.counterparts_off < -1 ? `, and he held his matchup (${q.cp_who.map(c => c[0]).join(', ')}) below their usual offense` : '') : '';
  const L = [`${lvl(x.def_score, 1, -1)} defensive game: ${[x.trb ? `${x.trb} rebound${x.trb === 1 ? '' : 's'}` : '', x.stl ? `${x.stl} steal${x.stl === 1 ? '' : 's'}` : '', x.blk ? `${x.blk} block${x.blk === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ') || 'few defensive stats'}, ${q.vs_exp >= 0 ? 'above' : 'below'} his usual defense${cpTxt}.`, '',
    `Defensive impact ${sgn(q.def, 1)} (boards, steals, blocks, fouls, +/−; 50%) → ${sgn(0.5 * q.def, 2)}`,
    `Vs his expected defense: ${sgn(q.vs_exp, 1)} (25%) → ${sgn(0.25 * q.vs_exp, 2)}`];
  if (q.cp_who && q.cp_who.length) L.push(`Counterparts' offense vs their expectations (${cpList(q.cp_who)}): ${sgn(q.counterparts_off, 1)} on average (25%) → ${q.counterparts_off > 0 ? 'docked' : 'credited'} ${sgn(-0.25 * q.counterparts_off, 2)}`);
  L.push(`= ${sgn(x.def_score, 2)} → ${x.def_grade}`, curveTxt('def_grade', 'game', x.def_grade));
  return tipEsc(L.join('\n')).replace(/\n/g, '&#10;');
};
// the production grade with its rationale on hover
const prodWhy = (q, score) => !q ? '' : [`PER ${q.per.toFixed(1)}`,
  `vs a typical rotation player (13): ${sgn(q.typical, 2)}`,
  `vs his own baseline (${q.base}, last 3 seasons): ${sgn(q.own, 2)}`,
  `vs ${q.slot_who || 'his slot last season'} (PER ${q.slot_per}): ${q.slot > 0 ? sgn(q.slot, 2) : '+0 (upside only)'}`,
  q.floor || '', `= production ${sgn(score, 2)}`].filter(Boolean).map(tipEsc).join('&#10;');
const prodCell = (g, q, score) => `<span class="has-tip" title="${prodWhy(q, score)}">${g && g !== 'N/A' ? gradePill(g) : '<span class="muted">–</span>'}</span>`;
async function lineupsData() { if (!LINEUPS) { try { LINEUPS = await getJSON('data/lineups.json'); } catch (e) { LINEUPS = {}; } } return LINEUPS; }
function lineupBlurb(l) {   // who provides what, and how liabilities are covered
  const by = {};
  Object.entries(l.providers).forEach(([k, n]) => { (by[n] = by[n] || []).push(k); });
  const parts = Object.entries(by).map(([n, ks]) => `<b>${esc(n)}</b> brings ${esc(styList(ks))}`);
  const covers = l.covers.map(c => esc(c) + '.');
  return `${parts.length ? parts.join('; ') + '.' : ''} ${covers.join(' ')}${l.gaps.length ? ` What this five lacks: ${esc(styList(l.gaps))}.` : ' It covers every core skill.'}`;
}
function unitSection(team, L, full = true) {   // rotation players by five-man role, and the best five
  const x = L && L[team];
  if (!x) return '';
  const c = x.counts, l = x.lineup;
  const tile = (k, w) => `<div class="tile"><div class="k">${w} ethos</div><div class="v">${c[k].ok} of ${x.rotation}</div><div class="small muted">rotation players OK or better (3 or lower on the 1–5 scale)${c[k].bad ? ` · ${c[k].bad} liabilit${c[k].bad === 1 ? 'y' : 'ies'} (above 3)` : ''}${c[k].unknown ? ` · ${c[k].unknown} not tracked yet` : ''}</div></div>`;
  const rn = v => v == null ? '–' : v.toFixed(1);
  const lu = !l ? '' : `<h3>Best five-man lineup</h3>
    <div class="table-wrap"><table><thead><tr><th>Player</th><th>Pos</th><th class="num" title="1 leads the unit, 5 has to be hidden">Offense role</th><th class="num">Defense role</th><th class="num" title="Outlook projected impact (BPM)">Impact</th></tr></thead><tbody>
      ${l.players.map(p => `<tr class="link" data-href="#splayer/${p.pid}"><td><a href="#splayer/${p.pid}">${esc(p.name)}</a></td><td>${esc(p.pos)}</td><td class="num ${p.o >= 4 ? 'd-col-red' : ''}">${rn(p.o)}</td><td class="num ${p.d >= 4 ? 'd-col-red' : ''}">${rn(p.d)}</td><td class="num">${sgn(p.bpm, 1)}</td></tr>`).join('')}
      <tr class="sum"><td>Lineup</td><td></td><td class="num">${rn(l.roles.o)}</td><td class="num">${rn(l.roles.d)}</td><td class="num strong">${sgn(l.net, 1)}</td></tr></tbody></table></div>
    <p><b>Projected impact: ${sgn(l.net, 1)} per 100 possessions</b> (the five players' projected impact adds up to the unit's net rating vs an average lineup), synergy ${sgn(l.synergy, 1)}.
</p>
    <p>${lineupBlurb(l)}</p>`;
  const alts = (x.alts || []).map(a => `<h4>Alternative unit around ${esc(a.anchor)}</h4>
    <p>${a.players.map(p => `<a href="#splayer/${p.pid}">${esc(p.name)}</a> <span class="muted small">(${rn(p.o)} / ${rn(p.d)})</span>`).join(', ')} · projected impact <b>${sgn(a.net, 1)}</b> per 100</p>
    <p class="small">${lineupBlurb(a)} ${a.clash ? "He doesn't fit beside the best five's center (two non-shooting centers crowd the paint), so he anchors this unit instead: when the starter sits, or as the second-unit big." : 'The best unit with him at center.'}</p>`).join('');
  return `<div class="stat-tiles" style="margin-bottom:12px">${tile('o', 'Offensive')}${tile('d', 'Defensive')}</div>${full ? lu + alts : ''}`;
}
async function renderOutlookTeam(team) {
  const view = $('#view');
  const P = await getJSON('data/projection.json');
  const t = P.teams.find(x => x.team === team);
  if (!t) { view.innerHTML = '<p class="empty">No projection for this team.</p>'; return; }
  const bt = P.backtest || [];
  view.innerHTML = `<a class="back" href="#outlook">← Outlook</a>
    <div class="hero"><div class="who"><h2>${esc(t.team_name)}</h2>
      <p>${seasonLabel(P.season)} projection · <a href="#team/${team}">team moves</a> · GM ${gmLink(team)} · coach ${coachLink(team)}</p></div>
      <div class="stat-tiles">
        <div class="tile"><div class="k">Expectation rank</div><div class="v">${t.rank} / ${P.teams.length}</div></div>
        <div class="tile"><div class="k">Expectation score</div><div class="v">${sgn(t.net)}</div><div class="small muted">75% roster ${sgn(t.roster_net)} + 25% last season ${t.last_net == null ? '–' : sgn(t.last_net)}</div></div>
        <div class="tile"><div class="k">Projected record</div><div class="v">${Math.round(t.wins)}-${82 - Math.round(t.wins)}</div></div>
      </div></div>
    <h3>Projected rotation</h3>
    <p class="lede">Ordered by projected minutes. <b>Games</b> are his projected games played (recent games regressed toward 65; two-way players at most 50), and <b>min / game</b> = projected minutes ÷ games. <b>Impact</b> is his projected impact: Box Plus/Minus blended 50/50 with EPM in seasons where EPM exists (2025-26 so far), and <b>contribution</b> his share of the team's expectation score (minutes × impact vs league average, in points per 100). Rookies and newcomers get a bigger role where the roster's veterans at their position (guard / wing / big) fall short of the league's usual minutes.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>#</th><th>Player</th><th class="num">Age</th><th class="num">Pos</th><th class="hide-sm">Last season</th>
        <th class="num">Games</th><th class="num">Min / game</th><th class="num hide-sm">Minutes</th><th class="num" title="Projected impact: Box Plus/Minus blended 50/50 with EPM for seasons where EPM exists">Impact (BPM+EPM)</th><th class="num">Contribution</th></tr></thead>
      <tbody>${t.players.map((p, i) => {
        const c = p.college;
        const note = p.bpm_basis === 'history' ? 'projected from last 3 seasons'
          : p.bpm_basis === 'rookie+college' ? 'rookie: draft slot + college stats'
          : p.bpm_basis === 'rookie' ? 'rookie: draft-slot average' : 'no NBA history: replacement level';
        return `<tr>
        <td class="rank">${i + 1}</td>
        <td><a href="#splayer/${p.pid}">${esc(p.name)}</a>${p.exp === 'R' ? ' <span class="pill OK">ROOKIE</span>' : ''}${p.tw ? ' <span class="pill N_A">TWO-WAY</span>' : ''}${p.breakout ? ' <span class="pill GOOD" title="Young, projected for a real role, and a big jump in impact or minutes">BREAKOUT?</span>' : ''}${p.strong_finish ? ` <span class="pill GOOD" title="Game score per 36 over his last ${p.late.n} games: ${p.late.gmsc36_late} vs ${p.late.gmsc36} for the season">STRONG FINISH</span>` : ''}${p.regression ? ' <span class="pill BAD" title="Minutes per game fell below 75% of the season before (a demotion, not injuries), so no development bump">REGRESSION?</span>' : ''}
          <div class="rk">${esc(note)} · ${esc(p.mp_basis)}</div>
          ${c ? `<div class="rk">${esc(c.season)} ${esc(c.college || '')}: ${(c.pts40).toFixed(1)} pts, ${(c.trb40).toFixed(1)} reb, ${(c.ast40).toFixed(1)} ast per 40 · ${(c.ts * 100).toFixed(1)}% TS</div>` : ''}</td>
        <td class="num">${p.age ?? '–'}</td>
        <td class="num">${esc(p.pos || '–')}</td>
        <td class="hide-sm small">${p.last ? `${p.last.team === 'TOT' ? 'multiple teams' : p.last.team}: ${p.last.g ?? '?'} g, ${p.last.mp} min, BPM ${sgn(p.last.bpm, 1)}${p.last.epm != null ? `, EPM ${sgn(p.last.epm, 1)}` : ''}` : '<span class="muted">did not play</span>'}</td>
        <td class="num">${p.g}</td>
        <td class="num strong">${p.mpg}</td>
        <td class="num hide-sm">${p.mp.toLocaleString()}</td>
        <td class="num ${zCls(p.bpm / 1.5)}">${sgn(p.bpm, 1)}</td>
        <td class="num strong">${sgn(p.contrib)}</td></tr>`;
      }).join('')}
      <tr class="sum"><td></td><td>Team</td><td></td><td></td><td class="hide-sm"></td><td></td><td></td>
        <td class="num hide-sm">${t.players.reduce((a, p) => a + p.mp, 0).toLocaleString()}</td><td></td><td class="num strong" title="Roster projection (the players' contributions add up to this)">${sgn(t.roster_net)}</td></tr></tbody></table></div>
    <p class="small muted">Contributions add up to the roster projection (${sgn(t.roster_net)}). The expectation score blends it 75/25 with the team's actual net rating last season (${t.last_net == null ? '–' : sgn(t.last_net)} vs league average), which tracks real results better in the backtest.</p>
    ${P.college_model ? `<p class="small muted">College model: fitted on ${P.college_model.samples} past draftees; typical error ${P.college_model.mae_model} BPM vs ${P.college_model.mae_prior} for draft slot alone (leave-one-draft-year-out) — ${P.college_model.used ? 'used for rookies with college stats' : 'not better than draft slot, so not used'}.</p>` : ''}
    ${bt.length ? `<p class="small muted">Backtest (past seasons rebuilt from each season's roster with projected minutes): correlation with real net rating ${bt.map(r => `${seasonLabel(r.season)} ${r.corr}`).join(', ')}; typical miss ${bt.map(r => r.mae_net).join(' / ')} points.</p>` : ''}
    <h3>Five-man roles and best lineup</h3>
    ${unitSection(team, await lineupsData())}
    ${projProfileSection(t, P)}
    ${projDepthSection(t, P)}`;
}

/* ---------- projected roster profile + brittleness (Outlook team page) ---------- */
function fmtPlayerRate(key, v) {
  if (v == null) return '–';
  if (key === '3pa40') return v.toFixed(1);
  if (key === 'ppp' || key === 'drtg') return v.toFixed(1);
  if (['ts', '3par'].includes(key)) return (v * 100).toFixed(1) + '%';
  if (key === 'ftr') return v.toFixed(3);
  return v.toFixed(1) + '%';
}
const rankClass = (rank, n) => rank <= 10 ? 'z-g' : rank > n - 10 ? 'z-b' : '';   // top 10 green, bottom 10 red
function projProfileSection(t, P) {
  const pr = t.profile, M = P.profile_metrics, n = P.teams.length;
  if (!pr || !pr.cats) return '';
  const list = xs => xs.map(x => `<b>${esc(x.noun)}</b> <span class="muted">(#${x.rank}/${n})</span>`).join(', ');
  const sg = v => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
  return `<h3>Projected roster profile</h3>
    <p class="lede">What this rotation should be good and bad at, from each player's recent individual rates (last three seasons, recency-weighted; players with no NBA history get last season's average for their position group) weighted by his projected minutes (shooting, turnovers, foul drawing and points per possession also by usage). 3-point volume is his estimated three-point attempts per 40 minutes (usage, turnover and free-throw rates times 3PA ÷ FGA), so a high-usage shooter counts fully. Points per possession and points allowed use individual offensive and defensive ratings (per 100 possessions); the other rates are the average player on the floor. Each cell is ranked against the other ${n - 1} projected rosters: top 10 green, bottom 10 red. 3PT volume is the share of shots that are threes (3PA / FGA), not the raw number of threes.</p>
    <div class="stat-tiles" style="margin-bottom:12px">
      <div class="tile"><div class="k">Projected strengths</div><div class="small">${pr.strengths.length ? list(pr.strengths) : '<span class="muted">none in the top third</span>'}</div></div>
      <div class="tile"><div class="k">Projected weaknesses</div><div class="small">${pr.weaknesses.length ? list(pr.weaknesses) : '<span class="muted">none in the bottom third</span>'}</div></div>
      <div class="tile"><div class="k">Overall level</div><div class="v">#${pr.level_rank} / ${n}</div><div class="small muted">average z ${sg(pr.level)}</div></div>
    </div>
    <div class="table-wrap"><table class="style-table"><thead><tr><th></th>${M.map(m => `<th class="num" title="${m.higher_better ? 'Higher is better' : 'Lower is better'}">${esc(m.label)}</th>`).join('')}</tr></thead><tbody>
      <tr><td>Projected</td>${M.map(m => { const c = pr.cats[m.key]; return c ? `<td class="num ${rankClass(c.rank, n)}" title="z ${sg(c.z)} vs the other projected rosters">${fmtPlayerRate(m.key, c.v)}<div class="rk">#${c.rank}</div></td>` : '<td class="num">–</td>'; }).join('')}</tr>
    </tbody></table></div>`;
}
function projDepthSection(t, P) {
  const dp = t.depth, M = P.profile_metrics, n = P.teams.length;
  if (!dp || !dp.cats || dp.score == null) return '';
  const sg = v => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
  const list = xs => xs.map(x => `<b>${esc(x.noun)}</b> <span class="muted">(#${x.rank}/${n})</span>`).join(', ');
  const pz = (p, k) => { const v = p.z[k]; if (v == null) return '<td class="num">–</td>';
    const cut = p.omitted.includes(k); return `<td class="num ${cut ? 'muted' : zClass(v)}">${cut ? '<s>' + sg(v) + '</s>' : sg(v)}</td>`; };
  return `<h3>Projected roster brittleness</h3>
    <p class="lede">The GM-page brittleness test applied to this projection: every player projected for 15+ games and 10+ minutes a game, his recent rates compared with his position group (guards, wings, bigs) league-wide last season (z-score, + is better). In each category the <b>top two are left out</b> and the rest averaged, then ranked against the other projected rosters. Struck-through values are the top two; <i>est.</i> marks players with no NBA history (position average).</p>
    <div class="stat-tiles" style="margin-bottom:12px">
      <div class="tile"><div class="k">Depth rank</div><div class="v">#${dp.rank} / ${n}</div><div class="small muted">${dp.rank <= n / 3 ? 'deep (least brittle)' : dp.rank > n * 2 / 3 ? 'top-heavy (brittle)' : 'middle of the pack'} · depth score ${sg(dp.score)}</div></div>
      <div class="tile"><div class="k">Depth strengths</div><div class="small">${dp.strengths.length ? list(dp.strengths) : '<span class="muted">none in the top third</span>'}</div></div>
      <div class="tile"><div class="k">Depth weaknesses</div><div class="small">${dp.weaknesses.length ? list(dp.weaknesses) : '<span class="muted">none in the bottom third</span>'}</div></div>
    </div>
    <div class="table-wrap"><table class="style-table"><thead><tr><th>Player</th><th class="num">G</th><th class="num">Min/g</th>${M.map(m => `<th class="num">${esc(m.label)}</th>`).join('')}</tr></thead><tbody>
      ${dp.players.map(p => `<tr><td class="nowrap">${esc(p.name)} <span class="muted small">${esc(p.pos || '')}${p.est ? ' · est.' : ''}</span></td><td class="num">${p.g}</td><td class="num">${p.mpg}</td>${M.map(m => pz(p, m.key)).join('')}</tr>`).join('')}
      <tr class="sum"><td>Average without the top two</td><td></td><td></td>${M.map(m => { const c = dp.cats[m.key]; return c ? `<td class="num strong ${rankClass(c.rank, n)}">${sg(c.v)}<div class="rk">#${c.rank}</div></td>` : '<td></td>'; }).join('')}</tr>
    </tbody></table></div>`;
}

async function renderInjuries() {
  const view = $('#view');
  const P = await getJSON('data/projection.json');
  const rows = P.injuries || [];
  view.innerHTML = `<a class="back" href="#outlook">← Outlook</a>
    <h2>Severe injuries, ${seasonLabel(P.season)}</h2>
    <p class="lede">Long-term injuries built into the Outlook: who is out, the nature of the injury, the estimated return and how many games he is projected to play. Games missed by the return date = days after opening night × 82/170. Some calls are set by hand and are deliberately pessimistic (recurring or unexplained injuries, older players coming back from major surgery). The minutes they miss go to teammates. Sources: team reports and ESPN's injury tracker; return dates move, so this is a snapshot.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Team</th><th>Player</th><th>Injury</th><th class="num">Est. return</th><th class="num" title="Games missed by the estimated return date">Games missed</th><th class="num">Projected games</th><th class="num">Min / game</th><th class="hide-sm">Last season</th></tr></thead>
      <tbody>${rows.map(i => `<tr>
        <td><span class="team-tag">${i.team}</span><a href="#outlook/${i.team}">${esc(i.team)}</a></td>
        <td class="strong">${esc(i.player)}${i.note ? `<div class="rk">${esc(i.note)}</div>` : ''}</td>
        <td>${esc(i.injury)}</td>
        <td class="num nowrap">${i.out_for_season ? '<span class="pill VERY_BAD">OUT FOR SEASON</span>' : i.est_return ? fmtDate(i.est_return) : '–'}</td>
        <td class="num">${i.missed ?? '–'}</td>
        <td class="num strong">${i.games ?? '–'}${i.set_games ? ' <span class="rk" title="Set by hand (pessimistic)">set</span>' : ''}</td>
        <td class="num">${i.mpg ?? '–'}</td>
        <td class="hide-sm small">${i.last ? `${i.last.g} g, ${i.last.mpg} min/g, BPM ${sgn(i.last.bpm, 1)}` : '<span class="muted">did not play</span>'}</td></tr>`).join('')}</tbody></table></div>`;
}

/* ---------- this season, game by game (2026-27 Teams tab) ---------- */
const gradeCls = g => !g || g === 'N/A' ? 'N_A' : g[0] === 'A' ? 'VERY_GOOD' : g === 'B+' || g === 'B' ? 'GOOD' : g === 'B-' || g === 'C+' ? 'OK' : g[0] === 'C' ? 'BAD' : 'VERY_BAD';
const gradePill = g => `<span class="pill ${gradeCls(g)}">${esc(g || 'N/A')}</span>`;
const gameLabel = g => `${g.away} ${g.away_pts} @ ${g.home} ${g.home_pts}`;
async function seasonData() { if (!S._season) { S._season = await getJSON('data/season/season.json'); CURVE = S._season.curve || null;
  try { const T = await getJSON('data/styles/track.json'); if (T.season === S._season.season) S._season._track = T; } catch (e) { /* no tracking yet */ } } return S._season; }
let CURVE = null;   // this season's letter curve: cut scores per letter for season grades and box scores
// "B on the curve: +1.6 to +2.7, the top 22-34% of 1971 graded games this season"
function curveTxt(gk, lvl, g) {
  const C = CURVE && CURVE[gk]; if (!C || !g || g === 'N/A') return '';
  const cuts = C[lvl], i = cuts.findIndex(c => c[1] === g); if (i < 0) return '';
  const sh = CURVE.shares, top = i ? Math.round(100 * sh[i - 1][0]) : 0, bot = Math.round(100 * sh[i][0]);
  const rng = i === 0 ? `${sgn(cuts[0][0], 1)} or better` : i === cuts.length - 1 ? `below ${sgn(cuts[i - 1][0], 1)}` : `${sgn(cuts[i][0], 1)} to ${sgn(cuts[i - 1][0], 1)}`;
  const who = lvl === 'game' ? `${C.games} graded games` : `${C.players} players with enough games`;
  return `${g} on the curve: ${rng}, ${i === 0 ? `the top ${bot}%` : i === cuts.length - 1 ? `the bottom ${100 - top}%` : `the top ${top}–${bot}%`} of ${who} this season`;
}
const seasonTip = (p, gk) => { const pc = p[gk === 'grade' ? 'grade_pct' : gk.replace('grade', 'pct')]; const c = curveTxt(gk, 'season', p[gk]);
  return tipEsc([c, pc != null ? `At or above ${pc}% of them` : ''].filter(Boolean).join('. ')); };
function teamSelect(Z, team) {
  return `<label class="small">Team <select id="season-team"><option value="">All teams</option>${[...Z.teams].sort((a, b) => a.team_name.localeCompare(b.team_name)).map(t => `<option value="${t.team}"${t.team === team ? ' selected' : ''}>${esc(t.team_name)}</option>`).join('')}</select></label>`;
}
function bindTeamSelect(view) {
  const sel = view.querySelector('#season-team');
  if (sel) sel.addEventListener('change', () => { location.hash = sel.value ? `#season/${sel.value}` : '#season'; });
}
// a team's best season grade among players who count on the leaderboards (12+ min/game, enough graded games)
const topGrade = (Z, t) => t.players.filter(p => p.score != null && p.graded >= (Z.top_min_games || 1) && p.mpg >= (Z.top_min_mpg || 0)).sort((a, b) => b.score - a.score)[0] || null;
function pageRows(table, n) {   // show n body rows at a time, with ← → under the table
  if (!table) return;
  const rows = [...table.tBodies[0].rows]; if (rows.length <= n) return;
  const nav = document.createElement('div'); nav.className = 'pager';
  table.closest('.table-wrap').after(nav);
  let pg = 0; const pages = Math.ceil(rows.length / n);
  const show = () => { table.querySelectorAll('tr.row-exp').forEach(r => { r.previousElementSibling && r.previousElementSibling.classList.remove('open'); r.remove(); });
    rows.forEach((r, i) => { r.hidden = Math.floor(i / n) !== pg; });
    nav.innerHTML = `<button type="button" data-d="-1" ${pg ? '' : 'disabled'} aria-label="Previous ${n}">←</button> <span class="small">${pg * n + 1}–${Math.min(rows.length, pg * n + n)} of ${rows.length}</span> <button type="button" data-d="1" ${pg < pages - 1 ? '' : 'disabled'} aria-label="Next ${n}">→</button>`; };
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; pg += +b.dataset.d; show(); });
  show();
}
// stat leaderboards (top 20 per category), from season.json stat_leaders
const STAT_KIND = { per40: 'Per 40 minutes', pg: 'Per game', pct: 'Shooting', ratio: 'Ratios', role: 'Role and value',
  cons: 'Consistency', tdef: 'Tracking: defense', toff: 'Tracking: offense', tpos: 'Tracking: vs his position' };
// nba.com tracking leaderboards (data/styles/track.json, this season) and PER consistency (season.json per_sd):
// key, label, kind, value(t), higher is better, bottom 20 too, format, note
const STAR = { usg: 25, per: 18, mpg: 28, n: 5 };   // star consistency pool and list length
const TRACK_CATS = [
  ['cons', 'PER consistency', 'cons', null, false, true, 'n1', 'standard deviation of his game-by-game PER (lower = more consistent), players with a season PER of 10+'],
  ['star_cons', 'Star consistency', 'cons', null, false, true, 'n2', `stars only (usage ${STAR.usg}%+, season PER ${STAR.per}+, ${STAR.mpg}+ min/game, 6+ games): how far each game's PER typically lands from his form (the average of up to 3 games either side; median absolute deviation, so one huge or awful night barely counts), divided by his season PER (lower = steadier for his level); top 5 and bottom 5. The old measure, standard deviation ÷ PER, is shown alongside`],
  ['rim_d', 'Rim protection', 'tdef', t => t.rim_n >= 3 ? t.rim_d : null, false, true, 'pts', "opponents' FG% within 10 ft minus what those shooters normally hit there (points; lower is better), 3+ contests a game"],
  ['rim_n', 'Rim contests / game', 'tdef', t => t.rim_n, true, true, 'n1', 'shots within 10 ft he contested per game'],
  ['shot_d', 'Shot defense', 'tdef', t => t.shot_n >= 6 ? t.shot_d : null, false, true, 'pts', "opponents' FG% on all shots he contested minus their normal FG% (lower is better), 6+ contests a game"],
  ['fg3_d', '3-point defense', 'tdef', t => t.fg3_n >= 3 ? t.fg3_d : null, false, true, 'pts', "opponents' 3P% on threes he contested minus their normal 3P% (lower is better), 3+ contested threes a game; noisy early in a season"],
  ['speed', 'Foot speed on D', 'tdef', t => t.speed, true, true, 'mph', 'average speed on defense, miles per hour'],
  ['chg', 'Charges drawn / 40 min', 'tdef', t => t.chg == null ? null : t.chg - (t.chg_min || 0) * 1e-7, true, true, 'n2', 'charges drawn per 40 minutes, from season totals (nba.com hustle stats); bottom 20 = fewest per 40, ties (none drawn) broken by most minutes played'],
  ['dunks', 'Dunks', 'toff', t => t.dunks > 0 ? t.dunks : null, true, false, 'int', 'dunk attempts this season, from the shot charts; top 20 only'],
  ['dunk40', 'Dunks / 40 min', 'toff', t => t.dunk40 > 0 ? t.dunk40 : null, true, false, 'n2', 'dunk attempts per 40 minutes this season, from the shot charts (players with 10+ games and 10+ min/game are charted); top 20 only'],
  ['rim36', 'Rim pressure', 'toff', t => t.rim36, true, true, 'n1', 'shots in the restricted area per 36 minutes'],
  ['uast', 'Self-creation', 'toff', t => t.usg >= 18 ? t.uast : null, true, true, 'pct', 'share of his made shots that were unassisted, usage 18%+'],
  ['fb', 'Transition scoring', 'toff', t => t.fb, true, true, 'pct', 'share of his points on fast breaks'],
  ['rimpro', 'Rim protector vs position', 'tpos', null, true, true, 'pctl', 'average of his percentiles within his position group (guards, wings or bigs) in rim protection and block % (2+ rim contests a game)'],
  ['poa', 'Point-of-attack defender', 'tpos', null, true, true, 'pctl', 'guards only: average of his percentiles among guards in shot defense, contests per 36 minutes and foot speed (4+ contests a game)']];
const CONS_DROP = 2;   // PER points below his baseline that keep a steady player off the steadiest list
const TRACK_BY = Object.fromEntries(TRACK_CATS.map(c => [c[0], c]));
const trackFmt = (f, v) => f === 'pts' ? `${v > 0 ? '+' : ''}${v.toFixed(1)}` : f === 'mph' ? v.toFixed(2) : f === 'int' ? String(Math.round(v)) : f === 'pct' ? `${v.toFixed(1)}%` : f === 'pctl' ? String(Math.round(v)) : f === 'n2' ? (Math.abs(v) < 0.005 ? 0 : v).toFixed(2) : v.toFixed(1);
const statFmt = (k, kind, v) => TRACK_BY[k] ? trackFmt(TRACK_BY[k][6], v) : k === 'fval' ? sgn(v, 2) : kind === 'ratio' ? v.toFixed(2) : `${v.toFixed(1)}${kind === 'pct' || k === 'usg' ? '%' : ''}`;
// usage, fantasy value and season Grade / Off / Def ranks among the same qualified players (40%+ of team games, 15+ min/game)
function ensureExtra(Z) {
  if (!Z || !Z.stat_meta || Z._extra) return Z && Z._extra;
  const M = Z.stat_meta, tg = Object.fromEntries(Z.teams.map(t => [t.team, t.games || 0]));
  const Q = Z.teams.flatMap(t => t.players).filter(p => p.games >= Math.max(1, Math.ceil(M.games * (tg[p.team] || 0))) && p.mpg >= M.mpg);
  const row = (p, v) => ({ pid: p.pid, name: p.name, team: p.team, g: p.games, mpg: p.mpg, val: v });
  const sorted = f => Q.map(p => [p, f(p)]).filter(x => x[1] != null).sort((a, b) => b[1] - a[1]);
  const L = { usg: sorted(p => { const c = FANT && FANT[p.pid] && FANT[p.pid].cur; return c && c.usg != null ? c.usg : p.usg ?? null; }),
    fval: sorted(p => { const c = FANT && FANT[p.pid] && FANT[p.pid].cur; return c ? c.value : null; }),
    grade: sorted(p => p.score), off: sorted(p => p.off_score), def: sorted(p => p.def_score) };
  Z.stat_leaders.usg = L.usg.slice(0, 20).map(([p, v]) => row(p, v));
  Z.stat_leaders.fval = L.fval.slice(0, 20).map(([p, v]) => row(p, v));
  if (!M.cats.some(c => c.key === 'usg')) M.cats.push({ key: 'usg', label: 'Usage %', kind: 'role' }, { key: 'fval', label: 'Fantasy value (BBM)', kind: 'role' });
  const rk = {};   // pid -> [{cat, rank, val, of, bottom}]
  const add = (k, list, bottom, cap = 20) => list.forEach(([p, v], i) => { const n = list.length, r = bottom ? n - i : i + 1;
    if (r <= cap) (rk[p.pid] = rk[p.pid] || []).push({ cat: k, rank: r, val: v, of: n, bottom }); });
  add('usg', L.usg); add('fval', L.fval);
  ['grade', 'off', 'def'].forEach(k => { add(k, L[k]); add(k, L[k], true); });
  const TT = (Z._track && Z._track.players) || {};
  {   // tracking leaderboards: top 20 into stat_leaders (team pages pick them up), bottom 20 kept aside; both into ranks
    const grp = p => (PERJ && PERJ[p.pid] && PERJ[p.pid].grp) || p.grp;
    const TQ = Q.filter(p => TT[p.pid]);
    const pctIn = (list, f) => { const by = {}; list.forEach(p => { const v = f(TT[p.pid]); if (v != null) (by[grp(p)] = by[grp(p)] || []).push(v); });
      return p => { const v = f(TT[p.pid]), L = by[grp(p)]; if (v == null || !L || L.length < 5) return null; return 100 * L.filter(x => x < v).length / (L.length - 1 || 1); }; };
    const rimQ = TQ.filter(p => TT[p.pid].rim_n >= 2), poaQ = TQ.filter(p => grp(p) === 'guard' && TT[p.pid].shot_n >= 4);
    const rp1 = pctIn(rimQ, t => t.rim_d == null ? null : -t.rim_d), rp2 = pctIn(rimQ, t => t.blk);
    const pa1 = pctIn(poaQ, t => t.shot_d == null ? null : -t.shot_d), pa2 = pctIn(poaQ, t => t.shot36), pa3 = pctIn(poaQ, t => t.speed);
    const avg = a => a.includes(null) ? null : a.reduce((x, y) => x + y, 0) / a.length;
    const consDrop = p => { const b = p.prod_parts && p.prod_parts.base; return b != null && p.per != null && p.per - b <= -CONS_DROP ? +(p.per - b).toFixed(1) : null; };
    const consQ = new Set(Q.filter(p => p.per >= 10 && p.per_sd != null));
    const comp = { cons: p => consQ.has(p) ? p.per_sd : null, star_cons: p => consQ.has(p) && p.per_rsd != null && p.usg >= STAR.usg && p.per >= STAR.per && p.mpg >= STAR.mpg ? p.per_rsd / p.per : null, rimpro: p => rimQ.includes(p) ? avg([rp1(p), rp2(p)]) : null, poa: p => poaQ.includes(p) ? avg([pa1(p), pa2(p), pa3(p)]) : null };
    Z._trackBot = {};
    TRACK_CATS.forEach(([k, label, kind, f, hi, bot]) => {
      if (k !== 'cons' && k !== 'star_cons' && !TQ.length) return;   // no tracking file yet
      const isC = k === 'cons' || k === 'star_cons', cap = k === 'star_cons' ? STAR.n : 20;
      const vals = (isC ? Q : TQ).map(p => [p, comp[k] ? comp[k](p) : f(TT[p.pid])]).filter(x => x[1] != null).sort((a, b) => hi ? b[1] - a[1] : a[1] - b[1]);
      // steadiest list: not a player who is steady at a lower level, 2+ PER below his baseline (last three seasons, as in the production grade)
      const tv = isC ? vals.filter(([p]) => consDrop(p) == null) : vals;
      if (k === 'cons') { Z._consDown = {}; vals.slice(0, 20).forEach(([p, v], i) => { if (consDrop(p) != null) Z._consDown[p.pid] = { rank: i + 1, drop: consDrop(p), val: v }; }); }
      Z.stat_leaders[k] = tv.slice(0, cap).map(([p, v]) => row(p, v));
      if (!M.cats.some(c => c.key === k)) M.cats.push({ key: k, label, kind });
      add(k, tv, false, cap);
      const bv = k === 'cons' ? vals.filter(([p]) => p.mpg >= 15) : vals;   // most up-and-down: 15+ min/game only
      if (bot) { Z._trackBot[k] = bv.slice(-cap).reverse().map(([p, v]) => row(p, v)); add(k, bv, true, cap); }
      if (k === 'star_cons') [Z.stat_leaders[k], Z._trackBot[k]].forEach(L => L.forEach(x => { const p = Q.find(q => q.pid === x.pid); x.alt = p && p.per_sd != null ? p.per_sd / p.per : null; }));
    });
  }
  return (Z._extra = { ranks: rk, n: Q.length });
}
const GRADE_LAB = { grade: 'Grade', off: 'Offense', def: 'Defense' };
function statTable(Z, k) {
  const L = (Z.stat_leaders || {})[k] || [], c = (Z.stat_meta.cats || []).find(x => x.key === k) || {};
  const pct = c.kind === 'pct', T = TRACK_BY[k];
  if (T) {   // tracking: the note, the top 20 and (most) the bottom 20
    const tb = (rows, bad) => `<div class="table-wrap"><table><thead><tr><th>#</th><th>Player</th><th>Team</th><th class="num">Games</th><th class="num">Min / game</th><th class="num">${esc(c.label)}</th>${k === 'star_cons' ? '<th class="num" title="The previous measure: standard deviation of game PER ÷ season PER">SD ÷ PER (old)</th>' : ''}</tr></thead><tbody>
      ${rows.map((x, i) => `<tr class="link" data-href="#splayer/${x.pid}"><td class="rank">${bad ? `${ordinal(i + 1)} worst` : i + 1}</td><td><a href="#splayer/${x.pid}">${esc(x.name)}</a></td><td><span class="team-tag">${x.team}</span></td><td class="num">${x.g}</td><td class="num">${x.mpg}</td><td class="num strong">${statFmt(k, c.kind, x.val)}</td>${k === 'star_cons' ? `<td class="num muted">${x.alt != null ? x.alt.toFixed(2) : '–'}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
    const B = (Z._trackBot || {})[k];
    return `<p class="small muted">${esc(c.label)}: ${esc(T[7])}${k === 'cons' ? `; qualified players (${Math.round(100 * Z.stat_meta.games)}%+ of team games, ${Z.stat_meta.mpg}+ min/game). Single-game PER is clipped to −10..50. Top 20 = steadiest, leaving out players steady at a lower level (PER ${CONS_DROP}+ below their baseline: last three seasons, minutes-weighted, shrunk toward 13); bottom 20 = most up-and-down among those playing 15+ min/game. From the box scores` : k === 'star_cons' ? `; ${Math.round(100 * Z.stat_meta.games)}%+ of team games. The steadiest list leaves out stars ${CONS_DROP}+ PER below their baseline (steady at a lower level). From the box scores` : '. nba.com tracking'}, refreshed nightly.</p><h4>Top ${L.length > 5 ? 20 : L.length}</h4>${tb(L)}${B ? `<h4>Bottom ${B.length > 5 ? 20 : B.length}</h4>${tb(B, true)}` : ''}`;
  }
  return `<div class="table-wrap"><table><thead><tr><th>#</th><th>Player</th><th>Team</th><th class="num">Games</th><th class="num">Min / game</th>${pct ? '<th class="num">Attempts / game</th>' : ''}<th class="num">${esc(c.label || k)}</th></tr></thead><tbody>
    ${L.map((x, i) => `<tr class="link" data-href="#splayer/${x.pid}"><td class="rank">${i + 1}</td><td><a href="#splayer/${x.pid}">${esc(x.name)}</a></td><td><span class="team-tag">${x.team}</span></td><td class="num">${x.g}</td><td class="num">${x.mpg}</td>${pct ? `<td class="num">${x.att}</td>` : ''}<td class="num strong">${statFmt(k, c.kind, x.val)}</td></tr>`).join('')}</tbody></table></div>`;
}
// Grade / Off / Def against great and good opponents (that night's opponent strength: the spread's forecast of who played)
const TIER_LAB = { great: 'Great opponents', good: 'Good opponents', rest: 'Everyone else' };
function tierTxt(Z) { const T = Z && Z.tiers; if (!T || T.great == null) return '';
  return `Opponent strength is that night's forecast for the players the opponent actually used (past seasons blended with this season's form, plus team form; points per 100 vs an average team), ranked over every team-game this season: <b>great</b> = top ${Math.round(100 * T.great_share)}% (${sgn(T.great, 1)}+), <b>good</b> = the next ${Math.round(100 * T.good_share)}% (${sgn(T.good, 1)}+). Minutes-weighted, lettered on the season curve. <b>Worse vs great teams</b> = ${T.min_g}+ graded games in both groups and a Grade score ${T.drop.toFixed(1)}+ (half an SD of season scores) below his score against everyone else.`; }
function tierBlock(p) {
  const T = p.tiers, Z = S._season; if (!T || !Z || !Z.tiers) return '';
  const cell = (o, k, gk) => o ? `${gradePill(o[gk])} <span class="muted small">${sgn(o[k], 1)}</span>` : '–';
  const rows = ['great', 'good', 'rest'].filter(k => T[k]).map(k => { const o = T[k], few = o.g < Z.tiers.min_g;
    return `<tr class="${few ? 'muted' : ''}"><td>${TIER_LAB[k]}${few ? ' <span class="small">(few games)</span>' : ''}</td><td class="num">${o.g}</td><td class="num">${o.mpg}</td><td>${cell(o, 'score', 'grade')}</td><td>${cell(o, 'off_score', 'off_grade')}</td><td>${cell(o, 'def_score', 'def_grade')}</td><td class="small">${o.opps.map(t => `<span class="team-tag">${t}</span>`).join(' ')}</td></tr>`; }).join('');
  const note = T.worse ? `<p class="tier-worse"><span class="pill VERY_BAD">Worse vs great teams</span> His Grade score is ${sgn(T.gap, 1)} against great opponents compared with everyone else.</p>`
    : T.better ? `<p><span class="pill sv-elite">Better vs great teams</span> His Grade score is ${sgn(T.gap, 1)} against great opponents compared with everyone else.</p>`
    : T.gap != null ? `<p class="small muted">No big split: ${sgn(T.gap, 1)} against great opponents compared with everyone else.</p>` : `<p class="small muted">Not enough games against great opponents yet to judge a split.</p>`;
  return `<h3>By opponent strength</h3>${note}
    <div class="table-wrap"><table class="tier-table"><thead><tr><th>Opponents</th><th class="num">Games</th><th class="num">Min / game</th><th>Grade</th><th>Off</th><th>Def</th><th>Teams</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="small muted">${tierTxt(Z)}</p>`;
}
function tierSection(Z) {   // Teams tab: who plays worse / better against great teams
  if (!Z.tiers || Z.tiers.great == null) return '';
  const M = Z.stat_meta, tg = Object.fromEntries(Z.teams.map(t => [t.team, t.games || 0]));
  const Q = Z.teams.flatMap(t => t.players).filter(p => p.tiers && p.tiers.gap != null && (!M || (p.games >= Math.ceil(M.games * (tg[p.team] || 0)) && p.mpg >= M.mpg)));
  const W = Q.filter(p => p.tiers.worse).sort((a, b) => a.tiers.gap - b.tiers.gap), B = Q.filter(p => p.tiers.better).sort((a, b) => b.tiers.gap - a.tiers.gap);
  const li = L => L.length ? L.slice(0, 20).map(p => `<a href="#splayer/${p.pid}">${esc(p.name)}</a> <span class="team-tag">${p.team}</span> ${gradePill(p.tiers.great.grade)} vs great, ${gradePill(p.tiers.rest.grade)} otherwise <span class="muted small">(${sgn(p.tiers.gap, 1)}, ${p.tiers.great.g} g)</span>`).join(' · ') : '<span class="muted">none yet</span>';
  return `<h3>Against great teams</h3>
    <p><span class="pill VERY_BAD">Worse vs great teams</span> (${W.length}): ${li(W)}</p>
    <p><span class="pill sv-elite">Better vs great teams</span> (${B.length}): ${li(B)}</p>
    <p class="small muted">Qualified players (${M ? `${Math.round(100 * M.games)}%+ of team games, ${M.mpg}+ min/game` : 'regular rotation'}), biggest gaps first, up to 20. ${tierTxt(Z)} Early in the season these rest on a handful of games.</p>`;
}
function statSection(Z) {
  if (!Z.stat_leaders || !Z.stat_meta) return '';
  ensureExtra(Z);
  const M = Z.stat_meta, first = M.cats[0].key;
  return `<h3>Stat leaders: top 20</h3>
    <p class="lede">Players with ${Math.round(100 * M.games)}%+ of their team's games so far and ${M.mpg}+ min/game (${M.qualified} qualify). Shooting percentages also need attempts per game: 6+ field-goal attempts for FG% and true shooting, 3+ three-point attempts for 3P%, 2+ free-throw attempts for FT%. Assists per turnover needs 2.5+ assists a game, steals per turnover 1+ steal a game. Usage and fantasy value are <a href="https://basketballmonster.com/playerrankings.aspx">Basketball Monster</a>'s this season.</p>
    ${Object.entries(STAT_KIND).map(([kd, lab]) => `<div class="toolbar"><span class="small muted stat-kind">${lab}</span><div class="seg stat-seg">${M.cats.filter(c => c.kind === kd).map(c => `<button data-k="${c.key}" class="${c.key === first ? 'on' : ''}">${esc(c.label.replace(/ per (40|game)$/, ''))}</button>`).join('')}</div></div>`).join('')}
    <div id="stat-table">${statTable(Z, first)}</div>`;
}
function bindStatSection(view, Z) {
  view.querySelectorAll('.stat-seg button').forEach(b => b.addEventListener('click', () => {
    view.querySelectorAll('.stat-seg button').forEach(x => x.classList.toggle('on', x === b));
    const box = view.querySelector('#stat-table'); box.innerHTML = statTable(Z, b.dataset.k); bindRowLinks(box);
  }));
}
// a player's top-20 stat ranks for his page
// position-normalized rates (guard / wing / big) among qualified players: top / bottom 5% within his group
const POS_CATS = [   // key, label, f(box) -> value, higher is better? (false: low is the strength), skip for bigs
  ['pts', 'Scoring rate (pts / 40)', b => 40 * b.pts / b.mp, true], ['orb', 'Offensive rebound rate (/ 40)', b => 40 * b.orb / b.mp, true],
  ['drb', 'Defensive rebound rate (/ 40)', b => 40 * b.drb / b.mp, true], ['trb', 'Rebound rate (/ 40)', b => 40 * b.trb / b.mp, true],
  ['stl', 'Steal rate (/ 40)', b => 40 * b.stl / b.mp, true], ['blk', 'Block rate (/ 40)', b => 40 * b.blk / b.mp, true],
  ['ftr', 'Free throw rate (FTA / FGA)', b => b.fga ? b.fta / b.fga : null, true], ['3par', 'Three-point volume (3PA / FGA)', b => b.fga ? b.fg3a / b.fga : null, true, true],
  ['fg3', '3-pointers made (/ 40)', b => 40 * b.fg3 / b.mp, true, true], ['ts', 'True shooting %', b => b.fga + b.fta ? b.pts / (2 * (b.fga + 0.44 * b.fta)) : null, true],
  ['ast', 'Assist rate (/ 40)', b => 40 * b.ast / b.mp, true], ['usg', 'Usage rate', (b, u) => u, true],
  ['pf', 'Foul rate (/ 40)', b => 40 * b.pf / b.mp, false], ['tov', 'Turnover rate (TOV / plays)', b => b.fga + b.fta + b.tov ? b.tov / (b.fga + 0.44 * b.fta + b.tov) : null, false],
  // match-only (team fit): not listed on player pages
  ['ftm', 'Free throws made (/ 40)', b => 40 * b.ft / b.mp, true, false, true], ['fgp', 'Field goal %', b => b.fga >= 3 * b.g ? b.fg / b.fga : null, true, false, true],
  ['3pp', '3-point %', b => b.fg3a >= 1.5 * b.g ? b.fg3 / b.fg3a : null, true, false, true], ['ftp', 'Free throw %', b => b.fta >= 1 * b.g ? b.ft / b.fta : null, true, false, true]];
const POS_FMT = { ftr: v => v.toFixed(2), '3par': v => `${(100 * v).toFixed(0)}%`, ts: v => `${(100 * v).toFixed(1)}%`, tov: v => `${(100 * v).toFixed(1)}%`, usg: v => `${v.toFixed(1)}%` };
const POS_NAME = { guard: 'guards', wing: 'wings', big: 'bigs' };
let POSR = null, POSR_POOL = null;
// his percentile (higher = better for the team) in a category against qualified players of his group; works for
// players outside the pool too (100+ minutes this season)
function posPct(pid, k) {
  posRanks(); const q = PERJ && PERJ[pid], c = POS_CATS.find(x => x[0] === k);
  if (!q || !q.box || !q.grp || (q.box.mp || 0) < 100 || !POSR_POOL || !POSR_POOL[q.grp] || !c) return null;
  const u = FANT && FANT[pid] && FANT[pid].cur && FANT[pid].cur.usg != null ? FANT[pid].cur.usg : q.usg, v = c[2](q.box, u);
  const vals = POSR_POOL[q.grp][k]; if (v == null || !vals || !vals.length) return null;
  const pct = 100 * (vals.filter(y => y < v).length + 0.5 * vals.filter(y => y === v).length) / vals.length;
  return c[3] ? pct : 100 - pct;
}
function posRanks() {   // pid -> {grp, n, cats: {key: {v, pct}}} for qualified players (40%+ of team games, 12+ min/game)
  if (POSR) return POSR;
  const Z = S._season; if (!Z || !PERJ || !Z.stat_meta) return {};
  const M = Z.stat_meta, tg = Object.fromEntries(Z.teams.map(t => [t.team, t.games || 0])), byG = {};
  Z.teams.flatMap(t => t.players).forEach(p => { const q = PERJ[p.pid]; if (!q || !q.box || !q.grp || !q.box.mp) return;
    if (p.games < Math.max(1, Math.ceil(M.games * (tg[p.team] || 0))) || p.mpg < M.mpg) return;
    const u = FANT && FANT[p.pid] && FANT[p.pid].cur && FANT[p.pid].cur.usg != null ? FANT[p.pid].cur.usg : q.usg;
    (byG[q.grp] = byG[q.grp] || []).push({ pid: p.pid, v: Object.fromEntries(POS_CATS.map(([k, , f]) => [k, f(q.box, u)])) }); });
  POSR = {}; POSR_POOL = {};
  Object.entries(byG).forEach(([g, L]) => { POSR_POOL[g] = Object.fromEntries(POS_CATS.map(([k]) => [k, L.map(x => x.v[k]).filter(v => v != null)])); L.forEach(x => { POSR[x.pid] = { grp: g, n: L.length, cats: {} }; });
    POS_CATS.forEach(([k]) => { const vals = L.map(x => x.v[k]).filter(v => v != null);
      L.forEach(x => { const v = x.v[k]; if (v == null) return;
        POSR[x.pid].cats[k] = { v, n: vals.length, hi: vals.filter(y => y > v).length + 1, lo: vals.filter(y => y < v).length + 1,
          pct: Math.round(100 * (vals.filter(y => y < v).length + 0.5 * vals.filter(y => y === v).length) / vals.length) }; }); }); });
  return POSR;
}
const POS_CUT = 15;   // strengths / weaknesses: top / bottom 15% of his position group
const posFmt = (k, v) => (POS_FMT[k] || (x => x.toFixed(1)))(v);
function posFlags(pid) {
  const R = posRanks()[pid]; if (!R) return null;
  const cats = POS_CATS.filter(c => !(c[4] && R.grp === 'big') && !c[5]);
  const good = [], bad = [];
  cats.forEach(([k, lab, , hi]) => { const c = R.cats[k]; if (!c) return;
    const cut = Math.ceil(c.n * POS_CUT / 100), top = c.hi <= cut, bot = c.lo <= cut;   // top / bottom 10% by rank
    if (hi ? top : bot) good.push([k, lab, c]); else if (hi ? bot : top) bad.push([k, lab, c]); });
  return { R, cats, good, bad };
}
const posLow = k => k === 'pf' || k === 'tov';
const posPill = (k, c, cls) => { const cut = Math.ceil(c.n * POS_CUT / 100), lowEnd = c.lo <= cut;
  return `<span class="pill ${cls}" title="${posLow(k) ? (lowEnd ? 'lowest' : 'highest') : lowEnd ? 'bottom' : 'top'} ${POS_CUT}% = the ${cut} ${lowEnd ? 'lowest' : 'highest'} of ${c.n}">${lowEnd ? (posLow(k) ? 'lowest' : 'bottom') : (posLow(k) ? 'highest' : 'top')}: #${lowEnd ? c.lo : c.hi} of ${c.n}</span>`; };
function posBlock(p) {
  const PF = posFlags(p.pid); if (!PF) return '';
  const { R, cats, good, bad } = PF, fmt = posFmt;
  const li = (L, cls) => L.length ? L.map(([k, lab, c]) => `<span class="stat-rank">${posPill(k, c, cls)} ${lab} <span class="muted small">${fmt(k, c.v)}</span></span>`).join(' · ') : '<span class="muted">none</span>';
  return `<details class="pos-ranks"><summary>Ranks among ${POS_NAME[R.grp]} <span class="muted small">(${R.n} qualified ${POS_NAME[R.grp]})</span></summary>
    <p><b>Strengths</b> (top ${POS_CUT}% of ${POS_NAME[R.grp]}): ${li(good, 'sv-elite')}</p>
    <p><b>Weaknesses</b> (bottom ${POS_CUT}%): ${li(bad, 'VERY_BAD')}</p>
    <div class="table-wrap"><table class="sty-table"><thead><tr><th>Rate</th><th class="num">Value</th><th class="num">Percentile among ${POS_NAME[R.grp]}</th></tr></thead><tbody>
      ${cats.map(([k, lab, , hi]) => { const c = R.cats[k]; if (!c) return ''; const q = hi ? c.pct : 100 - c.pct, cut = Math.ceil(c.n * POS_CUT / 100), ok = hi ? c.hi <= cut : c.lo <= cut, nok = hi ? c.lo <= cut : c.hi <= cut;
        return `<tr><td>${lab}${hi ? '' : ' <span class="muted small">(lower is better)</span>'}</td><td class="num">${fmt(k, c.v)}</td><td class="num"><span class="pill ${ok ? 'sv-elite' : nok ? 'VERY_BAD' : q >= 75 ? 'sv-good' : q > 25 ? 'sv-mid' : ''}">${c.pct}</span></td></tr>`; }).join('')}</tbody></table></div>
    <p class="small muted">This season's box scores, among ${POS_NAME[R.grp]} with 40%+ of their team's games and 12+ min/game. Rates are per 40 minutes unless shown; usage is Basketball Monster's. Fouls and turnovers (TOV ÷ (FGA + 0.44 × FTA + TOV)) count the other way: rarely fouling or turning it over is the strength, the top ${POS_CUT}% a weakness.${R.grp === 'big' ? ' Three-point volume and makes are left out for bigs.' : ''}</p></details>`;
}
function usgRead(p) {   // his usage-mover verdict, if he is in the usage down / up top 50
  const Z = S._season; if (!Z || !FANT) return '';
  for (const up of [true, false]) {
    const i = usgMovers(Z, up).findIndex(x => x.p.pid === p.pid); if (i < 0) continue;
    const x = usgMovers(Z, up)[i], v = usgVerdict(x.p.grade, up);
    const txt = { 'Rising to the occasion': 'taking on more and producing', 'Biting off more than he can chew': "more shots and touches, but the results haven't followed yet",
      'Thriving in a smaller role': 'doing more with less', 'Fading with less of the ball': 'squeezed out or slipping' }[v.tag];
    return `<p>${v.tag ? `<span class="pill ${v.cls}">${v.tag}</span> ` : ''}Usage ${up ? 'up' : 'down'} <b>${sgn(x.d, 1)}</b> (${x.F.cur.usg.toFixed(1)}% from ${x.F.usg3.toFixed(1)}% over his last three seasons), #${i + 1} on the <a href="#season/top:usg_${up ? 'up' : 'down'}:${p.pid}">usage ${up ? 'up' : 'down'}</a> list, with a season grade of ${gradePill(x.p.grade)}${txt ? `: ${txt}` : ''}.</p>`;
  }
  return '';
}
function statRanks(p) {
  const M = S._season && S._season.stat_meta; if (!M) return '';
  const X = ensureExtra(S._season) || { ranks: {} }, XR = X.ranks[p.pid] || [];
  const R = [...(p.stat_ranks || []), ...XR.filter(r => (r.cat === 'usg' || r.cat === 'fval' || TRACK_BY[r.cat]) && !r.bottom)], TB = XR.filter(r => TRACK_BY[r.cat] && r.bottom);
  const G = XR.filter(r => GRADE_LAB[r.cat] && !r.bottom), B = XR.filter(r => GRADE_LAB[r.cat] && r.bottom);
  const gLine = (L, bad) => L.map(r => `<span class="stat-rank"><span class="pill ${bad ? 'VERY_BAD' : r.rank <= 5 ? 'sv-elite' : r.rank <= 10 ? 'sv-good' : 'sv-mid'}">${bad ? `${ordinal(r.rank)} worst` : `#${r.rank}`}</span> <a href="#season/top:${({ grade: 'score', off: 'off', def: 'def' })[r.cat]}${bad && r.cat !== 'grade' ? '_bot' : ''}:${p.pid}" title="Open the leaderboard">${GRADE_LAB[r.cat]}</a> <span class="muted small">score ${sgn(r.val, 1)}, of ${r.of}</span></span>`).join(' · ');
  const gradeTxt = (G.length ? `<p><b>Season grades, top 20:</b> ${gLine(G)}</p>` : '') + (B.length ? `<p class="bottom20"><b>Bottom 20:</b> ${gLine(B, true)}</p>` : '')
    + ((S._season._consDown || {})[p.pid] ? `<p class="small muted">Steady (PER standard deviation ${S._season._consDown[p.pid].val.toFixed(1)}), but down ${Math.abs(S._season._consDown[p.pid].drop).toFixed(1)} PER from his baseline, so he's left off the <a href="#season/stat:cons:${p.pid}">PER consistency</a> top 20.</p>` : '')
    + (TB.length ? `<p class="bottom20"><b>Bottom 20:</b> ${TB.sort((a, b) => a.rank - b.rank).map(r => `<span class="stat-rank"><span class="pill VERY_BAD">${ordinal(r.rank)} worst</span> <a href="#season/stat:${r.cat}:${p.pid}">${esc(TRACK_BY[r.cat][1])}</a> <span class="muted small">${statFmt(r.cat, '', r.val)}</span></span>`).join(' · ')}</p>` : '');
  const uv = usgRead(p);
  if (!R.length && !gradeTxt) {   // nothing to list: say whether he qualifies at all
    const tm = (S._season.teams || []).find(t => t.team === p.team), need = Math.max(1, Math.ceil(M.games * ((tm && tm.games) || 0)));
    const why = [p.games < need ? `${p.games} of the ${need}+ games needed (${Math.round(100 * M.games)}% of his team's)` : '', p.mpg < M.mpg ? `${p.mpg} min/game, under ${M.mpg}` : ''].filter(Boolean);
    return `<h3>Stat ranks</h3><p class="muted">${why.length ? `Not qualified: ${why.join('; ')}.` : 'Nothing in the top 20 this season.'} <a href="#season">Stat leaders →</a></p>${uv}${posBlock(p)}`;
  }
  const lab = Object.fromEntries(M.cats.map(c => [c.key, c])), by = {};
  R.forEach(r => { const c = lab[r.cat]; if (c) (by[c.kind] = by[c.kind] || []).push({ ...r, c }); });
  return `<h3>Stat ranks <span class="muted small">· top 20 this season among qualified players (${Math.round(100 * M.games)}%+ of team games, ${M.mpg}+ min/game; shooting needs enough attempts)</span></h3>
    ${gradeTxt}${Object.entries(STAT_KIND).filter(([kd]) => by[kd]).map(([kd, l]) => `<p><b>${l}:</b> ${by[kd].sort((a, b) => a.rank - b.rank).map(r => `<span class="stat-rank"><span class="pill ${r.rank <= 5 ? 'sv-elite' : r.rank <= 10 ? 'sv-good' : 'sv-mid'}">#${r.rank}</span> <a href="#season/stat:${r.cat}:${p.pid}" title="Open the ${esc(r.c.label)} top 20">${esc(r.c.label.replace(/ per (40|game)$/, ''))}</a> <span class="muted small">${statFmt(r.cat, kd, r.val)}, of ${r.of}</span></span>`).join(' · ')}</p>`).join('')}
    <p class="small"><a href="#season">All stat leaders →</a></p>${uv}${posBlock(p)}`;
}
// Composite coach score: the spread metric plus record (incl. close games), injuries, and whether the top-5 minutes go to the top-5 grades
const CC_W = { rec: 0.15, close: 0.5, inj: 0.25, rot: 0.12, rot_cap: 2 };
function coachComposite(Z) {
  const T = Z.teams.filter(t => t.games), mg = {};
  Z.games.forEach(g => { const m = g.home_pts - g.away_pts; mg[g.home] = (mg[g.home] || 0) + m; mg[g.away] = (mg[g.away] || 0) - m; });
  const injAvg = T.reduce((a, t) => a + t.injury_score / t.games, 0) / T.length;
  const rows = T.map(t => {
    const G = t.games, m = (mg[t.team] || 0) / G, wp = t.w / G, pyW = G * Math.min(1, Math.max(0, 0.5 + 0.033 * m));
    const rec = CC_W.rec * (wp - 0.5) / 0.033, close = CC_W.close * (t.w - pyW) / G / 0.033;
    const inj = CC_W.inj * (t.injury_score / G - injAvg);
    const ps = t.players.filter(p => p.score != null && p.games >= 0.4 * G);
    const mins = [...ps].sort((a, b) => b.mpg - a.mpg).slice(0, 5), best = ps.filter(p => p.mpg >= 10).sort((a, b) => b.score - a.score).slice(0, 5);
    const gap = Math.max(0, best.reduce((a, p) => a + p.score, 0) - mins.reduce((a, p) => a + p.score, 0));
    const rot = -Math.min(CC_W.rot_cap, CC_W.rot * gap);
    const over = mins.filter(p => !best.includes(p)), under = best.filter(p => !mins.includes(p));
    return { t, m, pyW, rec, close, inj, rot, gap, over, under, total: t.coach_per_game + rec + close + inj + rot };
  }).sort((a, b) => b.total - a.total);
  rows.forEach((r, i) => { r.rank = i + 1; });
  // each part's rank among the teams (1 = best) for the coach tooltip's strengths / weaknesses
  const parts = { spread: r => r.t.coach_per_game, rec: r => r.rec, close: r => r.close, inj: r => r.inj, rot: r => r.rot };
  Object.entries(parts).forEach(([k, f]) => [...rows].sort((a, b) => f(b) - f(a)).forEach((r, i) => { (r.prk = r.prk || {})[k] = i + 1; }));
  return rows;
}
const CC_STRONG = 10, CC_WEAK = 21, CC_MIN = 0.1;   // top / bottom third, and at least 0.1 pt/game either way
function coachTip(r, n) {   // strengths and weaknesses from the composite's parts
  const t = r.t, k = r.prk, W = r.t.w - r.pyW, S = [], B = [], O = [];
  const put = (key, v, good, bad, mid) => (k[key] <= CC_STRONG && v >= CC_MIN ? S.push(good) : k[key] >= CC_WEAK && v <= -CC_MIN ? B.push(bad) : O.push(mid));
  const rk = key => `${ordinal(k[key])} of ${n}`;
  put('spread', t.coach_per_game, `beats the spread: ${sgn(t.coach_per_game, 2)}/game over what his players should produce (${rk('spread')})`,
    `under the spread: ${sgn(t.coach_per_game, 2)}/game below what his players should produce (${rk('spread')})`, `spread ${sgn(t.coach_per_game, 2)} (${rk('spread')})`);
  put('rec', r.rec, `winning record, ${t.w}-${t.l} (${rk('rec')})`, `losing record, ${t.w}-${t.l} (${rk('rec')})`, `record ${t.w}-${t.l} (${rk('rec')})`);
  put('close', r.close, `wins the close ones: ${sgn(W, 1)} wins over what his point margin predicts (${rk('close')})`,
    `loses the close ones: ${sgn(W, 1)} wins against what his point margin predicts (${rk('close')})`, `close games ${sgn(W, 1)} wins vs margin (${rk('close')})`);
  put('inj', r.inj, `coaching through injuries: missing more rotation talent than most (${rk('inj')})`,
    `healthy roster: fewer injuries than most, so less leash (${rk('inj')})`, `injuries about average (${rk('inj')})`);
  if (r.gap <= 0.5) S.push('rotation: minutes follow the grades');
  else if (r.rot <= -0.5) B.push(`rotation: his five most-played trail his five best-graded by ${r.gap.toFixed(1)}${r.over.length ? ` (more minutes than their grade: ${r.over.map(p => p.name).join(', ')})` : ''}`);
  else O.push(`rotation: small gap (${r.gap.toFixed(1)})`);
  return `${t.coach || t.team_name} · #${r.rank} composite (${sgn(r.total, 2)})\nStrong: ${S.join('; ') || 'nothing stands out'}\nWeak: ${B.join('; ') || 'nothing stands out'}${O.length ? `\nAverage: ${O.join('; ')}` : ''}`;
}
function coachCompTable(Z) {
  const R = coachComposite(Z), f = v => `<td class="num ${zCls(v / 2)}">${sgn(v, 2)}</td>`;
  const who = L => L.map(p => `${p.name} (${p.mpg} min, ${p.grade})`).join(', ');
  return `<h3>Composite coach score (spread + record + injuries + rotation)</h3>
    <p class="small"><b>Hover a coach</b> for what he is strong and weak in: each part (spread, record, close games, injuries, rotation) ranked among the ${R.length} coaches; strong = top ${CC_STRONG} and ${CC_MIN}+ pts/game, weak = bottom ${R.length - CC_WEAK + 1} and −${CC_MIN} or worse, rotation strong when minutes follow the grades (gap 0.5 or less) and weak at −0.5 or worse.</p>
    <p class="small muted">Points per game, higher is better. <b>Spread</b> is the coach score per game from the table below. <b>Record</b> = ${CC_W.rec} × (win % − .500) ÷ 0.033, the margin a record like that usually takes. <b>Close games</b> = ${CC_W.close} × (wins − wins expected from his point margin, at .500 + 0.033 per point) per game, in points: a good record with a poor spread score means he wins the close ones. <b>Injuries</b> = ${CC_W.inj} × (injury score per game − league average): more leash for coaches missing rotation players. <b>Rotation</b> docks ${CC_W.rot} per point of season score that his five most-played players (40%+ of games) trail his five best-graded (10+ min/game), capped at −${CC_W.rot_cap}; hover it for who is over- and under-played. Click a column to sort.</p>
    <div class="table-wrap"><table class="coach-comp"><thead><tr><th>#</th><th>Team</th><th>Coach</th><th class="num">Record</th><th class="num" title="Coach score per game (over / under the spread)">Spread</th><th class="num" title="Average point margin">Margin</th><th class="num" title="Wins minus wins expected from his point margin">W vs margin</th><th class="num">Record adj</th><th class="num">Close games adj</th><th class="num">Injury adj</th><th class="num">Rotation adj</th><th class="num">Composite</th><th class="num" title="Rank by the spread coach score alone; + = moved up">Was</th></tr></thead><tbody>
    ${R.map(r => { const t = r.t, mv = t.coach_rank - r.rank; return `<tr class="link" data-href="#season/${t.team}"><td class="rank">${r.rank}</td>
      <td class="name"><span class="team-tag">${t.team}</span><a href="#season/${t.team}">${esc(t.team_name)}</a></td><td class="has-tip cc-coach" data-tip="${tipEsc(coachTip(r, R.length))}">${esc(t.coach || '–')}</td>
      <td class="num">${t.w}-${t.l}</td>${f(t.coach_per_game)}<td class="num">${sgn(r.m, 1)}</td><td class="num">${sgn(t.w - r.pyW, 1)}</td>${f(r.rec)}${f(r.close)}${f(r.inj)}
      <td class="num ${zCls(r.rot / 2)} has-tip" data-v="${r.rot.toFixed(2)}" title="${tipEsc(`Top-5 grades trail by ${r.gap.toFixed(1)}\nPlayed more than his grade: ${who(r.over) || 'none'}\nBetter grade, fewer minutes: ${who(r.under) || 'none'}`).replace(/\n/g, '&#10;')}">${sgn(r.rot, 2)}</td>
      <td class="num strong ${zCls(r.total / 3)}">${sgn(r.total, 2)}</td><td class="num" data-v="${t.coach_rank}">#${t.coach_rank} <span class="small ${mv > 0 ? 'pos' : mv < 0 ? 'neg' : 'muted'}">${mv ? sgn(mv, 0) : '='}</span></td></tr>`; }).join('')}</tbody></table></div>`;
}
function gamesTable(games, team) {
  let run = 0;
  const tally = {};
  if (team) [...games].reverse().forEach(g => { run += (g.home === team ? 1 : -1) * g.diff; tally[g.id] = run; });
  return `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Game</th><th class="num" title="Expected home margin (points), from the players who played and their minutes, plus home court">Expected (home)</th><th class="num hide-sm" title="Forecast spread (home): season form blended in from 3 games, plus team form">Spread (home)</th><th class="num">Actual (home)</th>
    <th class="num" title="Actual margin - spread; + = ${team ? 'this team' : 'home team'} beat the spread">${team ? 'Over / under' : 'Home over / under'}</th>${team ? '<th class="num">Coach tally</th>' : ''}<th class="num hide-sm" title="Injury score: what absent rotation players would have added over replacement (points per 100)">Injuries (away / home)</th></tr></thead><tbody>
    ${games.map(g => { const d = team && g.away === team ? -g.diff : g.diff; return `<tr class="link" data-href="#game/${g.id}">
      <td class="nowrap">${fmtDate(g.date)}</td><td class="nowrap"><a href="#game/${g.id}">${esc(gameLabel(g))}</a></td>
      <td class="num">${sgn(g.exp_margin, 1)}</td><td class="num hide-sm">${g.spread != null ? sgn(g.spread, 1) : '–'}</td><td class="num">${sgn(g.margin, 0)}</td>
      <td class="num strong ${zCls(d / 4)}">${sgn(d, 1)}</td>${team ? `<td class="num">${sgn(tally[g.id], 1)}</td>` : ''}
      <td class="num hide-sm">${g.inj_away.toFixed(1)} / ${g.inj_home.toFixed(1)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
// Basketball Monster ranks of a team's players this season (12-team rounds: top 5 rounds = rank 60 or better, top 10 = 120)
function fantTeam(t) {
  const L = t.players.map(p => ({ p, f: FANT && FANT[p.pid] && FANT[p.pid].cur })).filter(x => x.f).sort((a, b) => a.f.rank - b.f.rank);
  return { list: L, top: L[0] || null, r5: L.filter(x => x.f.rank <= 60), r10: L.filter(x => x.f.rank <= 120) };
}
function usageTiers(t) {   // players with real roles so far (40%+ of the team's games, 15+ min/game) at usage 20%+ and 15-20%
  const need = Math.max(1, Math.ceil(0.4 * (t.games || 0)));
  const L = t.players.filter(p => p.games >= need && p.mpg >= 15).map(p => { const f = FANT && FANT[p.pid] && FANT[p.pid].cur;
    return f && f.usg != null ? { p, u: f.usg, q: f.usg_pct, g: f.grp } : p.usg != null ? { p, u: p.usg, q: p.usg_pct, g: p.grp } : null; })
    .filter(Boolean).sort((a, b) => b.u - a.u);
  return { need, hi: L.filter(x => x.u >= 20), mid: L.filter(x => x.u >= 15 && x.u < 20) };
}
const usgMixBand = q => q >= 80 ? 'sv-elite' : q >= 60 ? 'sv-good' : q >= 40 ? 'sv-mid' : 'sv-poor';
const fantTip = L => L.length ? tipEsc(L.map(x => `${x.p.name}: ${fRound(x.f.rank)} (round ${Math.ceil(x.f.rank / 12)}, pick ${(x.f.rank - 1) % 12 + 1}; #${x.f.rank})`).join('\n')).replace(/\n/g, '&#10;') : 'none';
const fantCell = f => f ? `<td class="num" data-v="${f.rank}" title="Basketball Monster value ${sgn(f.value, 2)} per game; round ${Math.ceil(f.rank / 12)}, pick ${(f.rank - 1) % 12 + 1} in a 12-team league">#${f.rank} <span class="muted small">${fRound(f.rank)}</span></td>` : '<td class="num" data-v="">–</td>';
async function renderSeason(team) {
  const view = $('#view');
  const Z = await seasonData();
  await fantasyData(); await perData();
  await BIRTHS_P;
  if (!STY_BY) { try { STY_BY = Object.fromEntries((await styIndex()).players.filter(x => x.pid).map(x => [x.pid, x])); } catch (e) { STY_BY = {}; } }
  await needsData(); await demandData();
  if (!DRAFT_NEXT) { try { DRAFT_NEXT = await getJSON(`data/drafts/${DRAFT_NEXT_YEAR}.json`); } catch (e) { DRAFT_NEXT = { rows: [] }; } }
  let jump = null;   // #season/stat:fg3pg or #season/top:def_bot opens that tab and scrolls to it
  if (team && team.includes(':')) { const [kind, key, pid] = team.split(':'); jump = { kind, key: decodeURIComponent(key), pid }; team = null; }
  const lede = `<p class="lede">Every ${seasonLabel(Z.season)} game, newest first, updated nightly (2 AM Pacific). Each team's <b>expectation</b> uses the players who actually played and their minutes: each player's expected impact is his Outlook projection (last three seasons, recency- and games-weighted; rookies from draft slot and college stats), blended with his box-score impact this season once he has ${Z.min_games} games (games ÷ (games + ${Z.season_k})). Expected margin = home − away + ${Z.home_edge} for home court (the <b>roster expectation</b>, which player grades use). The <b>spread</b> counts season form from a player's ${Z.spread_min_g || 3}rd game (games ÷ (games + ${Z.spread_k || 25})) and adds each team's average margin over that forecast so far × games ÷ (games + ${Z.form_k || 15}). <b>Coach score</b> adds up actual margin − spread for his team over its games (points), so + means the team beat the spread. The <b>injury score</b> adds up what absent rotation players would have added over a replacement-level fill-in. Click a game for its box score and player grades.</p>`;
  if (!team) {
    view.innerHTML = `<h2>${seasonLabel(Z.season)} Teams</h2>${lede}
      <div class="toolbar">${teamSelect(Z)} <span class="small muted">Updated ${esc(Z.updated.replace('T', ' '))} · ${Z.games.length} games</span></div>
      ${coachCompTable(Z)}
      <h3>Teams by coach score (over / under the spread)</h3>
      <p class="small muted">Click a column to sort. Fantasy: <a href="https://basketballmonster.com/playerrankings.aspx">Basketball Monster</a> 9-cat ranks; round.pick in a 12-team league (2.08 = round 2, pick 8).</p>
      <div class="table-wrap"><table class="season-teams"><thead><tr><th>#</th><th>Team</th><th>Coach</th><th class="num">Record</th><th class="num">Coach score</th><th class="num">Per game</th><th class="num">Injury score</th><th class="hide-sm">Top grade</th><th title="His best player by Basketball Monster rank this season (12-team round.pick), with BBM value and fantasy points per game">Top fantasy</th><th class="num" title="Players ranked in the top 5 rounds of a 12-team league (top 60)">Top 5 rds</th><th class="num" title="Players ranked in the top 10 rounds (top 120)">Top 10 rds</th><th class="num" title="Usage down top 50: grading B- or better">Thriving smaller</th><th class="num" title="Usage down top 50: grading C or worse">Fading</th><th class="num" title="Usage up top 50: grading B or better">Rising</th><th class="num" title="Usage up top 50: grading C or worse">Biting off more</th><th class="num" title="Usage mix: players at 20%+ usage - players at 15-20% (40%+ of the team's games, 15+ min/game); hover for names">Usage 20+ / 15–20</th></tr></thead><tbody>
      ${(() => {   // usage-mix color: percentile of (20%+ players + half the 15-20% players) across teams; more spread = greener
        const sc = t => { const u = usageTiers(t); return u.hi.length + 0.5 * u.mid.length; };
        const all = Z.teams.filter(t => t.games).map(sc);
        const mv = {};   // team -> verdict -> players, from the usage down / up top-50 lists
        [false, true].forEach(up => usgMovers(Z, up).forEach(x => { const v = usgVerdict(x.p.grade, up); if (!v.cls) return;
          const k = (up ? 'up_' : 'down_') + v.cls; ((mv[x.p.team] = mv[x.p.team] || {})[k] = mv[x.p.team][k] || []).push(x); }));
        Z._mv = (t, k) => (mv[t.team] || {})[k] || [];
        Z._usgPct = t => { const v = sc(t); return Math.round(100 * (all.filter(x => x < v).length + 0.5 * all.filter(x => x === v).length) / all.length); };
        return ''; })()}
      ${Z.teams.filter(t => t.games).map(t => { const ft = fantTeam(t), ut = usageTiers(t); return `<tr class="link" data-href="#season/${t.team}"><td class="rank">${t.coach_rank}</td>
        <td class="name"><span class="team-tag">${t.team}</span><a href="#season/${t.team}">${esc(t.team_name)}</a></td><td>${esc(t.coach || '–')}</td>
        <td class="num">${t.w}-${t.l}</td><td class="num strong ${zCls(t.coach_score / 8)}">${sgn(t.coach_score, 1)}</td><td class="num">${sgn(t.coach_per_game, 1)}</td>
        <td class="num">${t.injury_score.toFixed(1)}</td><td class="hide-sm">${(() => { const b = topGrade(Z, t); return b ? `<a href="#splayer/${b.pid}">${esc(b.name)}</a> ${gradePill(b.grade)}` : ''; })()}</td>
        <td data-v="${ft.top ? ft.top.f.rank : ''}">${ft.top ? `<a href="#splayer/${ft.top.p.pid}">${esc(ft.top.p.name)}</a> <b>${fRound(ft.top.f.rank)}</b> <span class="muted small">#${ft.top.f.rank} · ${sgn(ft.top.f.value, 2)}${ft.top.p.fp != null ? ` · ${ft.top.p.fp} FP/g` : ''}</span>` : '–'}</td>
        <td class="num has-tip" title="${fantTip(ft.r5)}">${ft.r5.length}</td><td class="num has-tip" title="${fantTip(ft.r10)}">${ft.r10.length}</td>
        ${['down_good', 'down_bad', 'up_good', 'up_bad'].map(k => { const L = Z._mv(t, k);
          return `<td class="num${L.length ? ` has-tip ${k.endsWith('good') ? 'pos' : 'neg'}` : ''}" title="${L.length ? tipEsc(L.map(x => `${x.p.name}: usage ${sgn(x.d, 1)}, grade ${x.p.grade}`).join('\n')).replace(/\n/g, '&#10;') : 'none'}">${L.length}</td>`; }).join('')}
        <td class="num" data-v="${ut.hi.length + ut.mid.length / 10}"><span class="has-tip ${usgMixBand(Z._usgPct(t))}" title="${tipEsc(`20%+: ${ut.hi.map(x => `${x.p.name} ${x.u.toFixed(1)}`).join(', ') || 'none'}\n15-20%: ${ut.mid.map(x => `${x.p.name} ${x.u.toFixed(1)}`).join(', ') || 'none'}`).replace(/\n/g, '&#10;')}">${ut.hi.length}-${ut.mid.length}</span></td></tr>`; }).join('')}</tbody></table></div>
      <h3>Injury score (most injured first)</h3>
      <p class="lede">What each team's absent rotation players (projected 12+ min/game) would have added over a replacement-level fill-in, added up over every game (points per 100).</p>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>Team</th><th class="num">Injury score</th><th class="num">Per game</th><th class="num">Record</th></tr></thead><tbody>
      ${[...Z.teams].filter(t => t.games).sort((a, b) => a.injury_rank - b.injury_rank).map(t => `<tr class="link" data-href="#season/${t.team}"><td class="rank">${t.injury_rank}</td>
        <td class="name"><span class="team-tag">${t.team}</span><a href="#season/${t.team}">${esc(t.team_name)}</a></td>
        <td class="num strong">${t.injury_score.toFixed(1)}</td><td class="num">${(t.injury_score / t.games).toFixed(2)}</td><td class="num">${t.w}-${t.l}</td></tr>`).join('')}</tbody></table></div>
      <h3>Leaderboards: top 50</h3>
      <div class="toolbar"><div class="seg" id="top-seg"><button data-k="score" class="on">Season score</button><button data-k="off">Offense</button><button data-k="def">Defense</button><button data-k="off_bot">Bottom 50 offense</button><button data-k="def_bot">Bottom 50 defense</button><button data-k="usg_down">Usage down</button><button data-k="usg_up">Usage up</button></div></div>
      <p class="lede" id="top-lede">${topLede(Z, 'score')}</p>
      <div id="top-table">${topTable(Z, 'score')}</div>
      <h3>Usage movers by team</h3>
      <p class="lede">From the usage down / up top 50: who is handling a bigger role (rising to the occasion: B or better; biting off more than he can chew: C or worse) and who is handling a smaller one (thriving: B− or better; fading: C or worse). Change in usage against his last three seasons, then his season grade.</p>
      <div class="table-wrap"><table class="movers-table"><thead><tr><th>Team</th>${MOVER_ROWS.map(([, c, tag]) => `<th><span class="pill ${c}">${tag}</span></th>`).join('')}</tr></thead><tbody>
        ${Z.teams.filter(t => t.games).map(t => [t, teamMovers(Z, t.team)]).filter(([, M]) => MOVER_ROWS.some(([k]) => M[k].length)).map(([t, M]) => `<tr><td class="name nowrap"><span class="team-tag">${t.team}</span><a href="#season/${t.team}">${esc(t.team_name)}</a></td>
          ${MOVER_ROWS.map(([k]) => `<td class="small">${M[k].length ? moverLi(M[k]).replace(/ · /g, '<br>') : '<span class="muted">–</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${tierSection(Z)}
      ${statSection(Z)}
      <h3>Games</h3><div id="games-league">${gamesTable(Z.games)}</div>`;
    bindStatSection(view, Z);
    if (jump) setTimeout(() => {
      const b = view.querySelector(jump.kind === 'stat' ? `.stat-seg button[data-k="${jump.key}"]` : `#top-seg button[data-k="${jump.key}"]`);
      if (!b) return;
      b.click();
      const tgt = view.querySelector(jump.kind === 'stat' ? '#stat-table' : '#top-table');
      const bar = document.querySelector('header'), off = (bar ? bar.getBoundingClientRect().height : 0) + 120;
      window.scrollTo({ top: tgt.getBoundingClientRect().top + scrollY - off, behavior: 'smooth' });
      if (jump.pid) tgt.querySelectorAll(`tr[data-href="#splayer/${jump.pid}"]`).forEach(r => r.classList.add('hl-row'));
      tgt.classList.add('flash'); setTimeout(() => tgt.classList.remove('flash'), 1600);
    }, 0);
    pageRows(view.querySelector('#games-league table'), 20);
    pageRows(view.querySelector('table.movers-table'), 5);
    sortableTables(view, '.season-teams');
    sortableTables(view, '.coach-comp'); dataTips();
    freezeCols(view.querySelector('table.season-teams'), 4);
    view.querySelectorAll('#top-seg button').forEach(b => b.addEventListener('click', () => {
      view.querySelectorAll('#top-seg button').forEach(x => x.classList.toggle('on', x === b));
      const box = view.querySelector('#top-table');
      box.innerHTML = topTable(Z, b.dataset.k);
      view.querySelector('#top-lede').innerHTML = topLede(Z, b.dataset.k);
      bindRowLinks(box);
    }));
    bindTeamSelect(view);
    bindRowLinks(view);
    return;
  }
  const t = Z.teams.find(x => x.team === team);
  const games = Z.games.filter(g => g.home === team || g.away === team);
  const of = Z.teams.filter(x => x.games).length;
  view.innerHTML = `<a class="back" href="#season">← ${seasonLabel(Z.season)} Teams</a>
    <div class="hero"><div class="who"><h2>${esc(t.team_name)}</h2><p>${seasonLabel(Z.season)} · coach ${esc(t.coach || '–')} · <a href="#outlook/${team}">Outlook</a></p></div>
      <div class="stat-tiles">
        <div class="tile"><div class="k">Record</div><div class="v">${t.w}-${t.l}</div></div>
        <div class="tile"><div class="k">Coach score</div><div class="v">${sgn(t.coach_score, 1)}</div><div class="small muted">${t.coach_rank ? `#${t.coach_rank} of ${of} coaches` : 'no games yet'} · ${sgn(t.coach_per_game, 1)} per game</div></div>
        <div class="tile"><div class="k">Injury score</div><div class="v">${t.injury_score.toFixed(1)}</div><div class="small muted">${t.injury_rank ? `#${t.injury_rank} of ${of} most injured` : ''} · adds up over the season</div></div>
      </div></div>
    <h3>Five-man roles and best lineup <span class="muted small">· ${seasonLabel(Z.season)} rotation (15+ projected min/g)</span></h3>
    ${unitSection(team, await lineupsData())}
    <div class="toolbar">${teamSelect(Z, team)}</div>
    <h3>Games</h3>${games.length ? gamesTable(games, team) : '<p class="empty">No games yet.</p>'}
    ${(() => { const ft = fantTeam(t); const li = L => L.length ? L.map(x => `<a href="#splayer/${x.p.pid}">${esc(x.p.name)}</a> <b>${fRound(x.f.rank)}</b> <span class="muted small">#${x.f.rank}</span>`).join(' · ') : '<span class="muted">none</span>';
      return `<h3>Fantasy depth <span class="muted small">· <a href="https://basketballmonster.com/playerrankings.aspx">Basketball Monster</a> ranks this season, 12-team league</span></h3>
      <p><b>Top 5 rounds (${ft.r5.length}):</b> ${li(ft.r5)}</p>
      <p><b>Top 10 rounds (${ft.r10.length}):</b> ${li(ft.r10)}</p>`; })()}
    ${(() => {   // usage tiers among players with real roles so far: 40%+ of the team's games and 15+ min/game
      const { need, hi, mid } = usageTiers(t);
      const G = { guard: 'guards', wing: 'wings', big: 'bigs' };
      const li = X => X.length ? X.map(x => `<a href="#splayer/${x.p.pid}">${esc(x.p.name)}</a> <b>${x.u.toFixed(1)}%</b>${x.q != null ? ` <span class="pill ${usgBand(x.q)}" title="usage percentile among ${G[x.g] || 'his position'}">${ordn(x.q)} pct</span>` : ''}`).join(' · ') : '<span class="muted">none</span>';
      return `<h3>Usage <span class="muted small">· players with ${need}+ of ${t.games} games (40%) and 15+ min/game</span></h3>
      <p><b>Usage 20%+ (${hi.length}):</b> ${li(hi)}</p>
      <p><b>Usage 15–20% (${mid.length}):</b> ${li(mid)}</p>`; })()}
    ${moverSection(Z, team)}
    ${wayOut(Z, t)}
    ${teamRanks(Z, t)}
    ${teamPosCoverage(t)}
    ${teamStyleNeeds(Z, t)}
    ${NEEDS && NEEDS.fams.length ? alphaBlock(Z, t) : ''}
    ${teamFit(Z, t)}
    ${draftMatches(t)}
    <h3>Trade options and plausible trades <span class="muted small">· same as the <a href="#trades/${t.team}">Trade Options</a> tab</span></h3>${tradeBlock(Z, t, allFits(Z), false)}
    <h3>Players by grade</h3>
    <p class="lede">Each player's season grade is his minutes-weighted average game score (games with ${5}+ minutes), graded on a curve against every player this season (A+ top 3%, A range top 13%, B− or better top 48%, D or F bottom 15%; box scores are curved against every graded game); click a player for every game, or a column to sort (Fantasy sorts by Basketball Monster rank). Each game score is 70% impact (box score, against his expectation, plus-minus, counterparts) and 30% production (game PER against a typical rotation player, his own last three seasons and, upside only, what this team got last season from his position and starter/bench slot); an otherworldly line (PER 30+ over 25+ minutes or 60+ fantasy points) is an A+. Hover a game's Grade on his page for every part.</p>
    <label class="small"><input type="checkbox" id="show-all-p"> Show players averaging 5 or fewer minutes (${t.players.filter(p => p.mpg <= 5).length} hidden)</label>
    <div class="table-wrap"><table class="grade-table"><thead><tr><th>#</th><th>Player</th><th class="num">Games</th><th class="num">Min / game</th><th class="num">Score</th><th>Grade</th><th>Off</th><th>Def</th><th class="num">PER</th><th class="num" title="Basketball Monster rank this season and its 12-team round.pick">Fantasy</th></tr></thead><tbody>
      ${t.players.map((p, i) => `<tr class="link${p.mpg <= 5 ? ' low-min' : ''}" data-href="#splayer/${p.pid}"${p.mpg <= 5 ? ' hidden' : ''}><td class="rank">${i + 1}</td><td><a href="#splayer/${p.pid}">${esc(p.name)}</a></td><td class="num">${p.games}</td><td class="num">${p.mpg}</td><td class="num">${p.score == null ? '–' : sgn(p.score, 1)}</td><td data-v="${p.score ?? ''}" class="has-tip" title="${seasonTip(p, 'grade')}">${gradePill(p.grade)}</td><td data-v="${p.off_score ?? ''}" class="has-tip" title="${seasonTip(p, 'off_grade')}">${gradePill(p.off_grade)}</td><td data-v="${p.def_score ?? ''}" class="has-tip" title="${seasonTip(p, 'def_grade')}">${gradePill(p.def_grade)}</td><td class="num">${p.per == null ? '–' : p.per.toFixed(1)}</td>${fantCell(FANT && FANT[p.pid] && FANT[p.pid].cur)}</tr>`).join('')}</tbody></table></div>`;
  sortableTables(view, '.grade-table');
  const sa = view.querySelector('#show-all-p');
  if (sa) sa.addEventListener('change', () => view.querySelectorAll('tr.low-min').forEach(r => { r.hidden = !sa.checked; }));
  bindTeamSelect(view);
  bindRowLinks(view);
}
function topLede(Z, k) {
  const g = `${Z.top_min_games > 1 ? `; at least ${Z.top_min_games} graded games` : ''}${Z.top_min_mpg ? ` and ${Z.top_min_mpg}+ min/game` : ''}`;
  if (k === 'prod') return `Season production score: PER against a typical rotation player and his own last three seasons, plus the upside-only bonus over last season's slot (hover a Prod grade for its parts)${g}, and 40%+ of his team's games so far.`;
  if (k === 'usg_down' || k === 'usg_up') return `This season's usage (<a href="https://basketballmonster.com/playerrankings.aspx">Basketball Monster</a>) against his average over the last three seasons (games-weighted, seasons with 10+ games), ${k === 'usg_down' ? 'biggest drops first: players whose roles have shrunk. Green rows grade B− or better (doing more with less), red rows C or worse' : 'biggest gains first: players taking on more responsibility. Green rows grade B or better (rising to the occasion), red rows C or worse (biting off more than they can chew)'}. Counts players with 40%+ of their team's games so far and 15+ min/game, and at least one past season.`;
  if (k === 'off_bot' || k === 'def_bot') return `The 50 lowest minutes-weighted average ${k === 'off_bot' ? 'offense' : 'defense'} scores this season, worst first (5+ minute games)${g}.`;
  return `Minutes-weighted average ${k === 'off' ? 'offense' : k === 'def' ? 'defense' : 'grade'} score over every graded game this season (5+ minutes)${g}.`;
}
const GRADE_ORDER = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D', 'F'];
const gAtLeast = (g, min) => GRADE_ORDER.indexOf(g) >= 0 && GRADE_ORDER.indexOf(g) <= GRADE_ORDER.indexOf(min);
// usage movers: green = thriving in the new role, red = struggling (usage down: B- or better / C or worse; usage up: B or better / C or worse)
function usgVerdict(g, up) {
  if (gAtLeast(g, up ? 'B' : 'B-')) return { cls: 'good', tag: up ? 'Rising to the occasion' : 'Thriving in a smaller role' };
  if (g && !gAtLeast(g, 'C+') && g !== 'N/A') return { cls: 'bad', tag: up ? 'Biting off more than he can chew' : 'Fading with less of the ball' };
  return { cls: '', tag: '' };
}
function usgBlurb(Z, up) {
  const L = usgMovers(Z, up).map(x => ({ ...x, v: usgVerdict(x.p.grade, up) }));
  const G = L.filter(x => x.v.cls === 'good'), B = L.filter(x => x.v.cls === 'bad');
  const names = X => X.slice(0, 6).map(x => `<a href="#splayer/${x.p.pid}">${esc(x.p.name)}</a> (${sgn(x.d, 1)}, ${x.p.grade})`).join(', ') + (X.length > 6 ? ` and ${X.length - 6} more` : '');
  return up
    ? `<p><span class="pill good">Rising to the occasion</span> <b>${G.length}</b> of ${L.length} players with bigger roles are grading B or better: taking on more and producing, the alpha step${G.length ? `: ${names(G)}` : ''}.</p>
       <p><span class="pill bad">Biting off more than he can chew</span> <b>${B.length}</b> are grading C or worse with the extra load${B.length ? `: ${names(B)}` : ''}. More shots and touches, but the results haven't followed yet.</p>`
    : `<p><span class="pill good">Thriving in a smaller role</span> <b>${G.length}</b> of ${L.length} players with less of the ball are grading B− or better, doing more with less: a cleaner fit beside new teammates, or a smart role change${G.length ? `: ${names(G)}` : ''}.</p>
       <p><span class="pill bad">Fading with less of the ball</span> <b>${B.length}</b> are grading C or worse: squeezed out or slipping${B.length ? `: ${names(B)}` : ''}.</p>`;
}
function teamMovers(Z, team) {   // a team's players in the usage down / up top 50, by verdict
  const out = { up_good: [], up_bad: [], up_mid: [], down_good: [], down_bad: [], down_mid: [] };
  [false, true].forEach(up => usgMovers(Z, up).forEach(x => { if (x.p.team !== team) return;
    const v = usgVerdict(x.p.grade, up); out[(up ? 'up_' : 'down_') + (v.cls || 'mid')].push(x); }));
  return out;
}
const moverLi = X => X.length ? X.map(x => `<a href="#splayer/${x.p.pid}">${esc(x.p.name)}</a> <b>${sgn(x.d, 1)}</b> <span class="muted small">(${x.F.cur.usg.toFixed(1)}% from ${x.F.usg3.toFixed(1)}%)</span> ${gradePill(x.p.grade)}`).join(' · ') : '<span class="muted">none</span>';
const MOVER_ROWS = [['up_good', 'good', 'Rising to the occasion', 'usage up, grading B or better'], ['up_bad', 'bad', 'Biting off more than he can chew', 'usage up, grading C or worse'],
  ['down_good', 'good', 'Thriving in a smaller role', 'usage down, grading B− or better'], ['down_bad', 'bad', 'Fading with less of the ball', 'usage down, grading C or worse']];
function wayOut(Z, t) {   // minutes well down from last season / his last three, and contracts the team may move
  const mins = minutesDown(Z, t);
  const sal = (SAL ? SAL.players : []).filter(r => r.team === t.team && r.contract && (r.contract.tag === 'Toxic contract' || r.contract.expiring))
    .sort((a, b) => b.contract.salary - a.contract.salary);
  return `<h3>On their way out?</h3>
    <p><b>Minutes well down (${mins.length}):</b> ${mins.length ? mins.map(x => `<a href="#splayer/${x.p.pid}">${esc(x.p.name)}</a> <b>${x.p.mpg.toFixed(1)}</b> min/game <span class="muted small">(${[x.last != null ? `${x.last.toFixed(1)} last season` : '', x.m3 != null ? `${x.m3.toFixed(1)} over his last three` : ''].filter(Boolean).join(', ')})</span>`).join(' · ') : '<span class="muted">none</span>'}</p>
    <p><b>Contracts to move (${sal.length}):</b> ${sal.length ? sal.map(r => `<a href="#splayer/${r.pid}">${esc(r.name)}</a> ${money(r.contract.salary)} ${r.contract.tag === 'Toxic contract' ? salPill(r.contract.tag) : ''} ${chipPill(r.contract)}`).join(' · ') : '<span class="muted">none</span>'}</p>
    <p class="small muted">Minutes: 15+ min/game last season or over his last three (<a href="https://basketballmonster.com/playerrankings.aspx">Basketball Monster</a>, seasons with 10+ games) and now 7+ fewer and under 70% of that. Contracts: toxic contracts (not counting players grading B or better this season) and expiring trade chips from the <a href="#salary">Salary</a> tab.</p>`;
}
function teamRanks(Z, t) {   // every qualified player's top-20 ranks and position strengths / weaknesses
  const M = Z.stat_meta; if (!M) return '';
  ensureExtra(Z);
  const need = Math.max(1, Math.ceil(M.games * (t.games || 0))), lab = Object.fromEntries(M.cats.map(c => [c.key, c]));
  const top = {}; Object.entries(Z.stat_leaders || {}).forEach(([k, L]) => L.forEach((x, i) => { if (x.team === t.team) (top[x.pid] = top[x.pid] || []).push({ cat: k, rank: i + 1, val: x.val }); }));
  const XR = (Z._extra && Z._extra.ranks) || {};
  const ps = t.players.filter(p => p.games >= need && p.mpg >= M.mpg).sort((a, b) => b.mpg - a.mpg);
  if (!ps.length) return '';
  const rk = p => { const L = (top[p.pid] || []).filter(r => r.cat !== 'usg' && r.cat !== 'fval').concat((XR[p.pid] || []).filter(r => r.bottom && (GRADE_LAB[r.cat] || TRACK_BY[r.cat]) || (!r.bottom && GRADE_LAB[r.cat])));
    const g = L.filter(r => GRADE_LAB[r.cat] && !r.bottom), b = L.filter(r => r.bottom), o = L.filter(r => !GRADE_LAB[r.cat] && !r.bottom).sort((a, c) => a.rank - c.rank);
    const one = r => GRADE_LAB[r.cat] ? `<a href="#season/top:${({ grade: 'score', off: 'off', def: 'def' })[r.cat]}${r.bottom && r.cat !== 'grade' ? '_bot' : ''}:${p.pid}"><span class="pill ${r.bottom ? 'VERY_BAD' : 'sv-good'}">${r.bottom ? `${ordinal(r.rank)} worst` : `#${r.rank}`}</span> ${GRADE_LAB[r.cat]}</a>`
      : `<a href="#season/stat:${r.cat}:${p.pid}"><span class="pill ${r.bottom ? 'VERY_BAD' : r.rank <= 5 ? 'sv-elite' : r.rank <= 10 ? 'sv-good' : 'sv-mid'}">${r.bottom ? `${ordinal(r.rank)} worst` : `#${r.rank}`}</span> ${esc((lab[r.cat] || { label: r.cat }).label)}</a>`;
    return [...g, ...o, ...b].map(one).join('<br>') || '<span class="muted">–</span>'; };
  const pf = (p, which) => { const F = posFlags(p.pid); if (!F) return '<span class="muted">–</span>'; const L = F[which];
    return L.length ? L.map(([k, l, c]) => `${posPill(k, c, which === 'good' ? 'sv-elite' : 'VERY_BAD')} ${l.replace(/ \(.*\)$/, '')}`).join('<br>') : '<span class="muted">none</span>'; };
  return `<h3>Ranks, strengths and weaknesses <span class="muted small">· players with ${need}+ of ${t.games} games (40%) and ${M.mpg}+ min/game</span></h3>
    <p class="lede">League top-20 ranks this season (stat leaders, usage, fantasy value, and top / bottom 20 Grade, Offense, Defense; click one for its table), then strengths and weaknesses against his position group (guards, wings or bigs): top / bottom ${POS_CUT}% (for fouls and turnovers, the lowest / highest).</p>
    <div class="table-wrap"><table class="team-ranks"><thead><tr><th>Player</th><th>Pos group</th><th class="num">Min / game</th><th>Top 20 ranks</th><th>Strengths (top ${POS_CUT}% of position)</th><th>Weaknesses (bottom ${POS_CUT}%)</th></tr></thead><tbody>
      ${ps.map(p => { const F = posFlags(p.pid); return `<tr><td class="nowrap"><a href="#splayer/${p.pid}">${esc(p.name)}</a> ${gradePill(p.grade)}</td><td>${F ? F.R.grp : '–'}</td><td class="num">${p.mpg}</td><td class="small">${rk(p)}</td><td class="small">${pf(p, 'good')}</td><td class="small">${pf(p, 'bad')}</td></tr>`; }).join('')}</tbody></table></div>`;
}
// team rates from its players' box scores this season, ranked among the 30 teams (1 = best)
const TEAM_CATS = [   // key, label, f(totals, games), higher better, player cat used for the fit
  ['pts', 'Points', (b, g) => b.pts / g, true, 'pts'], ['orb', 'Off. rebounds', (b, g) => b.orb / g, true, 'orb'], ['drb', 'Def. rebounds', (b, g) => b.drb / g, true, 'drb'],
  ['trb', 'Rebounds', (b, g) => b.trb / g, true, 'trb'], ['ast', 'Assists', (b, g) => b.ast / g, true, 'ast'], ['stl', 'Steals', (b, g) => b.stl / g, true, 'stl'],
  ['blk', 'Blocks', (b, g) => b.blk / g, true, 'blk'], ['fg3', '3-pointers made', (b, g) => b.fg3 / g, true, 'fg3'], ['ft', 'Free throws made', (b, g) => b.ft / g, true, 'ftm'],
  ['tov', 'Turnover rate', b => b.tov / (b.fga + 0.44 * b.fta + b.tov), false, 'tov'], ['pf', 'Personal fouls', (b, g) => b.pf / g, false, 'pf'],
  ['fgp', 'Field goal %', b => b.fg / b.fga, true, 'fgp'], ['3pp', '3-point %', b => b.fg3 / b.fg3a, true, '3pp'], ['ftp', 'Free throw %', b => b.ft / b.fta, true, 'ftp'],
  ['ts', 'True shooting %', b => b.pts / (2 * (b.fga + 0.44 * b.fta)), true, 'ts']];
const TEAM_FMT = { tov: v => `${(100 * v).toFixed(1)}%`, fgp: v => `${(100 * v).toFixed(1)}%`, '3pp': v => `${(100 * v).toFixed(1)}%`, ftp: v => `${(100 * v).toFixed(1)}%`, ts: v => `${(100 * v).toFixed(1)}%` };
let TEAMR = null;
function teamRates(Z) {
  if (TEAMR) return TEAMR;
  const T = {};
  Z.teams.filter(t => t.games).forEach(t => { const b = {};
    t.players.forEach(p => { const x = PERJ && PERJ[p.pid] && PERJ[p.pid].box; if (!x) return; Object.entries(x).forEach(([k, v]) => { b[k] = (b[k] || 0) + v; }); });
    T[t.team] = Object.fromEntries(TEAM_CATS.map(([k, , f]) => [k, { v: f(b, t.games) }])); });
  TEAM_CATS.forEach(([k, , , hi]) => { const L = Object.entries(T).sort((a, c) => hi ? c[1][k].v - a[1][k].v : a[1][k].v - c[1][k].v);
    L.forEach(([tm], i) => { T[tm][k].rank = i + 1; T[tm][k].of = L.length; }); });
  return (TEAMR = T);
}
function minutesDown(Z, t) { Z._md = Z._md || {}; return Z._md[t.team] || (Z._md[t.team] = minutesDown0(Z, t)); }
function minutesDown0(Z, t) {   // minutes well down from last season / his last three
  const ly = String(Z.season - 1);
  return t.players.map(p => { const F = FANT && FANT[p.pid]; if (!F) return null; const L = F.seasons && F.seasons[ly];
    const last = L && L.g >= 10 && L.mpg != null ? L.mpg : null, m3 = F.mpg3 ?? null, prev = Math.max(last ?? 0, m3 ?? 0);
    return prev >= 15 && p.mpg <= prev - 7 && p.mpg <= 0.7 * prev ? { p, last, m3, drop: prev - p.mpg } : null; }).filter(Boolean).sort((a, b) => b.drop - a.drop);
}
// a team weakness -> the Basketball-Reference rate used for a player's last two full seasons [key, lower is better]
let STY_BY = null;   // pid -> styles index entry (his last tracked season's offense / defense labels)
const HIST_MAP = { pts: ['usg_pct'], orb: ['trb_pct'], drb: ['trb_pct'], trb: ['trb_pct'], ast: ['ast_pct'], stl: ['stl_pct'], blk: ['blk_pct'],
  fg3: ['fg3r'], ftm: ['ftr'], tov: ['tov_pct', true], fgp: ['ts'], ts: ['ts'] };
const HIST_LAB = { usg_pct: 'usage', trb_pct: 'rebound %', ast_pct: 'assist %', stl_pct: 'steal %', blk_pct: 'block %', fg3r: '3PA rate', ftr: 'FT rate', tov_pct: 'turnover %', ts: 'TS%' };
function histPct(pid, k) {   // percentile (higher = better for the team) over his last two 500+ minute seasons, or null
  const h = PERJ && PERJ[pid] && PERJ[pid].hist, m = HIST_MAP[k]; if (!h || !h.pct || !m || h.pct[m[0]] == null) return null;
  return m[1] ? 100 - h.pct[m[0]] : h.pct[m[0]];
}
// Style needs: the skill families (gmrank/styles.py NEED_FAMS) a team's minutes are short of, by this season's positive labels
let NEEDS = null;
async function needsData() { if (!NEEDS) { try { NEEDS = await getJSON('data/styles/needs.json'); } catch (e) { NEEDS = { fams: [], players: {} }; } } return NEEDS; }
const NEED_TOP = 5;   // the biggest style deficits also feed the "who could help" match
const NEED_BOX = { dreb: ['drb'], oreb: ['orb'], pass: ['ast'], secure: ['tov'], hands: ['stl'], blocks: ['blk'], three: ['fg3', '3pp'],
  ftdraw: ['ft'], eff: ['ts'], disc: ['pf'] };   // the box-score team category the family overlaps with
const minOf = p => (p.games || 0) * (p.mpg || 0);
function teamNeeds(Z) {   // every team: per family, % of this season's tracked minutes from players with a positive label for it, ranked
  if (Z._needs) return Z._needs;
  const F = NEEDS ? NEEDS.fams : [], out = {};
  Z.teams.filter(t => t.games).forEach(t => {
    let tot = 0; const cov = F.map(() => 0), sc = F.map(() => 0), who = F.map(() => []);
    t.players.forEach(p => { const e = NEEDS.players[p.pid], st = e && e.s, m = minOf(p); if (!st || !m) return;
      tot += m; F.forEach((f, i) => { if (st[1].includes(i)) { cov[i] += m; who[i].push(p); } sc[i] += m * (st[0][i] ?? 0); }); });
    out[t.team] = { tot, fams: F.map((f, i) => ({ i, f, cov: tot ? 100 * cov[i] / tot : 0, sc: tot ? sc[i] / tot : 0, who: who[i].sort((a, b) => minOf(b) - minOf(a)) })) };
  });
  const teams = Object.keys(out);
  F.forEach((f, i) => { const L = teams.map(k => out[k].fams[i]), avg = L.reduce((a, x) => a + x.cov, 0) / (L.length || 1);
    [...L].sort((a, b) => b.cov - a.cov || b.sc - a.sc).forEach((x, r) => { x.rank = r + 1; x.of = L.length; x.avg = avg; }); });
  const TR = teamRates(Z);
  teams.forEach(k => { const T = out[k], R = TR[k];
    // the box score has the last word: no need where the overlapping team stat ranks in the top half (Lakers: 2nd in steals)
    T.fams.forEach(x => { const b = (NEED_BOX[x.f.k] || []).filter(c => R && R[c] && R[c].rank <= 15); if (b.length) x.boxOk = b.map(c => [TEAM_CATS.find(t => t[0] === c)[1], R[c].rank]); });
    T.overruled = T.fams.filter(x => x.rank > x.of - 10 && x.boxOk);
    T.deficits = T.fams.filter(x => x.rank > x.of - 10 && !x.boxOk).sort((a, b) => b.rank - a.rank || (b.avg - b.cov) - (a.avg - a.cov));
    T.strengths = T.fams.filter(x => x.rank <= 5).sort((a, b) => a.rank - b.rank); });
  return (Z._needs = out);
}
const grpOf = pid => (PERJ && PERJ[pid] && PERJ[pid].grp) || (s => !s ? null : /C/.test(s) ? 'big' : s === 'G' ? 'guard' : 'wing')(STY_BY && STY_BY[pid] && STY_BY[pid].pos);
function inHouse(Z, t, D, keep) {   // keep: pids whose minutes aren't on the table (the alphas)   // roster players playing little (or not at all) who have shown the missing skills, and whose minutes they could take
  if (!D.length) return [];
  const mine = new Set(t.players.map(p => p.pid)), now = {};   // now: the team each player has played for this season (trades included)
  Z.teams.forEach(o => o.players.forEach(p => { now[p.pid] = o.team; }));
  const roster = t.players.concat(Object.values(STY_BY || {}).filter(x => x.cur === t.team && !mine.has(x.pid) && (!now[x.pid] || now[x.pid] === t.team)).map(x => ({ pid: x.pid, name: x.name, games: 0, mpg: 0 })));
  const rot = t.players.filter(p => p.mpg >= 15 && p.games >= 0.4 * t.games);
  return roster.map(p => { const e = NEEDS.players[p.pid]; if (!e) return null;
    const low = p.games < 0.5 * t.games || p.mpg < 18; if (!low) return null;
    const shows = D.map(x => { const i = x.i;
      if (e.s && p.games >= 10) return e.s[1].includes(i) ? [x, 'this season'] : null;   // a real sample this season decides it
      if (e.s && e.s[1].includes(i)) return [x, 'this season'];
      if (e.l && e.l[1].includes(i)) return [x, seasonLabel(e.ly)];
      if (e.c[1].includes(i)) return [x, 'career']; return null; }).filter(Boolean);
    if (!shows.length) return null;
    const g = grpOf(p.pid), is = shows.map(([x]) => x.i);   // who gives the minutes back: same position group, weakest in these families
    const ok = q => !q.grade || q.grade === 'N/A' || (!gAtLeast(q.grade, 'B+') &&   // never bench a player grading B+ or better,
      (p.games < 0.25 * t.games || !p.grade || p.grade === 'N/A' || !gAtLeast(q.grade, p.grade) || q.grade === p.grade));   // nor one grading above a healthy candidate
    const from = rot.filter(q => q.pid !== p.pid && !(keep && keep.has(q.pid)) && grpOf(q.pid) === g && ok(q)).map(q => { const st = NEEDS.players[q.pid] && NEEDS.players[q.pid].s;
      const v = st ? is.reduce((a, i) => a + (st[0][i] ?? 0), 0) / is.length : null, has = st ? is.filter(i => st[1].includes(i)).length : 0;
      return { q, v, has }; }).filter(x => x.v != null && x.has === 0 && x.v < 40).sort((a, b) => a.v - b.v)[0] || null;
    const inj = SALBY && SALBY[p.pid] && SALBY[p.pid].avail && SALBY[p.pid].avail.current;
    return { p, shows, from, inj, n: shows.length };
  }).filter(Boolean).sort((a, b) => b.n - a.n || minOf(a.p) - minOf(b.p)).slice(0, 6);
}
// alpha cover: slow-footed perimeter alphas (top-2 usage, 25+ min) and how many fast perimeter defenders play beside them
const ALPHA = { slow: 30, fast: 70, flag: 8, poaW: 0.5 };   // (alphas: the top-usage player at 25+ min/g, plus the next if his usage is star level)   // score cut-offs (0-100 vs position), teams flagged, weight of a bottom-20 POA non-alpha
function alphaCover(Z) {
  if (Z._alpha) return Z._alpha;
  const F = NEEDS ? NEEDS.fams : [], FE = F.findIndex(f => f.k === 'feet'), PE = F.findIndex(f => f.k === 'perim');
  if (FE < 0 || PE < 0) return (Z._alpha = {});
  ensureExtra(Z);
  const poaTop = new Set(((Z.stat_leaders || {}).poa || []).map(x => x.pid)), poaBot = new Set(((Z._trackBot || {}).poa || []).map(x => x.pid));
  const out = {};
  Z.teams.filter(t => t.games).forEach(t => {
    const sc = p => NEEDS.players[p.pid] && NEEDS.players[p.pid].s, perim = p => grpOf(p.pid) !== 'big';
    const R = t.players.filter(p => p.games >= 0.4 * t.games && p.mpg >= 15 && sc(p));
    const A = R.filter(p => p.mpg >= 25).sort((a, b) => (b.usg || 0) - (a.usg || 0)).slice(0, 2).filter((p, i) => i === 0 || (p.usg || 0) >= STAR.usg);   // a second alpha needs star usage
    const slow = A.filter(p => perim(p) && (sc(p)[0][FE] <= ALPHA.slow || sc(p)[0][PE] <= ALPHA.slow || poaBot.has(p.pid)));
    const leaky = R.filter(p => !A.includes(p) && perim(p) && poaBot.has(p.pid));   // other bottom-20 point-of-attack defenders
    const fast = R.filter(p => !A.includes(p) && perim(p) && (sc(p)[0][FE] >= ALPHA.fast || sc(p)[0][PE] >= ALPHA.fast || poaTop.has(p.pid))).sort((a, b) => b.mpg - a.mpg);
    const tot = R.reduce((a, p) => a + p.mpg, 0), cover = tot ? 100 * fast.reduce((a, p) => a + p.mpg, 0) / tot : 0;
    const sev = (slow.length + ALPHA.poaW * leaky.length) * (1 - cover / 100);
    out[t.team] = { A, slow, leaky, fast, cover, sev, FE, PE, poaTop, poaBot, sc };
  });
  const L = Object.values(out).sort((a, b) => b.sev - a.sev);
  L.forEach((x, i) => { x.rank = i + 1; x.of = L.length; x.flag = x.sev > 0 && x.slow.length > 0 && i < ALPHA.flag; });
  return (Z._alpha = out);
}
function alphaBlock(Z, t) {
  const X = alphaCover(Z)[t.team]; if (!X || !X.A.length) return '';
  const nm = p => `<a href="#splayer/${p.pid}">${esc(p.name)}</a>`;
  const why = p => { const s = X.sc(p)[0], w = [];
    if (s[X.FE] <= ALPHA.slow) w.push(`foot speed ${s[X.FE]}`); if (s[X.PE] <= ALPHA.slow) w.push(`point-of-attack D ${s[X.PE]}`);
    if (X.poaBot.has(p.pid)) w.push('bottom-20 point-of-attack defender'); return w.join(', '); };
  const head = X.flag ? `<span class="pill VERY_BAD">Alpha speed gap · ${ordinal(X.rank)} of ${X.of}</span>` : X.slow.length ? `<span class="pill sv-mid">Covered · ${ordinal(X.rank)} of ${X.of}</span>` : `<span class="pill sv-good">No slow-footed alpha</span>`;
  const H = X.flag ? inHouse(Z, t, teamNeeds(Z)[t.team].fams.filter(x => x.i === X.FE || x.i === X.PE), new Set(X.A.map(p => p.pid))).filter(h => grpOf(h.p.pid) !== 'big') : [];
  return `<h4>Alpha cover <span class="muted small">· can the rest of the rotation offset slow-footed stars on the perimeter?</span></h4>
    <p>${head} Alpha${X.A.length > 1 ? 's' : ''} (top usage at 25+ min/g; a second one needs ${STAR.usg}%+): ${X.A.map(p => `${nm(p)} <span class="muted small">(usage ${p.usg != null ? p.usg.toFixed(1) : '–'}%)</span>`).join(', ')}.
    ${X.slow.length ? `Slow on the perimeter: ${X.slow.map(p => `${nm(p)} <span class="muted small">(${why(p)})</span>`).join(', ')}.` : 'Neither is a slow-footed perimeter player.'}
    ${X.leaky.length ? `Also bottom-20 at the point of attack: ${X.leaky.map(p => `${nm(p)} <span class="muted small">(${p.mpg} min/g)</span>`).join(', ')}.` : ''}
    Fast-footed / point-of-attack guards and wings beside them: ${X.fast.length ? X.fast.map(p => `${nm(p)} <span class="muted small">${p.mpg}</span>`).join(', ') : '<span class="muted">none</span>'} = <b>${Math.round(X.cover)}%</b> of rotation minutes.</p>
    ${X.flag ? `<p class="small">${H.length ? `<b>In-house:</b> ${H.map(h => `${nm(h.p)} <span class="muted small">(${h.p.games ? `${h.p.games} games, ${h.p.mpg} min/g` : 'no games this season'}; ${h.shows.map(([x, w]) => `${esc(x.f.label.toLowerCase())}, ${w}`).join('; ')})</span>${h.from ? ` could take minutes from ${nm(h.from.q)}` : ''}`).join(' · ')}. ` : '<b>In-house:</b> nobody playing little has shown fast feet or point-of-attack D. '}</p>${(G => G.length ? `<p class="small"><b>Outside options for the gap</b> (guards and wings whose labels show foot speed or point-of-attack D, best match first): ${G.map(x => `${nm(x.p)} <span class="team-tag">${x.p.team}</span> ${gradePill(x.p.grade)} <span class="muted small">${Math.round(x.match)}%${costly(x) ? ', costly' : ''}</span>`).join(' · ')}. <b>Who could help</b> below puts foot speed and point-of-attack D first among the style needs and marks them <span class="pill sv-elite">fills the alpha gap</span>.</p>` : '')((fitCandidates(Z, t) || {}).G || [])}` : ''}
    <p class="small muted">Slow = a this-season style score of ${ALPHA.slow} or below (vs his position) in foot speed or point-of-attack D, or bottom 20 on the <a href="#season/stat:poa">point-of-attack</a> leaderboard; bigs aren't judged here (rim protection covers them). Fast = ${ALPHA.fast}+ in either, or top 20 at the point of attack, guards and wings only. Severity = (slow alphas + ${ALPHA.poaW} × other bottom-20 POA rotation players) × (1 − cover); the worst ${ALPHA.flag} teams are flagged.</p>`;
}
// the next draft's prospects who best fit a team's needs (positional gaps, style deficits with the alpha speed gap first,
// weak box-score categories), each need read off the prospect heatmap (class percentiles 0-1) or his position labels
const DRAFT_NEXT_YEAR = 2027, DRAFT_POOL = 45;
let DRAFT_NEXT = null;
const slotsOf = l => { if (!l || l === 'hidden') return [];
  if (l.startsWith('combo guard')) return [1, 2]; if (l.startsWith('point forward')) return [1, 4];
  const b = l.split(' (')[0], m = b.toUpperCase().split(/[\s\/-]+/).map(x => SLOTS.indexOf(x) + 1).filter(x => x > 0);
  return b.includes('-') && m.length === 2 ? SLOTS.map((_, i) => i + 1).filter(i => i >= m[0] && i <= m[1]) : [...new Set(m)]; };
const mean2 = (a, b) => a == null ? b : b == null ? a : (a + b) / 2;
const FAM_SKILL = { rim: P => P.PaintUse, vert: P => P.Vert, three: P => mean2(P.Jumper, P.Gravity), ftdraw: P => P.Tough, create: P => P.Handles,
  pass: P => P.Vision, eff: P => P.Jumper, trans: P => mean2(P.Vert, P.Stl), oreb: P => P.OBoard, feet: P => P.Handles, hands: P => P.Stl,
  blocks: P => P.Blk, dreb: P => P.DBoard, rimd: P => P.Blk, perim: P => mean2(P.Stl, P.Handles), disc: P => P.StayInCt, phys: P => P.Tough };
const CAT_SKILL = { pts: P => Math.max(P.Handles ?? 0, P.Jumper ?? 0, P.PaintUse ?? 0), orb: P => P.OBoard, drb: P => P.DBoard, trb: P => mean2(P.OBoard, P.DBoard),
  ast: P => P.Vision, stl: P => P.Stl, blk: P => P.Blk, fg3: P => P.Gravity, ftm: P => P.Tough, pf: P => P.StayInCt, fgp: P => P.PaintUse,
  '3pp': P => P.Jumper, ftp: P => P.Jumper, ts: P => P.Jumper };
function draftMatches(t) {
  const rows = (DRAFT_NEXT && DRAFT_NEXT.rows || []).filter(r => !r.other && r.pred && r.pred.class_rank && r.pred.class_rank <= DRAFT_POOL && r.pct);
  const N = [];
  (t._posNeed || []).forEach(n => N.push({ lab: `${SLOTS[n.k - 1]} ${n.side === 'o' ? 'on offense' : 'defender'}`, kind: 'Position',
    f: r => slotsOf(n.side === 'o' ? r.role && r.role.off : r.role && r.role.def).includes(n.k) ? 1 : 0 }));
  const TN = t._needs || { W: [], S: [], alpha: [] };
  TN.S.forEach(fm => FAM_SKILL[fm.k] && N.push({ lab: fm.label.toLowerCase(), kind: TN.alpha.includes(fm.k) ? 'Alpha cover' : 'Style', f: r => FAM_SKILL[fm.k](r.pct) }));
  TN.W.forEach(k => { const c = TEAM_CATS.find(c => c[4] === k); if (c && CAT_SKILL[k]) N.push({ lab: c[1].toLowerCase(), kind: 'Box score', f: r => CAT_SKILL[k](r.pct) }); });
  if (!rows.length || !N.length) return (t._draft = null, '');
  const M = rows.map(r => { const v = N.map(n => n.f(r) ?? 0); return { r, v, m: v.reduce((a, x) => a + x, 0) / N.length }; })
    .sort((a, b) => b.m - a.m || a.r.pred.class_rank - b.r.pred.class_rank).slice(0, 5);
  t._draft = { N, M };
  const kinds = [...new Set(N.map(n => n.kind))];
  return `<h3>${DRAFT_NEXT_YEAR} draft prospects who fit the needs <span class="muted small">· <a href="#drafts/${DRAFT_NEXT_YEAR}">the board</a></span></h3>
    <p class="lede">The five best matches among the model's top ${DRAFT_POOL} of the ${DRAFT_NEXT_YEAR} class for this team's needs: ${kinds.map(k => `<b>${k.toLowerCase()}</b> (${N.filter(n => n.kind === k).map(n => esc(n.lab)).join(', ')})`).join('; ')}. Each need is read off the prospect's heatmap (class percentile) or his offense / defense position label (1 if it covers the spot); match = the average, closest first.</p>
    <div class="table-wrap"><table><thead><tr><th>#</th><th>Prospect</th><th class="num">Model rank</th><th>Position</th><th class="num">Match</th><th>Covers (70th pct+ or the spot)</th></tr></thead><tbody>
    ${M.map((x, i) => `<tr><td class="rank">${i + 1}</td><td><a href="#prospect/${DRAFT_NEXT_YEAR}/${x.r._i}">${esc(x.r.name)}</a></td><td class="num">${x.r.pred.class_rank}</td>
      <td class="small">${esc(x.r.role ? x.r.role.overall : '')}</td><td class="num"><b>${Math.round(100 * x.m)}%</b></td>
      <td class="small">${N.filter((n, j) => x.v[j] >= 0.7).map(n => esc(n.lab)).join(', ') || '<span class="muted">none strongly</span>'}</td></tr>`).join('')}</tbody></table></div>`;
}
// positional coverage (gmrank/nba_positions.py labels): who covers each spot on offense and defense, and where the gaps are
const SLOTS = ['PG', 'SG', 'SF', 'PF', 'C'];
const qPill = v => v == null ? '<span class="muted">–</span>' : `<span class="pill ${v >= 80 ? 'sv-elite' : v >= 60 ? 'sv-good' : v >= 40 ? 'sv-mid' : 'VERY_BAD'}">${Math.round(v)}</span>`;
function teamPosCoverage(t) {
  if (!STY_BY) return '';
  const rot = t.players.filter(p => p.mpg >= 10 && STY_BY[p.pid] && STY_BY[p.pid].ps);
  if (rot.length < 5) return '';
  const S = SLOTS.map(() => ({ o: [], d: [] })); let hid = [];
  rot.forEach(p => { const x = STY_BY[p.pid], ps = x.ps;
    ps.os.forEach(k => S[k - 1].o.push({ p, m: p.mpg / ps.os.length, q: x.og, lab: ps.o }));
    if (ps.d === 'hidden') hid.push(p); else ps.ds.forEach(k => S[k - 1].d.push({ p, m: p.mpg, q: x.dg, lab: ps.d })); });
  const agg = L => { const m = L.reduce((a, x) => a + x.m, 0), w = L.filter(x => x.q != null), wm = w.reduce((a, x) => a + x.m, 0);
    return { m, q: wm ? w.reduce((a, x) => a + x.m * x.q, 0) / wm : null }; };
  const who = L => L.sort((a, b) => b.m - a.m).slice(0, 4).map(x => `<a href="#splayer/${x.p.pid}" title="${esc(x.lab)}">${esc(x.p.name)}</a> <span class="muted small">${x.m.toFixed(0)}</span>`).join(', ') || '<span class="muted">nobody</span>';
  const need = [], posNeed = t._posNeed = [];
  const rows = S.map((z, i) => { const o = agg(z.o), d = agg(z.d);
    if (d.m < 40 || (d.q != null && d.q < 45)) posNeed.push({ k: i + 1, side: 'd' });
    if (o.m < 24 || (o.q != null && o.q < 45)) posNeed.push({ k: i + 1, side: 'o' });
    if (d.m < 40) need.push(`<b>a ${SLOTS[i]} defender</b> <span class="muted small">(only ${d.m.toFixed(0)} min/game from players who can guard the ${SLOTS[i]})</span>`);
    else if (d.q != null && d.q < 45) need.push(`<b>a better ${SLOTS[i]} defender</b> <span class="muted small">(the ones guarding there grade ${Math.round(d.q)})</span>`);
    if (o.m < 24) need.push(`<b>a ${SLOTS[i]} on offense</b> <span class="muted small">(only ${o.m.toFixed(0)} min/game from players who play there)</span>`);
    else if (o.q != null && o.q < 45) need.push(`<b>better offense at ${SLOTS[i]}</b> <span class="muted small">(the ones playing there grade ${Math.round(o.q)})</span>`);
    return `<tr><td><b>${SLOTS[i]}</b></td><td class="num">${o.m.toFixed(0)}</td><td>${qPill(o.q)}</td><td class="small">${who(z.o)}</td><td class="num">${d.m.toFixed(0)}</td><td>${qPill(d.q)}</td><td class="small">${who(z.d)}</td></tr>`; });
  t._cov = S.map(z => ({ o: agg(z.o), d: agg(z.d) })); t._needTxt = need; t._hidden = hid;
  const hm = hid.reduce((a, p) => a + p.mpg, 0);
  return `<h3>Positional coverage</h3>
    <p class="lede">Each rotation player's (10+ min/game) offensive and defensive positions, from his height, build and style percentiles (the draft board's position rules; hover a name for his label, or see his player page). On offense his minutes are split evenly across the spots he plays; on defense each spot counts the full minutes of everyone who can guard it (so a switchable defender counts everywhere he can go, and a spot under 40 is thin). Quality is his season offense / defense style grade (0-100 within his position), minutes-weighted; players to hide on defense count nowhere.</p>
    <div class="table-wrap"><table class="pos-cov"><thead><tr><th>Spot</th><th class="num">Off min</th><th>Off quality</th><th>Plays there on offense</th><th class="num" title="minutes per game of everyone who can guard this spot">Def min available</th><th>Def quality</th><th>Can guard it</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
    ${hid.length ? `<p><span class="pill VERY_BAD">hide on D</span> ${hid.map(p => `<a href="#splayer/${p.pid}">${esc(p.name)}</a> <span class="muted small">${p.mpg}</span>`).join(', ')}: <b>${hm.toFixed(0)}</b> min/game the others have to cover for.</p>` : ''}
    <p><b>Needs by position:</b> ${need.length ? need.join(' · ') : '<span class="muted">every spot is covered on both ends by players who grade 45+</span>'}</p>`;
}
function teamStyleNeeds(Z, t) {
  const TN = NEEDS && NEEDS.fams.length && teamNeeds(Z)[t.team]; if (!TN || !TN.tot) return '';
  const R = teamRates(Z)[t.team], badBox = new Set(R ? TEAM_CATS.filter(c => R[c[0]].rank > R[c[0]].of - 10).map(c => c[0]) : []);
  const D = TN.deficits, top = D.slice(0, NEED_TOP), H = inHouse(Z, t, top);
  const side = x => x.f.side === 'o' ? 'Off' : 'Def';
  const whoNow = x => x.who.length ? x.who.slice(0, 4).map(p => `<a href="#splayer/${p.pid}">${esc(p.name)}</a> <span class="muted">${p.mpg}</span>`).join(', ') : '<span class="muted">nobody</span>';
  const box = x => (NEED_BOX[x.f.k] || []).filter(k => badBox.has(k)).map(k => TEAM_CATS.find(c => c[0] === k)[1]);
  return `<h3>Style needs <span class="muted small">· this season's player labels, weighted by minutes, ranked among the 30 teams</span></h3>
    <p class="lede">For each skill, the share of the team's tracked minutes this season played by someone whose <a href="#styles">player style</a> labels show it (e.g. <i>fast feet</i>, <i>clears the boards</i>, <i>good rim pressure</i>). The bottom-10 ranks are the needs; the ${NEED_TOP} biggest also count in <b>Who could help</b> below.</p>
    ${TN.strengths.length ? `<p><b>Style strengths:</b> ${TN.strengths.map(x => `<span class="stat-rank"><span class="pill sv-elite">${ordinal(x.rank)}</span> ${esc(x.f.label)} <span class="muted small">${Math.round(x.cov)}% of minutes</span></span>`).join(' · ')}</p>` : ''}
    ${D.length ? `<div class="table-wrap"><table class="needs-table"><thead><tr><th>Need</th><th></th><th class="num">Rank</th><th class="num" title="Share of the team's tracked minutes from players with a positive label for it">Team minutes</th><th class="num">League avg</th><th>Who gives it now <span class="muted small">(min/g)</span></th><th>Box-score weakness too</th></tr></thead><tbody>
      ${D.map((x, n) => `<tr><td class="nowrap">${n < NEED_TOP ? '<b>' : ''}${esc(x.f.label)}${n < NEED_TOP ? '</b>' : ''}</td><td class="small muted">${side(x)}</td><td class="num"><span class="pill VERY_BAD">${ordinal(x.rank)}</span></td><td class="num">${Math.round(x.cov)}%</td><td class="num muted">${Math.round(x.avg)}%</td><td class="small">${whoNow(x)}</td><td class="small">${box(x).join(', ') || '<span class="muted">–</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No style family in the league\'s bottom 10.</p>'}
    ${TN.overruled.length ? `<p class="small muted"><b>Not needs despite the labels:</b> ${TN.overruled.map(x => `${esc(x.f.label)} (${ordinal(x.rank)} in labelled minutes, but ${x.boxOk.map(([l, r]) => `${ordinal(r)} in ${l.toLowerCase()}`).join(', ')})`).join(' · ')}. The team gets it done by committee: from players just under the label thresholds.</p>` : ''}
    ${top.length ? `<h4>In-house fixes <span class="muted small">· roster players playing little who have shown the ${top.length} biggest needs</span></h4>
    ${H.length ? `<ul class="needs-house">${H.map(h => `<li><a href="#splayer/${h.p.pid}">${esc(h.p.name)}</a> <span class="muted small">(${h.p.games ? `${h.p.games} of ${t.games} games, ${h.p.mpg} min/g` : 'no games this season'}${h.inj ? `; out: ${esc(h.inj.injury)}` : ''})</span> has shown ${h.shows.map(([x, w]) => `<b>${esc(x.f.label)}</b> <span class="muted small">(${w})</span>`).join(', ')}.
      ${h.from ? ` ${h.inj ? 'Once healthy, minutes' : 'Minutes'} could come from <a href="#splayer/${h.from.q.pid}">${esc(h.from.q.name)}</a> <span class="muted small">(${h.from.q.mpg} min/g, ${h.shows.length > 1 ? 'averages' : 'scores'} ${Math.round(h.from.v)}/100 there this season and has no label for ${h.shows.length > 1 ? 'any of them' : 'it'})</span>, who deepens the gap.` : ''}</li>`).join('')}</ul>` : '<p class="muted small">Nobody on the roster who is playing little has shown these: the help has to come from outside (below).</p>'}
    <p class="small muted">"Playing little": under half the team's games or under 18 min/game, including rostered players with no games. A player with 10+ games counts only for skills his labels show this season; otherwise last season's or his career labels count. Minutes come from a rotation player (15+ min, 40%+ of games) in the same position group with no label for those skills and the lowest average score in them (under 40), grading below B+ and, unless the candidate has missed most of the season, not above him.</p>` : ''}`;
}
function fitCandidates(Z, t) {   // cached: {T, good, bad, C (top 12 attainable fits)}
  Z._fit = Z._fit || {};
  if (Z._fit[t.team]) return Z._fit[t.team];
  const T = teamRates(Z)[t.team]; if (!T) return null;
  const good = TEAM_CATS.filter(c => T[c[0]].rank <= 10).sort((a, b) => T[a[0]].rank - T[b[0]].rank);
  const bad = TEAM_CATS.filter(c => T[c[0]].rank > T[c[0]].of - 10).sort((a, b) => T[b[0]].rank - T[a[0]].rank);
  // who could patch the weaknesses: attainable players on other teams
  const ly = String(Z.season - 1), src = {};
  const tag = (pid, k) => { (src[pid] = src[pid] || new Set()).add(k); };
  (SAL ? SAL.players : []).forEach(r => { if (r.team === t.team || !r.contract) return;
    if (r.contract.expiring) tag(r.pid, 'Expiring contract / trade chip'); else if (r.contract.free_agent) tag(r.pid, 'Prospective free agent'); });
  Z.teams.filter(o => o.team !== t.team).forEach(o => minutesDown(Z, o).forEach(x => tag(x.p.pid, 'Minutes well down')));
  [true, false].forEach(up => usgMovers(Z, up).forEach(x => { const v = usgVerdict(x.p.grade, up); if (v.cls !== 'bad' || x.p.team === t.team) return;
    const F = FANT && FANT[x.p.pid], prev = F && F.seasons && F.seasons[ly] && F.seasons[ly].team;
    if (prev && prev !== x.p.team) return;                     // only players who didn't just join their team
    tag(x.p.pid, v.tag); }));
  const who = {}; Z.teams.forEach(o => o.players.forEach(p => { who[p.pid] = p; }));
  sellers(Z); Z.teams.filter(o => o.team !== t.team && SELLERS.has(o.team)).forEach(o => o.players.forEach(p => { const k = sellerVet(p);   // a losing team's veterans: on the market
    if (k) tag(p.pid, k === 'rental' ? 'Expiring vet on a losing team' : 'Vet under contract on a losing team'); }));
  (SAL ? SAL.players : []).forEach(r => { const p = who[r.pid];   // toxic contracts on struggling players: a team may want out
    if (r.team === t.team || !r.contract || r.contract.tag !== 'Toxic contract' || !p || !p.grade || p.grade === 'N/A') return;
    if (!gAtLeast(p.grade, 'B-') && (p.grade_pct ?? 100) < 50) tag(r.pid, `Toxic contract, grading ${p.grade}`); });
  const W = bad.map(c => c[4]);
  const TN = NEEDS && NEEDS.fams.length && teamNeeds(Z)[t.team], AX = TN && alphaCover(Z)[t.team];
  const AF = AX && AX.flag ? TN.fams.filter(x => x.i === AX.FE || x.i === AX.PE) : [];   // alpha speed gap: foot speed and POA D go first
  const S = TN ? AF.concat(TN.deficits.filter(x => !AF.includes(x))).slice(0, NEED_TOP) : [];
  t._needs = { W, S: S.map(x => x.f), alpha: AF.map(x => x.f.k) };   // for the draft matches below
  const styleFit = (e, which) => { const st = e && e[which]; return { v: S.map(x => st ? st[0][x.i] ?? 0 : 0), fills: st ? S.filter(x => st[1].includes(x.i)).map(x => x.f.label) : [] }; };
  const ALL = Object.entries(src).map(([pid, tags]) => { const p = who[pid]; if (!p || !(W.length + S.length) || !PERJ[pid]) return null;
    const ps = W.map(k => [k, posPct(pid, k)]).filter(x => x[1] != null); if (W.length && ps.length < Math.ceil(W.length / 2)) return null;
    const sf = styleFit(NEEDS && NEEDS.players[pid], 's');
    if (!W.length && !(NEEDS && NEEDS.players[pid] && NEEDS.players[pid].s)) return null;
    // box-score weak categories (missing count as 0) and the biggest style needs (his 0-100 score in each), averaged
    const match = (ps.reduce((a, x) => a + x[1], 0) + sf.v.reduce((a, v) => a + v, 0)) / (W.length + S.length);
    const helps = ps.filter(x => x[1] >= 75).map(x => TEAM_CATS.find(c => c[4] === x[0])[1]);
    const sal = SALBY[pid] && SALBY[pid].contract;
    const st0 = NEEDS && NEEDS.players[pid] && NEEDS.players[pid].s;   // not slow himself: neither score at the slow cut-off, not bottom-20 at the point of attack
    const gap = AF.length && PERJ[pid].grp !== 'big' && sf.fills.some(l => AF.some(x => x.f.label === l)) && st0 && st0[0][AX.FE] > ALPHA.slow && st0[0][AX.PE] > ALPHA.slow && !AX.poaBot.has(pid);
    return { p, tags: [...tags], match, helps, fills: sf.fills, grp: PERJ[pid].grp, sal, gap }; }).filter(Boolean).sort((a, b) => b.match - a.match);
  const C = ALL.slice(0, 20);   // plus the 3 best-fitting struggling toxic contracts (50%+ match) if they missed the top 12
  ALL.slice(20).filter(x => x.tags.some(g => g.startsWith('Toxic')) && x.match >= 50).slice(0, 3).forEach(x => C.push(x));
  ALL.slice(20).filter(x => x.tags.some(g => g.endsWith('losing team')) && x.match >= SHOP.minFit && !C.includes(x)).slice(0, 3).forEach(x => C.push(x));   // and the 3 best-fitting losing-team vets
  // minutes well down and nothing to show for it this season: match on his last two full seasons instead
  const inC = new Set(C.map(x => x.p.pid)), cur = Object.fromEntries(ALL.map(x => [x.p.pid, x.match]));
  const H = Z.teams.filter(o => o.team !== t.team).flatMap(o => minutesDown(Z, o)).map(d => { const pid = d.p.pid, h = PERJ && PERJ[pid] && PERJ[pid].hist;
    if (!h || !W.length || inC.has(pid) || (cur[pid] ?? 0) >= 50) return null;
    if ((PERJ[pid].box && PERJ[pid].box.mp || 0) >= 100 && d.p.grade && d.p.grade !== 'N/A' && gAtLeast(d.p.grade, 'B')) return null;   // doing well in his limited minutes (Tre Jones): judge him on this season
    // one proxy counts once (total / offensive / defensive rebounds all read rebound %)
    const by = {}; W.forEach(k => { const m = HIST_MAP[k]; if (m) (by[m[0]] = by[m[0]] || []).push(k); });
    const ps = Object.entries(by).map(([hk, ks]) => [hk, ks, histPct(pid, ks[0])]).filter(x => x[2] != null);
    if (!ps.length || ps.length < Math.ceil(Object.keys(by).length / 2)) return null;
    const sf = styleFit(NEEDS && NEEDS.players[pid], 'l');   // style needs judged on his last tracked season
    const match = (ps.reduce((a, x) => a + x[2], 0) + sf.v.reduce((a, v) => a + v, 0)) / (ps.length + S.length);   // the proxies the old seasons can measure
    const helps = ps.filter(x => x[2] >= 75).map(x => `${x[1].map(k => TEAM_CATS.find(c => c[4] === k)[1]).join(' / ')} <span class="muted">(${HIST_LAB[x[0]]} ${ordn(Math.round(x[2]))})</span>`);
    return { p: d.p, d, h, tags: ['Minutes well down', 'historical fit'], match, cur: cur[pid] ?? null, n: ps.length, helps, fills: sf.fills, grp: PERJ[pid].grp, sal: SALBY[pid] && SALBY[pid].contract, hist: true };
  }).filter(x => x && x.match >= 55).sort((a, b) => b.match - a.match).slice(0, 8);
  const G = ALL.filter(x => x.gap).slice(0, 6);   // best-matching guards / wings who fill the alpha speed gap
  return (Z._fit[t.team] = { T, good, bad, C, H, W, S, G, ALL });
}
function teamFit(Z, t) {
  const F = fitCandidates(Z, t); if (!F) return '';
  const { T, good, bad, C, H, W, S } = F, fmt = (k, v) => (TEAM_FMT[k] || (x => x.toFixed(1)))(v);
  const li = (L, cls) => L.length ? L.map(c => `<span class="stat-rank"><span class="pill ${cls}">${ordinal(T[c[0]].rank)}</span> ${c[1]} <span class="muted small">${fmt(c[0], T[c[0]].v)}</span></span>`).join(' · ') : '<span class="muted">none</span>';
  const pc = m => m >= 75 ? 'sv-elite' : m >= 60 ? 'sv-good' : m >= 45 ? 'sv-mid' : '';
  return `<h3>Team strengths and weaknesses <span class="muted small">· ranks among the 30 teams this season (top / bottom 10)</span></h3>
    <p><b>Strengths:</b> ${li(good, 'sv-elite')}</p>
    <p><b>Weaknesses:</b> ${li(bad, 'VERY_BAD')}</p>
    <p class="small muted">Per game from the current roster's box scores (players who moved count for their current team); turnover rate = TOV ÷ (FGA + 0.44 × FTA + TOV); fewer turnovers and fouls rank higher. Usage isn't ranked for teams (a team always uses 100% of its plays).</p>
    ${bad.length || S.length ? `<h4>Who could help with the weaknesses</h4>
    <p class="lede">Attainable players on other teams: <a href="#salary">prospective free agents and expiring contracts / trade chips</a>, toxic contracts on players grading C+ or worse (below the 50th percentile), players whose minutes are well down, and players fading with less of the ball or biting off more than they can chew who didn't just join their team. <b>Match</b> = his average percentile against his own position group (guards, wings or bigs, qualified players this season) in the team's weak categories (${bad.map(c => c[1]).join(', ') || 'none'}), averaged with his 0–100 <a href="#styles">style</a> score (against his position, this season) in its ${S.length} biggest style needs (${S.map(x => x.f.label).join(', ') || 'none'}); a category he can't be measured in counts as 0, so filling more of the needs ranks higher. <b>Fills style needs</b> lists the needs his labels show. Players with under 100 minutes this season are left out, except as historical fits.</p>
    <p class="small"><b>Historical fits</b> (marked <span class="pill sv-mid">on history</span>): players whose minutes are well down and whose small sample this season shows nothing (no current match, or under 50%; those with 100+ minutes grading B or better are doing well in limited minutes and stay judged on this season) are matched on Basketball-Reference rates over their last two 500+ minute seasons of the past three, as percentiles among their position group. Proxies: rebounds → rebound %, assists → assist %, steals → steal %, blocks → block %, points → usage, 3-pointers → 3PA rate, free throws → FT rate, FG% / TS% → true shooting, turnovers → turnover % (low is good); fouls, 3P% and FT% aren't measured, so their match averages the proxies that are, each once (${new Set(W.filter(k => HIST_MAP[k]).map(k => HIST_MAP[k][0])).size} here); 55%+, up to 8.</p>
    ${C.concat(H).some(costly) ? `<p class="small fit-costly-note"><b>Red rows:</b> players grading B− or better whose minutes are <i>not</i> well down. They are playing well, so their team may not want to move them, or getting them may cost more (picks, a better player, taking on salary).</p>` : ''}
    <div class="table-wrap"><table class="fit-table"><thead><tr><th>Player</th><th>Team</th><th>Why attainable</th><th>Pos group</th><th class="num">Min / game</th><th class="num">Salary</th><th class="num">Match</th><th>Top 25% of his position in</th><th>Fills style needs</th><th>Style, last tracked season</th></tr></thead><tbody>
      ${C.concat(H).sort((a, b) => b.match - a.match).map(x => `<tr class="${costly(x) ? 'fit-costly' : ''}"><td class="nowrap"><a href="#splayer/${x.p.pid}">${esc(x.p.name)}</a> ${gradePill(x.p.grade)}</td><td><span class="team-tag">${x.p.team}</span></td>
        <td class="small">${x.hist ? `Minutes well down<br>Historical fit: ${x.h.seasons.map(seasonLabel).join(', ')} <span class="muted">(${x.h.mp} min)</span>` : x.tags.map(esc).join('<br>')}</td><td>${x.grp}</td>
        <td class="num">${x.p.mpg}${x.hist ? ` <span class="muted small">(was ${Math.max(x.d.last ?? 0, x.d.m3 ?? 0).toFixed(1)})</span>` : ''}</td><td class="num">${x.sal ? money(x.sal.salary) : '–'}</td>
        <td class="num"><span class="pill ${pc(x.match)}">${Math.round(x.match)}%</span>${x.hist ? `<br><span class="pill sv-mid small">on history</span>${x.cur != null ? `<br><span class="muted small">now ${Math.round(x.cur)}%</span>` : ''}` : ''}</td>
        <td class="small">${x.helps.length ? (x.hist ? 'then: ' : '') + x.helps.join(', ') : '<span class="muted">–</span>'}</td>
        <td class="small">${x.gap ? '<span class="pill sv-elite">fills the alpha gap</span> ' : ''}${x.fills && x.fills.length ? (x.hist ? 'then: ' : '') + x.fills.map(esc).join(', ') : '<span class="muted">–</span>'}</td>
        <td class="small">${(st => st ? `${st.off && st.off.length ? `<b>O:</b> ${st.off.map(esc).join(', ')}` : ''}${st.def && st.def.length ? `<br><b>D:</b> ${st.def.map(esc).join(', ')}` : ''} <span class="muted">(${seasonLabel(st.last)})</span>` : '<span class="muted">–</span>')(STY_BY && STY_BY[x.p.pid])}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">No attainable players measured yet.</td></tr>'}</tbody></table></div>` : ''}`;
}
// playing well and not squeezed out of the rotation: his team may not sell, or he may cost more
const costly = x => !x.tags.includes('Minutes well down') && x.p.grade && x.p.grade !== 'N/A' && gAtLeast(x.p.grade, 'B-');
const salOf = x => { if (x.p.team && staleDeal(x.p)) return null; const c = SALBY[x.p.pid] && SALBY[x.p.pid].contract; return c ? c.salary : null; };
const salTxt = x => { const v = salOf(x); return `<span class="muted">${v == null ? 'no contract on file' : money(v)}</span>`; };
const salOk = (a, b) => Math.max(a, b) <= 1.25 * Math.min(a, b) + 250000;
function salaryCheck(ours, theirs) {   // best salary-legal combination: one-for-one, or either side's group together
  const opts = [];
  ours.forEach(a => theirs.forEach(b => opts.push([[a], [b]])));
  opts.push([ours, theirs]); ours.forEach(a => opts.push([[a], theirs])); theirs.forEach(b => opts.push([ours, [b]]));
  let best = null;
  opts.forEach(([A, B]) => { const sa = A.map(salOf), sb = B.map(salOf); if (sa.includes(null) || sb.includes(null)) return;
    const x = sa.reduce((u, v) => u + v, 0), y = sb.reduce((u, v) => u + v, 0), gap = Math.max(x, y) / Math.max(1, Math.min(x, y));
    if (!best || (salOk(x, y) && !best.ok) || (salOk(x, y) === best.ok && gap < best.gap)) best = { A, B, x, y, gap, ok: salOk(x, y) }; });
  if (!best) return { ok: false, note: 'salary unknown for a player, so it can’t be checked' };
  const who = L => L.map(z => esc(z.p.name)).join(' + ');
  return best.ok ? { ok: true, note: `salaries work: ${who(best.A)} ${money(best.x)} for ${who(best.B)} ${money(best.y)}` }
    : { ok: false, note: `implausible on salary: the closest is ${who(best.A)} ${money(best.x)} for ${who(best.B)} ${money(best.y)} (${best.gap.toFixed(1)}× apart; needs within 125% + $250K)` };
}
function moverSection(Z, team) {
  const M = teamMovers(Z, team);
  return `<h3>Usage movers <span class="muted small">· in the league's top 50 usage gains or drops against his last three seasons (<a href="https://basketballmonster.com/playerrankings.aspx">Basketball Monster</a>)</span></h3>
    ${MOVER_ROWS.map(([k, c, tag, what]) => `<p><span class="pill ${c}">${tag}</span> <span class="muted small">${what}</span> (${M[k].length}): ${moverLi(M[k])}</p>`).join('')}
    ${M.up_mid.length || M.down_mid.length ? `<p class="small"><b>In between</b> (usage up at B− or C+, usage down at C+): ${moverLi([...M.up_mid, ...M.down_mid])}</p>` : ''}
    <p class="small muted">Players with 40%+ of the team's games and 15+ min/game. Change = usage now minus his games-weighted average over the last three seasons; the letter is his season grade.</p>`;
}
function usgMovers(Z, up) { Z._um = Z._um || {}; return Z._um[up] || (Z._um[up] = usgMovers0(Z, up)); }
function usgMovers0(Z, up) {   // this season's usage vs his 3-season average, for players with real roles so far
  const tg = Object.fromEntries(Z.teams.map(t => [t.team, t.games || 0]));
  return Z.teams.flatMap(t => t.players).map(p => { const F = FANT && FANT[p.pid]; const c = F && F.cur;
    if (!c || c.usg == null || F.usg3 == null || p.games < Math.max(1, Math.ceil(0.4 * (tg[p.team] || 0))) || p.mpg < 15) return null;
    return { p, F, d: c.usg - F.usg3 }; }).filter(Boolean).sort((a, b) => up ? b.d - a.d : a.d - b.d).slice(0, 50);
}
function topTable(Z, k) {   // the top-50 tables: season, offense, defense or production score; usage movers
  if (k === 'usg_down' || k === 'usg_up') {
    const G = { guard: 'guards', wing: 'wings', big: 'bigs' };
    return `${usgBlurb(Z, k === 'usg_up')}<div class="table-wrap"><table><thead><tr><th>#</th><th>Player</th><th>Team</th><th class="num">Games</th><th class="num">Min / game</th><th class="num">Usage now</th><th class="num">3-season avg</th><th class="num">Change</th><th class="num">PER</th><th>Grade</th><th>Read</th></tr></thead><tbody>
      ${usgMovers(Z, k === 'usg_up').map((x, i) => { const c = x.F.cur, p = x.p, v = usgVerdict(p.grade, k === 'usg_up'); return `<tr class="link usg-${v.cls || 'mid'}" data-href="#splayer/${p.pid}"><td class="rank">${i + 1}</td><td><a href="#splayer/${p.pid}">${esc(p.name)}</a></td>
        <td><span class="team-tag">${p.team}</span></td><td class="num">${p.games}</td><td class="num">${p.mpg}</td>
        <td class="num">${c.usg.toFixed(1)}%${c.usg_pct != null ? ` <span class="pill ${usgBand(c.usg_pct)}" title="percentile among ${G[c.grp] || 'his position'}">${ordn(c.usg_pct)}</span>` : ''}</td>
        <td class="num" title="${(x.F.avg3_seasons || []).map(seasonLabel).join(', ')}">${x.F.usg3.toFixed(1)}%${x.F.usg3_pct != null ? ` <span class="pill ${usgBand(x.F.usg3_pct)}">${ordn(x.F.usg3_pct)}</span>` : ''}</td>
        <td class="num strong ${x.d >= 0 ? 'pos' : 'neg'}">${sgn(x.d, 1)}</td><td class="num">${p.per == null ? '–' : p.per.toFixed(1)}</td><td>${gradePill(p.grade)}</td><td>${v.tag ? `<span class="pill ${v.cls}">${v.tag}</span>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  const tg = Object.fromEntries(Z.teams.map(t => [t.team, t.games || 0]));
  const L = k === 'prod' ? Z.teams.flatMap(t => t.players).filter(p => p.prod_score != null && p.graded >= (Z.top_min_games || 1) && p.games >= Math.ceil(0.4 * (tg[p.team] || 0))).sort((a, b) => b.prod_score - a.prod_score).slice(0, 50)
    : (k === 'off' ? Z.top_off : k === 'def' ? Z.top_def : k === 'off_bot' ? Z.bottom_off : k === 'def_bot' ? Z.bottom_def : Z.top_players) || [];
  const sc = p => k.startsWith('off') ? p.off_score : k.startsWith('def') ? p.def_score : k === 'prod' ? p.prod_score : p.score;
  return `<div class="table-wrap"><table><thead><tr><th>#</th><th>Player</th><th>Team</th><th class="num">Games</th><th class="num">Min / game</th><th class="num">${k.startsWith('off') ? 'Off score' : k.startsWith('def') ? 'Def score' : 'Score'}</th><th>Grade</th><th>Off</th><th>Def</th><th class="num">PER</th></tr></thead><tbody>
      ${L.map((p, i) => `<tr class="link" data-href="#splayer/${p.pid}"><td class="rank">${i + 1}</td><td><a href="#splayer/${p.pid}">${esc(p.name)}</a></td>
        <td><span class="team-tag">${p.team}</span></td><td class="num">${p.graded}</td><td class="num">${p.mpg}</td><td class="num strong">${sgn(sc(p), 1)}</td><td>${gradePill(p.grade)}</td><td>${gradePill(p.off_grade)}</td><td>${gradePill(p.def_grade)}</td><td class="num">${p.per == null ? '–' : p.per.toFixed(1)}</td></tr>`).join('')}</tbody></table></div>`;
}
const usgBand = q => q >= 80 ? 'sv-elite' : q >= 60 ? 'sv-good' : q >= 40 ? 'sv-mid' : q >= 20 ? '' : 'sv-poor';   // usage percentile color
const usgCell = (b, x) => b && b.usg != null ? `<td class="num ${b.usg_pct != null ? usgBand(b.usg_pct) : ''}" title="${b.usg_pct != null ? `${ordn(b.usg_pct)} percentile among ${b.usg_n} ${({ guard: 'guards', wing: 'wings', big: 'bigs' })[b.grp]}` : ''} (Basketball Monster)">${b.usg.toFixed(1)}</td>`
  : `<td class="num">${x.usg == null ? '–' : x.usg.toFixed(1)}</td>`;
const ordn = n => n + ([11, 12, 13].includes(n % 100) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
const fRound = r => `${Math.ceil(r / 12)}.${String((r - 1) % 12 + 1).padStart(2, '0')}`;   // 12-team round.pick
async function renderGame(id) {
  const view = $('#view');
  await seasonData().catch(() => null);
  const g = await getJSON(`data/season/games/${id}.json`);
  const side = tm => {
    const T = g.teams[tm];
    return `<h3><span class="team-tag">${tm}</span><a href="#season/${tm}">${esc(tm)}</a> <span class="small muted">expectation ${sgn(tm === g.home ? g.exp_home : g.exp_away, 1)} · coach ${esc((tm === g.home ? g.coach_home : g.coach_away) || '–')}</span></h3>
      <div class="table-wrap"><table><thead><tr><th>Player</th><th class="num">Min</th><th class="num">Pts</th><th class="num">Reb</th><th class="num">Ast</th><th class="num hide-sm">Stl</th><th class="num hide-sm">Blk</th><th class="num hide-sm">TO</th><th class="num">+/−</th>
        <th class="num" title="Game impact on the BPM scale (estimated from game score per 36)">Game impact</th><th class="num" title="Expected impact going in">Expected</th><th>Grade</th><th title="Offense grade: scoring, efficiency, free throws drawn, assists, offensive boards, turnovers vs his expected offense">Off</th><th title="Defense grade: defensive boards, steals, blocks, fouls and +/-, vs his expected defense and how his positional counterparts scored against their expectations">Def</th><th class="num" title="Game PER on this season's league scale">PER</th><th class="num hide-sm" title="DraftKings-style fantasy points">FP</th></tr></thead><tbody>
      ${T.rows.map(r => r.mp > 0 ? `<tr><td class="nowrap"><a href="#splayer/${r.pid}">${esc(r.name)}</a>${r.starter ? '' : ' <span class="muted small">bench</span>'}</td><td class="num">${r.mp.toFixed(0)}</td><td class="num">${r.pts}</td><td class="num">${r.trb}</td><td class="num">${r.ast}</td><td class="num hide-sm">${r.stl}</td><td class="num hide-sm">${r.blk}</td><td class="num hide-sm">${r.tov}</td>
        <td class="num">${sgn(r.pm, 0)}</td><td class="num">${r.bpm == null ? '–' : sgn(r.bpm, 1)}</td><td class="num">${sgn(r.exp, 1)}</td>
        <td class="has-tip" title="${gradeWhy(r)}">${gradePill(r.grade)}${r.score != null ? ` <span class="rk">${sgn(r.score, 1)}</span>` : ''}</td>
        <td class="has-tip" title="${offWhy(r)}">${gradePill(r.off_grade)}</td>
        <td class="has-tip" title="${defWhy(r)}">${gradePill(r.def_grade)}</td>
        <td class="num">${r.gper == null ? '–' : r.gper.toFixed(1)}</td><td class="num hide-sm">${r.fp ?? '–'}</td></tr>`
        : `<tr class="muted"><td>${esc(r.name)}</td><td colspan="16" class="small">${esc(r.dnp || 'Did not play')}</td></tr>`).join('')}</tbody></table></div>
      ${T.absent.length ? `<p class="small">Missing rotation players (injury score ${(tm === g.home ? g.inj_home : g.inj_away).toFixed(1)}): ${T.absent.map(a => `${esc(a.name)} <span class="muted">(${a.mpg} min/g, impact ${sgn(a.impact, 1)})</span>`).join(', ')}</p>` : ''}`;
  };
  view.innerHTML = `<a class="back" href="#season">← Games</a>
    <div class="hero"><div class="who"><h2>${esc(gameLabel(g))}</h2><p>${fmtDate(g.date)}</p></div>
      <div class="stat-tiles">
        ${g.spread != null ? `<div class="tile"><div class="k">Spread</div><div class="v">${g.spread >= 0 ? g.home : g.away} by ${Math.abs(g.spread).toFixed(1)}</div><div class="small muted" title="Forecast: players' season form counts from 3 games (games ÷ (games + 25)), plus each team's average margin over that forecast so far × games ÷ (games + 15). The over / under and the coach ledger compare the result with this.">team form ${g.away} ${sgn(g.form_away, 1)}, ${g.home} ${sgn(g.form_home, 1)}</div></div>` : ''}
        <div class="tile"><div class="k">Roster expectation</div><div class="v">${g.exp_margin >= 0 ? g.home : g.away} by ${Math.abs(g.exp_margin).toFixed(1)}</div><div class="small muted">what player grades use${g.roster_diff != null ? ` · result ${g.roster_diff >= 0 ? g.home : g.away} ${sgn(Math.abs(g.roster_diff), 1)} vs it` : ''}</div></div>
        <div class="tile"><div class="k">Actual</div><div class="v">${g.margin >= 0 ? g.home : g.away} by ${Math.abs(g.margin)}</div></div>
        <div class="tile"><div class="k">Over / under${g.spread != null ? ' (vs spread)' : ''}</div><div class="v">${g.diff >= 0 ? g.home : g.away} ${sgn(Math.abs(g.diff), 1)}</div><div class="small muted">added to ${esc(g.coach_home || g.home)} (${sgn(g.diff, 1)}) and ${esc(g.coach_away || g.away)} (${sgn(-g.diff, 1)})</div></div>
      </div></div>
    <p class="lede">Grades (5+ minutes): 0.55 × his game impact (so a great box score earns an A whoever he is) + 0.30 × game impact vs his expectation + 0.15 × his +/− per 36 relative to his team's margin − 0.20 × how far his positional counterparts (same position group, similar minutes) beat their own expectations. A game impact of +12 or game score 28+ is at least an A−. <b>Off</b> grades purely offensive box stats (scoring, efficiency, free throws drawn, assists, offensive boards, turnovers) against his expected offense. <b>Def</b> grades defensive boards, steals, blocks, fouls and +/−, against his expected defense, and docks him when his positional counterparts scored better than expected on him (credits him when they did worse). Hover a grade for its parts.</p>
    ${side(g.away)}${side(g.home)}`;
}
const ordinal = n => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({1: 'st', 2: 'nd', 3: 'rd'}[n % 10] || 'th'));

const ageNow = (draftAge, year) => draftAge == null ? null : draftAge + (Date.now() - new Date(year, 5, 25)) / (365.25 * 864e5);   // draft night ~ June 25
let BIRTHS = {};
let BODIES = {}, SAL = null, SALBY = {}, NATBY = {};
const TOXIC_OK = 'B', PLAYING_OK = 'B+', CONTRACT_OK = -30;   // a toxic-by-the-numbers contract on a player grading this well this season counts as just overpaid
const BIRTHS_P = Promise.all([getJSON('data/births.json').then(b => { BIRTHS = b; }).catch(() => {}), getJSON('data/bodies.json').then(b => { BODIES = b; }).catch(() => {}),
  Promise.all([getJSON('data/salary.json'), getJSON('data/season/season.json').catch(() => null)]).then(([b, Z]) => { SAL = b; b.players.forEach(r => { SALBY[r.pid] = r; });
    // grading B or better this season: not a toxic contract (no team is trying to dump him, and nobody gets him as salary relief)
    const gr = {}, gp = {}; (Z ? Z.teams : []).forEach(t => t.players.forEach(p => { if (p.grade && p.grade !== 'N/A') { gr[p.pid] = p.grade; gp[p.pid] = p.games; } }));
    b.players.forEach(r => { const c = r.contract; if (c && c.tag === 'Toxic contract' && gr[r.pid] && gAtLeast(gr[r.pid], TOXIC_OK)) { c.tag = 'Overpaid'; c.untoxic = gr[r.pid]; c.raw_tag = 'Toxic contract'; }
      // playing above a B (B+ or better): this season isn't bad value, and a contract under 30 cap points overpaid in total looks fair if it holds
      if (c && gr[r.pid] && gp[r.pid] >= 10 && gAtLeast(gr[r.pid], PLAYING_OK)) {
        if (c.label === 'Bad value' || c.label === 'Very bad value') { c.raw_label = c.label; c.label = 'Right-sized'; c.playing = gr[r.pid]; }
        if (c.tag === 'Overpaid' && c.total_diff > CONTRACT_OK) { c.raw_tag = c.raw_tag || c.tag; c.tag = 'Fair deal'; c.playing = gr[r.pid]; } } }); }).catch(() => {}),
  getJSON('data/nations.json').then(b => { const k = {}; b.players.forEach(x => { k[x.country] = (k[x.country] || 0) + 1; NATBY[x.pid] = Object.assign({ of: k[x.country] }, x); });
    b.players.forEach(x => { NATBY[x.pid].n = k[x.country]; }); }).catch(() => {})]);
const bornLine = pid => { const x = pid && NATBY[pid]; if (!x || !x.born) return '';
  const city = x.born.split(',').slice(0, -1).join(',').trim() || x.born;
  return `<p class="age-line">Born in ${esc(city)} · Country of origin: <a href="#nations/${encodeURIComponent(x.country)}">${esc(x.country)}</a> <span class="muted small">(${ordinal(x.of)} of ${x.n} from ${esc(x.country)} by projected value)</span>${collegeTxt(x.college)}</p>`; };
const collegeTxt = c => !c ? '' : c.kind === 'college' ? ` · College: ${esc(c.name)}` : ` · College: none (${c.kind === 'intl' ? 'international' : 'non-college'}${c.name ? `, ${esc(c.name)}` : ''})`;
const SAL_CLS = { 'Great value': 'VERY_GOOD', 'Good value': 'GOOD', 'Right-sized': 'OK', 'Bad value': 'BAD', 'Very bad value': 'VERY_BAD',
  Bargain: 'VERY_GOOD', 'Team-friendly': 'GOOD', 'Fair deal': 'OK', Overpaid: 'BAD', 'Toxic contract': 'VERY_BAD' };
const salPill = l => l ? `<span class="pill ${SAL_CLS[l] || 'OK'}">${esc(l)}</span>` : '';
const salWas = (l, raw) => !raw || raw === l ? '' : ` <span class="small muted" title="What the contract projection (his last three seasons) called it; this season's play changes the read">previously ${esc(raw.toLowerCase())}; ${esc(l.toLowerCase())} in light of this season</span>`;
const salPillV = (l, raw) => salPill(l) + salWas(l, raw);
const CHIP = 'Expiring contract / trade chip', FA = 'Prospective free agents', PRONE = 'Injury prone';
const chipPill = c => c && c.expiring ? `<span class="pill CHIP" title="Overpaid, but off the books after ${seasonLabel(SAL.season)}: a big expiring salary to match in trades">${CHIP}</span>` : '';
const optTxt = o => ({ PO: 'player option', TO: 'team option', ETO: 'early termination option' })[o] || '';
const salaryLine = pid => { const r = pid && SALBY[pid]; if (!r) return '';
  if (!r.contract) return `<p class="age-line">${r.tw ? 'Two-way contract' : 'No standard contract on file'}</p>`;
  const c = r.contract, opts = c.options.map(o => `${seasonLabel(o.season)} ${optTxt(o.option)}${o.decision ? ` (${o.decision})` : ''}`);
  return `<p class="age-line">${money(c.salary)} this season (${c.share}% of the cap) · ${c.years_left} year${c.years_left === 1 ? '' : 's'} left, ${money(c.total_money)} total${opts.length ? ` · ${esc(opts.join(', '))}` : ''} · <span class="small muted">This season:</span> ${salPillV(c.label, c.raw_label)}${c.tag ? ` · <span class="small muted">Whole contract:</span> ${salPillV(c.tag, c.raw_tag)}` : ''} ${chipPill(c)}${c.free_agent && !c.expiring ? ` <span class="muted small">free agent after ${seasonLabel(SAL.season)}</span>` : ''}</p>`; };
function salaryBlock(pid) {
  const r = pid && SALBY[pid];
  if (!r) return '';
  if (!r.contract) return `<h3>Salary</h3><p class="muted">${r.tw ? 'On a two-way contract (not counted against the cap).' : `No standard contract on file for ${seasonLabel(SAL.season)}.`}</p>`;
  const c = r.contract;
  const verdict = c.diff >= 4 ? `worth about ${c.fair}% of the cap, ${c.diff} points more than he is paid` : c.diff <= -4 ? `worth about ${c.fair}% of the cap, ${-c.diff} points less than he is paid` : `paid about what he is worth (${c.fair}% of the cap)`;
  return `<h3>Salary</h3>
    <div class="stat-tiles"><div class="tile"><div class="k">${seasonLabel(SAL.season)} salary</div><div class="v">${money(c.salary)}</div><div class="small muted">${c.share}% of the ${money(SAL.cap)} cap</div></div>
      <div class="tile"><div class="k">This season</div><div class="v">${salPillV(c.label, c.raw_label)}</div><div class="small muted">${verdict}${c.raw_label ? `; ${esc(c.raw_label.toLowerCase())} on his projection, but he is playing to ${/^[AE]/.test(c.playing) ? 'an' : 'a'} ${esc(c.playing)} this season, so not bad value right now` : ''}</div></div>
      <div class="tile"><div class="k">Whole contract</div><div class="v">${salPillV(c.tag, c.raw_tag)}</div><div class="small muted">${c.total_diff >= 0 ? '+' : ''}${c.total_diff} cap points over the ${c.expected_years} season${c.expected_years === 1 ? '' : 's'} it likely runs · ${money(c.total_money)} on the books${c.raw_tag && c.tag === 'Fair deal' ? `; ${esc(c.raw_tag.toLowerCase())} on his projection, but at ${/^[AE]/.test(c.playing) ? 'an' : 'a'} ${esc(c.playing)} this season the deal looks fair if he keeps it up` : c.untoxic ? `; toxic by the numbers, but he is grading ${esc(c.untoxic)} this season` : ''}</div></div>
      ${c.free_agent ? `<div class="tile"><div class="k">After this season</div><div class="v">${c.expiring ? chipPill(c) : '<span class="pill OK">Free agent</span>'}</div><div class="small muted">${c.expiring ? `overpaid, but his ${money(c.salary)} comes off the books after ${seasonLabel(SAL.season)}: useful salary to match in a trade` : `prospective free agent after ${seasonLabel(SAL.season)}`}</div></div>` : ''}</div>
    <div class="table-wrap"><table><thead><tr><th>Season</th><th class="num">Salary</th><th class="num">% of cap</th><th class="num">Worth (% of cap)</th><th class="num">Value</th><th>Option</th><th class="num hide-sm">Projected impact</th></tr></thead><tbody>
      ${c.years.map(y => `<tr${y.counts ? '' : ' class="muted"'}><td>${seasonLabel(y.season)}</td><td class="num">${money(y.salary)}</td><td class="num">${y.share}%</td><td class="num">${y.fair}%</td>
        <td class="num ${y.diff >= 4 ? 'd-col-green' : y.diff <= -4 ? 'd-col-red' : ''}">${y.diff > 0 ? '+' : ''}${y.diff}</td><td>${y.option ? `${optTxt(y.option)}${y.decision ? ` · <i>${esc(y.decision)}</i>` : ''}` : (y.counts ? '' : 'after the contract likely ends')}</td><td class="num hide-sm">${sgn(y.bpm, 1)}</td></tr>`).join('')}</tbody></table></div>
    <p class="small muted">Worth = the minimum plus his projected VORP ((impact + 2) × projected minutes ÷ 3,936; impact is his Outlook BPM/EPM blend over his last three seasons, recent ones weighted more, and minutes are cut for injuries) at the league's going rate: ${SAL.rate}% of the cap per VORP, what veterans are paid above the minimum. Later seasons age his impact and assume the cap grows ${Math.round((SAL.cap_growth - 1) * 100)}% a year. Team options are picked up only if he's worth it; player options are taken only if he's overpaid. Value labels: great value 10+ cap points under his worth, good 4–10, right-sized within 4, bad 4–10 over, very bad 10+ over. <a href="#salary">All salaries →</a></p>`;
}
const INJ_CLS = { 'Injury prone': 'VERY_BAD', 'Missed time': 'BAD', Durable: 'GOOD' };
const injPill = l => l ? `<span class="pill ${INJ_CLS[l]}">${esc(l)}</span>` : '';
const HIGH_LABELS = [['pts', 'Points', 'pts'], ['fg', 'Field goals made', 'FGM'], ['fga', 'Field goals attempted', 'FGA'], ['fg3', '3-pointers made', '3PM'], ['fg3a', '3-pointers attempted', '3PA'],
  ['ft', 'Free throws made', 'FTM'], ['fta', 'Free throws attempted', 'FTA'], ['orb', 'Offensive rebounds', 'OREB'], ['drb', 'Defensive rebounds', 'DREB'], ['trb', 'Total rebounds', 'REB'],
  ['ast', 'Assists', 'ast'], ['stl', 'Steals', 'stl'], ['blk', 'Blocks', 'blk'], ['mp', 'Minutes', 'min']];
function highsBlock(p) {     // season highs, one row per stat: value, then "Nx" or the game (vs/@ opponent, M/D/YY)
  const H = p.highs;
  if (!H || !Object.keys(H).length) return '';
  const md = s => { const [y, m, d] = s.split('-'); return `${+m}/${+d}/${y.slice(2)}`; };
  const val = (k, v) => k === 'mp' ? `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, '0')}` : Math.round(v);
  return `<h3>${seasonLabel(S._season ? S._season.season : 2027)} season highs</h3>
    <div class="table-wrap"><table class="highs"><thead><tr><th>Stat</th><th class="num">High</th><th>Game</th></tr></thead><tbody>
    ${HIGH_LABELS.filter(([k]) => H[k]).map(([k, lab, u]) => { const h = H[k]; return `<tr><td>${lab}</td><td class="num strong">${val(k, h.val)} ${u}</td><td class="nowrap">${h.n > 1 ? `<b>${h.n}x</b>` : `<a href="#game/${h.id}">${h.home ? 'vs' : '@'} ${h.opp}</a> ${md(h.date)}`}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function injuryBlock(pid) {
  const a = pid && SALBY[pid] && SALBY[pid].avail;
  if (!a) return '';
  const cur = a.current;
  return `<h3>Injuries</h3>
    ${cur ? `<p><b>Current:</b> ${esc(cur.injury)}${cur.est_return ? ` · ${cur.est_return === 'season' ? 'out for the season' : `estimated return ${fmtDate(cur.est_return)}`}` : ''}${cur.note ? ` <span class="muted">(${esc(cur.note)})</span>` : ''}</p>` : ''}
    ${a.seasons.length ? `<div class="stat-tiles"><div class="tile"><div class="k">${(n => `${n} counted season${n === 1 ? '' : 's'}`)(a.seasons.filter(x => x.counts !== false).length)}</div><div class="v">${a.pct == null ? '–' : `${a.pct}% missed`}</div><div class="small muted">${a.missed} of ${a.available} games ${injPill(a.label)}</div></div></div>
    <div class="table-wrap"><table><thead><tr><th>Season</th><th class="num">Games played</th><th class="num">Missed</th><th class="num">% missed</th><th class="num hide-sm">Min/g</th></tr></thead><tbody>
      ${a.seasons.map(x => { const off = x.counts === false; return `<tr${off ? ' class="muted"' : ''}><td>${seasonLabel(x.season)}${off ? ` <span class="small">(not counted: under ${SAL.injury.rotation_mpg} min a game, so DNPs may be coach's decisions)</span>` : ''}</td><td class="num">${x.g} of ${x.of}</td><td class="num">${x.of - x.g}</td><td class="num ${!off && x.g / x.of <= 0.7 ? 'd-col-red' : ''}">${Math.round(100 * (x.of - x.g) / x.of)}%</td><td class="num hide-sm">${x.mpg ?? '–'}</td></tr>`; }).join('')}</tbody></table></div>`
      : '<p class="muted">No full NBA season yet to judge availability.</p>'}
    <p class="small muted">Games missed out of 82 in each of the last three seasons, counted from his first 40-game season (a season missed entirely counts; one where he averaged under ${SAL.injury.rotation_mpg} min a game doesn't, since a bench player's DNPs may be coach's decisions). Injury prone = ${SAL.injury.prone}%+ missed over 2+ seasons, missed time = ${SAL.injury.some}%+, durable = ${SAL.injury.durable}% or less (rotation players, 20+ min a game). Missed games also include rest, suspensions and coach's decisions: our sources (Basketball-Reference game logs say only "Inactive") don't record the injury behind each one, so only current long-term injuries (from team reports and ESPN's tracker) are named.</p>`;
}
function renderSalary() {
  const view = $('#view');
  if (!SAL) { view.innerHTML = '<p class="empty">No salary data yet.</p>'; return; }
  const f = state.sal = Object.assign({ label: '', team: '' }, state.sal || {});
  const teams = [...new Set(SAL.players.map(r => r.team))].sort();
  const draw = () => {
    let rows = SAL.players.filter(r => (f.label === PRONE ? r.avail && r.avail.label === PRONE : r.contract) && (!f.team || r.team === f.team) && (!f.label || f.label === PRONE || r.contract.label === f.label || r.contract.tag === f.label
      || (f.label === CHIP && r.contract.expiring) || (f.label === FA && r.contract.free_agent)));
    if (f.label === PRONE) rows = [...rows].sort((a, b) => b.avail.pct - a.avail.pct);
    const avCell = r => { const a = r.avail; return a && a.pct != null ? `${a.missed}/${a.available} (${a.pct}%)${a.label && a.label !== 'Durable' ? ' ' + injPill(a.label) : ''}${a.current ? `<br><span class="small">${esc(a.current.injury)}</span>` : ''}` : '<span class="muted">–</span>'; };
    $('#sal-body').innerHTML = rows.map((r, i) => { const c = r.contract || { salary: null, share: '–', fair: '–', diff: 0, options: [], years_left: '–', expected_years: '–' }; return `<tr class="link" data-href="#splayer/${r.pid}"><td class="rank">${i + 1}</td><td><a href="#splayer/${r.pid}">${esc(r.name)}</a></td><td>${r.team}</td><td class="num">${r.age ?? '–'}</td>
      <td class="num">${money(c.salary)}</td>${r.contract ? `<td class="num strong">${c.share}%</td><td class="num">${c.fair}%</td><td class="num ${c.diff >= 4 ? 'd-col-green' : c.diff <= -4 ? 'd-col-red' : ''}">${c.diff > 0 ? '+' : ''}${c.diff}</td>` : `<td colspan="3" class="small muted">${r.tw ? 'two-way contract' : 'no standard contract on file'}</td>`}
      <td>${salPillV(c.label, c.raw_label)}</td><td>${salPillV(c.tag, c.raw_tag)}${c.expiring ? '<br>' + chipPill(c) : ''}</td><td class="num hide-sm">${c.years_left}${c.expected_years !== c.years_left ? ` <span class="muted small">(likely ${c.expected_years})</span>` : ''}</td><td class="small hide-sm">${c.options.map(o => `${seasonLabel(o.season)} ${o.option}${o.decision ? ': ' + esc(o.decision) : ''}`).join('<br>')}</td><td class="small hide-sm">${avCell(r)}</td></tr>`; }).join('') || '<tr><td colspan="13" class="empty">No players match.</td></tr>';
    $('#sal-count').textContent = `${rows.length} players`;
    bindRowLinks(view);
  };
  view.innerHTML = `<h2>Salary</h2>
    <p class="muted">Every ${seasonLabel(SAL.season)} contract as a share of the ${money(SAL.cap)} cap, against what the player is worth from our Outlook projection (impact over his last three seasons, recent ones weighted more, and minutes cut for injuries), at the league's going rate of ${SAL.rate}% of the cap per VORP. <b>Value</b> grades this season; <b>contract</b> grades every season it will likely run, aging his impact, with team options declined when he isn't worth them and player options picked up when he's overpaid. A <b>toxic contract</b> is overpaid now and by 15+ cap points over 2+ remaining seasons, unless he is grading B or better this season (then it shows as overpaid). <b>Prospective free agents</b> are off the books after ${seasonLabel(SAL.season)} (one year left, or likely one once options are decided); the overpaid ones are <b>expiring contracts / trade chips</b>: big salaries a team can match in a trade without taking on future money.</p>
    <div class="toolbar"><select id="sal-label" aria-label="Label"><option value="">All labels</option><optgroup label="This season">${SAL.labels.map(l => `<option ${f.label === l ? 'selected' : ''}>${l}</option>`).join('')}</optgroup><optgroup label="Whole contract">${SAL.tags.map(l => `<option ${f.label === l ? 'selected' : ''}>${l}</option>`).join('')}</optgroup><optgroup label="After this season">${[CHIP, FA].map(l => `<option ${f.label === l ? 'selected' : ''}>${l}</option>`).join('')}</optgroup><optgroup label="Availability">${`<option ${f.label === PRONE ? 'selected' : ''}>${PRONE}</option>`}</optgroup></select>
      <select id="sal-team" aria-label="Team"><option value="">All teams</option>${teams.map(t => `<option ${f.team === t ? 'selected' : ''}>${t}</option>`).join('')}</select> <span id="sal-count" class="muted small"></span></div>
    <div class="table-wrap"><table><thead><tr><th>#</th><th>Player</th><th>Team</th><th class="num">Age</th><th class="num">Salary</th><th class="num">% of cap</th><th class="num" title="What his projected play is worth, as a share of the cap">Worth</th><th class="num" title="Worth minus paid, cap points">+/−</th><th>Value</th><th>Contract</th><th class="num hide-sm">Years</th><th class="hide-sm">Options</th><th class="hide-sm" title="Games missed of 82 over the last three seasons (from his first 40-game season)">Missed games</th></tr></thead><tbody id="sal-body"></tbody></table></div>`;
  $('#sal-label').addEventListener('change', e => { f.label = e.target.value; save(); draw(); });
  $('#sal-team').addEventListener('change', e => { f.team = e.target.value; save(); draw(); });
  draw();
}
const bodyLine = pid => { const b = pid && BODIES[pid]; if (!b) return ''; const [h, w, g, d, t, src] = b;
  return `<p class="age-line">${htFmt(h)}, ${w} lb · <span title="Build from weight vs what is typical for a ${g.toLowerCase()} his height on our draft boards (not body fat)">${t}</span> <span class="muted small">(${d === 0 ? 'typical' : `${Math.abs(d)} lb ${d > 0 ? 'heavier' : 'lighter'} than typical`} for a ${g.toLowerCase()} his height${src === 'bbref' ? '; listed by Basketball-Reference' : ''})</span></p>`; };
const ageFromBirth = pid => { const b = pid && BIRTHS[pid]; if (!b) return null; const d = new Date(b + 'T12:00:00'), n = new Date(); return n.getFullYear() - d.getFullYear() - (n < new Date(n.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0); };
const ageLine0 = (draftAge, year, fallback, pid) => { const ex = ageFromBirth(pid); if (ex != null) return `<p class="age-line">Age ${ex}${draftAge != null ? ` <span class="muted small">(${dnum(draftAge, 1)} at the ${year} draft)</span>` : ''}</p>`; const a = ageNow(draftAge, year); return a != null ? `<p class="age-line">Age ${Math.floor(a)} <span class="muted small">(${dnum(draftAge, 1)} at the ${year} draft)</span></p>` : fallback != null ? `<p class="age-line">Age ${fallback}</p>` : ''; };
const ageLine = (draftAge, year, fallback, pid) => ageLine0(draftAge, year, fallback, pid) + bodyLine(pid) + salaryLine(pid) + bornLine(pid);
async function draftAge(pid) {
  try { const pr = (await getJSON('data/drafts/profiles.json'))[pid]; if (!pr) return null; const row = (await draftYear(pr.year)).rows.find(q => q.pid === pid); return row && row.Age != null ? { age: row.Age, year: pr.year } : null; } catch (e) { return null; }
}
async function renderSeasonPlayer(pid) {
  const view = $('#view');
  await seasonData().catch(() => null);
  await fantasyData(); await perData();
  let p = null, proj = null;
  try { p = await getJSON(`data/season/players/${pid}.json`); } catch (e) { p = null; }
  try {
    const P = await getJSON('data/projection.json');
    for (const t of P.teams) { const q = t.players.find(x => x.pid === pid); if (q) { proj = { ...q, team: t.team, team_name: t.team_name, season: P.season }; break; } }
  } catch (e) { proj = null; }
  if (!p && !proj) {   // not on a 2026-27 roster: build the header from his tracking data
    const got = await styleByPid(pid);
    if (!got) { view.innerHTML = '<p class="empty">Player not found.</p>'; return; }
    const sp = got.p, ls = sp.seasons[sp.labels.season_year];
    proj = { name: sp.name, team: null, pos: sp.pos, none: true, last_team: ls.team, last_season: sp.labels.season_year };
  }
  const projTile = proj && !proj.none ? `<div class="tile"><div class="k">Outlook projection</div><div class="v">${proj.mpg} min/g</div><div class="small muted">${proj.g} games · impact ${sgn(proj.bpm, 1)} · contribution ${sgn(proj.contrib)}</div></div>` : '';
  let prof = null, I = null;
  let PD = null;
  try {
    prof = (await getJSON('data/drafts/profiles.json'))[pid]; I = await getJSON('data/drafts/index.json');
    if (prof) { PD = await draftYear(prof.year); prof = { ...prof, ...(PD.rows.find(q => q.pid === pid) || {}) }; }
  } catch (e) { prof = null; }
  if (!p) {   // no 2026-27 games yet (or not on a roster): projection, style, draft and salary sections
    const where = proj.none ? `${esc(proj.last_team || '')} <span class="muted">(last tracked ${seasonLabel(proj.last_season)}; not on a ${seasonLabel(S._season ? S._season.season : 2027)} roster)</span>`
      : `<span class="team-tag">${proj.team}</span><a href="#outlook/${proj.team}">${esc(proj.team_name)}</a>`;
    view.innerHTML = `${proj.none ? '<a class="back" href="#styles">← Player styles</a>' : `<a class="back" href="#outlook/${proj.team}">← ${esc(proj.team_name)} outlook</a>`}
      <div class="hero"><div class="who"><h2>${esc(proj.name)}</h2>${ageLine(prof && prof.Age, prof && prof.year, proj.age, pid)}<p>${where} · ${esc(proj.pos || '')}${proj.none ? '' : ` · no ${seasonLabel(proj.season)} games yet`} · <a href="https://www.basketball-reference.com/players/${pid[0]}/${pid}.html">Basketball-Reference</a></p><div id="pos-slot"></div></div>
        <div class="stat-tiles">${projTile}</div></div>
      <div id="flag-slot"></div>
      <div id="sty-slot"></div>
      ${prof ? draftProfileBlock(prof, prof.year, I, PD) : ''}
      ${salaryBlock(pid)}${injuryBlock(pid)}`;
    styleSlot(view, pid, prof);
    flagSlot(view, pid);
    bindRowLinks(view);
    return;
  }
  view.innerHTML = `<a class="back" href="#season/${p.team}">← ${esc(p.team)}</a>${proj ? ` <a class="back" href="#outlook/${proj.team}">· ${esc(proj.team)} outlook</a>` : ''}
    <div class="hero"><div class="who"><h2>${esc(p.name)}</h2>${ageLine(prof && prof.Age, prof && prof.year, proj && proj.age, pid)}<p><span class="team-tag">${p.team}</span><a href="#season/${p.team}">${esc(p.team)}</a> · ${p.games} games, ${p.mpg} min/game</p><div id="pos-slot"></div></div>
      <div class="stat-tiles"><div class="tile" title="${seasonTip(p, 'grade')}"><div class="k">Season grade</div><div class="v">${gradePill(p.grade)}</div><div class="small muted">${p.score == null ? 'no graded games' : `score ${sgn(p.score, 1)} over ${p.graded} graded games${p.grade_pct != null ? ` · ${ordn(p.grade_pct)} pct` : ''}`}</div></div>
        <div class="tile" title="${seasonTip(p, 'off_grade')}"><div class="k">Offense</div><div class="v">${gradePill(p.off_grade)}</div><div class="small muted">${p.off_score == null ? '' : `score ${sgn(p.off_score, 1)}${p.off_pct != null ? ` · ${ordn(p.off_pct)} pct` : ''}`}</div></div>
        <div class="tile" title="${seasonTip(p, 'def_grade')}"><div class="k">Defense</div><div class="v">${gradePill(p.def_grade)}</div><div class="small muted">${p.def_score == null ? '' : `score ${sgn(p.def_score, 1)}${p.def_pct != null ? ` · ${ordn(p.def_pct)} pct` : ''}`}</div></div>
        <div class="tile" title="${p.prod_parts ? prodWhy(p.prod_parts, p.prod_score) + '&#10;' + tipEsc('Production is 30% of every game grade (see a game Grade for its parts).') : ''}"><div class="k">PER</div><div class="v">${p.per == null ? '–' : p.per.toFixed(1)}</div><div class="small muted">${p.per == null ? '' : `vs his ${p.prod_parts ? p.prod_parts.base : '–'} baseline`}${p.fp != null ? ` · ${p.fp} fantasy pts/g` : ''}</div></div>${projTile}</div></div>
    <div id="flag-slot"></div>
    ${tierBlock(p)}
    ${statRanks(p)}
    <div class="table-wrap"><table><thead><tr><th>Date</th><th>Game</th><th class="num">Min</th><th class="num">Pts</th><th class="num">Reb</th><th class="num">Ast</th><th class="num">+/−</th><th class="num">Game impact</th><th class="num">Expected</th><th>Grade</th><th>Off</th><th>Def</th><th class="num">PER</th><th class="num hide-sm" title="DraftKings-style fantasy points">FP</th></tr></thead><tbody>
      ${[...p.log].reverse().map(x => `<tr class="link" data-href="#game/${x.id}"><td class="nowrap">${fmtDate(x.date)}</td><td class="nowrap"><a href="#game/${x.id}">${x.home ? 'vs' : '@'} ${x.opp}</a> <span class="muted small">${x.result} ${sgn(x.margin, 0)}</span></td>
        <td class="num">${(x.mp || 0).toFixed(0)}</td><td class="num">${x.pts ?? '–'}</td><td class="num">${x.trb ?? '–'}</td><td class="num">${x.ast ?? '–'}</td><td class="num">${sgn(x.pm, 0)}</td><td class="num">${x.bpm == null ? '–' : sgn(x.bpm, 1)}</td><td class="num">${sgn(x.exp, 1)}</td><td class="has-tip" title="${gradeWhy(x)}">${gradePill(x.grade)}</td><td class="has-tip" title="${offWhy(x)}">${gradePill(x.off_grade)}</td><td class="has-tip" title="${defWhy(x)}">${gradePill(x.def_grade)}</td><td class="num">${x.gper == null ? '–' : x.gper.toFixed(1)}</td><td class="num hide-sm">${x.fp ?? '–'}</td></tr>`).join('')}</tbody></table></div>
    ${highsBlock(p)}
    <div id="sty-slot"></div>
    ${prof ? draftProfileBlock(prof, prof.year, I, PD) : ''}
    ${salaryBlock(pid)}${injuryBlock(pid)}`;
  bindRowLinks(view);
  styleSlot(view, pid, prof);
  flagSlot(view, pid, p);
}

/* ---------- NBA Drafts: Present and Past ---------- */
const dCls = st => !st ? '' : [st.fill && `d-fill-${st.fill}`, st.b && 'd-b', st.i && 'd-i', st.u && 'd-u', st.color && `d-col-${st.color}`].filter(Boolean).join(' ');
function colScale(rows, key) {          // the sheet's red-white-green scale (min / median / max of the class)
  const v = rows.map(r => r[key]).filter(x => x != null).sort((a, b) => a - b);
  if (!v.length) return () => '';
  const lo = v[0], mid = v[Math.floor(v.length / 2)], hi = v[v.length - 1];
  return x => {
    if (x == null) return '';
    const t = x >= mid ? (hi > mid ? (x - mid) / (hi - mid) : 0) : (mid > lo ? -(mid - x) / (mid - lo) : 0);
    const a = Math.min(1, Math.abs(t)) * 0.55;
    return `background: rgba(${t >= 0 ? '87,187,138' : '230,124,115'},${a.toFixed(2)})`;
  };
}
const dnum = (v, d = 2) => v == null ? '–' : Number(v).toFixed(d);
const htFmt = h => h ? `${Math.floor(h / 12)}'${(h % 12).toFixed(h % 1 ? 1 : 0)}"` : '–';
let draftCache = {};
async function draftYear(y) { return draftCache[y] || (draftCache[y] = await getJSON(`data/drafts/${y}.json`)); }
/* the rules applied after the model (gmrank/drafts.py SCOUT/USER/MINED/FIT_RULES), 20 at a time, with the prospects each hit */
function bindDraftRules(view) {
  const box = view.querySelector('#draft-rules'), out = view.querySelector('#draft-rules-box');
  if (!box) return;
  const f = state.rules = Object.assign({ src: '', dir: '', q: '', sort: 'n', page: 0 }, state.rules || {});
  let R = null;
  const ex = h => `<a href="#prospect/${h.y}/${h.i}">${esc(h.name)}</a> <span class="muted small">${h.y}${h.cr ? ` · #${h.cr}` : ''}${h.rr ? ` → ${h.rr}` : ''}</span>`;
  const draw = () => {
    const q = f.q.toLowerCase();
    const sorts = { n: (a, b) => b.n - a.n, up: (a, b) => b.points - a.points, down: (a, b) => a.points - b.points,
      gap: (a, b) => ((b.cr ?? 0) - (b.rr ?? 0)) - ((a.cr ?? 0) - (a.rr ?? 0)) };
    const rs = R.rules.filter(r => (!f.src || r.kind === f.src) && (!f.dir || (f.dir === 'up' ? r.points > 0 : r.points < 0))
      && (!q || (r.name + ' ' + r.criteria + ' ' + r.hits.map(h => h.name).join(' ')).toLowerCase().includes(q))).sort(sorts[f.sort]);
    const pages = Math.max(1, Math.ceil(rs.length / 20));
    f.page = Math.min(f.page, pages - 1);
    const slice = rs.slice(f.page * 20, f.page * 20 + 20);
    out.querySelector('#rules-body').innerHTML = `<div class="table-wrap"><table><thead><tr><th>#</th><th>Rule (archetype and test)</th><th class="num" title="Added to predicted VORP per season">Points</th><th class="hide-sm">Source</th><th class="num" title="Prospects on every board it fits, past and present">Hits</th><th class="num hide-sm" title="Hits in reranked classes: average class rank (with the rule) and average actual rerank">Class rank → rerank</th><th>${esc(String(R.latest))} prospects it fits</th><th class="hide-sm">Past examples (class rank → rerank; best careers for a boost, worst for a dock)</th></tr></thead><tbody>
      ${slice.map((r, i) => { const now = r.hits.filter(h => String(h.y) === String(R.latest)), past = r.hits.filter(h => String(h.y) !== String(R.latest)).slice(0, 6);
        return `<tr><td class="rank">${f.page * 20 + i + 1}</td><td><b>${esc(r.name)}</b>${r.criteria ? `<br><span class="muted small">${esc(r.criteria)}</span>` : ''}</td>
        <td class="num ${r.points > 0 ? 'z-g' : 'z-b'}">${sgn(r.points, 2)}</td><td class="hide-sm small">${esc(r.source)}</td><td class="num strong">${r.n}</td>
        <td class="num hide-sm">${r.cr != null ? `${r.cr} → ${r.rr} <span class="muted small">(${r.n_rr})</span>` : '–'}</td>
        <td class="small">${now.length ? now.slice(0, 12).map(ex).join(', ') + (now.length > 12 ? ` <span class="muted">+${now.length - 12} more</span>` : '') : '<span class="muted">none</span>'}</td><td class="small hide-sm">${past.map(ex).join(', ') || '–'}</td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="pager"><button type="button" id="rules-prev" ${f.page ? '' : 'disabled'} aria-label="Previous 20">←</button> <span class="small">${rs.length ? f.page * 20 + 1 : 0}–${Math.min(rs.length, f.page * 20 + 20)} of ${rs.length}</span> <button type="button" id="rules-next" ${f.page < pages - 1 ? '' : 'disabled'} aria-label="Next 20">→</button></div>`;
    out.querySelector('#rules-prev').onclick = () => { f.page--; save(); draw(); };
    out.querySelector('#rules-next').onclick = () => { f.page++; save(); draw(); };
  };
  const save = () => { try { localStorage.setItem('draftRules', box.checked ? '1' : '0'); } catch (e) {} };
  const open = async v => {
    box.checked = v; out.hidden = !v; save();
    if (!v || R) return;
    try { R = await getJSON('data/drafts/rules.json'); } catch (e) { out.innerHTML = '<p class="muted">Rules not built yet.</p>'; return; }
    out.innerHTML = `<h3>Rules applied after the model <span class="muted small">· ${R.rules.length} rules</span></h3>
      <p class="small">Judgment calls layered on the model's predicted VORP per season, for archetypes it misses: each adds or docks points for every prospect who fits, past and future, so a new class is scored by the same tests. <b>Hits</b> counts prospects on every board; <b>class rank → rerank</b> compares, for hits in classes already reranked, where we rank them (with the rule) and where they actually rerank so far. Examples show class rank → rerank.</p>
      <div class="toolbar"><select id="rules-src"><option value="">All sources</option><option value="scout">Scout rules</option><option value="user">Your conditionals</option><option value="mined">Mined from model misses</option><option value="fit">Fit to reranks</option></select>
        <select id="rules-dir"><option value="">Boosts and docks</option><option value="up">Boosts only</option><option value="down">Docks only</option></select>
        <select id="rules-sort"><option value="n">Most hits</option><option value="up">Biggest boosts</option><option value="down">Biggest docks</option><option value="gap">Hits rerank better than ranked</option></select>
        <input class="draft-filter" id="rules-q" placeholder="Search rules or players…"></div><div id="rules-body"></div>`;
    [['#rules-src', 'src'], ['#rules-dir', 'dir'], ['#rules-sort', 'sort']].forEach(([id, k]) => { const el = out.querySelector(id); el.value = f[k]; el.onchange = () => { f[k] = el.value; f.page = 0; draw(); }; });
    const qi = out.querySelector('#rules-q'); qi.value = f.q; qi.oninput = () => { f.q = qi.value; f.page = 0; draw(); };
    draw();
  };
  let on = false;
  try { on = localStorage.getItem('draftRules') === '1'; } catch (e) {}
  box.addEventListener('change', () => open(box.checked));
  open(on);
}

// positional role (gmrank/positions.py): hover text, the board's Role / Body cells, the prospect page block
const roleText = o => !o ? '' : [`Offense: ${o.off}${o.why_off.length ? ` (${o.why_off.join('; ')})` : ''}`, `Defense: ${o.def}${o.why_def.length ? ` (${o.why_def.join('; ')})` : ''}`,
  o.body ? `Body: ${o.body}${o.bmi ? `, BMI ${o.bmi}` : ''}${o.body_est ? ' (weight estimated from height)' : ''}` : '', ...o.notes.map(n => `• ${n}`)].filter(Boolean).join('\n');
// usage context (gmrank/usage.py): vs his teammates (college) and his class position group / archetype
const usageText = u => { if (!u) return ''; const pc = x => x == null ? '' : ordinal(Math.round(x * 100));
  const lvl = `${u.level} for ${u.src === 'intl' ? (u.group === 'international' ? 'an international' : `an international ${u.group}`) : `a ${u.group}`} in the class (${pc(u.pct)} pct, avg ${u.avg}%)`;
  if (u.src === 'intl') return `Usage ${u.est ? '~' : ''}${u.usg}%${u.est ? ' (estimated from his box score, on RealGM\'s scale)' : ' (RealGM)'} · ${u.level} vs ${u.n} ${u.group === 'international' ? '' : u.group + ' '}internationals on the boards since ${u.since || 2016} (${pc(u.pct)} pct, avg ${u.avg}%)`
    + (u.arch ? ` · ${pc(u.arch_pct)} pct among ${u.arch_n} international ${u.arch}s (avg ${u.arch_avg}%)` : '')
    + (u.like && u.like.length ? ` · closest past usage: ${u.like.map(x => `${x.name.trim()} (${x.year}, ${x.usg}%)`).join(', ')}` : '') + ' · no teammate data';
  return `Usage ${u.usg}% · ${ordinal(u.team_rank)} of ${u.team_n} on ${u.team} (teammates avg ${u.mates}%, ${u.rel >= 0 ? '+' : ''}${u.rel}): ${u.focus} · ${lvl}`
    + (u.arch ? ` · ${pc(u.arch_pct)} pct among ${u.arch}s (avg ${u.arch_avg}%)` : '')
    + (u.shared ? ` · shared offense (top teammate usage ${u.team_top}%)${u.hidden ? ': the system may be holding his number down' : ''}` : ''); };
const usagePill = u => !u ? '' : u.hidden ? ' <span class="pill sv-mid" title="Shared offense: a low or average usage here can hide talent (Kentucky under Calipari)">shared O</span>'
  : u.level === 'high' ? ` <span class="pill sv-good" title="${esc(usageText(u))}">${u.focus === 'focal point' ? 'focal point' : 'high usg'}</span>` : u.level === 'low' ? ` <span class="pill BAD" title="${esc(usageText(u))}">low usg</span>` : '';
const roleTip = r => r.role ? ` title="${esc(roleText(r.role) + (r.usage ? '\n' + usageText(r.usage) : ''))}"` : '';
const BODY_ABBR = { ectomorph: 'ecto', mesomorph: 'meso', endomorph: 'endo' };
const roleCells = r => r.role ? `<td class="nowrap small"${roleTip(r)}>${esc(r.role.overall.replace(' · hide on D', ''))}${r.role.notes.some(n => n.startsWith('cross')) ? ' <span class="muted">⇄</span>' : ''}${r.role.def === 'hidden' ? ' <span class="pill VERY_BAD">hide on D</span>' : ''}${r.role.notes.some(n => n.startsWith('hide on offense')) ? ' <span class="pill BAD">hide on O</span>' : ''}${r.role.notes.some(n => n.startsWith('raw')) ? ' <span class="pill BAD">raw</span>' : ''}${r.role.notes.some(n => n.startsWith('project')) ? ' <span class="pill sv-mid">project</span>' : ''}${usagePill(r.usage)}</td><td class="small"${r.role.body_est ? ' title="needs a real weight (RealGM bio); the listed one is estimated from height"' : ''}>${r.role.body ? BODY_ABBR[r.role.body] : r.role.body_est ? '?' : '–'}</td>` : '<td></td><td></td>';
function roleBlock(r, nba = false) {
  const o = r.role; if (!o) return '';
  return `<h3>Position</h3><div class="card" style="padding:10px 14px;margin-bottom:14px"><p><b>${esc(o.overall)}</b>${o.body ? ` · ${esc(o.body)}${o.bmi ? ` <span class="muted small">(BMI ${o.bmi})</span>` : ''}` : o.body_est ? ' · <span class="muted small">body type unknown until RealGM gives his weight (the listed weight is estimated from height)</span>' : ''}</p>
    <dl class="role-dl"><dt>Offense</dt><dd><b>${esc(o.off)}</b>${o.why_off.length ? ` <span class="small muted">${esc(o.why_off.join('; '))}</span>` : ''}</dd>
    <dt>Defense</dt><dd>${o.def === 'hidden' ? `<span class="pill VERY_BAD">hide on defense</span>${(w => w ? ` · <b>nominally ${esc(w.slice(10))}</b>` : '')(o.why_def.find(w => w.startsWith('nominally ')))}` : `<b>${esc(o.def)}</b>`}${o.why_def.length ? ` <span class="small muted">${esc(o.why_def.join('; '))}</span>` : ''}</dd>
    ${!nba && r.usage ? `<dt>Usage</dt><dd>${usagePill(r.usage)} <span class="small">${esc(usageText(r.usage))}</span></dd>` : ''}
    ${o.notes.length ? `<dt>Notes</dt><dd class="small">${o.notes.map(esc).join('<br>')}</dd>` : ''}</dl>
    <p class="small muted">${nba ? `From his height, build and ${o.basis === 'season' ? 'his latest season' : 'his career'}'s style percentiles (within his position group), read with the draft board's position rules: shooting = 3P% and FT%, gravity = points from three, self-created threes and 3P%, ball skills = self-created makes, passing = assist %, vertical = dunk rate, slashing = rim pressure, toughness = points from free throws. Defense: a base position from height, down a spot when quick (point-of-attack defender, speed on defense, or steals with three-point contests), up a spot when strong (build with defensive boards, blocks or at-rim defense), the 5 with rim protection, a spot further each way for an elite on-court defender; hide on defense when his defensive role grade says so. Build is his weight against what's typical for his height and position group.` : 'From his height, build and the skills heatmap (class percentiles: green 60th+, excellent 80th+, red 35th or lower): shooting = Jumper/Gravity, ball skills and horizontal athleticism = Handles (unassisted makes), passing = Vision, vertical = Vert, slashing = PaintUse, toughness = Tough, boards = OBoard/DBoard, fouling = StayInCt.'}</p></div>`;
}
// sticky first n columns of a table (left offsets from the header widths); past the name only on wider screens
function freezeCols(t, n) {
  const hr = t.tHead && t.tHead.rows[0]; if (!hr) return;
  let left = 0;
  const lefts = [...hr.cells].slice(0, n).map(c => { const l = left; left += c.offsetWidth; return l; });
  [...t.rows].forEach(tr => [...tr.cells].slice(0, n).forEach((c, i) => {
    if (i < 2) return;   // rank and name: frozen by the stylesheet
    c.classList.add('frz'); c.style.left = lefts[i] + 'px'; c.classList.toggle('frz-last', i === n - 1);
  }));
}
// birth country from 'Birth City' ("Tampa, FL" -> United States, "Vodice, Croatia" -> Croatia, "France")
const US_ST = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR'.split(' '));
const PROV = Object.assign({}, ...'ON QC BC AB MB SK NS NB NL PE'.split(' ').map(k => ({ [k]: 'Canada' })), ...'QLD NSW VIC TAS NT ACT'.split(' ').map(k => ({ [k]: 'Australia' })));
const BARE_CITY = { Bamako: 'Mali', Belgrade: 'Serbia', 'Valencia Basket': 'Spain' };   // 2026 board birthplaces with no country and no Wikipedia page
function birthCountry(b) {
  if (!b) return null;
  if (/democratic republic/i.test(b)) return 'DR Congo';
  const st = b.match(/\(([A-Z]{2,3})\)\s*$/);   // 2026 board: "Atlanta (GA)", "Toronto (ON)", "Sunshine Coast (QLD)"
  if (st && US_ST.has(st[1])) return 'United States';
  if (st && PROV[st[1]]) return PROV[st[1]];
  if (BARE_CITY[b.trim()]) return BARE_CITY[b.trim()];
  const last = b.split(',').pop().trim();
  return US_ST.has(last) ? 'United States' : last || null;
}
// his country: the birthplace's; a bare city with no country ("Lagos") takes his Wikipedia nationality instead
function rowCountry(r) {
  const b = birthCountry(r['Birth City']), n = r.nations || [];
  if (b && n.length && !/[,(]/.test(r['Birth City']) && !n.includes(b)) return n.find(c => c !== 'United States') || n[0];
  return b;
}
// other countries he represents (Wikipedia nationality categories), beyond his birth country (Cadeau: Sweden)
const alsoNations = r => (r.nations || []).filter(c => c !== rowCountry(r));
// small flags: country of birth, other nationalities (Wikipedia), and the college's logo (flagcdn.com / ESPN CDN, linked, not copied)
const ISO2 = { 'United States': 'us', Angola: 'ao', Argentina: 'ar', Australia: 'au', Austria: 'at', Bahamas: 'bs', Belgium: 'be', 'Bosnia and Herzegovina': 'ba',
  Brazil: 'br', 'United Kingdom': 'gb', Bulgaria: 'bg', Cameroon: 'cm', Canada: 'ca', 'Cape Verde': 'cv', China: 'cn', 'DR Congo': 'cd', Croatia: 'hr',
  'Czech Republic': 'cz', Denmark: 'dk', 'Dominican Republic': 'do', Egypt: 'eg', England: 'gb-eng', Estonia: 'ee', Finland: 'fi', France: 'fr', Gabon: 'ga',
  Georgia: 'ge', Germany: 'de', Ghana: 'gh', Greece: 'gr', Guinea: 'gn', Haiti: 'ht', Hungary: 'hu', Iceland: 'is', Ireland: 'ie', Israel: 'il', Italy: 'it',
  'Ivory Coast': 'ci', Jamaica: 'jm', Japan: 'jp', Kenya: 'ke', Latvia: 'lv', Lithuania: 'lt', Mali: 'ml', Mexico: 'mx', Montenegro: 'me', Nigeria: 'ng',
  'New Zealand': 'nz', Norway: 'no', Philippines: 'ph', Poland: 'pl', Portugal: 'pt', 'Puerto Rico': 'pr', Romania: 'ro', Russia: 'ru', Senegal: 'sn',
  Serbia: 'rs', Slovakia: 'sk', Slovenia: 'si', 'South Africa': 'za', 'South Korea': 'kr', 'South Sudan': 'ss', Spain: 'es', Sweden: 'se', Switzerland: 'ch',
  Turkey: 'tr', Uganda: 'ug', Ukraine: 'ua', Venezuela: 've', Scotland: 'gb-sct', Wales: 'gb-wls', Sudan: 'sd', Tunisia: 'tn', Morocco: 'ma', Lebanon: 'lb',
  Jordan: 'jo', 'North Macedonia': 'mk', Belarus: 'by', Albania: 'al', Kosovo: 'xk', Benin: 'bj', 'Burkina Faso': 'bf', Chad: 'td', Rwanda: 'rw',
  Tanzania: 'tz', Mozambique: 'mz', 'Central African Republic': 'cf', 'Republic of the Congo': 'cg', Colombia: 'co', Uruguay: 'uy', Chile: 'cl', Cuba: 'cu',
  Panama: 'pa', 'Trinidad and Tobago': 'tt', 'U.S. Virgin Islands': 'vi', Taiwan: 'tw', Indonesia: 'id', Iran: 'ir', Qatar: 'qa', Netherlands: 'nl' };
const flagImg = (c, what) => ISO2[c] ? `<img class="flag" src="https://flagcdn.com/h20/${ISO2[c]}.png" srcset="https://flagcdn.com/h40/${ISO2[c]}.png 2x" alt="${esc(c)}" title="${esc(what)}: ${esc(c)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
function flagsHtml(r) {
  const born = rowCountry(r);
  const nats = (r.nations || []).filter(c => c !== born);
  const out = [born ? flagImg(born, r.from_nationality ? 'Nationality' : 'Born in') : '', ...nats.map(c => flagImg(c, 'Nationality'))];
  if (r.logo && r.college) out.push(`<img class="flag logo" src="${esc(r.logo)}" alt="${esc(r.school || '')}" title="College: ${esc(r.school || '')}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`);
  return out.filter(Boolean).join('');
}
// international prospect (no college) vs. a college player born abroad or with another nationality
function natClass(r) {
  if (!r.college && (r.intl || r.pro)) return 'nat-intl';   // no college stats (the 2026 sheet marks foreign-born college players intl too)
  const c = rowCountry(r);
  return r.college && (r.intl || (c && c !== 'United States') || alsoNations(r).length) ? 'nat-col' : '';
}

// the class by birth country, most to least, each country's players behind a toggle (in class-rank order)
function birthplaces(R) {
  const by = {};
  for (const r of R) {
    const c = rowCountry(r) || 'Unknown';
    (by[c] = by[c] || []).push(r);
  }
  const also = {};
  for (const r of R) for (const c of alsoNations(r)) (also[c] = also[c] || []).push(r);
  for (const [c, rs] of Object.entries(also)) by[c] = (by[c] || []).concat(rs.map(r => Object.assign(Object.create(r), { _also: c })));
  const known = R.filter(r => rowCountry(r)).length, nAlso = Object.values(also).reduce((a, x) => a + x.length, 0);
  if (!known) return '';
  const cs = Object.entries(by).sort((a, b) => (a[0] === 'Unknown') - (b[0] === 'Unknown') || b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const us = (by['United States'] || []).length;
  return `<h3>Where the class is from</h3>
    <p class="small muted">${R.length} prospects: ${us} from the United States, ${known - us} from abroad${by.Unknown ? `, ${by.Unknown.length} unknown` : ''}. From each player's birthplace where the data has it (RealGM / the EuroLeague's birth country; for French-league players with no birthplace on file, the league's listed nationality, marked), otherwise his hometown as Barttorvik lists it, so a few college players count where they grew up (Bidunga: DR Congo). ${nAlso ? ` Players who also represent another country (their English Wikipedia nationality, e.g. a national-team call-up) are listed there too, marked <i>also</i> (${nAlso}), so those counts overlap.` : ''} Click a country to list its players.</p>
    <div class="card" style="padding:8px 14px">${cs.map(([c, rs]) => `<details class="birth-country"><summary><b>${esc(c)}</b> <span class="muted">${rs.length} (${Math.round(rs.length / R.length * 100)}%)</span></summary>
      <ul class="small" style="margin:4px 0 8px">${rs.map(r => `<li>${r.pred && r.pred.class_rank ? `<span class="muted">#${r.pred.class_rank}</span> ` : ''}<a href="#prospect/${r._y}/${r._i}">${esc(r.name)}</a>${r._also ? ' <span class="pill OK">also</span>' : ''} <span class="muted">· ${esc(r.school || '')}${r['Birth City'] ? ` · ${r._also ? 'born ' : ''}${esc(r['Birth City'])}${r.from_nationality ? ' (nationality)' : ''}` : ''}${(r.nations || []).length ? ` · nationality ${esc(r.nations.join(', '))} (Wikipedia)` : ''}</span></li>`).join('')}</ul></details>`).join('')}</div>`;
}

async function renderDrafts(year, sub) {
  const view = $('#view');
  const I = await getJSON('data/drafts/index.json');
  const LV = await liveDraft();
  if (year === 'schools') return renderSchools(view, I, sub);
  if (year === 'reranks') return renderReranks(view, I, sub);
  if (LV && Number(year) === LV.year && !(await draftYear(LV.year)).model) return renderLiveDraft(view, I, LV.year);
  // a single draft (its main board), all drafts' main boards together, or the Other section: early entrants
  // who withdrew (the trailing block on each board), with the board they turned up on next
  const mode = ['all', 'other', 'noncollege', 'backtoschool'].includes(year) ? year : 'one';
  year = mode === 'one' ? (Number(year) || I.years[0]) : year;
  const Ds = await Promise.all((mode === 'one' ? [year] : I.years).map(async y => [y, await draftYear(y)]));
  const R = Ds.flatMap(([y, D]) => D.rows.map((r, i) => Object.assign(r, { _y: y, _i: i })))
    .filter(r => mode === 'backtoschool' ? r.back_to_school : mode === 'other' ? r.other && !r.back_to_school : !r.other && (mode !== 'noncollege' || !r.college && !background(r).endsWith('matched)')));
  // each board in order of the model's class rank (#1 first); prospects without one keep the sheet's order after them
  const yi = Object.fromEntries(Ds.map(([y], i) => [y, i]));
  const cr = r => (r.pred && r.pred.class_rank) || Infinity;
  R.sort((a, b) => yi[a._y] - yi[b._y] || cr(a) - cr(b) || a._i - b._i);
  const M = I.model, multi = mode !== 'one';
  const colHelp = `<details class="col-help"><summary>What do these columns mean?</summary><dl>
    <dt>Class rank</dt><dd>The main ranking (the comparison columns below are hidden until you tick <i>Show comparison columns</i>). <b>VORP model</b>, pre-draft: our main ML model's predicted VORP per season over his first ${M ? M.years_out : 4} seasons, ranked within his class. Past classes are out-of-fold (predicted by a model that never saw that draft). Includes scout adjustments from your conditions (e.g. athletic wing creators and productive shooters up, small light guards and paint-bound bigs down) and your conditionals (stat and body combinations applied to every prospect who fits), all listed on each prospect's page.</dd>
    <dt>Rerank model</dt><dd><b>Second ML model</b>, pre-draft: same inputs, but trained to predict where a player ends up in his class's rerank. It retrains every build, so it follows the reranks as careers develop. It's the best of these at matching real reranks.</dd>
    <dt>Value set</dt><dd><b>Your scouting rules, not a separate model</b>: the VORP model's projection plus or minus your rules as points (shooting touch, self-creation, skill confluences, size and athleticism docks, school, team context, …). Hover a cell to see which rules fired.</dd>
    <dt>Hybrid</dt><dd><b>The blend</b>: the average of his Class rank, Rerank model rank and Value set rank, re-ranked within the class.</dd>
    <dt>Rerank</dt><dd><b>What actually happened</b>, not a prediction: where he reranks in his class so far on our rerank metric (career minutes, shrunk BPM and usage since the draft; see Draft reranks). Hover for his score vs his draft slot.</dd>
    <dt>All-class pct</dt><dd>His VORP-model projection as a percentile over every class 2016–2026.</dd>
    <dt>Model tier / Actual tier</dt><dd>The pre-draft projection as a tier (Superstar … Won't get the chance), and the same tiers applied to his real first ${M ? M.years_out : 4} NBA seasons (hover for his career tier).</dd>
    <dt>Lean</dt><dd>Whether the projected impact leans offense or defense (predicted OBPM vs DBPM).</dd>
  </dl></details>`;
  const has = k => R.some(r => r[k] != null);
  const hasRole = has('role');
  const nameCell = (r, i) => `<td class="name-cell ${natClass(r)}"><a class="${dCls(r.style.name)}" href="#prospect/${r._y}/${r._i}"${roleTip(r)}${r.photo ? ` data-photo="${esc(r.photo)}"` : ''}${r.photo && flagsHtml(r) ? ` data-flags="${esc(flagsHtml(r))}"` : ''}>${esc(r.name)}</a></td>`;
  // first column: the model's class rank (the sheet's own # is not shown)
  const rankCell = r => r.pred && r.pred.class_rank ? `<td class="num rank ${RANK_TIER[r.pred.tier] || ''}${r.pred.class_tier && r.pred.class_tier !== r.pred.tier ? ' rt-split' : ''}" data-v="${r.pred.class_rank}" title="Model tier (pre-draft): ${esc(r.pred.tier || '–')}${r.pred.class_tier && r.pred.class_tier !== r.pred.tier ? ` (${esc(r.pred.class_tier)} by class rank)` : ''}">${r.pred.class_rank}<span class="muted small">/${r.pred.class_of}</span></td>` : '<td class="num rank" data-v="9999"><span class="muted">–</span></td>';
  const idHead = `<th class="num" title="Predicted VORP rank in his draft class (main board), with scout adjustments">Class rank</th><th>Name</th>${multi ? '<th class="num">Draft</th>' : ''}${mode === 'other' ? '<th class="num" title="The board he was on next (main section), if any">Next board</th>' : ''}${mode === 'noncollege' ? '<th title="Where he played before the draft (no college stats)">Background</th>' : ''}`;
  const idCells = (r, i) => `${rankCell(r)}${nameCell(r, i)}${multi ? `<td class="num" data-v="${r._y}"><a href="#drafts/${r._y}">${r._y}</a></td>` : ''}${mode === 'other' ? `<td class="num">${r.next_board ? `<a href="#drafts/${r.next_board}">${r.next_board}</a>` : '<span class="muted">–</span>'}</td>` : ''}${mode === 'noncollege' ? `<td class="nowrap small">${esc(background(r))}</td>` : ''}`;
  // the tables under the board repeat his Age, Pos and Info, frozen with the rank and name
  const idHead2 = `${idHead}<th class="num">Age</th><th>Pos</th><th>Info</th>`;
  const idCells2 = (r, i) => `${idCells(r, i)}<td class="num ${dCls(r.style.age)}">${dnum(r.Age, 1)}</td><td class="nowrap"${roleTip(r)}>${esc(r.Pos || '')}</td><td class="nowrap ${dCls(r.style.info)}">${esc(r.Info || '')}</td>`;
  const nFrozen = 5 + (multi ? 1 : 0) + (mode === 'other' || mode === 'noncollege' ? 1 : 0);
  const head = (cols) => `<thead><tr>${idHead2}${cols.map(c => `<th class="num">${esc(c)}</th>`).join('')}</tr></thead>`;
  const sc = k => colScale(R, k);
  const outcome = ['SStar', 'Star', 'Starter', 'GBench', 'Bench', 'DBench', 'Bust'].filter(has);
  const skills = ['OffEff', 'DefEff', ...I.skills, 'HgtC', 'Uniq'].filter(has);
  const scales = Object.fromEntries([...outcome, ...skills].map(k => [k, sc(k)]));
  const ratioKeys = ['SKILLSTARRAT', 'SKILLGLUERAT', 'SKILLOKRAT', 'SKILLBUSTRAT', 'PLYRSTARRAT', 'PLYRGLUERAT', 'PLYROKRAT', 'PLYRBUSTRAT', 'STARRATIO', 'GLUERATIO', 'OKRATIO', 'BUSTRATIO'].filter(has);
  const projKeys = ['Proj_Mins_BIN', 'Proj_Mins', 'Proj_WSBPM', 'USG%', 'ORtg', 'DRtg'].filter(has);
  const textKeys = ['NBAPROGRAM', 'SCHOOLRAT', 'RARITYARC', 'RARITY', 'PRO-CON', 'PROCONS', 'BODYPOS'].filter(k => R.some(r => r[k]));
  const L = I.legends;
  const legend = `<details class="card d-legend" style="padding:10px 14px;margin-bottom:14px"><summary class="strong">How to read the colors (from the sheet's notes)</summary><dl>
    <dt># (rank)</dt><dd>${esc(L.rank)}</dd><dt>Name</dt><dd>${esc(L.name)}</dd><dt>Age</dt><dd>${esc(L.age)}</dd><dt>Info</dt><dd>${esc(L.info)}</dd>
    <dt>Outcome probabilities, skills</dt><dd>Red → white → green within this draft class (lowest → median → highest), as in the sheet.</dd>
    ${projKeys.length ? `<dt>Projections</dt><dd>${esc(L.bin)} ${esc(L.proj)}</dd>` : ''}${ratioKeys.length ? `<dt>Ratios</dt><dd>${esc(L.ratios)}</dd>` : ''}
    <dt>Comparisons</dt><dd>Closest historical college/international profiles with their similarity (0-1). <b>{[Name]}</b> marks a height and weight match (the comparison was also his size coming out); other braces and brackets are kept from the sheet as written.</dd></dl></details>`;
  const modelNote = M ? `Our model (ExtraTrees, retrained every build) predicts each prospect's NBA minutes per game and VORP per season over his first ${M.years_out} seasons from the board's attributes, his build and his college stats, trained on the ${M.trained_on} drafts (${M.samples} prospects; the oldest from the rerank tab, the newest with partial careers). Leave-one-draft-out it correlates ${M.mpg.corr_model} with real minutes (the board's score alone: ${M.mpg.corr_score_only}) and ${M.vorp_per.corr_model} with VORP (score alone: ${M.vorp_per.corr_score_only}). Past drafts show out-of-fold predictions (made without that draft).` : '';
  view.innerHTML = `<h2>NBA Drafts: Present and Past</h2>
    <p class="lede">Draft boards from the realgm + barttorvik workflow (college stats from RealGM and Barttorvik play-by-play with strength of schedule; international players from RealGM), with skill grades, outcome probabilities, NBA comparisons and machine-learning projections. Each prospect is linked to his NBA career so far. ${modelNote}</p>
    ${draftNav(I, mode === 'one' ? year : mode)}
    <div class="toolbar">
      <input class="draft-filter" id="draft-filter" placeholder="Filter by name, school, position…"> <span class="small muted">${R.length} prospects</span> <label class="small"><input type="checkbox" id="draft-cmp"> Show comparison columns (Rerank model, Hybrid, Value set)</label> <label class="small"><input type="checkbox" id="draft-rules"> Show the rules applied after the model</label>${multi ? ' <span id="draft-pager" class="draft-pager"></span>' : ''}</div>
    ${legend}
    ${modelExplainer(M)}
    <div id="draft-rules-box" hidden></div>
    <h3>${mode === 'all' ? 'All drafts' : mode === 'backtoschool' ? 'Back to school' : mode === 'noncollege' ? 'Non-college prospects, all drafts' : mode === 'other' ? 'Other: early entrants who withdrew' : `${year} board`}</h3>
    ${colHelp}
    ${mode === 'one' && Ds[0][1].live ? liveNote(Ds[0][1]) : ''}
    ${mode === 'backtoschool' ? '<p class="small">Prospects listed on a board who went back to school instead (Thomas Haugh, Alex Condon, Alijah Arenas, Moustapha Thiam, Braylon Mullins in 2026). They are off that main board and its class ranks; the model\'s projection from that season is kept for reference.</p>' : ''}
    ${mode === 'noncollege' ? '<p class="small">Every main-board prospect without college stats: internationals (RealGM pro stats), G League Ignite, Overtime Elite, prep and others, across all drafts. <b>Class rank</b> is still his rank within his own draft class (past classes out-of-fold); sort by <b>All-class pct</b> to compare across drafts.</p>' : ''}
    ${mode === 'other' ? '<p class="small">Players who declared for that draft and withdrew (the block at the end of each sheet tab, ranked out of order). They keep their stats from that season; <b>Next board</b> is the later draft whose main board he is on. Late additions who were drafted that year stay on the main board.</p>' : ''}
    <p class="small muted"><b>NBA so far</b> reads minutes per game / BPM / total VORP over his NBA seasons since the draft (e.g. 33.5 / +1.4 / 2 = 33.5 min a game, +1.4 box plus-minus, 2.0 VORP in total). <b>Model min/g</b> and <b>Model VORP/yr</b> are our model's predictions for his first ${M ? M.years_out : 4} seasons. Boards are in order of the model's class rank (#1 first). Click any column header to sort; click again to reverse.</p>
    <p class="small muted nat-legend"><span class="nat-key nat-intl"></span> international prospect &nbsp; <span class="nat-key nat-col"></span> college player born abroad or with another nationality · Class rank shaded by model tier (pre-draft): ${Object.entries(RANK_TIER).map(([t, c]) => `<span class="rt-key ${c}">${esc(t)}</span>`).join(' ')}; <span class="rt-key rt-split-key">underlined</span> = the tier in brackets differs (his class rank alone would put him in another tier)${mode === 'one' ? ' (see <a href="javascript:void 0" onclick="document.querySelector(\'.birth-country\')?.scrollIntoView({behavior:\'smooth\'})">where the class is from</a>)' : ''}</p>
    <div class="table-wrap draft-wrap"><table class="draft-table" data-t="board"><thead><tr>${idHead}<th class="num">Age</th><th class="num">Score</th><th>Pos</th>${hasRole ? '<th title="Positional role from his size and skills heatmap: offense, then who he defends when different (hover a name or this cell for the reasoning)">Role</th><th title="Body type from height and weight (BMI: 23.0 or under ectomorph, 24.6+ endomorph); ? = no real weight yet">Body</th>' : ''}<th>Info</th><th class="num">Pick</th><th class="num" title="NBA career so far (all seasons after the draft): minutes per game / BPM (minutes-weighted) / total VORP">NBA so far<br><span class="small muted">min/g · BPM · VORP</span></th><th class="num" title="Our model: minutes per game over his first seasons">Model min/g</th><th class="num" title="Our model: VORP per season">Model VORP/yr</th><th class="num" data-cmp title="Rerank model: a second model trained on where prospects actually rerank in their class (retrained every build as reranks change); his predicted class rank">Rerank model</th><th class="num" data-cmp title="Hybrid: the average of his VORP-model, rerank-model and Value set class ranks, re-ranked within the class">Hybrid</th><th class="num" title="Actual: where he reranks in his class so far (minutes, BPM and usage since the draft; see Draft reranks), to compare with the pre-draft ranks beside it">Rerank</th><th class="num" title="Predicted VORP percentile over every draft class 2016-2026">All-class pct</th><th title="Our model's PRE-DRAFT projection: tier from his all-class predicted-VORP rank (in brackets: from his class rank, when different)">Model tier (pre-draft)</th><th title="What actually happened: the same tiers applied to his real first four NBA seasons (so far, for newer classes); hover for his career">Actual tier</th><th title="Offense or defense lean of his predicted impact (predicted OBPM vs DBPM)">Lean</th><th class="num" data-cmp title="Value set: the user's scouting principles (shooting touch, skill confluences, two-way play, bigs' range and rim protection, school, team context) as points on the model's VORP per season; rank in class. Hand-set rules, not validated: hover a cell for the rules that fired">Value set</th></tr></thead><tbody>
      ${R.map((r, i) => `<tr data-q="${esc((r.name + ' ' + (r.Info || '') + ' ' + (r.Pos || '') + ' ' + (r.role ? r.role.overall + ' ' + (r.role.body || '') : '')).toLowerCase())}">${idCells(r, i)}<td class="num ${dCls(r.style.age)}">${dnum(r.Age, 1)}</td><td class="num">${dnum(r.Score, 2)}</td><td>${esc(r.Pos || '')}</td>${hasRole ? roleCells(r) : ''}
        <td class="nowrap ${dCls(r.style.info)}">${esc(r.Info || '')}</td><td class="num">${r.pick ? `${r.pick} <span class="muted small">${r.drafted_by}</span>` : '<span class="muted">–</span>'}</td>
        <td class="num small" data-v="${r.nba ? r.nba.mpg : ''}" title="${r.nba ? `${r.nba.mpg} minutes per game, BPM ${sgn(r.nba.bpm, 1)}, ${r.nba.vorp} total VORP over ${r.nba.seasons} season(s), ${r.nba.games} games` : 'No NBA games yet'}">${r.nba ? `${r.nba.mpg} / ${sgn(r.nba.bpm, 1)} / ${r.nba.vorp}` : '<span class="muted">–</span>'}</td>
        <td class="num">${r.pred ? r.pred.mpg : '–'}</td><td class="num">${r.pred ? sgn(r.pred.vorp_per, 2) : '–'}</td>${r.pred && r.pred.tier ? `${r.pred.rr_rank ? `<td class="num" data-v="${r.pred.rr_rank}" title="predicted class rerank percentile ${Math.round(r.pred.rr * 100)}${r.pred.rr_oof ? ' (out-of-fold)' : ''}">${r.pred.rr_rank}<span class="muted small">/${r.pred.rr_of}</span></td>` : '<td></td>'}${r.hybrid ? `<td class="num" data-v="${r.hybrid.class_rank}" title="average of VORP model #${r.pred.class_rank}, rerank model #${r.pred.rr_rank} and Value set #${r.value_set.class_rank}">${r.hybrid.class_rank}<span class="muted small">/${r.hybrid.class_of}</span></td>` : '<td></td>'}${r.rerank ? `<td class="num" data-v="${r.rerank.rerank}" title="reranked #${r.rerank.rerank} of ${r.rerank.of} in his class; ${sgn(r.rerank.score, 1)} vs his draft slot${r.rerank.bust ? ' (bust)' : ''}">${r.rerank.rerank}<span class="muted small">/${r.rerank.of}</span></td>` : '<td></td>'}<td class="num">${r.pred.all_pct}</td><td class="nowrap small">${tierPill(r.pred.tier)}${r.pred.class_tier !== r.pred.tier ? ` <span class="muted">(${esc(r.pred.class_tier)})</span>` : ''}</td>${actualCell(r)}<td class="small">${esc(r.pred.lean)}</td>` : '<td></td><td></td><td></td><td></td><td></td><td></td><td></td>'}${valueCell(r)}</tr>`).join('')}</tbody></table></div>
    <h3>Outcome probabilities</h3>
    <div class="table-wrap draft-wrap"><table class="draft-table" data-t="out">${head(outcome)}<tbody>
      ${R.map((r, i) => `<tr data-q="${esc((r.name + ' ' + (r.Info || '') + ' ' + (r.Pos || '') + ' ' + (r.role ? r.role.overall + ' ' + (r.role.body || '') : '')).toLowerCase())}">${idCells2(r, i)}${outcome.map(k => `<td class="num" style="${scales[k](r[k])}">${r[k] == null ? '–' : (r[k] * 100).toFixed(1) + '%'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <h3>Skills</h3>
    <div class="table-wrap draft-wrap"><table class="draft-table" data-t="skills">${head(skills)}<tbody>
      ${R.map((r, i) => `<tr data-q="${esc((r.name + ' ' + (r.Info || '') + ' ' + (r.Pos || '') + ' ' + (r.role ? r.role.overall + ' ' + (r.role.body || '') : '')).toLowerCase())}">${idCells2(r, i)}${skills.map(k => `<td class="num" style="${scales[k](r[k])}">${dnum(r[k], 2)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <h3>NBA comparisons</h3>
    <div class="table-wrap draft-wrap"><table class="draft-table" data-t="comps"><thead><tr>${idHead2}${[...Array(10)].map((_, k) => `<th>${k + 1}</th>`).join('')}</tr></thead><tbody>
      ${R.map((r, i) => `<tr data-q="${esc((r.name + ' ' + (r.Info || '') + ' ' + (r.Pos || '') + ' ' + (r.role ? r.role.overall + ' ' + (r.role.body || '') : '')).toLowerCase())}">${idCells2(r, i)}${r.comps.map(c => `<td class="nowrap small"${compTitle(c)}>${esc(c.name)} <span class="muted">${dnum(c.sim, 2)}</span></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${projKeys.length || ratioKeys.length || textKeys.length ? `<h3>Projections, ratios and ratings</h3>
    <div class="table-wrap draft-wrap"><table class="draft-table" data-t="proj">${head([...projKeys, ...ratioKeys, ...textKeys])}<tbody>
      ${R.map((r, i) => `<tr data-q="${esc((r.name + ' ' + (r.Info || '') + ' ' + (r.Pos || '') + ' ' + (r.role ? r.role.overall + ' ' + (r.role.body || '') : '')).toLowerCase())}">${idCells2(r, i)}${projKeys.map(k => `<td class="num">${dnum(r[k], 2)}</td>`).join('')}${ratioKeys.map(k => `<td class="num ${r.style.ratios && r.style.ratios[k] ? 'd-fill-' + r.style.ratios[k] : ''}">${dnum(r[k], 3)}</td>`).join('')}${textKeys.map(k => `<td class="nowrap small">${esc(r[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    ${R.some(r => r.tags.length) ? `<h3>Archetype tags</h3>
    <div class="table-wrap draft-wrap"><table class="draft-table" data-t="tags"><thead><tr>${idHead2}<th>Tags</th></tr></thead><tbody>
      ${R.map((r, i) => `<tr data-q="${esc((r.name + ' ' + (r.Info || '') + ' ' + (r.Pos || '') + ' ' + r.tags.join(' ')).toLowerCase())}">${idCells2(r, i)}<td>${tagPills(r.tag_pos, 'good')}${(r.tag_pos || []).length && (r.tag_neg || []).length ? ', ' : ''}${tagPills(r.tag_neg, 'bad')}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${mode === 'one' ? birthplaces(R) : ''}`;
  sortableTables(view, '.draft-table');
  bindDraftRules(view);
  // the comparison columns (rerank model, hybrid, Value set) are hidden unless asked for: Class rank leads
  const board = view.querySelector('.draft-table[data-t="board"]'), cmpBox = view.querySelector('#draft-cmp');
  if (board) {
    const idx = [...board.tHead.rows[0].cells].map((c, i) => c.hasAttribute('data-cmp') ? i : -1).filter(i => i >= 0);
    board.querySelectorAll('tr').forEach(tr => idx.forEach(i => tr.cells[i] && tr.cells[i].classList.add('cmp')));
    let show = false;
    try { show = localStorage.getItem('draftCmp') === '1'; } catch (e) {}
    const set = v => { board.classList.toggle('hide-cmp', !v); cmpBox.checked = v; try { localStorage.setItem('draftCmp', v ? '1' : '0'); } catch (e) {} };
    set(show);
    cmpBox.addEventListener('change', () => set(cmpBox.checked));
  } else if (cmpBox) cmpBox.parentElement.remove();
  // All drafts / Other: DRAFT_PAGE rows at a time (each table, in its current sort order), filter first
  let page = 0, q = '';
  const pager = view.querySelector('#draft-pager');
  const apply = () => {
    let total = 0;
    view.querySelectorAll('.draft-table tbody').forEach(tb => {
      const hit = [...tb.rows].filter(tr => !q || (tr.dataset.q || '').includes(q));
      total = Math.max(total, hit.length);
      [...tb.rows].forEach(tr => { tr.hidden = true; });
      (multi ? hit.slice(page * DRAFT_PAGE, (page + 1) * DRAFT_PAGE) : hit).forEach(tr => { tr.hidden = false; });
    });
    view.querySelectorAll('.draft-table:not([data-t="board"])').forEach(t => freezeCols(t, nFrozen));
    if (!pager) return;
    const pages = Math.max(1, Math.ceil(total / DRAFT_PAGE));
    page = Math.min(page, pages - 1);
    pager.innerHTML = total ? `<button class="pg" data-d="-1"${page ? '' : ' disabled'}>‹ Prev</button> <span class="small muted">rows ${page * DRAFT_PAGE + 1}–${Math.min(total, (page + 1) * DRAFT_PAGE)} of ${total}</span> <button class="pg" data-d="1"${page < pages - 1 ? '' : ' disabled'}>Next ›</button>` : '<span class="small muted">no matches</span>';
  };
  if (pager) pager.addEventListener('click', e => {
    const b = e.target.closest('.pg');
    if (b && !b.disabled) { page += +b.dataset.d; apply(); }
  });
  view.querySelectorAll('.draft-table thead th').forEach(th => th.addEventListener('click', () => { page = 0; apply(); }));
  view.querySelector('#draft-filter').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); page = 0; apply(); });
  apply();
}
const DRAFT_PAGE = 20;
// the live board for the coming draft (gmrank/prospects.py, rebuilt nightly from Barttorvik + the RealGM cron files)
let LIVE_META = null, LIVE_P = null;
function liveDraft() { return LIVE_P || (LIVE_P = getJSON('data/drafts/live.json').then(x => (LIVE_META = x)).catch(() => null)); }
async function renderLiveDraft(view, I, year) {
  const D = await draftYear(year);
  const R = D.rows.map((r, i) => Object.assign(r, { _y: year, _i: i }));
  const skills = I.skills.filter(k => R.some(r => r[k] != null));
  const sc = Object.fromEntries(skills.map(k => [k, colScale(R, k)]));
  const src = D.sources || {};
  const q = r => esc((r.name + ' ' + (r.Info || '') + ' ' + (r.Pos || '')).toLowerCase());
  const id = r => `<td class="num rank" data-v="${r.rank}">${r.rank}</td><td class="name-cell"><a href="#prospect/${year}/${r._i}">${esc(r.name)}</a>${r.intl ? ' <span class="pill OK">INTL</span>' : ''}</td>`;
  const p40 = (r, k, d = 1) => r.per40 && r.per40[k] != null ? dnum(r.per40[k], d) : '–';
  view.innerHTML = `<h2>${year} NBA Draft: live board</h2>
    <p class="lede">The ${year} class as the 2026-27 season unfolds, rebuilt every night. College stats come from Barttorvik (per-game counts and play-by-play shot profile: rim, mid-range, three, dunks and how many were assisted). International prospects come from RealGM, with their pro stats melded across every team this season, minutes-weighted. Skills are the sheet's: the same position rules (Guard, Wing, Big, and the Wing/Big hybrids) and each stat minus that position's fixed average, exactly as on the 2016-2026 boards. Pros and cons come from the sheet's PLAYERCOMPARISON formulas. Score, DraftPos, outcome odds and comps come from the sheet's comparison engine and macro (gmrank/comps.py). <b>Until tonight's model run, the board is ordered by Score</b>; then it switches to the full board with our model's class rank.</p>
    ${draftNav(I, year)}
    <p class="small muted">Updated ${esc(D.updated || '')} · ${R.length} prospects (${src.ncaa || 0} NCAA, ${src.intl || 0} international) · RealGM files: ${src.realgm_files && src.realgm_files.length ? `${src.realgm_files.length} (newest ${esc(src.realgm_updated || '')})` : 'none yet. Until then the pool is Barttorvik only: top recruits, productive young players and last year\'s undrafted board players.'}</p>
    <div class="toolbar"><input class="draft-filter" id="draft-filter" placeholder="Filter by name, school, position…"></div>
    <h3>Board</h3>
    <div class="table-wrap draft-wrap"><table class="draft-table"><thead><tr><th class="num">Rank</th><th>Name</th><th class="num">Age</th><th>Pos</th><th>Info</th><th class="num" title="The sheet's Score (comparison engine + macro)">Score</th><th class="num">DraftPos</th><th class="num">GP</th><th class="num">Min</th><th class="num" title="per 40 minutes">Pts/40</th><th class="num">Reb/40</th><th class="num">Ast/40</th><th class="num">3P%</th><th class="num">FT%</th><th class="num" title="Barttorvik box plus-minus (pro: PER)">BPM</th><th class="num" title="Barttorvik recruit rating">Rec</th><th>Pros</th><th>Cons</th></tr></thead><tbody>
      ${R.map(r => `<tr data-q="${q(r)}">${id(r)}<td class="num">${dnum(r.Age, 1)}</td><td>${esc(r.Pos || '')}</td><td class="nowrap">${esc(r.Info || '')}</td><td class="num">${dnum(r.Score, 2)}</td><td class="num">${dnum(r.DraftPos, 1)}</td><td class="num">${r.per40 ? r.per40.GP ?? '–' : '–'}</td><td class="num">${p40(r, 'MIN')}</td><td class="num">${p40(r, 'PTS')}</td><td class="num">${r.per40 ? dnum((r.per40.ORB || 0) + (r.per40.DRB || 0), 1) : '–'}</td><td class="num">${p40(r, 'AST')}</td><td class="num">${p40(r, '3P%')}</td><td class="num">${p40(r, 'FT%')}</td><td class="num">${r.college ? sgn(r.college.bpm, 1) : r.pro ? dnum(r.pro.PER, 1) : '–'}</td><td class="num">${r.college && r.college.rec_rank ? dnum(r.college.rec_rank, 1) : '–'}</td><td class="small">${tagPills(r.tag_pos, 'good')}</td><td class="small">${tagPills(r.tag_neg, 'bad')}</td></tr>`).join('')}</tbody></table></div>
    <h3>Skills</h3>
    <div class="table-wrap draft-wrap"><table class="draft-table"><thead><tr><th class="num">Rank</th><th>Name</th><th>Pos</th>${skills.map(k => `<th class="num">${esc(k)}</th>`).join('')}</tr></thead><tbody>
      ${R.map(r => `<tr data-q="${q(r)}">${id(r)}<td>${esc(r.Pos || '')}</td>${skills.map(k => `<td class="num" style="${sc[k](r[k])}">${dnum(r[k], 2)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="small muted">Red → white → green within the class. International prospects have no dunk data, so Vert is blank for them. EuroLeague and EuroCup players get PaintUse (rim rate) and Handles (assisted rate) from the league's shot charts; other internationals have those blank, and their Jumper comes from three-point and free-throw percentages.</p>`;
  sortableTables(view, '.draft-table');
  view.querySelector('#draft-filter').addEventListener('input', e => { const v = e.target.value.trim().toLowerCase(); view.querySelectorAll('.draft-table tbody tr').forEach(tr => { tr.hidden = v && !(tr.dataset.q || '').includes(v); }); });
}
function liveNote(D) {
  const src = D.sources || {};
  return `<p class="small"><b>Live board, rebuilt every night</b> (updated ${esc(D.updated || '')}): the 2026-27 season so far. College stats from Barttorvik (per-game counts and the play-by-play shot profile), international lines (${src.intl || 0} so far) from the leagues' own stats feeds (EuroLeague, EuroCup, Australia's NBL, Spain's ACB, Italy's LBA and the ABA League, with birth dates, heights and weights; gmrank/intl_official.py) or RealGM files when present, melded across competitions by minutes (files: ${src.realgm_files && src.realgm_files.length ? `${src.realgm_files.length}, newest ${esc(src.realgm_updated || '')}` : 'none yet'}), France's LNB isn't available. Score, DraftPos, the outcome odds, OffEff/DefEff, HgtC and the ten comps come from the sheet's comparison engine and macro, ported to Python (gmrank/comps.py): each prospect against the 1,971 college players of the xlsm pool, then the PlayerDataT, PostProcessing and AllConditionals rules. It reproduces the 2026 board exactly for 83 of 85 college prospects. Internationals have no shot profile, so they use the no-dunk engine; their SOS is the average of their leagues' strengths from your 2026 international sheet (e.g. Euroleague 1.61, ACB 1.52, Eurocup 0.92, Aus NBL 0.80, BBL 0.65; a League column in the RealGM list overrides the club lookup), or ${src.intl_sos ?? 0.8} when no league is rated. ${src.intl ? (src.intl_no_birth && src.intl_no_birth.length ? `<b>No birth date (age assumed 20.5):</b> ${src.intl_no_birth.map(esc).join(', ')}.` : 'Every international has a birth date.') : '<b>No international prospects yet:</b> none of the names in data/realgm/2027/international_draft_prospects.csv were found in the EuroLeague, EuroCup or NBL feeds (Barttorvik covers NCAA only).'} Older prospects (23+) get at most +0.5 from the rules after the model. Class rank is our model's, as on every board; mid-season samples are small, so expect movement.</p>`;
}
function perFortyBlock(r) {
  const s = r.per40; if (!s) return '';
  const k = [['GP', 0], ['MIN', 1], ['PTS', 1], ['FGA', 1], ['3PM', 1], ['3PA', 1], ['3P%', 1], ['FTA', 1], ['FT%', 1], ['ORB', 1], ['DRB', 1], ['AST', 1], ['STL', 1], ['BLK', 1], ['TOV', 1], ['PF', 1]];
  const sp = [['dunk', 'Dunk%', 2], ['rim', 'AtRimRate', 1], ['astd', 'AstdRate', 1]].filter(([x]) => s[x] != null);
  return `<h3>Stats (per 40 minutes${r.intl ? `, ${s.teams > 1 ? `melded across ${s.teams} teams` : 'all competitions'}, RealGM` : r.realgm ? ', RealGM' : ', Barttorvik'})</h3><div class="table-wrap"><table class="draft-table"><thead><tr>${k.map(([x]) => `<th class="num">${esc(x)}</th>`).join('')}${sp.map(([, l]) => `<th class="num">${l}</th>`).join('')}</tr></thead><tbody><tr>${k.map(([x, d]) => `<td class="num">${dnum(s[x], d)}</td>`).join('')}${sp.map(([x, , d]) => `<td class="num">${dnum(s[x], d)}</td>`).join('')}</tr></tbody></table></div>
    <p class="small muted">GP and Min are games and minutes a game; the rest are per 40. Dunk% = dunks made ÷ rim attempts, AtRimRate = share of shots at the rim, AstdRate = share of made shots assisted: the inputs behind Vert, PaintUse and Handles.</p>`;
}
// the Drafts tab's view switcher: a highlighted bar of every view (boards by year, all drafts, non-college,
// withdrawn, school ratings, reranks), shown at the top of each draft page
const DRAFT_VIEWS = [['all', 'All drafts'], ['noncollege', 'Non-college (international, pro, prep)'], ['other', 'Other (withdrew)'], ['backtoschool', 'Back to school'],
  ['schools', 'School ratings'], ['reranks', 'Draft reranks']];
function draftNav(I, cur) {
  const pill = (v, label) => `<a class="dn-pill${String(cur) === String(v) ? ' active' : ''}" href="#drafts/${v}"${String(cur) === String(v) ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  return `<nav class="draft-nav" aria-label="Draft views">
    <div class="dn-row"><span class="dn-k">View</span>${DRAFT_VIEWS.map(([v, l]) => pill(v, l)).join('')}</div>
    <div class="dn-row"><span class="dn-k">Draft</span>${LIVE_META ? pill(LIVE_META.year, `${LIVE_META.year} (live)`) : ''}${[...I.years].filter(y => !LIVE_META || y !== LIVE_META.year).sort((a, b) => b - a).map(y => pill(y, y)).join('')}</div></nav>`;
}
function draftViewSelect(I, cur) { return draftNav(I, cur); }
function bindDraftView(view) {
  view.querySelector('#draft-year')?.addEventListener('change', e => { location.hash = `#drafts/${e.target.value}`; });
}
async function renderSchools(view, I, sub) {
  if (sub) return renderSchool(view, I, decodeURIComponent(sub));
  const S = await getJSON('data/drafts/schools.json');
  const pl = (p, y) => `${esc(p.name)} <span class="muted">${y} · ${sgn(p.score, 1)}</span>`;
  view.innerHTML = `<h2>NBA Drafts: school ratings</h2>
    <p class="lede">How reliably each school's prospects (${S.classes} classes) beat or missed their draft slot. Every class is re-ranked by NBA value since the draft (minutes, impact and usage; <a href="#drafts/reranks">Draft reranks</a>), and each player scores 10 × (ln pick − ln rerank), as in the GM draft score: positive = he outplayed his slot. Undrafted players count as pick 61, a draftee who never played reranks last, and a lottery pick who became a top-10 player of his class gets a bonus (so a #1 pick who became the best player isn't a zero). The school score is the sum over its players; it moves as careers develop. <b>Hits</b> beat their slot; <b>busts</b> are 1st-round picks who reranked ${-S.bust_score}+ points below it or never played; <b>reliability</b> = hits ÷ (hits + busts). <b>Rating</b>: the score per player, shrunk toward 0 for schools with few players: very good (2+), good (0+), bad (below 0). International and G League / Overtime Elite players are grouped as their own rows.</p>
    <div class="toolbar">${draftViewSelect(I, 'schools')} <input class="draft-filter" id="draft-filter" placeholder="Filter schools…"> <span class="small muted">${S.schools.length} schools · click a header to sort</span></div>
    <div class="table-wrap draft-wrap"><table class="draft-table"><thead><tr><th>#</th><th>School</th><th class="num" title="Prospects on the boards (or drafted)">Prospects</th><th class="num" title="Played in the NBA">Reached NBA</th><th class="num">Drafted</th><th class="num" title="Sum of over/under-achievement vs draft slot">School score</th><th class="num" title="Per prospect">Avg</th><th class="num">Hits</th><th class="num">Busts</th><th class="num">Reliability</th><th class="num" title="Over/under vs draft slot per prospect (shrunk toward 0 for small samples)">Beats slot</th><th class="num" title="VORP per prospect (shrunk toward 0 for small samples)">Value / prospect</th><th title="Half beats-its-draft-slots, half value produced (each standardized over all schools): very good 1+ SD, good 0+, bad below 0">Rating</th><th title="Program size by prospects since 2016: small 3 or fewer, medium 4-9, large 10+">Size</th><th class="num" title="Total VORP since their drafts">VORP</th><th>Best</th><th>Worst</th></tr></thead><tbody>
      ${S.schools.map(x => `<tr data-q="${esc(x.school.toLowerCase())}"><td class="rank">${x.rank}</td><td class="name-cell"><a href="#drafts/schools/${encodeURIComponent(x.school)}">${esc(x.school)}</a></td><td class="num">${x.prospects}</td><td class="num">${x.nba}</td><td class="num">${x.drafted}</td><td class="num ${x.score > 0 ? 'd-col-green' : x.score < 0 ? 'd-col-red' : ''}">${sgn(x.score, 1)}</td><td class="num">${sgn(x.avg, 1)}</td><td class="num">${x.hits}</td><td class="num">${x.busts}</td><td class="num">${x.reliability == null ? '–' : Math.round(x.reliability * 100) + '%'}</td><td class="num">${sgn(x.shrunk, 2)}</td><td class="num">${dnum(x.value_per, 2)}</td><td data-v="${x.rating}">${schoolPill({ ...x, of: S.schools.length, size: null })}</td><td data-v="${x.prospects}">${esc(x.size || '')}</td><td class="num">${dnum(x.vorp, 1)}</td><td class="small nowrap">${pl(x.best, x.best.year)}</td><td class="small nowrap">${pl(x.worst, x.worst.year)}</td></tr>`).join('')}</tbody></table></div>`;
  sortableTables(view, '.draft-table');
  bindDraftView(view);
  view.querySelector('#draft-filter').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    view.querySelectorAll('tr[data-q]').forEach(tr => { tr.hidden = q && !tr.dataset.q.includes(q); });
  });
}
async function renderSchool(view, I, name) {
  const S = await getJSON('data/drafts/schools.json');
  const x = S.schools.find(s => s.school === name);
  if (!x) { view.innerHTML = `<p>No school named ${esc(name)}. <a href="#drafts/schools">All schools</a></p>`; return; }
  const who = p => p.board_i != null ? `<a href="#prospect/${p.year}/${p.board_i}">${esc(p.name)}</a>` : p.pid ? `<a href="#splayer/${esc(p.pid)}">${esc(p.name)}</a>` : esc(p.name);
  // outcome colors: stars by class rerank, risers / underachievers by rerank vs draft slot (10 x (ln pick - ln rerank))
  const outcome = p => !p.games ? (p.pick ? ['bust', 'Never played'] : null)
    : p.rerank <= 2 ? ['super', 'Superstar of the class (rerank 1-2)'] : p.rerank <= 6 ? ['star', 'Star (rerank 3-6)']
    : p.bust ? ['bust', 'Bust'] : p.score >= 8 ? ['riser', 'Rose well above his draft slot'] : p.score <= -8 ? ['under', 'Underachieved his draft slot'] : null;
  view.innerHTML = `<p><a href="#drafts/schools">← School ratings</a></p>
    <h2>${esc(x.school)} ${schoolPill({ ...x, of: S.schools.length })}</h2>
    <p class="small">#${x.rank} of ${S.schools.length} · ${x.prospects} prospects (${esc(x.size)} program), ${x.nba} reached the NBA, ${x.drafted} drafted · school score ${sgn(x.score, 1)} (${sgn(x.avg, 1)} a player) · ${x.hits} hits, ${x.busts} busts · ${dnum(x.vorp, 1)} VORP since their drafts</p>
    <p class="small muted">Each player's class rerank (minutes, BPM and usage since the draft) against his draft slot; over/under = 10 × (ln pick − ln rerank), undrafted = 61.</p>
    <p class="small so-legend"><span class="so-super">Superstar (class rerank 1–2)</span> <span class="so-star">Star (rerank 3–6)</span> <span class="so-riser">Rose well above his slot (over/under +8)</span> <span class="so-under">Underachieved his slot (−8)</span> <span class="so-bust">Bust / drafted, never played</span> · click a name for his prospect page</p>
    <div class="table-wrap draft-wrap"><table class="draft-table"><thead><tr><th class="num">Draft</th><th>Player</th><th class="num">Pick</th><th class="num">Rerank</th><th class="num">Over/under</th><th class="num">Games</th><th class="num">VORP</th></tr></thead><tbody>
      ${x.players.map(p => { const o = outcome(p); return `<tr${o ? ` class="so-${o[0]}" title="${o[1]}"` : ''}><td class="num"><a href="#drafts/reranks/${p.year}">${p.year}</a></td><td class="name-cell">${who(p)}${p.bust ? ' <span class="d-tag bad">bust</span>' : ''}</td><td class="num">${p.pick || 'UD'}</td><td class="num" data-v="${p.rerank}">${p.games ? p.rerank : '–'}<span class="muted small">/${p.of}</span></td><td class="num ${p.score > 0 ? 'd-col-green' : p.score < 0 ? 'd-col-red' : ''}">${sgn(p.score, 1)}</td><td class="num">${p.games || 0}</td><td class="num">${dnum(p.vorp, 1)}</td></tr>`; }).join('')}</tbody></table></div>`;
  sortableTables(view, '.draft-table');
}

async function renderReranks(view, I, sub) {
  const R = await getJSON('data/drafts/reranks.json');
  const y = String(Number(sub) || R.years[0]);
  const P = R.classes[y] || [];
  view.innerHTML = `<h2>NBA Drafts: ${y} rerank</h2>
    <p class="lede">The ${y} class re-ranked by NBA value since the draft: minutes × (his box plus-minus, shrunk toward replacement level when he has few minutes, + 2), plus credit for the minutes themselves and for usage above 18% (the responsibility a team gave him). The weights were fitted to the user's own hand-made reranks (rank correlation 0.92 with them; career VORP alone 0.72), so a good rate in a small role no longer outranks a big role. EPM only exists for recent seasons, so BPM carries it. Over/under = 10 × (ln pick − ln rerank), plus a bonus for lottery picks who became top-10 players of the class; undrafted = pick 61. This feeds the <a href="#drafts/schools">school ratings</a> and updates as careers develop.</p>
    <div class="toolbar">${draftViewSelect(I, 'reranks')} <label class="small">Class <select id="rr-year">${R.years.map(z => `<option${String(z) === y ? ' selected' : ''}>${z}</option>`).join('')}</select></label> <span class="small muted">${P.length} players · click a header to sort</span></div>
    <div class="table-wrap draft-wrap"><table class="draft-table"><thead><tr><th class="num">Rerank</th><th>Player</th><th class="num">Pick</th><th class="num" title="10 x (ln pick - ln rerank)">Over/under</th><th>School</th><th class="num">Seasons</th><th class="num">Games</th><th class="num">Min/g</th><th class="num">BPM</th><th class="num">Usage</th><th class="num">VORP</th><th class="num" title="Minutes x (BPM shrunk toward replacement for small samples + 2), + minutes, + usage above 18%; per 1,000 minutes">Value</th><th class="num" title="Where our board had him">Board #</th></tr></thead><tbody>
      ${P.map(p => `<tr><td class="rank">${p.rerank}</td><td class="name-cell">${p.board_i != null ? `<a href="#prospect/${y}/${p.board_i}">${esc(p.name)}</a>` : esc(p.name)}${p.bust ? ' <span class="d-tag bad">bust</span>' : ''}</td><td class="num">${p.pick ? `${p.pick} <span class="muted small">${p.team}</span>` : '<span class="muted">undrafted</span>'}</td><td class="num ${p.score > 0 ? 'd-col-green' : p.score < 0 ? 'd-col-red' : ''}">${sgn(p.score, 1)}</td><td class="small">${esc(p.school || '')}</td><td class="num">${p.seasons}</td><td class="num">${p.games}</td><td class="num">${p.games ? dnum(p.mp / p.games, 1) : '–'}</td><td class="num">${p.bpm == null ? '–' : sgn(p.bpm, 1)}</td><td class="num">${p.usg == null ? '–' : dnum(p.usg, 1)}</td><td class="num">${dnum(p.vorp, 1)}</td><td class="num">${dnum(p.value, 1)}</td><td class="num">${p.board_rank ?? '–'}</td></tr>`).join('')}</tbody></table></div>`;
  sortableTables(view, '.draft-table');
  bindDraftView(view);
  view.querySelector('#rr-year').addEventListener('change', e => { location.hash = `#drafts/reranks/${e.target.value}`; });
}
function freezeCols(t, n) {   // keep the first n columns (and the header row) in place while the table scrolls
  if (!t) return;
  t.parentElement.classList.add('freeze-wrap');
  const set = () => {
    const head = t.tHead.rows[0];
    for (let c = 0; c < n; c++) t.querySelectorAll(`tr > :nth-child(${c + 1})`).forEach(el => { el.classList.add('frozen'); el.classList.toggle('frozen-last', c === n - 1); });
    let x = 0;
    for (let c = 0; c < n; c++) {   // measure after no-wrap applies, then pin each column after the ones before it
      const w = head.cells[c].getBoundingClientRect().width;
      t.querySelectorAll(`tr > :nth-child(${c + 1})`).forEach(el => { el.style.left = `${x}px`; });
      x += w;
    }
  };
  const fit = () => {   // the scroll box fits below the site's sticky top bar, so the frozen header row stays visible
    const bar = document.querySelector('header.top');
    t.parentElement.style.maxHeight = `${Math.max(300, innerHeight - (bar ? bar.offsetHeight : 0) - 16)}px`;
  };
  set(); fit();
  addEventListener('resize', () => { set(); fit(); }, { passive: true });
}
// floating tooltip for [data-tip] (shows at once, follows the pointer; tap toggles it on touch screens)
let TIP_EL = null;
function dataTips() {
  if (TIP_EL) return;
  TIP_EL = document.createElement('div'); TIP_EL.className = 'float-tip'; document.body.appendChild(TIP_EL);
  const show = (el, x, y) => { const L = el.dataset.tip.split('\n');
    TIP_EL.innerHTML = L.map((l, i) => { const m = l.match(/^(Strong|Weak|Average): (.*)$/);
      return i === 0 ? `<b>${esc(l)}</b>` : m ? `<div class="tip-${m[1].toLowerCase()}"><b>${m[1]}</b><ul>${m[2].split('; ').map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : `<div>${esc(l)}</div>`; }).join('');
    TIP_EL.style.display = 'block'; place(x, y); };
  const place = (x, y) => { const w = TIP_EL.offsetWidth, h = TIP_EL.offsetHeight;
    TIP_EL.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - w - 8))}px`; TIP_EL.style.top = `${y + 16 + h > innerHeight ? Math.max(8, y - h - 12) : y + 16}px`; };
  const hide = () => { TIP_EL.style.display = 'none'; };
  document.addEventListener('mouseover', e => { const el = e.target.closest && e.target.closest('[data-tip]'); el ? show(el, e.clientX, e.clientY) : hide(); });
  document.addEventListener('mousemove', e => { if (TIP_EL.style.display === 'block') place(e.clientX, e.clientY); });
  document.addEventListener('scroll', hide, true);
  window.addEventListener('hashchange', hide);
}
function sortableTables(root, sel) {
  const key = td => {
    if (!td) return null;
    const v = td.dataset.v ?? td.textContent.trim();
    if (v === '' || v === '–') return null;
    const n = parseFloat(String(v).replace(/^[#+]/, '').replace('%', ''));
    return isNaN(n) || !/^[#+\-−]?\d/.test(String(v)) ? String(v).toLowerCase() : n;
  };
  root.querySelectorAll(sel).forEach(t => t.querySelectorAll('thead th').forEach((th, c) => {
    th.classList.add('sortable');
    th.addEventListener('click', () => {
      const dir = th.dataset.dir === 'desc' ? 'asc' : 'desc';
      t.querySelectorAll('thead th').forEach(h => { delete h.dataset.dir; h.classList.remove('sorted'); });
      th.dataset.dir = dir; th.classList.add('sorted');
      const body = t.tBodies[0];
      const rows = [...body.rows].map(r => [key(r.cells[c]), r]);
      rows.sort(([a], [b]) => a == null ? 1 : b == null ? -1 :
        (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === 'number' ? -1 : 1) * (dir === 'desc' ? -1 : 1));
      rows.forEach(([, r]) => body.appendChild(r));
    });
  }));
}
// class rank cell tinted by the model's pre-draft tier: greens for starters and up, amber for role players, reds below
const RANK_TIER = { 'Superstar': 'rt-ss', 'Star': 'rt-star', 'Starter': 'rt-start', 'Super role player': 'rt-srp', 'Role player': 'rt-rp', 'Benchwarmer': 'rt-bench', "Won't get the chance": 'rt-none' };
const TIER_CLS = { 'Superstar': 'good', 'Star': 'good', 'Starter': 'good', 'Super role player': '', 'Role player': '', 'Benchwarmer': 'bad', "Won't get the chance": 'bad' };
function collegeBlock(c) {
  const pct = v => v == null ? '–' : Math.round(v * 100) + '%';
  return `<p class="small"><b>College (${esc(c.team)}, ${c.season - 1}-${String(c.season).slice(2)}, Barttorvik):</b> ${c.gp_now != null ? `${c.gp_now} of ${c.games_now} games so far (${c.gp} of ${c.team_games} projected over a full season, as the model sees it)` : `${c.gp ?? '–'} of ${c.team_games ?? '–'} games`}${c.games_missed ? ` · <span class="${c.games_missed >= 15 ? 'd-col-red' : ''}">${c.games_missed} games missed over ${c.seasons} college season${c.seasons > 1 ? 's' : ''}</span>` : ''} · ${dnum(c.mpg, 1)} min · ${dnum(c.pts, 1)} pts · BPM ${sgn(c.bpm, 1)} (O ${sgn(c.obpm, 1)} / D ${sgn(c.dbpm, 1)}) · ${dnum(c.dunks_pg, 1)} dunks a game (${pct(c.dunk_rate)} of shots) · ${pct(c.rim_rate)} of shots at the rim · ${pct(c.astd_rate)} of makes assisted · steal ${dnum(c.stl, 1)}% · block ${dnum(c.blk, 1)}%${c.rec_rank ? ` · recruit rating ${dnum(c.rec_rank, 1)}` : ''}${c.sos != null ? ` · SOS ${dnum(c.sos, 3)}` : ''}</p>`;
}
function compTitle(c) { return /^\{\[.*\]\}$/.test((c.name || '').trim()) ? ' title="Height and weight match"' : ''; }
// where a non-college prospect played before the draft
function background(r) {
  const info = r.Info || '';
  if (/ignite|g-league/i.test(info)) return 'G League Ignite';
  if (/overtime|\bote\b/i.test(info)) return 'Overtime Elite';
  if (r.intl || r.pro) return r.pro && r.pro.team && r.pro.team !== 'All' ? `International (${r.pro.team})` : 'International';
  if (/prep|academy|high school|nike|eybl/i.test(info + ' ' + r.name)) return 'Prep';
  return r.school ? `${r.school} (no college stats matched)` : 'Prep / other';
}

function valueCell(r) {
  const v = r.value_set;
  if (!v || !v.class_rank) return '<td></td>';
  const why = v.rules.map(([l, p]) => `${p > 0 ? '+' : ''}${p} ${l}`).join('\n');
  return `<td class="num" data-v="${v.class_rank}" title="${esc(`${sgn(v.vorp, 2)} VORP/yr${why ? '\n' + why : ''}`)}">${v.class_rank}<span class="muted small">/${v.class_of}</span></td>`;
}

function actualCell(r) {
  const a = r.actual;
  if (!a) return '<td class="small muted">–</td>';
  return `<td class="nowrap small" title="First ${a.seasons} season${a.seasons > 1 ? 's' : ''}${a.complete ? '' : ' (so far)'}; career since the draft (${a.career_seasons} seasons): ${a.career_tier}, ${sgn(a.career_vorp_per, 2)} VORP a season">${tierPill(a.tier)}${a.complete ? '' : ' <span class="muted">so far</span>'}${a.career_tier !== a.tier && a.complete ? ` <span class="muted">→ ${esc(a.career_tier)}</span>` : ''}</td>`;
}
function schoolPill(t) {
  const cls = t.tier === 'very good' ? 'good' : t.tier === 'bad' ? 'bad' : '';
  return `<a href="#drafts/schools/${encodeURIComponent(t.school)}" class="d-tag ${cls}" title="School rating: #${t.rank} of ${t.of} by how its players beat their draft slots and the value (VORP) they produced${t.size ? `; ${t.size} program (${t.prospects} prospects since 2016)` : ''}">${esc(t.tier)}${t.size ? ` · ${esc(t.size)}` : ''} school</a>`;
}
function tierPill(t) { return `<span class="d-tag ${TIER_CLS[t] || ''}">${esc(t)}</span>`; }
function modelExplainer(M) {
  if (!M) return '';
  const tiers = (M.tiers || []).map(t => `<li><b>${esc(t.tier)}</b> · ${(t.share * 100).toFixed(1)}% of past prospects</li>`).join('');
  return `<details class="card d-legend" style="padding:10px 14px;margin-bottom:14px"><summary class="strong">How our model works (training, inputs, VORP, tiers)</summary>
    <p><b>What it predicts.</b> For each prospect, his NBA minutes per game and VORP per season over his first ${M.years_out} seasons after the draft (0 minutes if he never played), plus his OBPM and DBPM (the offense / defense lean). VORP is Basketball-Reference's value over a replacement-level player, built from box plus-minus and minutes, so a player has to both play and produce to score well.</p>
    <p><b>How it was trained.</b> ExtraTrees (an ensemble of randomized decision trees, as in the realgm/barttorvik scripts) fit on the ${M.trained_on} drafts (${M.samples} prospects; withdrawn early entrants are left out so nobody counts twice). ${M.history_samples ? `${M.history_samples} of them are the 2008-2015 classes from the user's rerank tab (skill grades and Barttorvik stats, no board score), at half weight and never held out or scored; they lifted the top-15 picks' VORP r from 0.43 to 0.45. ` : ''}A prospect's college BPM is also compared with earlier prospects from the same school, so a standout on a roster that holds everyone's numbers down (Kentucky) gets credit. It also weighs shot profile (mid-range-heavy scorers, foul drawing, FT% with three-point volume) and, for bigs, range, vertical pop, handles and passing: among top-15 picks, bigs with none of range, pop or handles fell short of their predictions. The board's Bust probability is left out (accuracy rose without it).${M.tall_playmaker ? `<b>Tall playmakers</b> (guard-or-bigger height with top-quarter handles and vision, range and some steals) get a calibration bonus of ${sgn(M.tall_playmaker.bonus, 2)} VORP a season, learned from how far the model under-predicted the ${M.tall_playmaker.n} earlier ones. ` : ''}${M.low_volume ? `Highly rated prospects (board score 1+) who scored under 10 points a game in college get ${sgn(M.low_volume.bonus, 2)}, learned the same way from ${M.low_volume.n} earlier ones (the model over-predicted all of them). These calibrations came from mining the user's archetype conditions in predictDomWModel / predictIntWModel / FinalConditioning for consistent model misses; applying every consistent one lowered accuracy, these two raise it. ` : ''}<b>Value set</b> (last board column) is a separate scouting view: the user's principles from their predict scripts and macros (shooting touch, self-creation: unassisted makes + foul drawing + handles, productive freshmen, volume shooters who draw fouls, point forwards, big scoring wings, handles + vision + jumper, vision + steals, blocks + steals, two-way efficiency, wings who can't shoot, highly rated prospects with negative offensive efficiency, high usage on a weak college team, bigs without range / pop / handles or rim protection, paint-bound bigs without hops, blocks or passing, youth, school rating) added as points to the model's VORP per season. Fitted to the user's own reranks these rules agreed with them less than the model alone (0.32 vs 0.34), so they are shown beside the model, not mixed into it. <b>Rerank model</b> is a second model trained on where prospects actually rerank in their class (minutes, BPM and usage since the draft), retrained every build as careers develop; held out by draft it matches the real class reranks better than the VORP model (rank correlation 0.54 vs 0.46 among NBA players, 0.58 vs 0.46 over the whole board). <b>Hybrid</b> averages the VORP model's, the rerank model's and the Value set's class ranks and re-ranks the class (held out 0.51 vs the real reranks); <b>Rerank</b> beside it is where he actually reranks so far. ${M.scout ? ` <b>Scout adjustments</b> (rules, not learned) then multiply predicted VORP: ×${M.scout.no_stats} for prospects with no college or pro stats (Overtime Elite, G League Ignite, prep) and ×${M.scout.unicorn} for unicorn bigs (6-11+, shot-blocking with range, a top board score), plus point docks and bonuses from your conditions (athletic wing creators like Edwards +0.4; paint-bound bigs like Carey, undersized bigs with no three like Okongwu, unathletic soft perimeter players like Ayayi −0.1; high-usage foul-prone scorers without hops or vision like Mason Jones and Elleby −0.15; small light guards 6'4" and 180 lb or under without top vertical, steals or downhill burst like Philon, Christian Anderson, Kira Lewis Jr. and Hands −0.2, very light guards −0.1; bigs who barely played in college like Wiseman −0.25; perimeter players with poor free-throw touch like Fultz and Lonzo −0.2; mid-range-heavy perimeter players −0.15; high-usage guards on weak teams at bad schools like Dennis Smith Jr. −0.25; big scoring wings like Tatum +0.2; self-creators with touch +0.1), ${M.scout.n} prospects in all. They are judgment calls, not learned: VORP r on the complete drafts is ${M.scout.corr_with} with them, ${M.scout.corr_without ?? M.scout.corr_with} without (the productive-shooter bonus for college BPM 7.5+ with FT 78%+ and three-point volume (Mitchell, Markkanen) is the big gain; elite-vertical rim protectors, elite-gravity wings, Overtime Elite and injury-shortened seasons are smaller rules). On top of those, ${M.scout.user_rules || 0} of your conditionals (stat and body combinations in the style of predictDomWModel.py, applied to every prospect who fits, past and future: small guards without hops, older one-dimensional shooters, unathletic bigs, weak programs, young international size, tall skilled wings, productive athletic bigs, …) are applied as judgment calls; with them VORP r is ${M.scout.corr_all ?? '–'}. Each prospect's page lists every rule and conditional that fired.` : ''} Classes that have played fewer than ${M.years_out} NBA seasons (2023-2025) are included with what they have so far: they count less (1-3 seasons of ${M.years_out}), and how many seasons were seen is an input that is set to ${M.years_out} when predicting. Accuracy below is measured only on the complete ${M.complete_on || M.trained_on} drafts (${M.complete_samples || M.samples} prospects). Every class through ${(M.trained_on || '').slice(-4)} shows out-of-fold predictions; the newest class has no NBA seasons yet and is predicted by the model fit on all of them. It retrains on every build, so as careers develop it learns from them.</p>
    <p><b>Inputs (value set).</b> The board's own numbers (score, age, projected pick, the seven outcome probabilities, offensive / defensive efficiency, the twelve skill grades), position, height, weight, international, build relative to position (pounds per inch and height vs other guards / wings / bigs, so a skinny big reads as one), raw college stats where the training workbook has them (strength of schedule, dunk %, at-rim rate, assisted rate, jumper volume, 3-point tendency and the per-game lines), <b>Barttorvik's season stats for every college prospect</b> (games played and games missed over his college career as an injury / availability signal, minutes, offensive and defensive ratings, BPM split, dunks and dunk rate, at-rim and mid-range rates, share of makes assisted, recruiting rating, class, strength of schedule, team strength, change from last season), his <b>school's track record</b> from earlier classes (how many prospects it produced, how many reached the NBA or the lottery, their VORP) and coach-era / conference flags (Calipari at Kentucky through 2024 and Arkansas from 2025, power conference). Most important: ${(M.top_features || []).map(([k, v]) => `${esc(k)} ${(v * 100).toFixed(0)}%`).join(', ')}.</p>
    <p><b>How well it does.</b> Tested leave-one-draft-out (each draft predicted by a model that never saw it): correlation with real minutes ${M.mpg.corr_model} (the board's score alone ${M.mpg.corr_score_only}), with real VORP ${M.vorp_per.corr_model} (score alone ${M.vorp_per.corr_score_only}); typical miss ${M.mpg.mae_model} min/g. The Barttorvik stats lifted it the most; school track record and coach flags are about neutral, since the board score, projected pick and recruiting rating already carry most of a school's pedigree. For highly rated prospects it also weighs the board score against the school's track record, free-throw %, rim rate and college defensive BPM (what separated the top-15 picks who beat their slot, like SGA and Tatum, from busts like Ayton and Ball). The classes with partial careers (2023-25) are included, weighted by seasons seen. Tested and left out because they did not help: a target over the whole career (no better on careers), the user's hand-made rerank strata as a target (no better), separate international and college models (worse on minutes), the prediction script's fudge-factor rules, position-normalized skills, athleticism interactions, and a neural network (which did much worse with this little data).</p>
    <p><b>Predicted vs actual.</b> Model tiers are pre-draft projections (past classes: made without that class). Next to them, <b>Actual tier</b> applies the same tiers to his real first four seasons (→ his whole career since), and prospect pages add his rerank vs his draft slot (bust flag), his latest season, and an <b>availability risk</b>: the games his closest past prospects (by the model) missed in their rotation seasons, next to his own college games missed. <b>Closest past prospects</b> are the model's own comparisons: the share of its trees that put two prospects in the same leaf.</p><p><b>Tiers.</b> Real outcomes over the first ${M.years_out} seasons define the tiers (Superstar VORP 2.0+ a season, Star 1.2+, Starter 0.6+, Super role player 0.25+, Role player 12+ min/g, Benchwarmer played, Won't get the chance never played). Predictions are shrunk toward the middle, so a prospect's tier comes from his predicted-VORP rank: the top ${(((M.tiers || [])[0] || {share: 0}).share * 100).toFixed(1)}% of all classes are Superstars, and so on down with the same shares as real careers. The class tier does the same within his own draft class.</p><ul>${tiers}</ul></details>`;
}
function tagPills(tags, cls) { return (tags || []).map(t => `<span class="d-tag ${cls}">${esc(t)}</span>`).join(', '); }
function skillRow(r, D, I) {
  const keys = ['OffEff', 'DefEff', ...I.skills, 'HgtC', 'Uniq'].filter(k => D.rows.some(q => q[k] != null));
  const prior = (r.prior || []).filter(q => q.skills), lab = !!prior.length;
  const pLab = q => `${esc(q.league)}, ${esc(q.team || '')} ${q.season - 1}-${String(q.season).slice(2)}`;
  const pctRow = (pc, l) => pc ? `<tr class="small muted">${l}${keys.map(k => `<td class="num">${pc[k] != null ? ordinal(Math.round(pc[k] * 100)) : ''}</td>`).join('')}</tr>` : '';
  return `<h3>Skills</h3><div class="table-wrap"><table class="draft-table"><thead><tr>${lab ? '<th>Line</th>' : ''}${keys.map(k => `<th class="num">${esc(k)}</th>`).join('')}</tr></thead><tbody>
    <tr>${lab ? '<td>This season</td>' : ''}${keys.map(k => `<td class="num" style="${colScale(D.rows, k)(r[k])}">${dnum(r[k], 2)}</td>`).join('')}</tr>
    ${pctRow(r.pct, lab ? '<td></td>' : '')}
    ${prior.map(q => `<tr>${`<td>Last season<br><span class="small muted">${pLab(q)}</span></td>`}${keys.map(k => `<td class="num" style="${q.skills[k] != null ? colScale(D.rows, k)(q.skills[k]) : ''}">${q.skills[k] != null ? dnum(q.skills[k], 2) : ''}</td>`).join('')}</tr>${pctRow(q.pct, '<td></td>')}`).join('')}</tbody></table></div>
    <p class="small muted">Colored red → white → green within his ${D.year} class, as on the board; the row under each line = its percentile in the class.${lab ? ` Last season's line is graded by the same engine and placed on this class's scale, for comparison only (the board uses this season's).` : ''}</p>
    ${prior.map(q => `<p class="small"><b>Last season (${pLab(q)}):</b> strengths: ${q.strengths.length ? q.strengths.map(esc).join(', ') : '<span class="muted">none in the class\'s top quarter</span>'} · weaknesses: ${q.weaknesses.length ? q.weaknesses.map(esc).join(', ') : '<span class="muted">none in the class\'s bottom quarter</span>'}${q.Pos ? ` · graded as ${esc(q.Pos)}` : ''}</p>
      <p class="small"><b>Pros (last season):</b> ${q.tag_pos.length ? tagPills(q.tag_pos, 'good') : '<span class="muted">none</span>'} · <b>Cons:</b> ${q.tag_neg.length ? tagPills(q.tag_neg, 'bad') : '<span class="muted">none</span>'}</p>`).join('')}`;
}
function draftProfileBlock(r, year, I, D) {
  if (!r) return '';
  const st = r.style || {};
  return `<h3>Draft profile (<a href="#drafts/${year}">${year} board</a>)</h3>
    ${r.other ? `<p class="small"><b>Declared for the ${year} draft and withdrew</b>${r.next_board ? ` · on the <a href="#drafts/${r.next_board}">${r.next_board} board</a>` : ''}. <a href="#drafts/other">Other section →</a></p>` : ''}
    <div class="stat-tiles" style="margin-bottom:12px">
      <div class="tile"><div class="k">Class rank</div><div class="v ${dCls(st.rank)}">${r.pred && r.pred.class_rank ? `#${r.pred.class_rank}<span class="muted small"> of ${r.pred.class_of}</span>` : '–'}</div><div class="small muted">${r.pred && r.pred.provisional ? `rank by the sheet's Score (${dnum(r.Score, 2)}) in the live ${year} class until the model runs tonight` : `our model's rank in the ${year} class · sheet board #${r.rank ?? '–'}, score ${dnum(r.Score, 2)}`}${r.pick ? `<br>drafted #${r.pick} by ${r.drafted_by}` : year < new Date().getFullYear() || (year == new Date().getFullYear() && new Date().getMonth() > 5) ? '<br>undrafted' : ''}</div></div>
      ${r.rerank ? `<div class="tile"><div class="k">Rerank</div><div class="v">#${r.rerank.rerank}<span class="muted small"> of ${r.rerank.of}</span></div><div class="small muted">where he ranks in the ${year} class so far (<a href="#drafts/reranks/${year}">rerank</a>)${r.rerank.bust ? ' <span class="d-tag bad">bust</span>' : ''}${r.pred && r.pred.class_rank ? `<br>${r.rerank.rerank < r.pred.class_rank ? `${r.pred.class_rank - r.rerank.rerank} spot${r.pred.class_rank - r.rerank.rerank === 1 ? '' : 's'} better than our class rank` : r.rerank.rerank > r.pred.class_rank ? `${r.rerank.rerank - r.pred.class_rank} spot${r.rerank.rerank - r.pred.class_rank === 1 ? '' : 's'} worse than our class rank` : 'same as our class rank'}` : ''}</div></div>` : ''}
      <div class="tile"><div class="k">Background</div><div class="small"><span class="${dCls(st.info)}">${esc(r.school || '–')}</span>${r.school_tier ? ` ${schoolPill(r.school_tier)}` : ''}${r.intl ? ' <span class="pill OK">INTERNATIONAL</span>' : ''}<br>${htFmt(r.height_in)}, ${r.weight ?? '–'} lb${r.weight_est ? ' (est. from height)' : ''} · ${esc(r.Pos || '')} · ${r.age_est ? 'age unknown (20.5 assumed for the grades)' : `age ${dnum(r.Age, 1)} at the draft`}${r['Birth City'] ? `<br>${r.from_nationality ? 'nationality' : 'born'} ${esc(r['Birth City'])}` : ''}${(r.nations || []).length ? `<br>nationality: ${esc(r.nations.join(', '))} <span class="muted">(${r.wiki ? `<a href="https://en.wikipedia.org/wiki/${encodeURIComponent(r.wiki.replace(/ /g, '_'))}" target="_blank" rel="noopener">Wikipedia</a>` : 'Wikipedia'})</span>` : ''}</div></div>
      <div class="tile"><div class="k">Prospect strengths</div><div class="small">${(r.strengths || []).length ? r.strengths.map(esc).join(', ') : '<span class="muted">none in his class\'s top quarter</span>'}</div></div>
      <div class="tile"><div class="k">Prospect weaknesses</div><div class="small">${(r.weaknesses || []).length ? r.weaknesses.map(esc).join(', ') : '<span class="muted">none in his class\'s bottom quarter</span>'}</div></div>
      ${r.pred && !r.pred.provisional ? `<div class="tile"><div class="k">Our model</div><div class="v">${r.pred.mpg} min/g</div><div class="small muted">VORP ${sgn(r.pred.vorp_per, 2)} per season, first ${I && I.model ? I.model.years_out : 4} seasons${r.pred.oof ? ' (out-of-fold)' : ''}${r.pred.rr_rank ? `<br>rerank model: #${r.pred.rr_rank} of ${r.pred.rr_of} in his class` : ''}${r.pred.tall_playmaker ? `<br>includes ${sgn(r.pred.tall_playmaker, 2)} tall-playmaker calibration` : ''}${r.pred.low_volume ? `<br>includes ${sgn(r.pred.low_volume, 2)} low-volume-scorer calibration (under 10 pts in college)` : ''}${r.pred.scout ? `<br>scout-adjusted from ${sgn(r.pred.model_vorp_per, 2)}: ${esc(r.pred.scout.join(', '))}` : ''}</div></div>` : ''}
      ${r.pred && r.pred.tier ? `<div class="tile"><div class="k">Model tier (pre-draft)</div><div class="v">${tierPill(r.pred.tier)}</div><div class="small muted">VORP rank #${r.pred.class_rank} of ${r.pred.class_of} in the ${year} class (${esc(r.pred.class_tier)} by class rank) · #${r.pred.all_rank} of ${r.pred.all_of} over all classes (${r.pred.all_pct} percentile)</div></div>
      ${r.actual ? `<div class="tile"><div class="k">How it went</div><div class="v">${tierPill(r.actual.tier)}</div><div class="small muted">first ${r.actual.seasons} NBA season${r.actual.seasons > 1 ? 's' : ''}${r.actual.complete ? '' : ' (so far)'} · career (${r.actual.career_seasons} seasons): ${esc(r.actual.career_tier)}, ${sgn(r.actual.career_vorp_per, 2)} VORP a season${r.rerank ? `<br>vs his draft slot: reranked #${r.rerank.rerank} of ${r.rerank.of} in his class, ${sgn(r.rerank.score, 1)}${r.rerank.bust ? ' <span class="d-tag bad">bust</span>' : ''} (<a href="#drafts/reranks/${year}">rerank</a>)` : ''}${r.latest ? `<br>latest (${r.latest.season - 1}-${String(r.latest.season).slice(2)}): ${r.latest.g ? `${r.latest.g} games, ${r.latest.mpg} min, BPM ${sgn(r.latest.bpm, 1)}, VORP ${dnum(r.latest.vorp, 1)}` : 'did not play'}` : ''}${r.nba_missed != null ? `<br>missed ${Math.round(r.nba_missed * 100)}% of games in his rotation seasons (15+ min)` : ''}</div></div>` : ''}
      ${r.injury_risk ? `<div class="tile"><div class="k">Availability risk</div><div class="v ${r.injury_risk.comp_missed > r.injury_risk.league * 1.25 ? 'd-col-red' : r.injury_risk.comp_missed < r.injury_risk.league * 0.8 ? 'd-col-green' : ''}">${Math.round(r.injury_risk.comp_missed * 100)}% games missed</div><div class="small muted">in rotation seasons by his ${r.injury_risk.n} closest past prospects who became rotation players (all drafted rotation players: ${Math.round(r.injury_risk.league * 100)}%); most: ${r.injury_risk.most.map(m => `${esc(m.name)} ${Math.round(m.missed * 100)}%`).join(', ')}${r.injury_risk.college_missed != null ? ` · he missed ${r.injury_risk.college_missed} college games over ${r.injury_risk.college_seasons} season${r.injury_risk.college_seasons > 1 ? 's' : ''}` : ''}</div></div>` : ''}
      ${r.value_set && r.value_set.class_rank ? `<div class="tile"><div class="k">Value set (scouting view)</div><div class="v">#${r.value_set.class_rank} of ${r.value_set.class_of}${r.hybrid ? ` <span class="small muted">· hybrid #${r.hybrid.class_rank}</span>` : ''}</div><div class="small muted">VORP ${sgn(r.value_set.vorp, 2)} per season after your rules${r.value_set.rules.length ? ': ' + r.value_set.rules.map(([l, p]) => `${esc(l)} (${p > 0 ? '+' : ''}${p})`).join(', ') : ' (none fired)'}</div></div>` : ''}
      <div class="tile"><div class="k">Impact lean</div><div class="v">${esc(r.pred.lean)}</div><div class="small muted">predicted OBPM ${sgn(r.pred.obpm, 1)} · DBPM ${sgn(r.pred.dbpm, 1)} (first ${I && I.model ? I.model.years_out : 4} seasons)</div></div>` : ''}
    </div>
    ${(r.tag_pos || []).length || (r.tag_neg || []).length ? `<p><b>Pros (at the draft):</b> ${(r.tag_pos || []).length ? tagPills(r.tag_pos, 'good') : '<span class="muted">none</span>'}</p>
    <p><b>Cons (at the draft):</b> ${(r.tag_neg || []).length ? tagPills(r.tag_neg, 'bad') : '<span class="muted">none</span>'}</p>` : ''}
    ${r.tags_formula ? '<p class="small muted">Pros and cons from the sheet&#39;s PLAYERCOMPARISON formulas applied to his skill grades, position, height and BMI at the draft (the sheet lists them only for the newest boards).</p>' : ''}
    ${D ? skillRow(r, D, I) : ''}
    ${(r.model_comps || []).length ? `<p class="small"><b>Closest past prospects (our model):</b> ${r.model_comps.map(c => `${c.i != null ? `<a href="#prospect/${c.year}/${c.i}">${esc(c.name)}</a>` : esc(c.name)} <span class="muted">(${c.year}${c.pick ? ` #${c.pick}` : ', undrafted'}, ${Math.round(c.sim * 100)}% similar)</span> ${tierPill(c.tier)}${c.career_tier !== c.tier ? ` <span class="muted">→ ${esc(c.career_tier)}</span>` : ''}`).join(', ')}</p>
    <p class="small muted">The past prospects our model treats as most alike: the share of its decision trees that put the two in the same leaf, i.e. alike on the inputs that matter for NBA value (board grades, size, college stats, school). Earlier drafts only, with how they actually turned out (first four seasons → career).</p>` : ''}
    ${r.college ? collegeBlock(r.college) : ''}
    ${r.pro ? `<p class="small"><b>Pro / international (${r.pro.team === 'All' ? 'all competitions' : esc(r.pro.team || '')}, ${r.pro.season - 1}-${String(r.pro.season).slice(2)}, RealGM):</b> ${r.pro.GP ?? '–'} games · ${dnum(r.pro.MIN, 1)} min a game · per 40: ${dnum(r.pro.PTS, 1)} pts, ${dnum(r.pro.AST, 1)} ast, ${dnum(r.pro.STL, 1)} stl, ${dnum(r.pro.BLK, 1)} blk · TS ${r.pro['TS%'] != null ? Math.round(r.pro['TS%'] * 100) + '%' : '–'} · usage ${dnum(r.pro['USG%'], 1)}% · PER ${dnum(r.pro.PER, 1)} · ORtg ${dnum(r.pro.ORtg, 0)} / DRtg ${dnum(r.pro.DRtg, 0)}${r.pro.seasons > 1 ? ` · ${r.pro.seasons} pro seasons in the data` : ''}</p>` : ''}
    ${(r.prior || []).map(q => `<p class="small"><b>Last season, for comparison (${esc(q.league)}, ${esc(q.team || '')}, ${q.season - 1}-${String(q.season).slice(2)}; not graded):</b> ${q.GP ?? '–'} games · ${dnum(q.MIN, 1)} min a game${q.bpm != null ? ` · BPM ${sgn(q.bpm, 1)}` : ''} · per 40: ${dnum(q.PTS, 1)} pts, ${dnum((q.ORB || 0) + (q.DRB || 0), 1)} reb, ${dnum(q.AST, 1)} ast, ${dnum(q.STL, 1)} stl, ${dnum(q.BLK, 1)} blk, ${dnum(q.TOV, 1)} tov · 3P ${dnum(q['3P%'], 1)}% on ${dnum(q['3PA'], 1)} att · FT ${q['FT%'] != null ? dnum(q['FT%'], 1) + '%' : '–'}${q.fga_charted ? ` · rim ${dnum(q.rim, 0)}% of shots, dunks ${q.dunk != null ? Math.round(q.dunk * 100) + '%' : '–'} of rim shots, ${dnum(q.astd, 0)}% of makes assisted (${q.fga_charted} charted shots)` : ''}</p>`).join('')}
    ${r.school_rep ? `<p class="small"><b>${esc(r.school_rep.school)} track record</b>${r.school_tier ? ` ${schoolPill(r.school_tier)}` : ''} (classes before ${year}): ${r.school_rep.n} prospects, ${Math.round(r.school_rep.played * 100)}% reached the NBA, ${Math.round(r.school_rep.lottery * 100)}% lottery picks, ${sgn(r.school_rep.vorp, 2)} VORP per season over their first four seasons.</p>` : ''}
    ${(r.comps || []).length ? `<p class="small"><b>Closest comparisons:</b> ${r.comps.map(c => `<span${compTitle(c)}>${esc(c.name)}</span> <span class="muted">(${dnum(c.sim, 2)})</span>`).join(', ')}</p>
    ${r.comps.some(c => /^\{\[.*\]\}$/.test(c.name.trim())) ? '<p class="small muted"><b>{[Name]}</b> = a height and weight match: the comparison was also about his size coming out.</p>' : ''}` : ''}
    <p class="small muted">Strengths and weaknesses are his best and worst skill grades relative to his draft class (top / bottom quarter). <a href="#drafts/${year}">${year} board →</a></p>`;
}
async function renderProspect(year, i) {
  const view = $('#view');
  const I = await getJSON('data/drafts/index.json');
  await liveDraft();
  const D = await draftYear(year);
  const r = D.rows[Number(i)];
  if (!r) { view.innerHTML = '<p class="empty">Prospect not found.</p>'; return; }
  let season = null;
  if (r.pid) { try { season = await getJSON(`data/season/players/${r.pid}.json`); } catch (e) { season = null; } }
  view.innerHTML = `<a class="back" href="#drafts/${year}">← ${year} draft</a>
    <div class="hero">${r.photo ? `<img class="pros-photo" src="${esc(r.photo)}" alt="${esc(r.name)}" loading="lazy" referrerpolicy="no-referrer" title="Photo: ${r.intl ? 'league' : 'ESPN'} (linked from their site)" onerror="this.remove()">` : ''}${flagsHtml(r) ? `<div class="pros-flags">${flagsHtml(r)}</div>` : ''}<div class="who"><h2 class="${dCls(r.style.name)}">${esc(r.name)}</h2>${year < new Date().getFullYear() || (year == new Date().getFullYear() && new Date().getMonth() > 5) ? ageLine(r.Age, year, null, r.pid) : ''}<p>${year} draft · ${esc(r.Info || '')}${r.pid ? ` · <a href="https://www.basketball-reference.com/players/${r.pid[0]}/${r.pid}.html">Basketball-Reference</a>` : ''}${season ? ` · <a href="#splayer/${r.pid}">${seasonLabel(S._season ? S._season.season : 2027)} games</a>` : ''}</p></div>
      ${r.nba ? `<div class="stat-tiles"><div class="tile"><div class="k">NBA so far</div><div class="v">${r.nba.mpg} min/g</div><div class="small muted">${r.nba.seasons} seasons, ${r.nba.games} games · BPM ${sgn(r.nba.bpm, 1)} · VORP ${r.nba.vorp}</div></div></div>` : ''}</div>
    <div id="sty-slot"></div>
    ${roleBlock(r)}${draftProfileBlock(r, year, I, D)}${D.live || r.added ? perFortyBlock(r) : ''}`;
  if (r.pid) hasPlayerPage(r.pid).then(ok => { if (ok) { const h = view.querySelector('.hero .who h2'); if (h) h.insertAdjacentHTML('afterend', `<p class="small"><a href="#splayer/${r.pid}">Player page: NBA style, salary and more →</a></p>`); } });
  styleSlot(view, r.pid, { ...r, year });
}

function renderMethod() {
  const view = $('#view');
  view.innerHTML = '';
  view.appendChild($('#method-tpl').content.cloneNode(true));
  $('#epm-seasons').textContent = S.epm_seasons.length ? S.epm_seasons.map(seasonLabel).join(', ') : 'no seasons yet';
  $('#first-season').textContent = seasonLabel(S.first_season);
  $('#team-start').textContent = S.team_horizon_start;
}

/* ---------- Player styles (gmrank/styles.py: the nba_api ratings tabs / PLAYERDEFENSEDROPDOWN) ---------- */
const STY_TYPES = { poa: 'Point-of-attack', aptitude: 'Underrated guard D', drop: 'Drop defender', nostocks: 'No stocks', uninvolved: 'Uninvolved', badc: 'Poor defensive C' };
const styBand = v => v == null ? '' : v === 0 ? 'sv-zero' : v >= 75 ? 'sv-elite' : v >= 60 ? 'sv-good' : v <= 25 ? 'sv-poor' : v >= 40 ? 'sv-mid' : '';
const styTone = l => /but good/.test(l) ? 'mid' : /\b(in|non|no|minimal|slow|poor|bad|below|prone|brickster|stopper|doesn't move|little|undisciplined|invisible|drop|non-threat)\b|inefficient|turnover/.test(l) ? 'bad'
  : /elite|excellent|efficient|very good|good|fast|mistake free|responsible|self-creator|sharpshooter|shot-blocker|clears|doesn't foul|feisty|underrated|versatile|defender$|disciplined|charge|body on|foul drawer|foul-drawing|second-chancer|alpha|star|threat|shooter|passer|ball mover|pressure|dunker|vertical/.test(l) ? 'good' : 'mid';
const styOrder = ls => [...ls].sort((a, b) => ({ good: 0, mid: 1, bad: 2 })[styTone(a)] - ({ good: 0, mid: 1, bad: 2 })[styTone(b)]);   // strengths, neutral, weaknesses
const styChips = ls => ls.length ? styOrder(ls).map(l => `<span class="d-tag ${styTone(l) === 'mid' ? '' : styTone(l)}">${esc(l)}</span>`).join('') : '<span class="muted small">no qualifying minutes</span>';
const styTypeTags = ts => ts.map(([k]) => `<span class="sty-type sty-${k}">${esc(STY_TYPES[k])}</span>`).join(' ');
const STY_GRADES = [[95, 'Elite', 'VERY_GOOD'], [80, 'Very good', 'VERY_GOOD'], [60, 'Good', 'GOOD'], [40, 'OK', 'OK'], [20, 'Bad', 'BAD'], [0, 'Very bad', 'VERY_BAD']];
const styGrade = (pct, tip = '') => { if (pct == null) return '<span class="muted">–</span>'; const g = STY_GRADES.find(x => pct >= x[0]); return `<span class="pill ${g[2]}" title="${pct}th percentile of the league${tip}">${g[1]}</span>`; };
let styIdx = null;
async function hasPlayerPage(pid) {   // a page exists when he has tracking, a 2026-27 roster spot or games this season
  try { const X = await styIndex(); if (X.players.some(p => p.pid === pid && (p.id || p.cur))) return true; } catch (e) {}
  try { await getJSON(`data/season/players/${pid}.json`); return true; } catch (e) { return false; }
}
async function styIndex() { if (!styIdx) { styIdx = await getJSON('data/styles/index.json'); X_META = styIdx.meta; } return styIdx; }
async function styleByPid(pid) {
  if (!pid) return null;
  try { const X = await styIndex(); const e = X.players.find(p => p.pid === pid); return e ? { X, p: await getJSON(`data/styles/players/${e.id}.json`) } : null; } catch (e) { return null; }
}
function styTrend(p, key, label, X) {   // one small multiple: 0-100 within position, a dot per season, dashed career mean
  const yrs = X.meta.seasons, W = 168, H = 64, L = 4, R = 4, T = 6, B = 6;
  const x = y => L + (yrs.length < 2 ? (W - L - R) / 2 : (yrs.indexOf(y) / (yrs.length - 1)) * (W - L - R)), y = v => T + (1 - v / 100) * (H - T - B);
  const pts = yrs.map(s => [s, p.seasons[s] && p.seasons[s][key]]).filter(d => d[1] != null);
  const cm = p.career[key], last = pts.length ? pts[pts.length - 1][1] : null;
  const path = pts.map((d, i) => `${i ? 'L' : 'M'}${x(d[0]).toFixed(1)},${y(d[1]).toFixed(1)}`).join('');
  return `<figure class="sty-sm"><figcaption><span>${esc(label)}</span><b class="${styBand(last)}">${last ?? '–'}</b></figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)} by season: ${pts.map(d => `${seasonLabel(d[0])} ${d[1]}`).join(', ')}">
      <line class="sty-mid" x1="${L}" x2="${W - R}" y1="${y(50)}" y2="${y(50)}"/>
      ${cm != null ? `<line class="sty-cm" x1="${L}" x2="${W - R}" y1="${y(cm)}" y2="${y(cm)}"/>` : ''}
      <path class="sty-line" d="${path}"/>
      ${pts.map(d => `<circle class="sty-dot" cx="${x(d[0])}" cy="${y(d[1])}" r="4"/><circle class="sty-hit" cx="${x(d[0])}" cy="${y(d[1])}" r="11" data-tip="${esc(label)} · ${seasonLabel(d[0])}: <b>${d[1]}</b>${cm != null ? ` (career ${cm})` : ''}"/>`).join('')}
    </svg></figure>`;
}
// his place in a five-man unit, 1 (leads it) to 5 (has to be hidden)
const roleLine = (r, side) => !r ? '' : `<div class="role-line"><b title="1 = leads a five-man unit on this end, 5 = has to be hidden">${r.n.toFixed(1)}</b><span class="small"> / 5 in a lineup · ${esc(r.word)}${r.hide ? ` <span class="pill VERY_BAD">hide on ${side.toLowerCase()}</span>` : ''}</span>${r.notes.length ? `<div class="small muted">${esc(r.notes.join('; '))}</div>` : ''}</div>`;
const TEAM_D_TIP = { team: 'Team defender, bad individual defender: his lineups defend at an elite rate, but his own tracking grades poorly',
  holes: 'Elite +/- and a solid grade this season, but his defensive holes make him exploitable, so the role is docked',
  career: 'Elite +/- and a solid grade this season; a weak career grade holds his defense role down' };
const teamDNote = t => !t ? '' : `<div class="small team-d-note">† ${t.kind === 'team'
  ? `<b>Team defender, bad individual defender.</b> His lineups allow ${t.drtg} points per 100 possessions with him on the floor (an elite defensive +/-), but his own tracking grades ${ordinal(t.grade)} percentile this season (shot defense, contests, steals, blocks, boards). ${t.boost ? `But the team really does defend better with him: ${t.on} on the floor vs ${t.off} off (${(t.off - t.on).toFixed(1)} better), so his role gets 0.5 back, to ${t.role.toFixed(1)}.` : `The +/- mostly reflects his teammates, scheme and who replaces him${t.on != null ? ` (the team allows ${t.on} with him on vs ${t.off} off, so no real on/off edge)` : ''}, so the role stays at ${t.role.toFixed(1)}.`}`
  : t.kind === 'holes' ? `<b>Elite defensive +/-, but exploitable.</b> His lineups allow ${t.drtg} per 100 with him on and his own defense grades ${ordinal(t.grade)} percentile this season, but his defensive labels (${esc(t.holes)}) are the kind opponents target, so the role is docked to ${t.role.toFixed(1)}.`
  : `<b>Elite defensive +/- and a solid season.</b> His lineups allow ${t.drtg} per 100 with him on and his own defense grades ${ordinal(t.grade)} percentile this season, but his career grade (${t.overall != null ? ordinal(t.overall) : "–"} percentile) holds the role at ${t.role.toFixed(1)}; it should improve if this holds.`}</div>`;
const slumpTxt = sl => `Playing far below his defensive trend: ${ordinal(sl.now)} percentile this season vs ${ordinal(sl.past)} in his earlier seasons${sl.prev != null ? ` (${ordinal(sl.prev)} last season)` : ''}.${sl.tools.length ? ` His past marks include ${sl.tools.join(', ')}: the tools are there, so likely a slump rather than who he is.` : ''} ${(sl.notes || []).map(x => ` Note: ${x}.`).join('')} The role uses this season's numbers as they are.`;
const slumpNote = sl => !sl ? '' : `<div class="small team-d-note slump-note"><span class="slump-star">*</span> ${esc(slumpTxt(sl))}</div>`;
let PERJ = null;   // this season's PER / usage / box-score totals by player (data/season/per.json)
async function perData() { if (!PERJ) { try { PERJ = (await getJSON('data/season/per.json')).players || {}; } catch (e) { PERJ = {}; } } return PERJ; }
function boxAvg(pid) {   // his per-game box score this season, in an even grid
  const b = PERJ && pid && PERJ[pid] && PERJ[pid].box; if (!b || !b.g) return '';
  const pg = k => (b[k] / b.g).toFixed(1), pc = (m, a) => b[a] ? `${(100 * b[m] / b[a]).toFixed(1)}%` : '–', ma = (m, a) => `${pg(m)}-${pg(a)}`;
  const C = [['MPG', pg('mp')], ['PPG', pg('pts')], ['ORPG', pg('orb')], ['DRPG', pg('drb')], ['RPG', pg('trb')], ['APG', pg('ast')], ['SPG', pg('stl')], ['BPG', pg('blk')],
    ['TOV', pg('tov')], ['PF', pg('pf')], ['FG%', pc('fg', 'fga')], ['3P%', pc('fg3', 'fg3a')], ['FT%', pc('ft', 'fta')], ['FGM-FGA', ma('fg', 'fga')], ['3PM-3PA', ma('fg3', 'fg3a')], ['FTM-FTA', ma('ft', 'fta')]];
  return `<div class="box-avg-wrap"><div class="small muted">${seasonLabel(X_CUR())} per game (${b.g} game${b.g === 1 ? '' : 's'})</div><div class="box-avg">${C.map(([k, v]) => `<div><span class="k">${k}</span><b>${v}</b></div>`).join('')}</div></div>`;
}
function impactBlock(m, pid) {   // PER this season (past seasons on click), fantasy value, washed-up / out-of-the-league flags
  if (!m) return '';
  const F = (FANT && pid && FANT[pid]) || null, fs = y => F && F.seasons[String(y)];
  const fCell = y => { const x = fs(y); return x ? `${sgn(x.value, 2)} <span class="muted small">#${x.rank} · ${fRound(x.rank)}</span>` : '–'; };
  const fantTxt = F ? `<br><span class="small">Fantasy value (<a href="https://basketballmonster.com/playerrankings.aspx">Basketball Monster</a>, 9-cat per game): ${F.cur ? `<b>#${F.cur.rank}</b> this season (${sgn(F.cur.value, 2)}, ${F.cur.g} games): <b>round ${Math.ceil(F.cur.rank / 12)}, pick ${(F.cur.rank - 1) % 12 + 1}</b> in a 12-team league (${fRound(F.cur.rank)})` : 'not ranked this season'}${F.avg3 != null ? `<br>Past ${F.avg3_n === 1 ? 'season' : `${F.avg3_n} seasons`}${F.avg3_seasons ? ` (${F.avg3_seasons.map(seasonLabel).join(', ')})` : ''}: average rank <b>#${F.avg3_mean_rank}</b> = <b>round ${Math.ceil(F.avg3_mean_rank / 12)}, pick ${(F.avg3_mean_rank - 1) % 12 + 1}</b> in a 12-team league (${fRound(F.avg3_mean_rank)}) · value ${sgn(F.avg3, 2)} per game <span class="muted">(#${F.avg3_rank} by that average)</span>` : ''}</span>` : '';
  const c = m.current, last = m.seasons[m.seasons.length - 1];
  const GRP = { guard: 'guards', wing: 'wings', big: 'bigs' };
  const U = c && fs(c.season) && fs(c.season).usg != null ? fs(c.season) : c;
  const usgTxt = U && U.usg != null ? ` · usage <b>${U.usg.toFixed(1)}%</b>${U.usg_pct != null ? ` <span class="pill ${usgBand(U.usg_pct)}" title="usage percentile among ${U.usg_n} ${GRP[U.grp] || 'players'} this season (10+ min/game)">${ordn(U.usg_pct)} pct of ${GRP[U.grp] || 'players'}</span>` : ''}` : '';
  const head = c ? `PER ${seasonLabel(c.season)}: <b>${c.per.toFixed(1)}</b> <span class="muted small">(${c.g} game${c.g === 1 ? '' : 's'} so far)</span>${c.mp && c.g ? ` · <b>${(c.mp / c.g).toFixed(1)}</b> min/game` : ''}${usgTxt}` : last ? `PER ${seasonLabel(last.season)}: <b>${last.per == null ? '–' : last.per.toFixed(1)}</b> <span class="muted small">(no games this season yet)</span>` : 'PER';
  const flags = [m.washed ? `<span class="pill BAD" title="29+, last season's PER under 14 and 2+ below his three seasons before, with his impact down 1+ too">Washed up</span> <span class="small muted">${seasonLabel(m.washed.season)} PER ${m.washed.per} vs ${m.washed.per_before} the three seasons before, impact ${sgn(m.washed.bpm, 1)} vs ${sgn(m.washed.bpm_before, 1)}</span>` : '',
    m.out ? `<span class="pill VERY_BAD" title="Single-digit PER with average or worse defense">Should be out of the league</span> <span class="small muted">PER ${m.out.per} last season${m.out.per3 != null ? `, ${m.out.per3} over his last three` : ''}, defense ${esc(m.out.d)}</span>` : ''].filter(Boolean);
  // average PER over his last three seasons with 300+ minutes (as the out-of-the-league check uses)
  const three = m.seasons.filter(x => x.season < (c ? c.season : X_CUR())).slice(-3).filter(x => x.per != null && (x.mp || 0) >= 300);   // completed seasons only
  const avg3 = three.length ? three.reduce((a, x) => a + x.per, 0) / three.length : null;
  const usg3 = F && F.usg3 != null ? ` · usage <b>${F.usg3.toFixed(1)}%</b>${F.usg3_pct != null ? ` <span class="pill ${usgBand(F.usg3_pct)}" title="games-weighted average of his usage percentile among ${GRP[F.usg3_grp] || 'his position'} over those seasons">${ordn(F.usg3_pct)} pct of ${GRP[F.usg3_grp] || 'players'}</span>` : ''}` : '';
  const avgTxt = avg3 == null ? '' : `<br>3-season average: PER <b>${avg3.toFixed(1)}</b> <span class="muted small">(${three.length === 1 ? seasonLabel(three[0].season) : `${seasonLabel(three[0].season)} to ${seasonLabel(three[three.length - 1].season)}`})</span>${(() => { const g = three.reduce((a, x) => a + (x.g || 0), 0); return g ? ` · <b>${(three.reduce((a, x) => a + (x.mp || 0), 0) / g).toFixed(1)}</b> min/game` : ''; })()}${usg3}`;
  return `<details class="per-line"><summary>${head}${avgTxt} <span class="small muted">· past seasons</span>${fantTxt}</summary>
      <div class="table-wrap"><table class="sty-table"><thead><tr><th>Season</th><th class="num">PER</th><th class="num" title="Box plus/minus">Impact (BPM)</th><th class="num" title="Usage rate: share of team plays he used while on the floor">Usage</th><th class="num">Games</th><th class="num">Min</th><th class="num" title="Basketball Monster 9-category value per game (rank · 12-team round.pick)">Fantasy value</th></tr></thead><tbody>
      ${c ? `<tr><td>${seasonLabel(c.season)} <span class="muted small">so far</span></td><td class="num strong">${c.per.toFixed(1)}</td><td class="num">–</td>${usgCell(fs(c.season), c)}<td class="num">${c.g}</td><td class="num">${c.mp}</td><td class="num">${fCell(c.season)}</td></tr>` : ''}
      ${[...m.seasons].reverse().map(x => `<tr><td>${seasonLabel(x.season)}</td><td class="num">${x.per == null ? '–' : x.per.toFixed(1)}</td><td class="num">${sgn(x.bpm, 1)}</td>${usgCell(fs(x.season), x)}<td class="num">${x.g ?? '–'}</td><td class="num">${x.mp == null ? '–' : Math.round(x.mp).toLocaleString()}</td><td class="num">${fCell(x.season)}</td></tr>`).join('')}</tbody></table></div>
      <p class="small muted">The 3-season average counts his last three seasons with 300+ minutes. PER from Basketball-Reference for past seasons; this season's is computed from the box scores so far (Hollinger's formula, pace-adjusted, league average 15). Fantasy value: Basketball Monster's 9-category per-game value and rank among all players; the past-seasons average is weighted by games (10+ games a season).</p></details>
    ${boxAvg(pid)}
    ${flags.length ? `<p>${flags.join('<br>')}</p>` : ''}`;
}
function styleBlock(p, X, heading = true, prof = null) {
  const sy = seasonLabel(p.labels.season_year), off = X.meta.off_keys, dk = X.meta.def_keys;
  const live = p.labels.season_year >= X.meta.current;
  const lastWord = p.labels.season_year < X.meta.latest ? 'Latest tracked season' : 'Last season';
  const sLabel = live ? `This season (${sy}${p.blend ? `, ${Math.round(p.blend.weight * 100)}% this season / ${100 - Math.round(p.blend.weight * 100)}% his past` : ''})` : `${lastWord} (${sy}; ${seasonLabel(X.meta.current)} once tracked)`;
  const prev = live && p.labels.prev;   // a season under way: this season on top, last season and career kept alongside
  const row = (kind, i) => `<div class="sty-row${prev ? ' three' : ''}"><div class="sty-k">${kind}</div>
      ${prev ? `<div><div class="small muted">${sLabel}</div>${styChips(p.labels.season[i])}</div>
      <div><div class="small muted">${p.labels.prev_year === p.labels.season_year - 1 ? 'Last season' : 'Previous tracked season'} (${seasonLabel(p.labels.prev_year)})</div>${styChips(p.labels.prev[i])}</div>` : ''}
      <div><div class="small muted">Career style</div>${styChips(p.labels.career[i])}</div>
      ${prev ? '' : `<div><div class="small muted">${sLabel}</div>${styChips(p.labels.season[i])}</div>`}</div>`;
  const yrs = Object.keys(p.seasons);
  const gk = { Offense: 'o_pct', Defense: 'd_pct' };
  const table = (keys, title) => `<div class="table-wrap"><table class="sty-table"><thead><tr><th>${title}</th>${yrs.map(s => `<th class="num">${seasonLabel(+s)}</th>`).join('')}<th class="num">Career</th></tr></thead><tbody>
      <tr><td class="nowrap"><b>${title} grade</b></td>${yrs.map(s => `<td class="num">${styGrade(p.seasons[s][gk[title]])}</td>`).join('')}<td class="num">${styGrade(p.grade && p.grade[gk[title][0]].overall)}</td></tr>
      ${keys.map(([k, l]) => `<tr><td class="nowrap">${esc(l)}</td>${yrs.map(s => { const v = p.seasons[s][k]; return `<td class="num ${styBand(v)}">${v ?? '–'}</td>`; }).join('')}<td class="num ${styBand(p.career[k])}">${p.career[k] ?? '–'}</td></tr>`).join('')}</tbody></table></div>`;
  return `<section class="sty-block">${heading ? `<h3>Player style <span class="muted small">· nba.com tracking, ${seasonLabel(X.meta.seasons[0])} to ${seasonLabel(X.meta.latest)}</span></h3>` : ''}
    ${impactBlock(p.impact, p.pid)}
    ${p.types.season.length || p.types.career.length ? `<p class="small">${p.types.season.length ? `<b>Defender type (${sy}${p.blend ? ', blended' : ''}):</b> ${styTypeTags(p.types.season)} ` : ''}${p.types.career.length ? `<b>Career:</b> ${styTypeTags(p.types.career)}` : ''}</p>` : ''}
    ${p.grade ? `<div class="stat-tiles sty-grades">${[['o', 'Offense'], ['d', 'Defense']].map(([k, l]) => { const g = p.grade[k]; return `<div class="tile"><div class="k">${l}</div><div class="grade-pair"><div><div class="v">${styGrade(g.season)}</div><div class="small muted">${live ? `this season (${sy})` : `${lastWord.toLowerCase()} (${sy})`}${g.season != null ? `<br>${ordinal(g.season)} pct` : ''}</div></div>
        <div><div class="v">${styGrade(g.overall, ', seasons weighted by games, recent ones more')}</div><div class="small muted">career${g.overall != null ? `<br>${ordinal(g.overall)} pct` : ''}</div></div></div>${roleLine(p.role && p.role[k], l)}${k === 'd' ? teamDNote(p.team_d) + slumpNote(p.slump) : ''}</div>`; }).join('')}</div>
    <p class="small muted">Offense and defense grades compare him with every player that season (not just his position): offense weighs points per 48, true shooting, assists, ball security, usage and offensive rating; defense weighs shot defense (opponents' FG% vs normal), shots contested, at-rim defense, steals, blocks, defensive boards and defensive rating. Elite = top 5% of the league, very good 80th–95th percentile, good 60th–80th, OK 40th–60th, bad 20th–40th, very bad bottom 20%. Overall weights his seasons by games, each earlier season ×0.75.</p>` : ''}
    ${row('Offense', 0)}${row('Defense', 1)}${draftPcRow(prof)}
    ${stySummary(p)}
    ${styComplement(p)}
    <p class="small muted">Each trend is 0–100 against players at his position that season (higher = more of it, or better at it; ball security and discipline are inverted turnovers and fouls). Dots are seasons, the dashed line is his career average, the faint line is 50. Hover a dot for the value.</p>
    <h4>Offense trends</h4><div class="sty-grid">${off.map(([k, l]) => styTrend(p, k, l, X)).join('')}</div>
    <h4>Defense trends</h4><div class="sty-grid">${dk.map(([k, l]) => styTrend(p, k, l, X)).join('')}</div>
    <details class="sty-details"><summary>Season-by-season table</summary>${table(off, 'Offense')}${table(dk, 'Defense')}
      <p class="small muted">Colors follow the sheet: <span class="sv-elite">75+</span> · <span class="sv-good">60–74</span> · <span class="sv-mid">40–59</span> · <span class="sv-poor">25 or under</span> · <span class="sv-zero">0</span>.</p></details>
  </section>`;
}
const styList = a => a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
function styProsCons(p) {   // strengths and weaknesses from this season's and last season's labels
  const cur = [...p.labels.season[0], ...p.labels.season[1]], prev = p.labels.prev ? [...p.labels.prev[0], ...p.labels.prev[1]] : [];
  const yrs = p.labels.prev_year ? `${seasonLabel(p.labels.prev_year)} and ${seasonLabel(p.labels.season_year)}` : seasonLabel(p.labels.season_year);
  // a last-season grade (+/-, dunking, passing, shot-blocking, three-point threat) is superseded by this season's; labels seen only last season say so
  const pm = l => l.includes('+/-') ? (l.includes('offensive') ? 'o' : 'd') : /dunker/.test(l) ? 'dunk' : /passer|passing ability/.test(l) ? 'pass'
    : /shot-blocker/.test(l) ? 'blk' : /three-point threat/.test(l) ? '3pt' : null, curPm = new Set(cur.map(pm).filter(Boolean));
  const py = p.labels.prev_year ? seasonLabel(p.labels.prev_year) : '';
  const pick = tone => { const both = cur.filter(l => styTone(l) === tone && prev.includes(l)), now = cur.filter(l => styTone(l) === tone && !both.includes(l)),
      old = prev.filter(l => styTone(l) === tone && !cur.includes(l) && !curPm.has(pm(l))).map(l => `${l} (${py})`);
    return [...new Set([...both, ...now, ...old])].slice(0, 7); };
  const pros = pick('good'), cons = pick('bad');
  const av = p.pid && SALBY[p.pid] && SALBY[p.pid].avail, ayrs = av && av.seasons.length ? `${seasonLabel(av.seasons[0].season)}–${seasonLabel(av.seasons[av.seasons.length - 1].season)}` : '';
  if (av && av.label === 'Injury prone') cons.unshift(`injury prone (missed ${av.pct}% of games, ${ayrs})`);
  if (av && av.label === 'Durable') pros.push(`durable (missed ${av.pct}% of games, ${ayrs})`);
  if (p.impact && p.impact.out) cons.unshift('should be out of the league (single-digit PER, average or worse defense)');
  if (p.impact && p.impact.washed) cons.unshift(`washed up (PER ${p.impact.washed.per} vs ${p.impact.washed.per_before} before)`);
  return { pros, cons, yrs, py };
}
function stySummary(p) {   // one sentence of strengths, one of weaknesses
  const { pros, cons, yrs, py } = styProsCons(p);
  return `<div class="sty-summary"><p><b>Strengths</b> (${yrs}): ${pros.length ? esc(styList(pros)) : 'nothing stands out in the tracking numbers'}.</p>
    <p><b>Weaknesses</b>: ${cons.length ? esc(styList(cons)) : 'no clear holes in the tracking numbers'}.</p>
    <p class="small muted">Labels seen in both seasons come first, then this season's; ones seen only in ${py || 'the season before'} are marked with it.</p></div>`;
}
function styComplement(p) {
  const c = p.complement, f = p.team_fit;
  if (!c && !f) return '';
  const ex = e => `<li><a href="#styles/${e.id}">${esc(e.name)}</a> <span class="muted small">(${seasonLabel(e.season)}${e.team ? ', ' + esc(e.team) : ''}; fit ${e.fit}${e.pace ? `; ${e.pace}` : ''})</span>${e.shows.length ? ` <span class="small">${esc(styList(e.shows))}</span>` : ''}</li>`;
  const fw = !f ? '' : f.score >= 70 ? ['GOOD', 'brings what they need'] : f.score <= 30 ? ['BAD', 'mostly duplicates what they have'] : ['OK', 'a mix'];
  return `<h4>Best complement</h4>
    ${c ? `<p><b>${esc(c.archetype.charAt(0).toUpperCase() + c.archetype.slice(1))}</b>${c.ball ? ', who does not need the ball' : ''}. <span class="small muted">His gaps over the last two seasons: ${esc(styList(c.needs))}.</span></p>
    ${c.slow && c.slow.length ? `<p class="small"><span class="pill BAD">Slow reputation</span> ${esc(styList(c.slow))}: only partners with no slow labels (feet, hands, doesn't move) that season or over their career are listed.</p>` : ''}
    <div class="sty-comp"><div><div class="small muted">Best fits in ${seasonLabel(X_LATEST())}</div><ol>${c.now.length ? c.now.map(ex).join('') : '<li class="muted">no qualifying partner yet</li>'}</ol></div>
      ${c.past.length ? `<div><div class="small muted">Earlier seasons</div><ol>${c.past.map(ex).join('')}</ol></div>` : ''}</div>
    <p class="small muted">Fit = the partner's average 0–100 score (within his position) on these gaps in that season (40+ games, or half the leader's games for the season in progress, and 20+ min); ball-dominant players get partners with lower usage. A player with a slow reputation (slow feet or hands, doesn't move, in any of his label sets) only gets partners with none of those labels in that season or their career. Pace plays no part: a slow-paced offense doesn't need fast partners.</p>` : ''}
    ${f ? `<h4>Fit with the ${esc(f.team_name)} (${seasonLabel(X_CUR())})</h4>
      <p><span class="pill ${fw[0]}">${f.score}/100</span> ${fw[1]}. ${f.brings.length ? `He brings <b>${esc(styList(f.brings))}</b>, which the rest of the rotation lacks. ` : 'He adds little the rotation lacks. '}${f.duplicates.length ? `Already strong there: ${esc(styList(f.duplicates))}. ` : ''}<span class="muted">Rotation's biggest gaps: ${esc(styList(f.team_needs))}.</span></p>
      ${f.best_mate ? `<p>Best complement on the roster: <a href="#styles/${f.best_mate.id}">${esc(f.best_mate.name)}</a>${f.best_mate.covers.length ? ` (covers his ${esc(styList(f.best_mate.covers))})` : ''}${f.best_mate.pace ? ` <span class="muted small">${esc(f.best_mate.pace)}</span>` : ''}${f.best_mate.slow && f.best_mate.slow.length ? ' <span class="muted small">(slow teammates left out)</span>' : ''}.</p>` : ''}
      <p class="small muted">Score = percentile among every team's top-10 projected rotation (Outlook minutes): how much his strengths line up with what his teammates (minutes-weighted, last two seasons) lack, minus overlap with what they already do well.</p>` : ''}`;
}
let X_META = null;
const X_LATEST = () => X_META ? X_META.latest : 2026, X_CUR = () => X_META ? X_META.current : 2027;
function bindStyTips(view) {
  let tip = $('#sty-tip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'sty-tip'; tip.hidden = true; document.body.appendChild(tip); }
  view.querySelectorAll('.sty-hit').forEach(c => {
    c.addEventListener('mouseenter', () => { tip.innerHTML = c.dataset.tip; tip.hidden = false; const b = c.getBoundingClientRect(); tip.style.left = Math.min(innerWidth - 200, b.left + scrollX - 20) + 'px'; tip.style.top = (b.top + scrollY - 34) + 'px'; });
    c.addEventListener('mouseleave', () => { tip.hidden = true; });
  });
}
// his pros and cons on the draft board, beside the NBA labels for comparison
const draftPcRow = r => !r || !((r.tag_pos || []).length || (r.tag_neg || []).length) ? '' : `<div class="sty-row"><div class="sty-k">At the draft</div>
      <div><div class="small muted">Pros (<a href="#drafts/${r.year}">${r.year} board</a>)</div>${(r.tag_pos || []).length ? tagPills(r.tag_pos, 'good') : '<span class="muted small">none</span>'}</div>
      <div><div class="small muted">Cons (<a href="#drafts/${r.year}">${r.year} board</a>)</div>${(r.tag_neg || []).length ? tagPills(r.tag_neg, 'bad') : '<span class="muted small">none</span>'}</div></div>`;
// near the top of a player page: his weaknesses, this season's weak grades and his contract tags
async function flagSlot(view, pid, sp = null) {
  const slot = $('#flag-slot', view); if (!slot) return;
  const L = [];
  if (sp) { const w = [['Overall', 'grade', 'grade_pct'], ['Offense', 'off_grade', 'off_pct'], ['Defense', 'def_grade', 'def_pct']].filter(([, g]) => ['D', 'F'].includes(sp[g]));
    if (w.length) L.push(`<p><b>This season</b>: ${w.map(([k, g, pc]) => `${k} ${gradePill(sp[g])}${sp[pc] != null ? ` <span class="muted small">(bottom ${Math.max(1, sp[pc])}%)</span>` : ''}`).join(' · ')}</p>`); }
  slot.innerHTML = L.length ? `<div class="sty-summary flags">${L.join('')}</div>` : '';
}
async function styleSlot(view, pid, prof = null) {   // the style block on player / prospect pages, before the draft section
  const got = await styleByPid(pid), slot = $('#sty-slot', view);
  await fantasyData(); await perData();
  if (!got || !slot) return;
  const ps = $('#pos-slot', view); if (ps && got.p.position) ps.innerHTML = roleBlock({ role: got.p.position }, true);
  slot.innerHTML = styleBlock(got.p, got.X, true, prof) + `<p class="small"><a href="#styles">All player styles →</a></p>`;
  bindStyTips(slot);
}
// ex-players of a team (default the Lakers) playing elsewhere this season, best season grade first
const yrsTxt = L => { const r = []; L.forEach(y => { const z = r[r.length - 1]; if (z && y === z[1] + 1) z[1] = y; else r.push([y, y]); });
  return r.map(([a, b]) => a === b ? seasonLabel(a) : `${seasonLabel(a)} to ${seasonLabel(b)}`).join(', '); };
function exTeamTable(Z, team) {
  if (!Z || !PERJ) return '<p class="muted">Season data not loaded.</p>';
  const M = Z.stat_meta; ensureExtra(Z);
  const lab = M ? Object.fromEntries(M.cats.map(c => [c.key, c])) : {}, XR = (Z._extra && Z._extra.ranks) || {}, top = {};
  Object.entries(Z.stat_leaders || {}).forEach(([k, L]) => L.forEach((x, i) => (top[x.pid] = top[x.pid] || []).push({ cat: k, rank: i + 1, val: x.val })));
  const ps = Z.teams.flatMap(t => t.players).filter(p => p.team !== team && PERJ[p.pid] && PERJ[p.pid].past && PERJ[p.pid].past[team])
    .sort((a, b) => (b.score ?? -99) - (a.score ?? -99));
  const rk = p => { const L = (top[p.pid] || []).filter(r => r.cat !== 'usg' && r.cat !== 'fval').concat((XR[p.pid] || []).filter(r => r.bottom && (GRADE_LAB[r.cat] || TRACK_BY[r.cat]) || (!r.bottom && GRADE_LAB[r.cat])));
    const g = L.filter(r => GRADE_LAB[r.cat] && !r.bottom), b = L.filter(r => r.bottom), o = L.filter(r => !GRADE_LAB[r.cat] && !r.bottom).sort((a, c) => a.rank - c.rank);
    const one = r => GRADE_LAB[r.cat] ? `<a href="#season/top:${({ grade: 'score', off: 'off', def: 'def' })[r.cat]}${r.bottom && r.cat !== 'grade' ? '_bot' : ''}:${p.pid}"><span class="pill ${r.bottom ? 'VERY_BAD' : 'sv-good'}">${r.bottom ? `${ordinal(r.rank)} worst` : `#${r.rank}`}</span> ${GRADE_LAB[r.cat]}</a>`
      : `<a href="#season/stat:${r.cat}:${p.pid}"><span class="pill ${r.bottom ? 'VERY_BAD' : r.rank <= 5 ? 'sv-elite' : r.rank <= 10 ? 'sv-good' : 'sv-mid'}">${r.bottom ? `${ordinal(r.rank)} worst` : `#${r.rank}`}</span> ${esc((lab[r.cat] || { label: r.cat }).label)}</a>`;
    return [...g, ...o, ...b].map(one).join('<br>') || '<span class="muted">–</span>'; };
  const pf = (p, which) => { const F = posFlags(p.pid); if (!F) return '<span class="muted">not qualified</span>'; const L = F[which];
    return L.length ? L.map(([k, l, c]) => `${posPill(k, c, which === 'good' ? 'sv-elite' : 'VERY_BAD')} ${l.replace(/ \(.*\)$/, '')}`).join('<br>') : '<span class="muted">none</span>'; };
  const g3 = (p, k, gk) => p[k] == null ? '<span class="muted">N/A</span>' : `${gradePill(p[gk])} <span class="muted small">${sgn(p[k], 1)}</span>`;
  return `<div class="table-wrap"><table class="ex-team"><thead><tr><th>#</th><th>Player</th><th>Now</th><th>With ${team}</th><th class="num">Age</th><th>Pos group</th><th class="num">Games</th><th class="num">Min / game</th><th>Grade</th><th>Off</th><th>Def</th><th>Top 20 ranks</th><th>Strengths (top ${POS_CUT}% of position)</th><th>Weaknesses (bottom ${POS_CUT}%)</th></tr></thead><tbody>
    ${ps.map((p, i) => { const q = PERJ[p.pid], F = posFlags(p.pid), age = ageFromBirth(p.pid);
      return `<tr><td class="rank">${i + 1}</td><td class="nowrap"><a href="#splayer/${p.pid}">${esc(p.name)}</a></td><td><a href="#season/${p.team}"><span class="team-tag">${p.team}</span></a></td><td class="small">${yrsTxt(q.past[team])}</td>
        <td class="num">${age ?? '–'}</td><td>${F ? F.R.grp : q.grp || '–'}</td><td class="num">${p.games}</td><td class="num">${p.mpg}</td>
        <td class="nowrap">${g3(p, 'score', 'grade')}</td><td class="nowrap">${g3(p, 'off_score', 'off_grade')}</td><td class="nowrap">${g3(p, 'def_score', 'def_grade')}</td>
        <td class="small">${rk(p)}</td><td class="small">${pf(p, 'good')}</td><td class="small">${pf(p, 'bad')}</td></tr>`; }).join('') || `<tr><td colspan="14" class="muted">No former ${team} players have played this season.</td></tr>`}</tbody></table></div>
    <p class="small muted">Everyone who played for ${team} in an earlier season (Basketball-Reference, as far back as the database goes) and has played for another team this season. Season grades (minutes-weighted, on the curve; score beside each letter), best first. Top 20 ranks and position strengths / weaknesses use the same qualifying rules as the team pages (${M ? `${Math.round(100 * M.games)}%+ of team games, ${M.mpg}+ min/game` : 'regular rotation'}); "not qualified" means too few games or minutes so far.</p>`;
}
async function renderStyles(id) {
  const view = $('#view');
  const X = await styIndex();
  if (id) {
    const p = await getJSON(`data/styles/players/${id}.json`);
    if (p.pid) { location.replace(`#splayer/${p.pid}`); return; }   // the full player page carries the style block
    let season = null;
    if (p.pid) { try { season = await getJSON(`data/season/players/${p.pid}.json`); } catch (e) { season = null; } }
    const last = p.seasons[p.labels.season_year];
    const da = await draftAge(p.pid);
    const fb = last.age != null ? Math.round(last.age + X.meta.current - p.labels.season_year) : null;
    view.innerHTML = `<a class="back" href="#styles">← Player styles</a>
      <div class="hero"><div class="who"><h2>${esc(p.name)}</h2>${ageLine(da && da.age, da && da.year, fb, p.pid)}<p>${p.cur_team ? `<a href="#season/${p.cur_team}">${esc(p.cur_team)}</a> (${seasonLabel(X.meta.current)})` : `${esc(last.team || '')} <span class="muted">(${seasonLabel(p.labels.season_year)}; not on a ${seasonLabel(X.meta.current)} roster)</span>`} · ${esc(p.pos || '')} · ${Object.keys(p.seasons).length} seasons tracked${season ? ` · <a href="#splayer/${p.pid}">${seasonLabel(S._season ? S._season.season : 2027)} games</a>` : ''}${p.pid ? ` · <a href="https://www.basketball-reference.com/players/${p.pid[0]}/${p.pid}.html">Basketball-Reference</a>` : ''}</p></div>
        <div class="stat-tiles"><div class="tile"><div class="k">Offense avg ${seasonLabel(p.labels.season_year)}</div><div class="v ${styBand(last.o_avg)}">${last.o_avg ?? '–'}</div><div class="small muted">career ${p.career.o_avg ?? '–'}</div></div>
          <div class="tile"><div class="k">Defense avg ${seasonLabel(p.labels.season_year)}</div><div class="v ${styBand(last.d_avg)}">${last.d_avg ?? '–'}</div><div class="small muted">career ${p.career.d_avg ?? '–'}</div></div>
          <div class="tile"><div class="k">Ratings (${seasonLabel(p.labels.season_year)})</div><div class="v small-v">${last.off_rating ?? '–'} / ${last.def_rating ?? '–'}</div><div class="small muted">off / def per 100</div></div></div></div>
      ${styleBlock(p, X, false)}`;
    bindStyTips(view);
    return;
  }
  const f = state.sty = Object.assign({ q: '', team: '', pos: '', mode: 'cur' }, state.sty || {});
  const teamOf = p => f.mode === 'cur' ? p.cur : f.mode === 'last' ? (p.last === X.meta.latest ? p.team : null) : (p.cur || p.team);
  const teams = [...new Set(X.players.map(p => p.cur).concat(X.players.map(p => p.team)).filter(Boolean))].sort();
  const cs = seasonLabel(X.meta.current);
  const draw = () => {
    const q = f.q.toLowerCase();
    const rows = X.players.filter(p => (f.mode === 'all' || teamOf(p)) && (f.mode !== 'last' || p.id != null) && (!q || p.name.toLowerCase().includes(q)) && (!f.team || teamOf(p) === f.team) && (!f.pos || (p.pos || '').includes(f.pos)));
    $('#sty-body').innerHTML = rows.slice(0, 600).map(p => p.id == null ? `<tr class="link" data-href="#splayer/${p.pid}"><td class="name-cell"><a href="#splayer/${p.pid}">${esc(p.name)}</a></td><td>${esc(p.cur || '')}</td><td>${esc(p.pos || '')}</td><td class="num">0</td><td colspan="4" class="small muted">${p.rookie ? 'Rookie: ' : ''}no NBA tracking yet${p.rookie ? '' : ' (under the scripts\' minutes cutoff)'}</td></tr>`
      : `<tr class="link" data-href="${p.pid ? `#splayer/${p.pid}` : `#styles/${p.id}`}"><td class="name-cell"><a href="${p.pid ? `#splayer/${p.pid}` : `#styles/${p.id}`}">${esc(p.name)}</a></td><td>${teamOf(p) ? esc(teamOf(p)) : `<span class="muted">${esc(p.team || '')} ${seasonLabel(p.last)}</span>`}${f.mode === 'last' && p.cur && p.cur !== p.team ? ` <span class="muted small">→ ${esc(p.cur)}</span>` : ''}</td><td>${esc(p.pos || '')}</td><td class="num">${p.n}</td>
      <td>${styGrade(p.og)}</td><td>${styGrade(p.dg)}</td><td class="small hide-sm">${styOrder(p.off).map(l => `<span class="d-tag ${styTone(l) === 'mid' ? '' : styTone(l)}">${esc(l)}</span>`).join('')}</td>
      <td class="small hide-sm">${styOrder(p.def).map(l => `<span class="d-tag ${styTone(l) === 'mid' ? '' : styTone(l)}">${esc(l)}</span>`).join('')} ${p.types.map(k => `<span class="sty-type sty-${k}">${STY_TYPES[k]}</span>`).join(' ')}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">No players match.</td></tr>';
    $('#sty-count').textContent = `${rows.length} players`;
    bindRowLinks(view);
  };
  const ZS = await seasonData().catch(() => null);
  if (ZS) { await fantasyData(); await perData(); await BIRTHS_P; }
  let exT = (() => { try { return localStorage.getItem('gm-ex-team') || 'LAL'; } catch (e) { return 'LAL'; } })();
  view.innerHTML = `<h2>Player styles</h2>
    <p class="muted">How every NBA player scores and defends, from nba.com tracking (shot defense by distance, hustle, speed, dunks and rim attempts) as gathered by our nba_api scripts, ${seasonLabel(X.meta.seasons[0])} to ${seasonLabel(X.meta.latest)}. Each stat is 0–100 against his position that season; the style labels and defender types follow the PLAYERDEFENSEDROPDOWN sheet. Teams and the roster filter are ${cs}; the styles are ${X.meta.latest >= X.meta.current ? `${cs} (this season's numbers only)` : `from ${seasonLabel(X.meta.latest)} until ${cs} tracking is added`}. Open a player for his career trends.</p>
    <p class="small"><a href="#styles" id="ex-jump">Former ${esc(exT)} players this season ↓</a></p>
    <div class="toolbar"><input id="sty-q" type="search" placeholder="Search players" value="${esc(f.q)}" aria-label="Search players">
      <select id="sty-team" aria-label="Team"><option value="">All teams</option>${teams.map(t => `<option ${f.team === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <select id="sty-pos" aria-label="Position"><option value="">All positions</option>${['G', 'F', 'C'].map(t => `<option value="${t}" ${f.pos === t ? 'selected' : ''}>${{ G: 'Guards', F: 'Forwards', C: 'Centers' }[t]}</option>`).join('')}</select>
      <select id="sty-mode" aria-label="Rosters">${[['cur', `${cs} rosters`], ['last', `${seasonLabel(X.meta.latest)} teams`], ['all', 'All players since ' + seasonLabel(X.meta.seasons[0])]].map(([k, l]) => `<option value="${k}" ${f.mode === k ? 'selected' : ''}>${l}</option>`).join('')}</select> <span id="sty-count" class="muted small"></span></div>
    <div class="table-wrap"><table><thead><tr><th>Player</th><th>Team</th><th>Pos</th><th class="num">Seasons</th><th title="Offense grade vs the whole league (${X.meta.latest >= X.meta.current ? cs : seasonLabel(X.meta.latest)})">Offense</th><th title="Defense grade vs the whole league">Defense</th><th class="hide-sm">Offense style (${X.meta.latest >= X.meta.current ? cs : `last season, ${seasonLabel(X.meta.latest)}`})</th><th class="hide-sm">Defense style</th></tr></thead><tbody id="sty-body"></tbody></table></div>
    <p class="small muted">Defender types (the sheet's name colors): ${Object.keys(STY_TYPES).map(k => `<span class="sty-type sty-${k}">${STY_TYPES[k]}</span>`).join(' ')}</p>
    <h3 id="ex-team-h">Former <select id="ex-team" aria-label="Former team">${(ZS ? ZS.teams.map(t => t.team).sort() : ['LAL']).map(t => `<option ${t === exT ? 'selected' : ''}>${t}</option>`).join('')}</select> players this season</h3>
    <div id="ex-team-body">${exTeamTable(ZS, exT)}</div>`;
  $('#ex-jump').addEventListener('click', e => { e.preventDefault(); $('#ex-team-h').scrollIntoView({ behavior: 'smooth' }); });
  $('#ex-team').addEventListener('change', e => { exT = e.target.value; try { localStorage.setItem('gm-ex-team', exT); } catch (er) { /* private mode */ } $('#ex-team-body').innerHTML = exTeamTable(ZS, exT); });
  $('#sty-q').addEventListener('input', e => { f.q = e.target.value; draw(); });
  $('#sty-team').addEventListener('change', e => { f.team = e.target.value; save(); draw(); });
  $('#sty-pos').addEventListener('change', e => { f.pos = e.target.value; save(); draw(); });
  $('#sty-mode').addEventListener('change', e => { f.mode = e.target.value; save(); draw(); });
  draw();
}

/* ---------- Nationalities (gmrank/nations.py) ---------- */
async function renderNations(arg) {
  const view = $('#view');
  const N = await getJSON('data/nations.json');
  const f = state.nat = Object.assign({ country: '', page: 0, sort: 'players' }, state.nat || {});
  if (arg) Object.assign(f, { country: decodeURIComponent(arg), page: 0 });
  const sorts = { vorp: (a, b) => b.vorp - a.vorp, per: (a, b) => b.per_player - a.per_player, high: (a, b) => b.high - a.high || b.vorp - a.vorp, players: (a, b) => b.players - a.players || b.vorp - a.vorp };
  const known = N.countries.filter(c => c.country !== 'Unknown');
  const draw = () => {
    const cs = [...known].sort(sorts[f.sort]);
    $('#nat-countries').innerHTML = cs.map((c, i) => `<tr class="link" data-country="${esc(c.country)}"><td class="rank">${i + 1}</td><td><a href="javascript:void 0">${esc(c.country)}</a></td><td class="num">${c.players}</td><td class="num strong">${c.high}</td>
      <td class="num">${sgn(c.avg_impact, 2)}</td><td class="num">${c.per_player.toFixed(2)}</td><td class="num strong">${c.vorp.toFixed(1)}</td><td class="hide-sm"><a href="#splayer/${c.best.pid}">${esc(c.best.name)}</a> <span class="muted small">${sgn(c.best.impact, 1)}</span></td></tr>`).join('');
    view.querySelectorAll('#nat-countries tr').forEach(tr => tr.addEventListener('click', e => { if (e.target.closest('a[href^="#"]')) return; f.country = tr.dataset.country; f.page = 0; save(); $('#nat-sel').value = f.country; drawPlayers(); $('#nat-players').scrollIntoView({ behavior: 'smooth' }); }));
    view.querySelectorAll('[data-nsort]').forEach(th => th.classList.toggle('sorted', th.dataset.nsort === f.sort));
  };
  const drawPlayers = () => {
    const ps = N.players.filter(x => !f.country || x.country === f.country), pages = Math.max(1, Math.ceil(ps.length / 20));
    f.page = Math.min(f.page, pages - 1);
    const slice = ps.slice(f.page * 20, f.page * 20 + 20);
    $('#nat-players').innerHTML = `<h3>${f.country ? esc(f.country) : 'All countries'} <span class="muted small">· ${ps.length} player${ps.length === 1 ? '' : 's'}, best to worst</span></h3>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>Player</th><th>Team</th><th class="num">Age</th><th class="num">Pos</th><th class="hide-sm">Born</th><th class="num" title="Outlook projected impact (BPM/EPM blend)">Impact</th><th class="num">Min/g</th><th class="num" title="Projected VORP: (impact + 2) x minutes / 3,936">Value</th></tr></thead><tbody>
      ${slice.map((x, i) => `<tr class="link" data-href="#splayer/${x.pid}"><td class="rank">${f.page * 20 + i + 1}</td><td><a href="#splayer/${x.pid}">${esc(x.name)}</a>${x.high ? ' <span class="pill GOOD">HIGH IMPACT</span>' : ''}${x.rookie ? ' <span class="pill OK">ROOKIE</span>' : ''}</td><td>${x.team}</td><td class="num">${x.age ?? '–'}</td><td class="num">${esc(x.pos || '')}</td><td class="hide-sm small">${esc(x.born || 'unknown')}</td>
        <td class="num ${zCls(x.impact / 1.5)}">${sgn(x.impact, 1)}</td><td class="num">${x.mpg ?? '–'}</td><td class="num strong">${x.vorp.toFixed(2)}</td></tr>`).join('')}</tbody></table></div>
      ${pages > 1 ? `<div class="pager"><button type="button" id="nat-prev" ${f.page ? '' : 'disabled'} aria-label="Previous 20">←</button> <span class="small">${f.page * 20 + 1}–${Math.min(ps.length, f.page * 20 + 20)} of ${ps.length}</span> <button type="button" id="nat-next" ${f.page < pages - 1 ? '' : 'disabled'} aria-label="Next 20">→</button></div>` : ''}`;
    bindRowLinks($('#nat-players'));
    const pv = $('#nat-prev'), nx = $('#nat-next');
    if (pv) pv.addEventListener('click', () => { f.page--; save(); drawPlayers(); });
    if (nx) nx.addEventListener('click', () => { f.page++; save(); drawPlayers(); });
    const ub = $('#nat-usbirth');   // the US birthplace map, only while United States is picked
    if (f.country !== 'United States') { ub.innerHTML = ''; delete ub.dataset.on; }
    else if (!ub.dataset.on) { ub.dataset.on = '1'; drawUsBirth(ub, N).catch(e => { ub.innerHTML = `<p class="muted small">US map unavailable (${esc(e.message)}).</p>`; }); }
  };
  const unk = N.countries.find(c => c.country === 'Unknown');
  view.innerHTML = `<h2>Nationalities</h2>
    <p class="muted">Where every player on a ${seasonLabel(N.season)} roster was born (Basketball-Reference), and how good each country's players are by our Outlook projection: <b>impact</b> is his BPM/EPM blend over the last three seasons, <b>value</b> his projected VORP ((impact + 2) × projected minutes ÷ 3,936), and <b>high impact</b> = impact +${N.high} or better over 1,000+ projected minutes. Countries are listed by number of players; click a header to rank them by total value (depth and stars), value per player or high-impact players.${unk ? ` ${unk.players} birthplaces not known yet.` : ''}</p>
    <div class="table-wrap"><table><thead><tr><th>#</th><th>Country</th><th class="num sortable" data-nsort="players">Players</th><th class="num sortable" data-nsort="high">High impact</th><th class="num">Avg impact</th><th class="num sortable" data-nsort="per">Value / player</th><th class="num sortable" data-nsort="vorp">Total value</th><th class="hide-sm">Best player</th></tr></thead><tbody id="nat-countries"></tbody></table></div>
    <div class="toolbar" style="margin-top:16px"><label>Country <select id="nat-sel"><option value="">All countries</option>${known.map(c => `<option ${f.country === c.country ? 'selected' : ''}>${esc(c.country)}</option>`).join('')}${unk ? `<option ${f.country === 'Unknown' ? 'selected' : ''}>Unknown</option>` : ''}</select></label></div>
    <div id="nat-usbirth"></div>
    <div id="nat-players"></div>
    <div id="nat-uscollege"></div>`;
  $('#nat-sel').addEventListener('change', e => { f.country = e.target.value; f.page = 0; save(); drawPlayers(); });
  view.querySelectorAll('[data-nsort]').forEach(th => th.addEventListener('click', () => { f.sort = th.dataset.nsort; save(); draw(); }));
  draw(); drawPlayers();
  const uc = $('#nat-uscollege');
  drawUsCollege(uc, N).catch(e => { uc.innerHTML = `<p class="muted small">US college map unavailable (${esc(e.message)}).</p>`; });
}

/* ---------- Nationalities: US maps (birthplaces, colleges); vendored d3-geo + topojson-client + us-atlas ---------- */
let US_LIBS = null;
function usLibs() {
  const load = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error(src)); document.head.appendChild(s); });
  return US_LIBS = US_LIBS || load('vendor/d3-array.min.js').then(() => load('vendor/d3-geo.min.js')).then(() => load('vendor/topojson-client.min.js')).then(() => getJSON('vendor/states-10m.json'));
}
const US_BINS = [1, 2, 4, 8, 16, 32];   // shade steps: 1, 2-3, 4-7, 8-15, 16-31, 32+
const usBin = n => n ? US_BINS.filter(b => n >= b).length : 0;
const usBinLabel = i => i === US_BINS.length ? `${US_BINS[i - 1]}+` : US_BINS[i] - US_BINS[i - 1] === 1 ? `${US_BINS[i - 1]}` : `${US_BINS[i - 1]}–${US_BINS[i] - 1}`;
const usWho = (ps, k = 5) => ps.slice(0, k).map((x, i) => `${i + 1}. ${esc(x.name)} <span class="muted">${x.team}</span>`).join('<br>') + (ps.length > k ? `<br><span class="muted">+${ps.length - k} more</span>` : '');
// one US map: states shaded by distinct players, pins sized by players; stats: abbr -> [players best first], pins: [{lat, lon, title, players, tip}]
async function usMap(el, { stats, pins, states, pinName, what }) {
  const topo = await usLibs();
  const fc = topojson.feature(topo, topo.objects.states);
  const proj = d3.geoAlbersUsa().fitSize([960, 600], fc), path = d3.geoPath(proj);
  const abbr = Object.fromEntries(Object.entries(states).map(([a, n]) => [n, a]));
  const tips = [];
  const tipOf = h => tips.push(h) - 1;
  const shapes = fc.features.map(f => { const a = abbr[f.properties.name]; const d = path(f); if (!a || !d) return '';
    const ps = stats[a] || [];
    return `<path class="usq${usBin(ps.length)}" data-st="${a}" data-t="${tipOf(`<b>${esc(states[a])}</b> · ${ps.length} player${ps.length === 1 ? '' : 's'} ${what}${ps.length ? '<br>' + usWho(ps) : ''}`)}" d="${d}"/>`; }).join('');
  const dots = pins.map(p => ({ p, xy: proj([p.lon, p.lat]) })).filter(o => o.xy).sort((a, b) => b.p.players.length - a.p.players.length)
    .map(({ p, xy }) => `<circle class="uspin" cx="${xy[0].toFixed(1)}" cy="${xy[1].toFixed(1)}" r="${(3 + 2.2 * Math.sqrt(p.players.length - 1)).toFixed(1)}" data-t="${tipOf(p.tip)}"/>`).join('');
  el.innerHTML = `<svg class="usmap" viewBox="0 0 960 600" role="img" aria-label="US map of players ${esc(what)} by state">${shapes}${dots}</svg>
    <div class="uslegend small"><span class="muted">Players per state</span> <span><i class="usq0"></i>0</span>${US_BINS.map((_, i) => `<span><i class="usq${i + 1}"></i>${usBinLabel(i + 1)}</span>`).join('')}
      <span><svg width="14" height="14"><circle class="uspin" cx="7" cy="7" r="5"/></svg>${pinName} (bigger = more players)</span></div>`;
  let tip = $('#sty-tip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'sty-tip'; tip.hidden = true; document.body.appendChild(tip); }
  const svg = el.querySelector('svg');
  svg.addEventListener('pointermove', e => { const t = e.target.closest('[data-t]'); if (!t) { tip.hidden = true; return; }
    tip.innerHTML = tips[+t.dataset.t]; tip.classList.add('ustip'); tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(4, Math.min(innerWidth - w - 8, e.clientX + 14)) + scrollX + 'px';
    tip.style.top = (e.clientY + 14 + h > innerHeight ? e.clientY - h - 10 : e.clientY + 14) + scrollY + 'px'; });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; tip.classList.remove('ustip'); });
  return svg;
}
// a "states, most to least players" table; hovering a row outlines the state on the map
const US_LISTS = {};   // row key -> players (best first), for click-to-expand rows
function usStateTable(stats, states, cap, pre = 's') {
  const rows = Object.entries(stats).sort((a, b) => b[1].length - a[1].length || states[a[0]].localeCompare(states[b[0]]));
  return `<div class="table-wrap"><table class="us-states"><caption class="small muted">${cap}</caption><thead><tr><th>#</th><th>State</th><th class="num">Players</th><th class="hide-sm">Best</th></tr></thead><tbody>
    ${rows.map(([a, ps], i) => { US_LISTS[pre + a] = ps; return `<tr data-st="${a}" data-key="${pre}${a}" class="us-row"><td class="rank">${i + 1}</td><td>${esc(states[a])}</td><td class="num strong">${ps.length}</td><td class="hide-sm"><a href="#splayer/${ps[0].pid}">${esc(ps[0].name)}</a></td></tr>`; }).join('')}</tbody></table></div>`;
}
function usLinkRows(box, svg) {
  box.querySelectorAll('tr[data-st]').forEach(tr => {
    tr.addEventListener('mouseenter', () => svg.querySelectorAll(`path[data-st="${tr.dataset.st}"]`).forEach(p => p.classList.add('ushl')));
    tr.addEventListener('mouseleave', () => svg.querySelectorAll('.ushl').forEach(p => p.classList.remove('ushl')));
  });
  box.querySelectorAll('tr.us-row').forEach(tr => tr.addEventListener('click', e => {   // click: list every player, best first
    if (e.target.closest('a')) return;
    const nx = tr.nextElementSibling;
    if (nx && nx.classList.contains('row-exp')) { nx.remove(); tr.classList.remove('open'); return; }
    const ps = US_LISTS[tr.dataset.key] || [], cols = tr.children.length;
    const li = ps.map((x, i) => `<li><a href="#splayer/${x.pid}">${esc(x.name)}</a> <span class="team-tag">${x.team}</span> <span class="muted small">${x.vorp != null ? `VORP ${x.vorp.toFixed(2)}` : ''}${x.impact != null ? ` · impact ${sgn(x.impact, 1)}` : ''}${x.mpg != null ? ` · ${x.mpg} min/g` : ''}${x.born ? ` · ${esc(x.born.split(',')[0])}` : ''}</span></li>`).join('');
    tr.insertAdjacentHTML('afterend', `<tr class="row-exp"><td colspan="${cols}"><div class="small muted">All ${ps.length}, best first by projected ${seasonLabel(X_CUR())} VORP (the tab's value measure); click the row again to close.</div><ol class="us-list">${li}</ol></td></tr>`);
    tr.classList.add('open');
  }));
  box.querySelectorAll('table').forEach(t => pageRows(t, 20));
}
async function drawUsBirth(el, N) {
  const ps = N.players.filter(x => x.born_state), stats = {}, cities = {};
  ps.forEach(x => { (stats[x.born_state] = stats[x.born_state] || []).push(x);
    if (x.born_lat != null) { const k = `${x.born_lat},${x.born_lon}`; (cities[k] = cities[k] || { lat: x.born_lat, lon: x.born_lon, title: `${x.born.split(',')[0]}, ${x.born_state}`, players: [] }).players.push(x); } });
  const pins = Object.values(cities).map(c => Object.assign(c, { tip: `<b>${esc(c.title)}</b> · ${c.players.length} born here<br>${c.players.map(x => `${esc(x.name)} <span class="muted">${x.team}</span>`).join('<br>')}` }));
  el.innerHTML = `<h3>Where in the US <span class="muted small">· ${ps.length} US-born players by birth state; ${Object.keys(cities).length} birth cities</span></h3>
    <div class="us-grid"><div class="us-map"></div><div class="us-side">${usStateTable(stats, N.states, 'Birth states, most to least players')}</div></div>`;
  const svg = await usMap(el.querySelector('.us-map'), { stats, pins, states: N.states, pinName: 'birth city', what: 'born there' });
  usLinkRows(el, svg);
}
async function drawUsCollege(el, N) {
  const C = N.colleges || {}, stats = {}, schools = {};
  const ps = N.players.filter(x => x.college && x.college.kind === 'college');
  let nonUS = 0;
  ps.forEach(x => { const names = x.college.name.split(' / ').filter(n => C[n]); if (!names.length) { nonUS++; return; }
    names.forEach(n => (schools[n] = schools[n] || Object.assign({ short: n, players: [] }, C[n])).players.push(x));
    [...new Set(names.map(n => C[n].state))].forEach(s => (stats[s] = stats[s] || []).push(x)); });
  const sc = Object.values(schools).sort((a, b) => b.players.length - a.players.length || a.short.localeCompare(b.short));
  const pins = sc.map(s => ({ lat: s.lat, lon: s.lon, players: s.players, tip: `<b>${esc(s.short)}</b> <span class="muted">${esc(s.full)}, ${esc(s.city)}, ${s.state}</span><br>${s.players.length} player${s.players.length === 1 ? '' : 's'}<br>${usWho(s.players)}` }));
  const n = ps.length - nonUS, other = N.players.filter(x => !x.college || x.college.kind !== 'college').length;
  el.innerHTML = `<h3>US colleges <span class="muted small">· ${n} current players who played college basketball in the US, international-born ones included</span></h3>
    <p class="small muted">A player who transferred counts at every college he played for (and once per state). Colleges are matched to the NCES IPEDS directory. Not on the map: ${other} players with no US college (international pros, G League Ignite, Overtime Elite, prep)${nonUS ? ` and ${nonUS} whose college is outside the US` : ''}.</p>
    <div class="us-grid"><div class="us-map"></div><div class="us-side">${usStateTable(stats, N.states, 'College states, most to least players', 'c')}</div></div>
    <div class="table-wrap" style="margin-top:12px"><table class="us-colleges"><caption class="small muted">Colleges, most to least players</caption><thead><tr><th>#</th><th>College</th><th>State</th><th class="num">Players</th><th class="hide-sm">Best</th></tr></thead><tbody>
    ${sc.map((s, i) => { US_LISTS['k' + s.short] = s.players; return `<tr data-st="${s.state}" data-key="k${esc(s.short)}" class="us-row"><td class="rank">${i + 1}</td><td title="${esc(s.full)}, ${esc(s.city)}">${esc(s.short)}</td><td>${s.state}</td><td class="num strong">${s.players.length}</td><td class="hide-sm"><a href="#splayer/${s.players[0].pid}">${esc(s.players[0].name)}</a></td></tr>`; }).join('')}</tbody></table></div>`;
  const svg = await usMap(el.querySelector('.us-map'), { stats, pins, states: N.states, pinName: 'college', what: 'went to college there' });
  usLinkRows(el, svg);
}

/* ---------- router ---------- */
// Ratings tab: every player this season, his five-man offense / defense role (1-5, Player styles) and season grades, sortable
const ROLE_W = { 1: 'elite', 1.5: 'elite to very good', 2: 'good', 2.5: 'good to OK', 3: 'OK', 3.5: 'OK to below average', 4: 'bad', 4.5: 'bad, close to unplayable', 5: 'has to be hidden' };
const roleCls = n => n == null ? '' : n <= 1.5 ? 'sv-elite' : n <= 2.5 ? 'sv-good' : n <= 3 ? 'sv-mid' : n <= 4 ? 'BAD' : 'VERY_BAD';
async function renderRatings() {
  const view = $('#view');
  const Z = await seasonData(); await perData(); await BIRTHS_P;
  if (!STY_BY) { try { STY_BY = Object.fromEntries((await styIndex()).players.filter(x => x.pid).map(x => [x.pid, x])); } catch (e) { STY_BY = {}; } }
  const M = Z.stat_meta || { games: 0.4, mpg: 12 }, tg = Object.fromEntries(Z.teams.map(t => [t.team, t.games || 0]));
  const all = Z.teams.flatMap(t => t.players).filter(p => p.games > 0);
  const f = state.rat = Object.assign({ q: '', team: '', grp: '', qual: true }, state.rat || {});
  const qual = p => p.games >= Math.max(1, Math.ceil(M.games * (tg[p.team] || 0))) && p.mpg >= M.mpg;
  const gw = v => v == null ? '–' : `${STY_GRADES.find(x => v >= x[0])[1].replace(/^(?!OK)\w+/, w => w.toLowerCase())} (${ordn(v)} pct)`;
  const role = (st, k) => { const i = k === 'o' ? 0 : 1, n = st && st[k === 'o' ? 'ro' : 'rd'], nt = st && st.rn ? st.rn[i] : [];
    if (n == null) return '<td class="num muted" data-v="">–</td>';
    const td = k === 'd' && st.td, rb = (st.rb || [])[i] || [], pm = (st.pm || [])[i], labs = st[k === 'o' ? 'off' : 'def'] || [];
    const tip = [`${k === 'o' ? 'Offense' : 'Defense'} ${n.toFixed(1)} / 5: ${ROLE_W[n]}`,
      `Style grade: this season ${gw(st[k === 'o' ? 'og' : 'dg'])}, career ${gw(rb[1])}${rb[0] != null ? ` → base ${rb[0].toFixed(1)}` : ''}`,
      labs.length ? `This season: ${labs.join(', ')}` : '', k === 'd' && st.types && st.types.length ? `Defender type: ${st.types.map(t => STY_TYPES[t]).join(', ')}` : '',
      pm ? `+/-: ${pm}${k === 'd' && st.drt != null ? ` (team allows ${st.drt} per 100 with him on)` : ''}` : '',
      ...nt.map(x => `Adjusted: ${x}`), td ? `† ${TEAM_D_TIP[td]}` : '', k === 'd' && st.sl ? `* ${slumpTxt(st.sl)}` : ''].filter(Boolean).join('\n');
    return `<td class="num has-tip" data-v="${n}" data-tip="${tipEsc(tip)}"><span class="pill ${roleCls(n)}">${n.toFixed(1)}</span> <span class="small muted">${ROLE_W[n]}</span>${nt.length ? ' <span class="small muted">*</span>' : ''}${td ? ' <span class="small muted">†</span>' : ''}${k === 'd' && st.sl ? ' <span class="slump-star">*</span>' : ''}</td>`; };
  const grade = (g, pct) => `<td data-v="${pct ?? ''}">${g && g !== 'N/A' ? `${gradePill(g)} <span class="small muted">${pct != null ? ordn(pct) : ''}</span>` : '<span class="muted">–</span>'}</td>`;
  const draw = () => {
    const q = f.q.toLowerCase();
    const rows = all.filter(p => (!f.qual || qual(p)) && (!q || p.name.toLowerCase().includes(q)) && (!f.team || p.team === f.team) && (!f.grp || grpOf(p.pid) === f.grp))
      .sort((a, b) => ((STY_BY[a.pid] || {}).rd ?? 9) - ((STY_BY[b.pid] || {}).rd ?? 9) || ((STY_BY[a.pid] || {}).ro ?? 9) - ((STY_BY[b.pid] || {}).ro ?? 9) || b.mpg - a.mpg);
    $('#rat-n').textContent = `${rows.length} players`;
    $('#rat-body').innerHTML = rows.map(p => { const st = STY_BY[p.pid];
      return `<tr class="link" data-href="#splayer/${p.pid}"><td class="name-cell"><a href="#splayer/${p.pid}">${esc(p.name)}</a></td><td><span class="team-tag">${p.team}</span></td><td>${esc((st && st.pos) || '')}</td><td>${grpOf(p.pid) || ''}</td>
        <td class="num">${p.games}</td><td class="num">${p.mpg}</td>${role(st, 'o')}${role(st, 'd')}${grade(p.off_grade, p.off_pct)}${grade(p.def_grade, p.def_pct)}${grade(p.grade, p.grade_pct)}
        <td data-v="${st && st.og != null ? st.og : ''}">${st ? styGrade(st.og) : '–'}</td><td data-v="${st && st.dg != null ? st.dg : ''}">${st ? styGrade(st.dg) : '–'}</td></tr>`; }).join('') || '<tr><td colspan="13" class="muted">No players match.</td></tr>';
    $('#rat-body').querySelectorAll('tr.link').forEach(tr => tr.addEventListener('click', e => { if (!e.target.closest('a')) location.hash = tr.dataset.href; }));
  };
  const teams = [...new Set(all.map(p => p.team))].sort();
  view.innerHTML = `<h2>${seasonLabel(Z.season)} Ratings</h2>
    <p class="lede">Every player this season, with his <b>five-man role</b> on each end from <a href="#styles">Player styles</a> (1 = leads a unit, 5 = has to be hidden; last season's and overall style grades, adjusted for his defensive tools and holes, slow tools and +/-; hover any rating for its grades, labels and +/-; * = adjusted for tools, holes or +/-; † = elite defensive +/- that his own defense doesn't back up; <span class="slump-star">*</span> in red = playing far below his own defensive trend this season), his season <b>Offense / Defense / Grade</b> from the box scores (with league percentile), and his this-season <b>style</b> grades on each end. Click a column to sort (defense role, then offense role, by default); click a player for his page.</p>
    <div class="toolbar"><input id="rat-q" type="search" placeholder="Search players" value="${esc(f.q)}">
      <select id="rat-team"><option value="">All teams</option>${teams.map(t => `<option${t === f.team ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <select id="rat-grp"><option value="">All positions</option>${['guard', 'wing', 'big'].map(g => `<option value="${g}"${g === f.grp ? ' selected' : ''}>${g}s</option>`).join('')}</select>
      <label class="small"><input id="rat-qual" type="checkbox"${f.qual ? ' checked' : ''}> qualified only (${Math.round(100 * M.games)}%+ of team games, ${M.mpg}+ min/g)</label> <span id="rat-n" class="small muted"></span></div>
    <div class="table-wrap"><table class="ratings-table"><thead><tr><th>Player</th><th>Team</th><th>Pos</th><th>Group</th><th class="num">Games</th><th class="num">Min / g</th>
      <th class="num" title="Five-man offense role, 1-5 (lower is better)">Offense role</th><th class="num" title="Five-man defense role, 1-5 (lower is better)">Defense role</th>
      <th title="Season offense grade (box score)">Off grade</th><th title="Season defense grade (box score)">Def grade</th><th title="Season grade (box score)">Grade</th><th title="This season's offense style grade">Style O</th><th title="This season's defense style grade">Style D</th></tr></thead><tbody id="rat-body"></tbody></table></div>`;
  draw();
  $('#rat-q').addEventListener('input', e => { f.q = e.target.value; draw(); });
  $('#rat-team').addEventListener('change', e => { f.team = e.target.value; draw(); });
  $('#rat-grp').addEventListener('change', e => { f.grp = e.target.value; draw(); });
  $('#rat-qual').addEventListener('change', e => { f.qual = e.target.checked; draw(); });
  sortableTables(view, '.ratings-table'); dataTips();
}
// ---- Trade Options tab: every team's players other teams want, and the plausible two-way trades (salary-legal, with filler
// from players out of the rotation and picks to even out the value) ----
let DEMAND = null;
async function demandData() { if (!DEMAND) { try { DEMAND = await getJSON('data/styles/demand.json'); } catch (e) { DEMAND = { players: [] }; } } return DEMAND; }
const demandOf = pid => { const d = DEMAND && DEMAND.players.find(x => x.pid === pid); return d ? d.n : 0; };
const TRADE_PICKS = [[10, null], [20, 'a second-round pick'], [30, 'two second-round picks'], [45, 'a protected first-round pick (top-10 protected) or three second-round picks'],
  [60, 'a first-round pick'], [Infinity, 'a first-round pick and a second-round pick']];
const TV = { prior: 40, k: 400, washed: 10, out: 20, young: 25, old: 34, age: 5, cheap: 3e6, repl: 30, rental: 5 };
function tradeValue(p) {   // what a team gives up or gets, on this season's form
  // grade percentile shrunk toward an average player (40th) by minutes: ~140 min counts about a quarter, ~700 about two thirds
  const m = (p.games || 0) * (p.mpg || 0), w = m / (m + TV.k);
  const r = SALBY[p.pid], c = r && r.contract, st = STY_BY && STY_BY[p.pid], fl = (st && st.flags) || [];
  let v = w * (p.grade_pct ?? TV.prior) + (1 - w) * trackPrior(p.pid);   // a short season leans on his track record, not a blank 40th
  if (fl.includes('washed')) v -= TV.washed;   // flagged washed up / should be out of the league
  if (fl.includes('out')) v -= TV.out;
  const age = r && r.age; if (age != null) v += age <= TV.young ? TV.age : age >= TV.old ? -TV.age : 0;
  v += tradeDemand(p.pid).bonus;   // in demand: best-complement lists and how many teams want him
  v += c ? 0.5 * Math.max(-20, Math.min(20, c.total_diff || 0)) : 0;   // plus a bit for a team-friendly contract, minus for an overpaid one
  // a rental: a free agent after this season (his deal ends, or he is expected to opt out: Ryan Rollins) gives the buyer half a season, then nothing
  if (c && c.free_agent) v -= TV.rental;
  if (sellerVet(p) === 'control') v += SELLER.adj;   // a losing team doesn't have to sell a vet it controls for years, so buyers pay up
  // a cheap expiring deal (a minimum, a post-buyout signing) can just be waived: he is never worth less than a freely available player, so moving him isn't a salary dump anyone pays for
  // an expiring deal of any size costs the taker nothing past this season: never below a freely available player either (Kyle Kuzma)
  return c && c.free_agent ? Math.max(TV.repl, v) : v;
}
const TRACK = { min: 500, k: 600 };   // track record: the preseason projection (last two seasons' BPM, plus development), as a percentile of 500+ minute players
let BPM_SORTED = null;
function trackPct(pid) {   // {pct, w} or null: w grows with projected minutes (1,760 min ~ .75; 480 ~ .45)
  const r = SALBY[pid]; if (!r || r.bpm == null || !r.mp) return null;
  if (!BPM_SORTED) BPM_SORTED = Object.values(SALBY).filter(x => x.bpm != null && x.mp >= TRACK.min).map(x => x.bpm).sort((a, b) => a - b);
  const below = BPM_SORTED.filter(b => b < r.bpm).length;
  return { pct: 100 * below / Math.max(1, BPM_SORTED.length), w: r.mp / (r.mp + TRACK.k) };
}
const TRACK_YOUNG = 23;   // 23 and under: still developing, so a weak track record doesn't drag a breakout season down (it can only help)
const trackPrior = pid => { const t = trackPct(pid); if (!t) return TV.prior; const v = TV.prior + t.w * (t.pct - TV.prior), a = SALBY[pid] && SALBY[pid].age;
  return a != null && a <= TRACK_YOUNG ? Math.max(TV.prior, v) : v; };
// an in-demand player costs more once a pick is owed: on 4+ best-complement lists at least two seconds, on 15+ at least a protected first
// (only when the side getting him already gets the better end, a gap of 10+; a return of equal or better value still needs no pick: Brice Sensabaugh)
const DEMAND_FLOOR = [[15, 30], [4, 20]];
function pickFor(gap, got) {   // got: the players the side sending the pick receives
  let g = Math.abs(gap); if (g < TRADE_PICKS[0][0]) return null;
  const n = Math.max(0, ...got.map(z => demandOf((z.p || z).pid)));
  const f = DEMAND_FLOOR.find(r => n >= r[0]); if (f) g = Math.max(g, f[1]);
  return TRADE_PICKS.find(r => g < r[0])[1];
}
let SUITORS = {};   // pid -> how many teams have him on their who-could-help list (set by allFits)
function tradeDemand(pid) {   // best-complement lists: up to +10 on a log scale (1 list +1.4, 5 +3.6, 28 +6.7, 75 +8.6); each extra suitor +2, up to +6
  const n = demandOf(pid), k = SUITORS[pid] || 0, a = Math.min(10, 2 * Math.log(1 + n)), b = Math.min(6, 2 * Math.max(0, k - 1));
  return { n, k, bonus: a + b };
}
const sideValue = L => { const v = L.map(x => tradeValue(x.p)).sort((a, b) => b - a); return v.length ? v[0] + 0.25 * v.slice(1).reduce((u, w) => u + w, 0) : 0; };
const FILL = { mpg: 12, sal: 15e6, track: 70 };   // never ballast: a proven player who is barely playing (hurt) — a 70th-percentile+ track record (Kon Knueppel)
function fillers(Z, team, used) {   // salary ballast: end-of-bench players (under 12 min/g) on $15M or less, never an injured starter
  const t = Z.teams.find(o => o.team === team); if (!t) return [];
  return t.players.filter(p => !used.has(p.pid) && SALBY[p.pid] && SALBY[p.pid].contract && !staleDeal(p) && !waivedOut(p) && p.mpg < FILL.mpg && SALBY[p.pid].contract.salary <= FILL.sal && trackPrior(p.pid) < FILL.track)
    .map(p => ({ p, sal: SALBY[p.pid].contract.salary, min: (p.games || 0) * (p.mpg || 0) })).sort((a, b) => a.min - b.min || a.sal - b.sal);   // the least-used first (Bronny James before Adou Thiero)
}
function planTrade(Z, t, o, get, give) {   // t gets `get` (o's players), o gets `give` (t's players); the best plausible version or null
  const opts = [];
  get.forEach(a => give.forEach(b => opts.push([[a], [b]])));
  if (get.length > 1 || give.length > 1) { opts.push([get, give]); get.forEach(a => opts.push([[a], give])); give.forEach(b => opts.push([get, [b]])); }
  let best = null;
  opts.forEach(([A, B]) => {
    const sa = A.map(salOf), sb = B.map(salOf); if (sa.includes(null) || sb.includes(null)) return;
    let x = sa.reduce((u, v) => u + v, 0), y = sb.reduce((u, v) => u + v, 0), fa = [], fb = [];
    if (!salOk(x, y)) {   // the side sending less salary adds out-of-rotation players until it matches (up to 2)
      const oLow = x < y, used = new Set([...A, ...B].map(z => z.p.pid));   // x: what o sends (A), y: what t sends (B)
      const pool = fillers(Z, oLow ? o.team : t.team, used), cur = Math.min(x, y), need = Math.max(x, y), tries = [];
      pool.forEach(f => tries.push([f])); pool.forEach((f, i) => pool.slice(i + 1).forEach(g => tries.push([f, g])));
      const hit = tries.find(L => salOk(cur + L.reduce((u, z) => u + z.sal, 0), need));
      if (!hit) return;
      const add = hit.reduce((u, z) => u + z.sal, 0);
      if (oLow) { fa = hit; x += add; } else { fb = hit; y += add; }
    }
    const gap = sideValue(A) - sideValue(B);   // > 0: t gets more value, so t adds picks
    const fit = Math.min(...A.map(z => z.match), ...B.map(z => z.match));
    const cand = { A, B, x, y, fa, fb, gap, fit, n: fa.length + fb.length + A.length + B.length };
    if (!best || cand.n < best.n || (cand.n === best.n && (cand.fit > best.fit + 5 || (Math.abs(cand.fit - best.fit) <= 5 && Math.abs(cand.gap) < Math.abs(best.gap))))) best = cand; });
  if (!best) return null;
  const pick = pickFor(best.gap, best.gap > 0 ? best.A : best.B);
  best.pick = pick ? { from: best.gap > 0 ? t.team : o.team, to: best.gap > 0 ? o.team : t.team, what: pick } : null;
  return best;
}
const CONTENDER = { pct: 0.62, games: 15, keep: 'B' };   // a real top team right now (about a 51-win pace or better)
const isContender = (Z, team) => { const t = Z.teams.find(o => o.team === team); const g = t ? t.w + t.l : 0; return g >= CONTENDER.games && t.w / g >= CONTENDER.pct; };
// a contender won't move a player grading B or better: he is off the block
const offBlock = (Z, p) => isContender(Z, p.team) && p.grade && p.grade !== 'N/A' && gAtLeast(p.grade, CONTENDER.keep);
// a free agent who signs can't be traded until Dec 15 or 3 months after signing, whichever is later: past the deadline = not this season (Kevin Porter Jr., Nov 25)
const SIGN = { months: 3, deadline: { 2027: '2027-02-04' } };   // deadline: about the first Thursday of February
const tradeDeadline = Z => SIGN.deadline[Z.season] || `${Z.season}-02-05`;
function signLock(Z, p) {   // {signed, eligible} when his new deal with his current team can't be traded before the deadline
  const r = SALBY[p.pid], s = r && r.signed; if (!s || s.team !== p.team) return null;
  const d = new Date(s.date + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + SIGN.months);
  const e = d.toISOString().slice(0, 10), dec = `${Z.season - 1}-12-15`, eligible = e > dec ? e : dec;
  return eligible > tradeDeadline(Z) ? { signed: s.date, eligible } : null;
}
// waived by his team since signing there: not on the roster any more (Mason Plumlee)
const waivedOut = p => { const r = SALBY[p.pid], w = r && r.waived; return !!(w && w.team === p.team && (!r.signed || r.signed.team !== p.team || r.signed.date <= w.date)); };
// the contract on file is with a team that waived him: dead money there, not what his new team pays (Gary Trent Jr.: Milwaukee's $15.2M, now with Portland)
const staleDeal = p => { const r = SALBY[p.pid], w = r && r.waived; return !!(w && w.team === r.team && r.team !== p.team); };
const CORNER = 100;   // trade value 100+ (Jokić, Barnes, Cade, SGA...): a franchise cornerstone isn't shopped, unless his team is a seller
const cornerstone = p => !SELLERS.has(p.team) && tradeValue(p) >= CORNER;
const unavailable = (Z, p) => offBlock(Z, p) || !!signLock(Z, p) || waivedOut(p) || cornerstone(p);
// really bad teams sell: a veteran (27+) grading B or better, or on an expiring deal grading C or better, is on the market
const SELLER = { pct: 0.30, games: 15, age: 27, minG: 10, grade: 'B', rental: 'C', adj: 5 };
let SELLERS = new Set();
const sellers = Z => (SELLERS = new Set(Z.teams.filter(t => t.w + t.l >= SELLER.games && t.w / (t.w + t.l) <= SELLER.pct).map(t => t.team)));
function sellerVet(p) {   // 'rental' (expiring) / 'control' (2+ years left) / null
  if (!p || !SELLERS.has(p.team) || (p.games || 0) < SELLER.minG || !p.grade || p.grade === 'N/A') return null;
  const r = SALBY[p.pid], c = r && r.contract; if (!c || !r.age || r.age < SELLER.age) return null;
  if (gAtLeast(p.grade, SELLER.grade)) return c.free_agent ? 'rental' : 'control';
  return c.free_agent && gAtLeast(p.grade, SELLER.rental) ? 'rental' : null;
}
// a toxic contract on a struggling player: his team would pay to move him
const dumpable = p => { const c = SALBY[p.pid] && SALBY[p.pid].contract; return !!(c && !staleDeal(p) && c.tag === 'Toxic contract' && p.grade && p.grade !== 'N/A' && !gAtLeast(p.grade, 'B-') && (p.grade_pct ?? 100) < 50); };
const SHOP = { suitors: 3, minFit: 45, dumpFit: 35, core: 3 };   // a team paid in picks to take a dump needs less of a fit
function shopIdeas(Z, F, p, dump) {   // his best-fitting suitors (fit 45+) and what each would send back
  const val = tradeValue(p), sal = SALBY[p.pid].contract.salary, out = [];
  const suit = Z.teams.filter(o => o.games && o.team !== p.team && F[o.team] && F[o.team].ALL && (dump || !SELLERS.has(o.team)))   // another seller doesn't buy veterans (it can take a dump for picks)
    .map(o => ({ o, x: F[o.team].ALL.find(y => y.p.pid === p.pid) }))
    .filter(q => q.x && q.x.match >= (dump ? SHOP.dumpFit : SHOP.minFit)).sort((a, b) => b.x.match - a.x.match);
  for (const { o, x } of suit) { if (out.length >= SHOP.suitors) break;
    const core = new Set([...o.players].sort((a, b) => b.games * b.mpg - a.games * a.mpg).slice(0, SHOP.core).map(q => q.pid));   // his three biggest-minute players stay
    let pool = o.players.filter(q => !core.has(q.pid) && SALBY[q.pid] && SALBY[q.pid].contract && !staleDeal(q) && !unavailable(Z, q)).map(q => ({ p: q, sal: SALBY[q.pid].contract.salary }));
    // salary going back is only players the buyer values below average (expiring deals first): a seller wants picks and cap room, not veterans,
    // and a team taking a dump gets paid in picks; the picks settle the value gap either way
    pool = pool.filter(z => tradeValue(z.p) < TV.prior);
    const exp = pool.filter(z => (SALBY[z.p.pid].contract.years_left ?? 9) <= 1);
    const tries = L => { const T = [];   // up to three players (a big salary)
      L.forEach(a => T.push([a])); L.forEach((a, i) => L.slice(i + 1).forEach((b, j) => { T.push([a, b]); L.slice(i + j + 2).forEach(c => T.push([a, b, c])); }));
      return T.filter(K => salOk(sal, K.reduce((u, z) => u + z.sal, 0))); };
    // expiring money first: the seller wants cap room, and a dump is about getting off the years
    let T = tries(exp); if (!T.length) T = tries(pool);
    let best = null;
    T.forEach(K => { const gap = val - sideValue(K); if (!best || K.length < best.K.length || (K.length === best.K.length && Math.abs(gap) < Math.abs(best.gap))) best = { K, gap }; });
    if (!best) continue;
    const pk = pickFor(best.gap, best.gap > 0 ? [p] : best.K);   // gap > 0: the buyer gets more, so the buyer adds picks
    best.pick = pk ? { from: best.gap > 0 ? o.team : p.team, to: best.gap > 0 ? p.team : o.team, what: pk } : null;
    out.push(Object.assign(best, { o, match: x.match, y: best.K.reduce((u, z) => u + z.sal, 0) }));
  }
  return out;
}
function tradesFor(Z, t, F) {
  const wanted = {}, deals = [];
  Z.teams.filter(o => o.games && o.team !== t.team && F[o.team]).forEach(o => {
    const theirs = [...F[o.team].C, ...F[o.team].H].filter(x => x.p.team === t.team && !x.hist && !unavailable(Z, x.p));
    theirs.forEach(x => (wanted[x.p.pid] = wanted[x.p.pid] || { x, by: [] }).by.push({ team: o.team, match: x.match }));
    const ours = F[t.team] ? [...F[t.team].C, ...F[t.team].H].filter(x => x.p.team === o.team && !x.hist && !unavailable(Z, x.p)) : [];
    if (theirs.length && ours.length) { const d = planTrade(Z, t, o, ours, theirs); if (d) deals.push(Object.assign(d, { o })); } });
  return { W: Object.values(wanted).sort((a, b) => b.by.length - a.by.length || b.x.match - a.x.match), deals: deals.sort((a, b) => b.fit - a.fit) };
}
const pickPill = k => ` <span class="pill sv-elite" title="${k.from} gives up the pick; ${k.to} receives it">+ receives ${esc(k.what)} from ${k.from}</span>`;
function needsLine(Z, t, F) {   // what the team is short of: box-score categories in the league's bottom 10, and style needs (the biggest count in the fit)
  const f = F[t.team], T = f && f.T, TN = NEEDS && NEEDS.fams.length && teamNeeds(Z)[t.team];
  const box = f && f.bad ? f.bad.map(c => `${esc(c[1])} <span class="muted">${ordinal(T[c[0]].rank)}</span>`) : [];
  const sty = TN && TN.deficits ? TN.deficits.map((x, n) => `${n < NEED_TOP ? '<b>' : ''}${esc(x.f.label)}${n < NEED_TOP ? '</b>' : ''} <span class="muted">${ordinal(x.rank)}</span>`) : [];
  if (!box.length && !sty.length) return '<p class="small muted">Needs: none in the league\'s bottom 10.</p>';
  return `<p class="small trade-needs"><b>Needs</b> <span class="muted">(league rank of 30)</span>: ${box.length ? `box score: ${box.join(', ')}` : ''}${box.length && sty.length ? ' · ' : ''}${sty.length ? `style: ${sty.join(', ')}` : ''}</p>`;
}
function ringList(R, me) {   // three-team rings; `me` (a team) is listed first
  const nm = p => `<a href="#splayer/${p.pid}">${esc(p.name)}</a>`;
  const gr = p => p.grade && p.grade !== 'N/A' ? `${gradePill(p.grade)} <span class="muted small">${p.grade_pct != null ? ordn(p.grade_pct) : ''}</span>` : '<span class="muted small">no grade</span>';
  const order = r => { const i = me ? r.legs.findIndex(l => l.team === me) : 0; return [...r.legs.slice(i), ...r.legs.slice(0, i)]; };
  return `<ul class="small trade-list">${R.map(r => `<li>${order(r).map(l => `<b><a href="#season/${l.team}"><span class="team-tag">${l.team}</span></a> gets</b> ${nm(l.gets.p)} ${gr(l.gets.p)} <span class="muted">${money(salOf(l.gets))}, ${Math.round(l.gets.match)}% fit, from ${l.from}</span>${r.picks.filter(k => k.to === l.team).map(pickPill).join('')} <span class="muted">· sends ${esc(l.sends.p.name)} (${money(salOf(l.sends))})${r.picks.filter(k => k.from === l.team).map(k => ` and ${esc(k.what)} to ${k.to}`).join('')} · value ${l.net >= 0 ? '+' : ''}${l.net.toFixed(0)}</span>`).join('<br>')}
      <br>${r.picks.length ? r.picks.map(k => `<span class="pill sv-mid">Pick: <b>${k.from}</b> sends ${esc(k.what)} → <b>${k.to}</b></span>`).join(' ') : '<span class="muted">Even on value (no team gains 10+): no picks.</span>'}</li>`).join('')}</ul>`;
}
const fmtDay = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const MKT_WHY = { rental: 'expiring vet on a losing team: a rental the team should move before he walks, so buyers pay less', control: 'vet under contract on a losing team: the team doesn\'t have to sell, so buyers pay up', dump: 'toxic contract and struggling: the team would pay to move him' };
function market(Z, F) {   // every team's On-the-market players with their ideas, once per render: {team: [{p, kind, c, I}]}
  if (Z._market && Z._marketF === F) return Z._market;
  const M = {};
  Z.teams.filter(t => t.games && F[t.team]).forEach(t => {
    const listed = new Set(tradesFor(Z, t, F).deals.flatMap(d => d.B.map(z => z.p.pid))), sv = SELLERS.has(t.team);
    M[t.team] = t.players.filter(p => !unavailable(Z, p) && !staleDeal(p) && SALBY[p.pid] && SALBY[p.pid].contract)
      .map(p => ({ p, kind: dumpable(p) ? 'dump' : sv && !listed.has(p.pid) ? sellerVet(p) : null })).filter(x => x.kind)
      .map(x => Object.assign(x, { c: SALBY[x.p.pid].contract, I: shopIdeas(Z, F, x.p, x.kind === 'dump') })); });
  Z._marketF = F; return (Z._market = M);
}
function ideaHtml(d, x, seller, nm, gr, head) {   // one On-the-market idea: what each side gets, the picks on the receiving side, and who pays whom
  const { p, c } = x;
  return `<div class="shop-idea">${head}
    <br><b><a href="#season/${d.o.team}"><span class="team-tag">${d.o.team}</span></a> gets</b> ${nm(p)} ${gr(p)} <span class="muted">${money(c.salary)}, ${c.years_left} year${c.years_left === 1 ? '' : 's'} left</span>${d.pick && d.pick.to === d.o.team ? pickPill(d.pick) : ''}
    <br><b><a href="#season/${seller}"><span class="team-tag">${seller}</span></a> gets</b> ${d.K.map(z => `${nm(z.p)} ${gr(z.p)} <span class="muted">${money(z.sal)}</span>`).join(' + ')}${d.pick && d.pick.to === seller ? pickPill(d.pick) : ''}
    <br><span class="muted">Salaries ${money(c.salary)} ↔ ${money(d.y)}.</span> ${d.pick ? `<span class="pill sv-mid">Pick: <b>${d.pick.from}</b> sends ${esc(d.pick.what)} → <b>${d.pick.to}</b></span> <span class="muted">(${d.pick.to === seller ? `${d.o.team} pays for getting the better player` : `${seller} pays ${d.o.team} to take on the contract`})</span>` : '<span class="muted">Even on value: no picks.</span>'}</div>`;
}
function shopBlock(Z, t, F, nm, gr, dm) {   // a losing team's veterans not already in a plausible trade, and toxic contracts the team would pay to move, with ideas
  const L = market(Z, F)[t.team] || [], sv = SELLERS.has(t.team);
  if (!L.length) return '';
  return `<h4>On the market (${L.length}) <span class="muted small">· ${sv ? `${t.w}-${t.l}: a seller; ` : ''}ideas with his best-fitting suitors (fit ${SHOP.minFit}%+, ${SHOP.dumpFit}%+ for a salary dump); a suitor keeps its three biggest-minute players and sends back only players it values below average (expiring deals first) as salary, with picks settling the value: a buyer pays picks for a good player, a team taking a salary dump is paid in picks</span></h4>
    <ul class="small trade-list">${L.map(x => { const { p, kind, c, I } = x;
      return `<li>${nm(p)} ${gr(p)} <span class="muted">${money(c.salary)}, ${c.years_left} year${c.years_left === 1 ? '' : 's'} left, age ${SALBY[p.pid].age}</span> <span class="pill ${kind === 'dump' ? 'VERY_BAD' : 'sv-mid'} small">${kind === 'dump' ? 'Salary dump' : kind === 'rental' ? 'Rental' : 'Under contract'}</span>${dm(p.pid)} <span class="muted">${MKT_WHY[kind]}</span>
        ${I.length ? I.map((d, n) => ideaHtml(d, x, t.team, nm, gr, `<b>Idea ${n + 1}</b> <span class="muted">(${d.o.team}: ${Math.round(d.match)}% fit)</span>`)).join('') : `<br><span class="muted">No suitor fits him at ${kind === 'dump' ? SHOP.dumpFit : SHOP.minFit}%+ with matching salary right now.</span>`}</li>`; }).join('')}</ul>`;
}
function takeBlock(Z, t, F, nm, gr) {   // the other side: other teams' salary dumps this team could take on (paid in picks) and sellers' veterans it could buy
  const M = market(Z, F), dump = [], buy = [];
  Object.entries(M).forEach(([team, L]) => L.forEach(x => x.I.forEach(d => { if (d.o.team === t.team) (x.kind === 'dump' ? dump : buy).push({ team, x, d }); })));
  if (!dump.length && !buy.length) return '';
  const li = L => `<ul class="small trade-list">${L.map(({ team, x, d }) => `<li>${ideaHtml(d, x, team, nm, gr, `From <a href="#season/${team}"><span class="team-tag">${team}</span></a>: ${nm(x.p)} <span class="muted">(${Math.round(d.match)}% fit for ${t.team})</span>`)}</li>`).join('')}</ul>`;
  return `${dump.length ? `<h4>Salary dumps it could take on (${dump.length}) <span class="muted small">· other teams' toxic contracts that fit ${t.team} at ${SHOP.dumpFit}%+, with what ${t.team} sends back and the picks it would be paid (also listed under the dumping team's On the market)</span></h4>${li(dump)}` : ''}
    ${buy.length ? `<h4>Sellers' veterans it could buy (${buy.length}) <span class="muted small">· losing teams' veterans that fit ${t.team} at ${SHOP.minFit}%+</span></h4>${li(buy)}` : ''}`;
}
function tradeBlock(Z, t, F, head = true) {   // one team's trade options and plausible trades (Trade Options tab and team pages)
  const nm = p => `<a href="#splayer/${p.pid}">${esc(p.name)}</a>`;
  const gr = p => p.grade && p.grade !== 'N/A' ? `${gradePill(p.grade)} <span class="muted small">${p.grade_pct != null ? ordn(p.grade_pct) : ''}</span>` : '<span class="muted small">no grade</span>';
  const dm = pid => { const n = demandOf(pid), k = SUITORS[pid] || 0;
    return (n ? ` <span class="pill sv-good small" title="Listed among the best complements (best fits now) of ${n} player${n === 1 ? '' : 's'} this season">in ${n} best-complement list${n === 1 ? '' : 's'}</span>` : '')
      + (k > 1 ? ` <span class="pill sv-mid small" title="On ${k} teams' who-could-help lists">wanted by ${k} teams</span>` : ''); };
  const pickIn = (d, team) => d.pick && d.pick.to === team ? pickPill(d.pick) : '';
  const filler = L => L.length ? ` + ${L.map(z => `${nm(z.p)} <span class="muted">${money(z.sal)}, filler</span>`).join(' + ')}` : '';
  const { W, deals } = tradesFor(Z, t, F);
  const R = (Z._rings = Z._rings || threeTeams(Z, F)).filter(r => r.legs.some(l => l.team === t.team));
    return `<section class="trade-team">${head ? `<h3><a href="#season/${t.team}"><span class="team-tag">${t.team}</span> ${esc(t.team_name)}</a></h3>` : ''}
      ${needsLine(Z, t, F)}
      ${(L => L.length ? `<p class="small muted">Franchise cornerstones (trade value ${CORNER}+), not shopped: ${L.map(p => esc(p.name)).join(', ')}.</p>` : '')(t.players.filter(cornerstone))}
      ${(L => L.length ? `<p class="small"><span class="pill sv-mid">Not tradeable this season</span> ${L.map(([p, k]) => `${nm(p)} <span class="muted">(signed ${fmtDay(k.signed)}: a new signing can't be traded until ${fmtDay(k.eligible)}, after the ~${fmtDay(tradeDeadline(Z))} deadline)</span>`).join(', ')}</p>` : '')(t.players.filter(p => !waivedOut(p)).map(p => [p, signLock(Z, p)]).filter(x => x[1]))}
      ${(L => L.length ? `<p class="small muted">Waived, off the roster: ${L.map(p => `${nm(p)} (${fmtDay(SALBY[p.pid].waived.date)})`).join(', ')}.</p>` : '')(t.players.filter(waivedOut))}
      ${R.length ? `<h4>Three-team trades (${R.length})</h4>${ringList(R, t.team)}` : ''}
      ${isContender(Z, t.team) ? `<p class="small"><span class="pill sv-elite">Contender</span> <span class="muted">${t.w}-${t.l}: a top team right now, so players grading ${CONTENDER.keep} or better are kept off the block${(k => k.length ? ` (${k.map(p => esc(p.name)).join(', ')})` : '')(t.players.filter(p => offBlock(Z, Object.assign({ team: t.team }, p))))}.</span></p>` : ''}
      ${shopBlock(Z, t, F, nm, gr, dm)}
      ${takeBlock(Z, t, F, nm, gr)}
      <h4>Trade options (${W.length}) <span class="muted small">· his players on other teams' "who could help" lists</span></h4>
      ${W.length ? `<ul class="small">${W.map(w => `<li>${nm(w.x.p)} ${gr(w.x.p)} ${salTxt(w.x)} <span class="muted">(${esc(w.x.tags.join(', '))})</span>${dm(w.x.p.pid)}: wanted by ${w.by.sort((a, b) => b.match - a.match).map(b => `<a href="#season/${b.team}"><span class="team-tag">${b.team}</span></a> ${Math.round(b.match)}%`).join(' · ')}</li>`).join('')}</ul>` : '<p class="muted small">None on another team\'s list right now.</p>'}
      <h4>Plausible trades (${deals.length})</h4>
      ${deals.length ? `<ul class="small trade-list">${deals.map(d => `<li><b><span class="team-tag">${t.team}</span> gets</b> ${d.A.map(z => `${nm(z.p)} ${gr(z.p)} <span class="muted">${money(salOf(z))}, ${Math.round(z.match)}% fit</span>${dm(z.p.pid)}`).join(' + ')}${filler(d.fa)}${pickIn(d, t.team)}
          <br><b><a href="#season/${d.o.team}"><span class="team-tag">${d.o.team}</span></a> gets</b> ${d.B.map(z => `${nm(z.p)} ${gr(z.p)} <span class="muted">${money(salOf(z))}, ${Math.round(z.match)}% fit</span>${dm(z.p.pid)}`).join(' + ')}${filler(d.fb)}${pickIn(d, d.o.team)}
          <br><span class="muted">Salaries ${money(d.x)} ↔ ${money(d.y)}.</span> ${d.pick ? `<span class="pill sv-mid">Pick: <b>${d.pick.from}</b> sends ${esc(d.pick.what)} → <b>${d.pick.to}</b></span> <span class="muted">(${d.pick.from} gets the better end on value, gap ${Math.abs(d.gap).toFixed(0)}, so ${d.pick.from} gives up the pick and ${d.pick.to} receives it)</span>` : '<span class="muted">Even on value (gap under 10): no picks.</span>'}</li>`).join('')}</ul>` : '<p class="muted small">No plausible two-way trades right now.</p>'}</section>`;
}
const RING = { perTeam: 3 };
function threeTeams(Z, F) {   // A gets x from B, B gets y from C, C gets z from A: each player is on his new team's who-could-help list, and each team's salaries match
  const want = {};
  Z.teams.forEach(a => { if (!F[a.team]) return; want[a.team] = {};
    F[a.team].C.filter(x => !x.hist && !unavailable(Z, x.p) && salOf(x) != null).forEach(x => (want[a.team][x.p.team] = want[a.team][x.p.team] || []).push(x)); });
  const two = new Set(); Object.keys(want).forEach(a => Object.keys(want[a]).forEach(b => { if (want[b] && want[b][a]) two.add([a, b].sort().join('-')); }));
  const res = [];
  for (const a of Object.keys(want)) for (const b of Object.keys(want[a])) for (const c of Object.keys(want[b] || {})) {
    if (c === a || !(want[c] || {})[a] || !(a < b && a < c)) continue;
    const fresh = [[a, b], [b, c], [c, a]].filter(([p, q]) => !two.has([p, q].sort().join('-'))).length;
    if (!fresh) continue;   // every pair could already do it two-way
    for (const x of want[a][b]) for (const y of want[b][c]) for (const z of want[c][a]) {
      if (!salOk(salOf(x), salOf(z)) || !salOk(salOf(y), salOf(x)) || !salOk(salOf(z), salOf(y))) continue;
      const legs = [{ team: a, gets: x, from: b, sends: z }, { team: b, gets: y, from: c, sends: x }, { team: c, gets: z, from: a, sends: y }];
      legs.forEach(l => { l.net = tradeValue(l.gets.p) - tradeValue(l.sends.p); });
      res.push({ legs, fresh, fit: Math.min(x.match, y.match, z.match), spread: Math.max(...legs.map(l => l.net)) - Math.min(...legs.map(l => l.net)) });
    } }
  res.sort((p, q) => q.fit - p.fit || p.spread - q.spread);
  const nT = {}, usedP = new Set(), out = [];
  res.forEach(r => {   // up to 3 per team, each player once
    if (r.legs.some(l => (nT[l.team] || 0) >= RING.perTeam || usedP.has(l.gets.p.pid))) return;
    r.legs.forEach(l => { nT[l.team] = (nT[l.team] || 0) + 1; usedP.add(l.gets.p.pid); });
    const loser = r.legs.reduce((u, l) => l.net < u.net ? l : u);   // picks flow from the teams that gain clearly to the one that gives up the most
    r.picks = r.legs.filter(l => l !== loser && l.net >= TRADE_PICKS[0][0]).map(l => ({ from: l.team, to: loser.team, what: pickFor(l.net, [l.gets]), net: l.net }));
    out.push(r); });
  return out;
}
function ringBlock(rings) {   // all rings, on top of the Trade Options tab
  return `<section class="trade-team"><h3>Three-team ideas (${rings.length})</h3>
    <p class="muted small">Each team gets a player on its own <a href="#season">who could help</a> list from one partner and sends a player the third team wants; salaries match for every team, and at least one of the three pairs couldn't do it as a two-way deal (neither wants a player from the other). Ranked by the lowest of the three fits; up to ${RING.perTeam} per team, each player once. Picks: a team that gains ${TRADE_PICKS[0][0]}+ on value (same scale as below) sends a pick to the team that gives up the most. Each team's rings are also listed under its own header.</p>
    ${rings.length ? ringList(rings) : '<p class="muted small">None right now.</p>'}</section>`;
}
const allFits = Z => { sellers(Z); const F = {}; Z.teams.filter(o => o.games).forEach(o => { F[o.team] = fitCandidates(Z, o); });
  SUITORS = {}; Object.values(F).forEach(f => f && new Set(f.C.filter(x => !x.hist).map(x => x.p.pid)).forEach(pid => { SUITORS[pid] = (SUITORS[pid] || 0) + 1; }));
  return F; };
async function renderTrades(sel) {
  const view = $('#view');
  const Z = await seasonData(); await fantasyData(); await perData(); await BIRTHS_P;
  if (!STY_BY) { try { STY_BY = Object.fromEntries((await styIndex()).players.filter(x => x.pid).map(x => [x.pid, x])); } catch (e) { STY_BY = {}; } }
  await needsData(); await demandData();
  const F = allFits(Z);
  const teams = [...Z.teams].filter(o => o.games && (!sel || o.team === sel)).sort((a, b) => a.team_name.localeCompare(b.team_name));
  view.innerHTML = `<h2>${seasonLabel(Z.season)} Trade Options</h2>
    <p class="lede">For each team: its <b>trade options</b> (its players on other teams' <a href="#season">who could help</a> lists, with each team's match) and its <b>plausible trades</b> (both teams want a player of the other's, and it works on salary: the bigger side within 125% of the smaller plus $250K, with up to two end-of-bench players, under 12 min/g on $15M or less, added as filler when needed). When one side gets clearly more value (this season's grade percentile, pulled toward his track record by how few minutes it rests on (about a quarter weight at 140 minutes, two thirds at 700); the track record is his preseason projection (the last two seasons' BPM) as a percentile, itself pulled toward an average player's when it rests on few minutes, and for players 23 or younger it can only help, minus 10 for a washed-up flag and 20 for should-be-out-of-the-league, plus 5 for 25 or younger and minus 5 for 34 or older, plus demand (up to +10 for how many best-complement lists he is in, on a log scale, and +2 for each team beyond the first that wants him, up to +6), and plus or minus a little for a team-friendly or overpaid contract; the best player counts fully, others a quarter), that side sends picks to the other (shown in the receiving team's line and as "Pick: X sends ... → Y"): a gap of 10-20 a second-round pick, 20-30 two seconds, 30-45 a protected first, 45-60 a first, 60+ a first and a second. <b>Contenders</b> (a .620 win percentage or better over 15+ games, a real top team right now) don't trade players grading B or better, so those are left off both lists. <b>Best-complement lists</b> = how many players this season have him among their best fits (<a href="#demand">Most wanted</a>).</p>
    <div class="toolbar"><label class="small">Team <select id="trade-team"><option value="">All teams</option>${[...Z.teams].sort((a, b) => a.team_name.localeCompare(b.team_name)).map(o => `<option value="${o.team}"${o.team === sel ? ' selected' : ''}>${esc(o.team_name)}</option>`).join('')}</select></label></div>
    ${sel ? '' : ringBlock(Z._rings = threeTeams(Z, F))}
    ${teams.map(t => tradeBlock(Z, t, F)).join('')}`;
  $('#trade-team').addEventListener('change', e => { location.hash = e.target.value ? `trades/${e.target.value}` : 'trades'; });
}
// Team Needs tab: every team's positional matrix, biggest needs and best-fitting next-draft prospects, and which prospects fit the most teams
async function renderNeeds() {
  const view = $('#view');
  const Z = await seasonData();
  await fantasyData(); await perData(); await BIRTHS_P;
  if (!STY_BY) { try { STY_BY = Object.fromEntries((await styIndex()).players.filter(x => x.pid).map(x => [x.pid, x])); } catch (e) { STY_BY = {}; } }
  await needsData(); await demandData();
  if (!DRAFT_NEXT) { try { DRAFT_NEXT = await getJSON(`data/drafts/${DRAFT_NEXT_YEAR}.json`); } catch (e) { DRAFT_NEXT = { rows: [] }; } }
  const teams = Z.teams.filter(t => t.players && t.players.length).slice().sort((a, b) => (a.team_name || a.team).localeCompare(b.team_name || b.team));
  teams.forEach(t => { teamPosCoverage(t); try { teamStyleNeeds(Z, t); } catch (e) { t._needs = null; } draftMatches(t); });
  const pop = {};
  teams.forEach(t => (t._draft ? t._draft.M : []).forEach((x, i) => { const k = x.r._i;
    (pop[k] = pop[k] || { r: x.r, teams: [] }).teams.push({ team: t.team, i: i + 1, m: x.m }); }));
  const P = Object.values(pop).sort((a, b) => b.teams.length - a.teams.length || a.teams.reduce((s, x) => s + x.i, 0) / a.teams.length - b.teams.reduce((s, x) => s + x.i, 0) / b.teams.length);
  const cell = c => `<td class="num small">${c.m.toFixed(0)}</td><td>${qPill(c.q)}</td>`;
  const matrix = t => !t._cov ? '<p class="muted small">Not enough rotation players with position labels yet.</p>'
    : `<div class="table-wrap"><table class="pos-cov small"><thead><tr><th></th>${SLOTS.map(k => `<th colspan="2">${k}</th>`).join('')}</tr></thead><tbody>
      <tr><td><b>Offense</b> <span class="muted">min · grade</span></td>${t._cov.map(c => cell(c.o)).join('')}</tr>
      <tr><td><b>Defense</b> <span class="muted">min · grade</span></td>${t._cov.map(c => cell(c.d)).join('')}</tr></tbody></table></div>`;
  const needs = t => { const L = [];
    if (t._needTxt && t._needTxt.length) L.push(`<b>Position:</b> ${t._needTxt.join(' · ')}`);
    if (t._needs && t._needs.alpha.length) L.push(`<b>Alpha cover:</b> ${t._needs.S.filter(f => t._needs.alpha.includes(f.k)).map(f => esc(f.label.toLowerCase())).join(', ')}`);
    if (t._needs && t._needs.S.length) { const st = t._needs.S.filter(f => !t._needs.alpha.includes(f.k)); if (st.length) L.push(`<b>Style:</b> ${st.map(f => esc(f.label.toLowerCase())).join(', ')}`); }
    if (t._needs && t._needs.W.length) L.push(`<b>Box score:</b> ${t._needs.W.map(k => { const c = TEAM_CATS.find(c => c[4] === k); return c ? esc(c[1].toLowerCase()) : k; }).join(', ')}`);
    if (t._hidden && t._hidden.length) L.push(`<span class="pill VERY_BAD">hide on D</span> ${t._hidden.map(p => `<a href="#splayer/${p.pid}">${esc(p.name)}</a>`).join(', ')}`);
    return L.length ? L.map(x => `<p class="small" style="margin:2px 0">${x}</p>`).join('') : '<p class="muted small">No clear needs.</p>'; };
  const picks = t => !t._draft ? '<span class="muted">–</span>' : t._draft.M.map((x, i) => `${i + 1}. <a href="#prospect/${DRAFT_NEXT_YEAR}/${x.r._i}">${esc(x.r.name)}</a> <span class="muted small">#${x.r.pred.class_rank} · ${Math.round(100 * x.m)}%</span>`).join(' &nbsp; ');
  view.innerHTML = `<h2>Team Needs</h2>
    <p class="lede">Each team's positional matrix (offense and defense minutes per game and minutes-weighted season style grade at each spot, from the players' position labels), its biggest needs (positional gaps, the alpha speed gap, style deficits, weak box-score categories and the players to hide on defense, as on each <a href="#season">team page</a>), and the five ${DRAFT_NEXT_YEAR} prospects among the model's top ${DRAFT_POOL} who best fit them, closest match first. Below: which prospects fit the most teams.</p>
    <p class="small">${teams.map(t => `<a href="#needs" data-jump="nd-${t.team}">${t.team}</a>`).join(' · ')} · <a href="#needs" data-jump="nd-pop">Most-needed prospects ↓</a></p>
    ${teams.map(t => `<div class="card" id="nd-${t.team}" style="padding:10px 14px;margin-bottom:12px"><h3 style="margin:0 0 6px"><a href="#season/${t.team}">${esc(t.team_name || t.team)}</a></h3>
      ${matrix(t)}${needs(t)}<p class="small" style="margin-top:6px"><b>${DRAFT_NEXT_YEAR} prospects who fit:</b> ${picks(t)}</p></div>`).join('')}
    <h3 id="nd-pop">Most-needed ${DRAFT_NEXT_YEAR} prospects <span class="muted small">· how many teams list him among their five best fits</span></h3>
    <div class="table-wrap"><table><thead><tr><th>#</th><th>Prospect</th><th class="num">Model rank</th><th>Position</th><th class="num">Teams</th><th>Teams (his place in their list)</th></tr></thead><tbody>
    ${P.map((x, i) => `<tr><td class="rank">${i + 1}</td><td><a href="#prospect/${DRAFT_NEXT_YEAR}/${x.r._i}">${esc(x.r.name)}</a></td><td class="num">${x.r.pred.class_rank}</td><td class="small">${esc(x.r.role ? x.r.role.overall : '')}</td>
      <td class="num"><b>${x.teams.length}</b></td><td class="small">${x.teams.sort((a, b) => a.i - b.i).map(y => `<a href="#season/${y.team}">${y.team}</a> <span class="muted">${y.i}</span>`).join(', ')}</td></tr>`).join('')}</tbody></table></div>`;
  view.querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const el = document.getElementById(a.dataset.jump); if (el) el.scrollIntoView({ behavior: 'smooth' }); }));
}
async function renderDemand() {
  const view = $('#view');
  const D = await demandData(); await BIRTHS_P;
  view.innerHTML = `<h2>${seasonLabel(D.season)} Most Wanted</h2>
    <p class="lede">Every player listed among another player's <b>best complements</b> this season (the "best fits now" on each player page's <a href="#styles">Player styles</a> section: the five players whose style best covers his needs), most listed first, with five of the players who list him (highest fit first).</p>
    <div class="table-wrap"><table class="demand-table"><thead><tr><th>#</th><th>Player</th><th>Team</th><th class="num">Listed by</th><th>For example</th></tr></thead><tbody>
    ${D.players.map((x, i) => `<tr><td>${i + 1}</td><td>${x.pid ? `<a href="#splayer/${x.pid}">${esc(x.name)}</a>` : esc(x.name)}</td><td><span class="team-tag">${x.team || ''}</span></td><td class="num">${x.n}</td>
      <td class="small">${x.by.map(b => `${b.pid ? `<a href="#splayer/${b.pid}">${esc(b.name)}</a>` : esc(b.name)} <span class="muted">(${b.team || ''}, ${Math.round(b.fit)}%)</span>`).join(' · ')}</td></tr>`).join('')}</tbody></table></div>`;
  sortableTables(view, '.demand-table');
}
async function route() {
  const h = location.hash.replace(/^#/, '') || 'gms';
  const [page, arg] = h.split('/');
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('active', a.dataset.tab === (page === 'gm' || page === 'former' ? 'gms' : page === 'team' ? 'teams' : page === 'coach' || page === 'fcoach' ? 'coaches' : page === 'injuries' ? 'outlook' : page === 'game' || page === 'splayer' ? 'season' : page === 'prospect' ? 'drafts' : page === 'sty' ? 'styles' : page)));
  const view = $('#view');
  view.hidden = false;
  view.classList.remove('hide-initial');
  try {
    if (page === 'splayer' || page === 'prospect' || page === 'styles' || page === 'salary') await BIRTHS_P;
    if (page === 'gm' && arg) await renderGM(arg);
    else if (page === 'former' && arg) await renderGM(arg, true);
    else if (page === 'coaches') renderCoaches();
    else if (page === 'outlook' && arg) await renderOutlookTeam(arg);
    else if (page === 'outlook') await renderOutlook();
    else if (page === 'injuries') await renderInjuries();
    else if (page === 'ratings') await renderRatings();
    else if (page === 'trades') await renderTrades(arg);
    else if (page === 'demand') await renderDemand();
    else if (page === 'needs') await renderNeeds();
    else if (page === 'season') await renderSeason(arg);
    else if (page === 'game') await renderGame(arg);
    else if (page === 'splayer') await renderSeasonPlayer(arg);
    else if (page === 'styles') await renderStyles(arg);
    else if (page === 'salary') renderSalary();
    else if (page === 'nations') await renderNations(arg);
    else if (page === 'drafts') await renderDrafts(arg, h.split('/')[2]);
    else if (page === 'prospect') await renderProspect(arg, h.split('/')[2]);
    else if (page === 'coach' && arg) await renderCoach(arg, false);
    else if (page === 'fcoach' && arg) await renderCoach(arg, true);
    else if (page === 'team' && arg) await renderTeam(arg);
    else if (page === 'teams') renderTeams();
    else if (page === 'method') renderMethod();
    else renderGMs();
  } catch (e) {
    view.innerHTML = `<p class="empty">Could not load this page (${esc(e.message)}).</p>`;
  }
  window.scrollTo(0, 0);
}

(function version() {
  const el = $('#app-version');
  if (el) el.textContent = 'v' + el.dataset.version;
})();

(async function init() {
  try {
    S = await getJSON('data/summary.json');
  } catch (e) {
    $('#loading').textContent = 'No data yet: the first scrape is still running. Refresh in a few minutes.';
    return;
  }
  $('#loading').hidden = true;
  const built = new Date(S.built);
  $('#updated').textContent = `Updated ${built.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })} · season ${seasonLabel(S.current_season)} · refreshed monthly`;
  addEventListener('hashchange', route);
  route();
})();

// hover a prospect's name on a draft board: his headshot (ESPN / league photo, linked) with his flags above it, and the
// position / usage reasoning (the name's title text, moved here so the browser's own tooltip doesn't cover it) to the right
(() => {
  let pop = null;
  const hide = () => { if (pop) pop.style.display = 'none'; };
  document.addEventListener('mouseover', e => {
    const a = e.target.closest && e.target.closest('a[data-photo]');
    if (!a) return;
    if (a.title) { a.dataset.tip = a.title; a.removeAttribute('title'); }
    if (!pop) {
      pop = document.createElement('div'); pop.className = 'photo-pop';
      pop.innerHTML = '<div class="pop-left"><div class="pop-flags"></div><img class="pop-img" alt="" referrerpolicy="no-referrer"></div><div class="pop-tip"></div>';
      document.body.appendChild(pop);
    }
    const img = pop.querySelector('img.pop-img'), tip = pop.querySelector('.pop-tip');
    img.onerror = () => { img.style.visibility = 'hidden'; };
    img.onload = () => { if (img.getAttribute('src') === pop.dataset.want) img.style.visibility = ''; };
    if (img.getAttribute('src') !== a.dataset.photo) {   // hide the last player's photo until this one has loaded
      img.style.visibility = 'hidden'; pop.dataset.want = a.dataset.photo; img.src = a.dataset.photo;
      if (img.complete && img.naturalWidth) img.style.visibility = '';
    }
    pop.querySelector('.pop-flags').innerHTML = a.dataset.flags || '';
    tip.textContent = a.dataset.tip || '';
    pop.style.display = 'flex';
    const b = a.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = `${Math.max(4, Math.min(window.innerWidth - w - 8, b.right + 10)) + window.scrollX}px`;
    pop.style.top = `${Math.max(4, Math.min(window.innerHeight - h - 8, b.top - 40)) + window.scrollY}px`;
  });
  document.addEventListener('mouseout', e => { if (e.target.closest && e.target.closest('a[data-photo]')) hide(); });
  window.addEventListener('hashchange', hide);
})();
