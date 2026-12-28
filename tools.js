// Planning tools: bills and repeats, savings goals, Uber earnings, giving record, month review, receipt photos.
// The page passes in what they need; `x.ents`, `x.cfg`, `x.db` and `x.st` are live.
export const RIDE = /\b(uber|lyft)\b/i;
const EVERY = {week: 'Every week', biweek: 'Every 2 weeks', month: 'Every month', quarter: 'Every 3 months', year: 'Every year'};

export function advance(date, every, day) {
  const [y, m, d] = date.split('-').map(Number), p = n => String(n).padStart(2, '0');
  const out = t => t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
  if (every === 'week' || every === 'biweek') return out(new Date(y, m - 1, d + (every === 'week' ? 7 : 14)));
  const n = {month: 1, quarter: 3, year: 12}[every] || 1, last = new Date(y, m - 1 + n + 1, 0).getDate();
  return out(new Date(y, m - 1 + n, Math.min(day || d, last)));
}

export function setup(x) {
  const {$, esc, usd, today, uid, parse, catOf, live, alloc, totals, toast, why, openForm, col} = x;
  let goals = [], reps = [];
  const long = (d, o) => new Date(d + (d.length === 7 ? '-01' : '') + 'T12:00').toLocaleDateString('en-US', o || {month: 'short', day: 'numeric'});
  const monthName = ym => long(ym, {month: 'long', year: 'numeric'});
  const days = d => Math.round((new Date(d + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
  const when = d => { const n = days(d); return n < -1 ? -n + ' days late' : n === -1 ? '1 day late' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days'; };
  const prev = (ym, n = -1) => { const [y, m] = ym.split('-').map(Number), d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const strip = ({id, ...d}) => d;
  const line = (a, b, cls = '') => `<div class="line ${cls}"><span>${a}</span><b class="num">${b}</b></div>`;
  const stepper = t => `<div class="step noprint" style="margin-left:-12px"><button data-mv="-1" aria-label="Earlier">‹</button><span style="min-width:130px;text-align:center">${esc(t)}</span><button data-mv="1" aria-label="Later">›</button></div>`;
  const busyDo = async f => { if (x.busy) return; x.busy = true; try { await f(); } catch (e) { toast(why(e)); } finally { x.busy = false; } };

  // ---- Bills and repeats
  function upcoming(within = 35) {
    const out = [];
    for (const r of reps) { let d = r.next, first = true; for (let i = 0; i < 40 && days(d) <= within; i++) { out.push({r, date: d, first}); first = false; d = advance(d, r.every, r.day); } }
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.r.kind === 'income' ? -1 : 1));
  }
  const now = () => ({pcts: x.pcts(), fixed: x.fixes(), rate: x.rates(), top: x.tops()});
  // Money the category will have on the due date, from entries alone and then with expected income added.
  function cover(o, all) {
    const cut = o.date < today() ? today() : o.date, id = o.r.cat, before = all.slice(0, all.indexOf(o)), plan = now();
    const real = x.ents.filter(e => e.date <= cut), extra = before.filter(b => b.r.kind === 'income').map((b, i) => ({id: 'x' + i, kind: 'income', cents: b.r.cents, date: b.date, at: 9e15 + i, ...plan}));
    const spent = real.filter(e => e.kind === 'expense' && e.cat === id).reduce((a, e) => a + e.cents, 0) + before.filter(b => b.r.kind === 'expense' && b.r.cat === id).reduce((a, b) => a + b.r.cents, 0);
    const have = l => { let t = 0; for (const s of alloc(l).values()) t += s[id] || 0; return t - spent; };
    const a = have(real), b = have([...real, ...extra]), sumOf = (l, k) => l.reduce((t, e) => t + (e.kind === k ? e.cents : 0), 0);
    const cash = sumOf(real, 'income') - sumOf(real, 'expense') + sumOf(before.map(q => q.r), 'income') - sumOf(before.map(q => q.r), 'expense');
    return a >= o.r.cents ? {ok: 2, say: 'Money is ready'} : b >= o.r.cents ? {ok: 1, say: 'Ready once your expected income arrives'} : {ok: 0, short: o.r.cents - Math.max(0, b), cash, poor: cash < o.r.cents, say: usd(o.r.cents - Math.max(0, b)) + ' not set aside yet'};
  }
  function bills() {
    const all = upcoming(), P = live().filter(c => c.fixed > 0 && !reps.some(r => r.cat === c.id));
    const late = all.filter(o => o.r.kind === 'expense').map(o => [o, cover(o, all)]).find(([, c]) => c.ok === 0);
    const out = all.filter(o => o.r.kind === 'expense').reduce((a, o) => a + o.r.cents, 0), inn = all.filter(o => o.r.kind === 'income').reduce((a, o) => a + o.r.cents, 0);
    return `<h2>Bills and repeats</h2>` + (all.length ? `<p class="say ${late ? 'hot' : ''}">${late ? `${esc(late[0].r.text)} on ${long(late[0].date)} still needs ${usd(late[1].short)}. ${late[1].poor ? 'All your categories together will not cover it by then.' : `Your categories together should hold ${usd(late[1].cash)} by then, so you could move money from the others.`}` : out ? 'Every bill in the next 5 weeks has its money, or will once expected income arrives.' : 'Expected in the next 5 weeks: ' + usd(inn) + '.'}</p>` : '<p class="say">Add bills and regular income once. When each one comes round, it takes one tap.</p>')
      + `<div class="stack">` + all.map(o => { const inc = o.r.kind === 'income', c = inc ? null : cover(o, all);
        return `<div class="due" style="--c:${inc ? 'light-dark(#3f7d20,#7cc05a)' : col(catOf(o.r.cat))}"><button class="dtop" data-rep="${esc(o.r.id)}"><span class="cal"><b>${new Date(o.date + 'T12:00').getDate()}</b>${long(o.date, {month: 'short'})}</span><span><b>${esc(o.r.text)}</b><small class="${days(o.date) < 0 ? 'hot' : ''}">${when(o.date)}, ${EVERY[o.r.every].toLowerCase()}</small>${c ? `<small class="${c.ok ? '' : 'hot'}">${c.say}</small>` : ''}</span><b class="num">${inc ? '+' : '−'}${usd(o.r.cents)}</b></button>${o.first ? `<div class="two"><button class="main" data-do="${esc(o.r.id)}">${inc ? 'It arrived' : 'Mark paid'}</button><button class="quiet" data-skip="${esc(o.r.id)}">Skip this one</button></div>` : ''}</div>`; }).join('') + `</div>`
      + (reps.some(r => days(r.next) > 35) ? `<h3 class="grp">Later</h3>` + reps.filter(r => days(r.next) > 35).map(r => `<button class="line lnk" data-rep="${esc(r.id)}"><span>${esc(r.text)}, ${long(r.next, {month: 'short', day: 'numeric', year: 'numeric'})}</span><b class="num">${usd(r.cents)}</b></button>`).join('') : '')
      + `<div class="pre">${P.map(c => `<button class="quiet" data-newfix="${esc(c.id)}">Add ${esc(c.name)}</button>`).join('')}<button class="quiet" data-new="expense">Add a bill</button><button class="quiet" data-new="income">Add regular income</button></div>`;
  }
  let R = null;
  function repForm(r) {
    R = {id: uid(), kind: 'expense', text: '', cents: 0, cat: '', who: x.cfg.people[0] || '', every: 'month', next: today(), isNew: true, ...r};
    $('rh').textContent = (R.isNew ? 'Add ' : 'Change ') + (R.kind === 'income' ? 'regular income' : 'bill');
    $('rcat').innerHTML = '<option value="">Choose a category</option>' + live().map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    $('rwho').innerHTML = '<option value="">Not named</option>' + x.cfg.people.map(p => `<option>${esc(p)}</option>`).join('');
    $('revery').innerHTML = Object.entries(EVERY).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    $('rtext').value = R.text; $('ramt').value = R.cents ? (R.cents / 100).toFixed(2) : ''; $('rcat').value = R.cat; $('rwho').value = R.who; $('revery').value = R.every; $('rnextd').value = R.next;
    $('rlc').hidden = R.kind === 'income'; $('rtext').placeholder = R.kind === 'income' ? 'Paycheck, child benefit' : 'Rent, phone, car insurance'; $('rdel').hidden = R.isNew; $('rerr').textContent = ''; $('rdlg').showModal();
  }
  $('rform').onsubmit = async ev => {
    ev.preventDefault(); const c = parse($('ramt').value), t = $('rtext').value.trim(), n = $('rnextd').value;
    const err = !t ? 'Give it a name.' : !c ? 'Enter the amount.' : R.kind === 'expense' && !$('rcat').value ? 'Choose which category pays for it.' : !/^\d{4}-\d\d-\d\d$/.test(n) ? 'Pick the next date.' : '';
    $('rerr').textContent = err; if (err) return;
    const d = {kind: R.kind, text: t, cents: c, who: $('rwho').value, every: $('revery').value, next: n, day: R.day && R.next === n ? R.day : +n.slice(8)}; if (R.kind === 'expense') d.cat = $('rcat').value;
    await busyDo(async () => { await x.db.doc('repeats/' + R.id).set(d); $('rdlg').close(); toast(t + ' saved'); });
  };
  $('rcancel').onclick = () => $('rdlg').close();
  $('rdel').onclick = () => busyDo(async () => { const r = reps.find(q => q.id === R.id); await x.db.doc('repeats/' + R.id).delete(); $('rdlg').close(); if (r) toast(r.text + ' removed', () => x.db.doc('repeats/' + r.id).set(strip(r))); });
  const doNext = r => busyDo(async () => {
    const id = uid(), e = {kind: r.kind, cents: r.cents, who: r.who || '', date: r.next, text: r.text, at: Date.now()};
    if (r.kind === 'income') Object.assign(e, now()); else e.cat = r.cat;
    await x.db.doc('entries/' + id).set(e); await x.db.doc('repeats/' + r.id).set({...strip(r), next: advance(r.next, r.every, r.day)});
    toast(`${r.text} added for ${long(r.next)}`, async () => { await x.db.doc('entries/' + id).delete(); await x.db.doc('repeats/' + r.id).set(strip(r)); });
  });
  const skip = r => busyDo(async () => { await x.db.doc('repeats/' + r.id).set({...strip(r), next: advance(r.next, r.every, r.day)}); toast(r.text + ' skipped this time', () => x.db.doc('repeats/' + r.id).set(strip(r))); });

  // ---- Savings goals
  const saved = g => (g.start || 0) + x.ents.filter(e => e.kind === 'expense' && e.goal === g.id).reduce((a, e) => a + e.cents, 0);
  function goalInfo(g) {
    const s = saved(g), left = Math.max(0, g.target - s), [y, m] = g.by.split('-').map(Number), t = new Date(), n = (y - t.getFullYear()) * 12 + m - 1 - t.getMonth();
    return {s, left, pct: Math.min(100, Math.floor(s / g.target * 100)), late: left && g.by < today(), per: left ? Math.ceil(left / Math.max(1, n)) : 0};
  }
  function goalsView() {
    const need = {}; for (const g of goals) need[g.cat] = (need[g.cat] || 0) + goalInfo(g).per; const T = totals('month', today().slice(0, 7));
    return '<h2>Savings goals</h2>' + (goals.length ? '' : '<p class="say">Pick something to save for, like an emergency fund, school fees or a trip. You will see how much to put in each month.</p>') + '<div class="stack">'
      + goals.map((g, i) => { const q = goalInfo(g); return `<div class="due" style="--c:${x.HUE[(i * 3 + 4) % 10]}"><button class="gtop" data-goal="${esc(g.id)}"><span class="top"><b>${esc(g.name)}</b><b>${q.pct}%</b></span><span class="amt num">${usd(q.s)}</span><span class="track"><i style="width:${q.pct}%"></i></span><small class="num">of ${usd(g.target)} by ${long(g.by, {month: 'long', day: 'numeric', year: 'numeric'})}</small></button><p class="num ${q.late ? 'hot' : ''}" style="margin:4px 0 10px;font-weight:600">${!q.left ? 'You reached it.' : q.late ? `The date has passed with ${usd(q.left)} to go.` : `Put in ${usd(q.per)} a month to get there.`}</p>${q.left ? `<button class="main" data-put="${esc(g.id)}" style="width:100%">Add money</button>` : ''}</div>`; }).join('') + '</div>'
      + Object.entries(need).filter(([id, n]) => T.c[id]?.a && n > T.c[id].a).map(([id, n]) => `<p class="say hot">Your goals need ${usd(n)} a month, but ${esc(catOf(id).name)} got ${usd(T.c[id].a)} this month. Move a date back or raise its share.</p>`).join('')
      + '<div class="pre"><button class="quiet" id="gnew">Add a goal</button></div>';
  }
  let G = null;
  function goalForm(g) {
    const sav = live().find(c => /sav/i.test(c.name)); G = {id: uid(), name: '', target: 0, start: 0, by: '', cat: sav?.id || '', isNew: true, ...g};
    $('gh').textContent = G.isNew ? 'Add a goal' : 'Change goal'; $('gcat').innerHTML = '<option value="">Choose a category</option>' + live().map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    $('gname').value = G.name; $('gtarget').value = G.target ? (G.target / 100).toFixed(2) : ''; $('gstart').value = G.start ? (G.start / 100).toFixed(2) : ''; $('gby').value = G.by; $('gcat').value = G.cat; $('gdel').hidden = G.isNew; $('gerr').textContent = ''; $('gdlg').showModal();
  }
  $('gform').onsubmit = async ev => {
    ev.preventDefault(); const t = parse($('gtarget').value), s = $('gstart').value.trim(), n = $('gname').value.trim();
    const err = !n ? 'Give the goal a name.' : !t ? 'Enter how much you need.' : s && !/^0*(\.0*)?$/.test(s) && !parse(s) ? 'Check the amount already saved.' : !/^\d{4}-\d\d-\d\d$/.test($('gby').value) ? 'Pick a date.' : G.isNew && $('gby').value <= today() ? 'Pick a date in the future.' : !$('gcat').value ? 'Choose which category it comes out of.' : '';
    $('gerr').textContent = err; if (err) return;
    await busyDo(async () => { await x.db.doc('goals/' + G.id).set({name: n, target: t, start: parse(s), by: $('gby').value, cat: $('gcat').value, at: G.at || Date.now()}); $('gdlg').close(); toast(n + ' saved'); });
  };
  $('gcancel').onclick = () => $('gdlg').close();
  $('gdel').onclick = () => busyDo(async () => { const g = goals.find(q => q.id === G.id); await x.db.doc('goals/' + G.id).delete(); $('gdlg').close(); if (g) toast(g.name + ' removed', () => x.db.doc('goals/' + g.id).set(strip(g))); });

  // ---- Uber true earnings
  function uber(span, at) {
    const r = {inc: 0, cost: 0, hst: 0, by: {}};
    for (const e of x.ents) { if (e.date.slice(0, span === 'year' ? 4 : 7) !== at.slice(0, span === 'year' ? 4 : 7)) continue;
      if (e.kind === 'income' && RIDE.test(e.text || '')) { r.inc += e.cents; r.hst += e.hst || 0; }
      if (e.kind === 'expense' && e.work) { r.cost += e.cents; const k = e.text || catOf(e.cat).name; r.by[k] = (r.by[k] || 0) + e.cents; } }
    r.net = r.inc - r.cost; r.tax = Math.max(0, Math.round(r.net * taxPct() / 100)); r.keep = r.net - r.tax; return r;
  }
  const taxPct = () => x.cfg?.uberTax ?? 20;
  function uberView() {
    const at = x.st.at, m = uber('month', at), y = uber('year', at), R = (a, k, s = '', c = '') => `<tr class="${c}"><th>${a}</th><td>${s && m[k] ? s : ''}${usd(m[k])}</td><td>${s && y[k] ? s : ''}${usd(y[k])}</td></tr>`;
    return `<h2>Uber true earnings</h2>${stepper(monthName(at))}<p class="big num">${usd(m.keep)}</p><p class="say">${m.inc ? `yours to keep this month. Out of every $100 Uber paid you, ${m.keep > 0 ? '$' + Math.round(m.keep / m.inc * 100) : '$0'} is really yours.` : 'No Uber income this month yet.'}</p>
<table class="tab num"><tr><th></th><th>Month</th><th>${at.slice(0, 4)}</th></tr>${R('Uber income', 'inc')}${R('Driving costs', 'cost', '−')}${R('True earnings', 'net', '', 'b')}${R(`Set aside for tax, ${taxPct()}%`, 'tax', '−')}${R('Yours to keep', 'keep', '', 'b')}${R('HST to hold for the CRA', 'hst')}</table>
${Object.keys(m.by).length ? '<h3 class="grp">Driving costs this month</h3>' + Object.entries(m.by).sort((a, b) => b[1] - a[1]).map(([k, v]) => line(esc(k), usd(v))).join('') : ''}
<label class="noprint" style="display:block;font-weight:600;margin-top:18px">Share to set aside for income tax<span class="pc" style="display:block;width:110px;margin-top:4px"><input id="utax" inputmode="decimal" value="${taxPct()}"></span></label>
<p class="soft" style="margin-top:12px">To count a cost here, tick “For Uber driving” when you add it. When you log Uber income, enter any HST inside it and that part stays out of your budget. The ${taxPct()}% is only a starting figure, not tax advice. Ask an accountant or the CRA what fits you.</p>`;
  }

  // ---- Giving record
  const givingIds = () => x.cfg.giving || x.cfg.cats.filter(c => /tith|offering|kingdom|charit|donat|mission|giving/i.test(c.name)).map(c => c.id);
  function givingView() {
    const y = x.st.at.slice(0, 4), ids = givingIds(), L = x.ents.filter(e => e.kind === 'expense' && ids.includes(e.cat) && e.date.startsWith(y)).sort((a, b) => a.date.localeCompare(b.date)), T = totals('year', x.st.at), sum = L.reduce((a, e) => a + e.cents, 0);
    const per = ids.map(id => [id, L.filter(e => e.cat === id).reduce((a, e) => a + e.cents, 0)]);
    return `<h2>Giving record, ${y}</h2>${stepper(y)}<p class="big num">${usd(sum)}</p><p class="say">given in ${y}${T.inc ? `, ${(sum / T.inc * 100).toFixed(1).replace('.0', '')}% of ${usd(T.inc)} income` : ''}.</p>`
      + per.map(([id, v]) => { const a = T.c[id]?.a || 0; return line(esc(catOf(id).name) + (a > v ? ` <span class="soft noprint">${usd(a - v)} set aside, not given yet</span>` : ''), usd(v)); }).join('') + `<p class="tot"><span>Total given</span><span class="num">${usd(sum)}</span></p>`
      + (L.length ? `<h3 class="grp">Every gift</h3><table class="tab num"><tr><th>Date</th><th style="text-align:left">For</th><th>Amount</th></tr>${L.map(e => `<tr><th>${long(e.date)}</th><td style="text-align:left">${esc(catOf(e.cat).name)}${e.text && e.text !== catOf(e.cat).name ? ', ' + esc(e.text) : ''}</td><td>${usd(e.cents)}</td></tr>`).join('')}</table>` : '')
      + `<p class="soft" style="margin-top:14px">This is your own record. For a tax claim you need official receipts from the church or charity.</p><div class="pre noprint"><button class="main" id="gprint">Print or save as PDF</button></div>
<details class="noprint"><summary>Choose which categories count as giving</summary>${live().map(c => `<label class="check" style="margin:10px 0"><input type="checkbox" data-give="${esc(c.id)}" ${ids.includes(c.id) ? 'checked' : ''}><span>${esc(c.name)}</span></label>`).join('')}</details>`;
  }

  // ---- Month review
  function review(ym) {
    const T = totals('month', ym), P = totals('month', prev(ym)), C = x.carry(ym), day = Object.values(T.on).filter(o => !o.s).sort((a, b) => b.c - a.c), pday = Object.fromEntries(Object.values(P.on).map(o => [o.t.toLowerCase(), o.c]));
    const over = live().map(c => [c, (T.c[c.id]?.s || 0) - (T.c[c.id]?.a || 0) - (C[c.id] || 0)]).filter(([c, o]) => o > 0 && T.c[c.id]?.s && !(c.fixed > 0 && T.c[c.id].s <= c.fixed)).sort((a, b) => b[1] - a[1]);
    const rise = P.out ? day.map(o => [o, o.c - (pday[o.t.toLowerCase()] || 0)]).filter(([o, d]) => d > 0 && pday[o.t.toLowerCase()]).sort((a, b) => b[1] - a[1])[0] : null, left = T.inc - T.out;
    const act = !T.inc && !T.out ? '' : over.length ? `${esc(over[0][0].name)} went over by ${usd(over[0][1])}. Spend ${usd(over[0][1])} less on it next month, or raise its share in Budget.` : left < 0 ? `You spent ${usd(-left)} more than came in. Pick one everyday item to cut${day[0] ? `, starting with ${esc(day[0].t)}` : ''}.` : rise ? `${esc(rise[0].t)} went up by ${usd(rise[1])} from the month before. Set a limit for it next month.` : goals.some(g => goalInfo(g).left) ? `Nothing went over. Put some of what is left into ${esc(goals.find(g => goalInfo(g).left).name)}.` : 'Nothing went over. Set a savings goal so what is left has a job.';
    return {T, P, over, day, act, left};
  }
  function reviewView() {
    const ym = x.st.at, {T, P, over, day, act, left} = review(ym), cmp = (a, b) => !b ? '' : a === b ? 'same as the month before' : usd(Math.abs(a - b)) + (a > b ? ' more' : ' less') + ' than the month before', put = x.ents.filter(e => e.goal && e.date.startsWith(ym)).reduce((a, e) => a + e.cents, 0), u = uber('month', ym);
    return `<h2>Month review</h2>${stepper(monthName(ym))}` + (!T.inc && !T.out ? '<p class="say">Nothing logged for this month yet.</p>' : `<p class="big num ${left < 0 ? 'hot' : ''}">${left < 0 ? usd(-left) + ' over' : usd(left) + ' left'}</p>
<div class="act1"><h3>One thing to change</h3><p>${act}</p></div>
${line(`Came in <span class="soft">${cmp(T.inc, P.inc)}</span>`, usd(T.inc))}${line(`Went out <span class="soft">${cmp(T.out, P.out)}</span>`, usd(T.out))}${put ? line('Put into savings goals', usd(put)) : ''}${u.inc ? line('Uber, after costs and tax', usd(u.keep)) : ''}
<h3 class="grp">Took the most, apart from tithe and fixed bills</h3>${day.slice(0, 3).map(o => line(esc(o.t), usd(o.c))).join('') || '<p class="soft">No everyday spending logged.</p>'}
<h3 class="grp">Over budget</h3>${over.map(([c, o]) => line(esc(c.name), usd(o) + ' over', 'hot')).join('') || '<p>Nothing went over.</p>'}
<div class="pre noprint"><button class="quiet" id="gprint">Print or save as PDF</button></div>`);
  }

  // ---- The page and the Home tiles
  const V = {bills, goals: goalsView, uber: uberView, giving: givingView, review: reviewView};
  function render() { if (document.activeElement?.id === 'utax') return; const open = $('tbody').querySelector('details')?.open; $('tbody').innerHTML = V[x.st.tool](); if (open && $('tbody').querySelector('details')) $('tbody').querySelector('details').open = true; }
  function tiles() {
    const all = upcoming(), nx = all.find(o => o.r.kind === 'expense') || all[0], bad = all.filter(o => o.r.kind === 'expense').map(o => [o, cover(o, all)]).find(([, c]) => !c.ok), ym = today().slice(0, 7), d = +today().slice(8), rm = d <= 7 && x.ents.some(e => e.date.startsWith(prev(ym))) ? prev(ym) : ym, u = uber('month', x.st.at), g = goals.filter(q => goalInfo(q).left).sort((a, b) => a.by.localeCompare(b.by))[0] || goals[0];
    const give = x.ents.filter(e => e.kind === 'expense' && givingIds().includes(e.cat) && e.date.startsWith(x.st.at.slice(0, 4))).reduce((a, e) => a + e.cents, 0);
    const t = (k, c, n, s, h = '', w = '') => `<button class="tile ${w}" data-tool="${k}" ${h} style="--c:${c}"><b>${n}</b><small>${s}</small></button>`;
    $('tiles').innerHTML = t('bills', bad ? '#c2263e' : '#0b6e99', 'Bills and repeats', bad ? `${esc(bad[0].r.text)} still needs ${usd(bad[1].short)}` : nx ? `${esc(nx.r.text)} ${when(nx.date)}` : 'Set up rent and paychecks', '', bad ? 'wide bad' : 'wide')
      + t('goals', '#6d3fc0', 'Savings goals', g ? `${esc(g.name)}, ${goalInfo(g).pct}%` : 'Start one') + t('uber', '#0f7672', 'Uber earnings', u.inc ? usd(u.keep) + ' to keep' : 'After gas and tax') + t('giving', '#9a5f06', 'Giving record', usd(give) + ' in ' + x.st.at.slice(0, 4)) + t('review', '#b0257a', 'Month review', long(rm, {month: 'long'}), `data-ym="${rm}"`);
  }
  $('tiles').onclick = e => { const b = e.target.closest('[data-tool]'); if (!b) return; if (b.dataset.ym) x.st.at = b.dataset.ym; x.st.tool = b.dataset.tool; history.pushState({t: 1}, ''); x.show('tool'); };
  $('tback').onclick = () => history.state?.t ? history.back() : x.show('home');
  addEventListener('popstate', () => { if (x.st.v === 'tool') x.show('home'); });
  $('tbody').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset, r = id => reps.find(q => q.id === id), g = id => goals.find(q => q.id === id);
    if (d.mv) { x.st.at = prev(x.st.at, +d.mv * (x.st.tool === 'giving' ? 12 : 1)); render(); }
    else if (d.rep && r(d.rep)) repForm({...r(d.rep), isNew: false}); else if (d.do && r(d.do)) doNext(r(d.do)); else if (d.skip && r(d.skip)) skip(r(d.skip));
    else if (d.new) repForm({kind: d.new}); else if (d.newfix) { const c = catOf(d.newfix), f = prev(today().slice(0, 7), 1) + '-01'; repForm({text: c.name, cents: c.fixed, cat: c.id, next: f}); }
    else if (b.id === 'gnew') goalForm(); else if (d.goal && g(d.goal)) goalForm({...g(d.goal), isNew: false}); else if (d.put && g(d.put)) { const q = g(d.put), i = goalInfo(q); openForm({kind: 'expense', text: q.name, cat: q.cat, goal: q.id, amt: (Math.min(i.left, i.per) / 100).toFixed(2)}); }
    else if (b.id === 'gprint') window.print();
  };
  $('tbody').onchange = e => {
    if (e.target.id === 'utax') { const v = +e.target.value; e.target.blur(); if (v >= 0 && v <= 60 && e.target.value.trim()) busyDo(() => x.saveCfg({uberTax: Math.round(v * 10) / 10})).then(render); else { toast('Enter a share between 0 and 60%.'); render(); } }
    if (e.target.dataset.give) { const ids = new Set(givingIds()); e.target.checked ? ids.add(e.target.dataset.give) : ids.delete(e.target.dataset.give); busyDo(() => x.saveCfg({giving: [...ids]})).then(render); }
  };

  return {
    render, tiles, upcoming,
    get goals() { return goals; }, get reps() { return reps; },
    listen(done) {
      const ok = d => d && typeof d === 'object';
      x.db.collection('goals').onSnapshot(s => { goals = s.docs.map(q => ({...q.data(), id: q.id})).filter(g => ok(g) && g.target > 0 && /^\d{4}-\d\d-\d\d$/.test(g.by)).sort((a, b) => (a.at || 0) - (b.at || 0)); done(); }, () => {});
      x.db.collection('repeats').onSnapshot(s => { reps = s.docs.map(q => ({...q.data(), id: q.id})).filter(r => ok(r) && EVERY[r.every] && r.cents > 0 && /^\d{4}-\d\d-\d\d$/.test(r.next)); done(); }, () => {});
    },
    saveRepeat: (e, every) => x.db.doc('repeats/' + uid()).set({kind: e.kind, text: e.text || (e.kind === 'income' ? 'Income' : catOf(e.cat).name), cents: e.cents + (e.hst || 0), who: e.who, every, next: advance(e.date, every, +e.date.slice(8)), day: +e.date.slice(8), ...(e.cat ? {cat: e.cat} : {})})
  };
}

// Shrinks a photo so it fits in one database record and doesn't eat the free storage.
export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    for (const [side, q] of [[1400, .6], [1200, .5], [1000, .4], [800, .35]]) {
      const k = Math.min(1, side / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', q); if (d.length < 400000) return d;
    }
    throw new Error('too large');
  } finally { URL.revokeObjectURL(url); }
}
