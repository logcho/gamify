// The Duels screen (#duels): challenge someone from your groups to out-study you on one day, with gold and/or an
// item at stake. The server (supabase/schema.sql, "duels") keeps the duels and works out the winner from synced
// study time; gold and items live in this browser, so this file holds your stake here and pays out when a duel ends.
// Load after leaderboard.js and sprites.js.
(() => {
  const $ = id => document.getElementById(id);
  const G = GAME, S = GAME.S, I = ITEMS, L = () => window.LEADERBOARD;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = n => Math.floor(n).toLocaleString();
  const dur = sec => G.fmtDur(Math.max(0, sec));
  const COLORS = ['#7fd0ff', '#7ee08f', '#c79bff', '#ff9b94', '#e8c26a'];
  const signedIn = () => { const lb = L(); return !!(lb && lb.configured && lb.auth); };

  let list = [], rivals = [], loaded = false, msg = '', err = '', busy = false, loading = false;
  const form = { rival: '', day: 1, gold: 250, item: '' };   // day: days from today (0 = today)
  let answering = null;   // { id, item } while picking an item to match a challenge

  const itemName = id => (id && I.byId[id] ? I.byId[id].name : '');
  const itemPrice = id => (id && I.byId[id] ? I.byId[id].price : 0);
  const dayOf = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
  const dayLabel = key => {
    const today = G.dayKey(), tmr = G.dayKey(dayOf(1));
    return key === today ? 'Today' : key === tmr ? 'Tomorrow' : new Date(key + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  };
  // Your score on today's duels moves as you study, without waiting for the next sync.
  const myLive = d => d.day === G.dayKey() && d.state === 'active' ? Math.max(d.my_seconds, Math.round((S.days[d.day] || 0) - d.my_base)) : d.my_seconds;
  const stakeText = (gold, item) => [gold ? `${num(gold)} gold` : '', itemName(item)].filter(Boolean).join(' + ') || 'bragging rights';
  const bagGear = () => S.bag.filter(b => I.byId[b.id] && I.byId[b.id].kind === 'gear' && !b.up).map(b => I.byId[b.id]);   // merged gear can't be staked: stakes travel by id and would lose the +level

  async function load() {
    const lb = L(); if (!signedIn() || loading) return;
    loading = true;
    try {
      const [d, r] = await Promise.all([lb.rpc('duels_mine'), rivals.length && loaded ? Promise.resolve(rivals) : lb.rpc('duel_rivals')]);
      list = d || []; rivals = r || []; loaded = true; err = err.startsWith("Couldn't load") ? '' : err;
      settle();
      G.setDuelDays(list.filter(x => x.state === 'active' || x.state === 'pending').map(x => x.day));
    } catch (e) { err = "Couldn't load duels: " + e.message; }
    loading = false; badge(); if (location.hash === '#duels') render();
  }

  // Pay out or refund stakes this browser put in, once each.
  function settle() {
    let changed = false; const notes = [];
    for (const d of list) {
      const mine = S.duels[d.id]; if (!mine || mine.done) continue;
      if (mine.owed) {   // items that didn't fit last time
        mine.owed = G.payDuel(0, mine.owed); if (!mine.owed.length) { mine.done = true; delete mine.owed; } changed = true; continue;
      }
      if (['declined', 'cancelled', 'expired'].includes(d.state)) {
        G.payDuel(mine.gold, [mine.item]); mine.done = true; changed = true;
        notes.push(`Your stake for the duel with ${esc(d.rival_name)} came back.`);
      } else if (d.state === 'done') {
        if (d.winner === 'me') {
          G.S.tally.duelWins = (G.S.tally.duelWins || 0) + 1;   // for the Duelist badge (saved by payDuel)
          const left = G.payDuel(mine.gold * 2, [mine.item, d.rival_item]);
          notes.push(`<b>You won your duel with ${esc(d.rival_name)}!</b> +${num(mine.gold * 2)} gold${d.rival_item ? ` and ${esc(itemName(d.rival_item))}` : ''}.`);
          if (left.length) { mine.owed = left; notes.push('Make room in your bag to collect the rest.'); } else mine.done = true;
        } else if (d.winner === 'tie') {
          G.payDuel(mine.gold, [mine.item]); mine.done = true; notes.push(`Your duel with ${esc(d.rival_name)} was a tie. Stakes returned.`);
        } else { mine.done = true; notes.push(`${esc(d.rival_name)} won your duel. Better luck next time.`); }
        changed = true;
      }
    }
    // forget stakes for duels that no longer show up (old and settled)
    const ids = new Set(list.map(d => d.id));
    for (const id of Object.keys(S.duels)) if (S.duels[id].done && !ids.has(id)) { delete S.duels[id]; changed = true; }
    if (changed) G.save();
    if (notes.length) { msg = notes.join(' '); toast(notes[0]); }
  }
  function toast(html) { const t = $('toast'); if (!t) return; t.innerHTML = html; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 4000); }
  // A count of challenges waiting for your answer, on the Duels link.
  function badge() {
    const n = list.filter(d => d.state === 'pending' && !d.i_challenged).length;
    document.querySelectorAll('a[href="#duels"]').forEach(a => { let b = a.querySelector('.nbadge'); if (!n) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement('span'); b.className = 'nbadge'; a.appendChild(b); } b.textContent = n; });
  }

  async function run(fn, ok) {
    if (busy) return; busy = true; msg = ''; err = ''; render();
    try { await fn(); if (ok) msg = ok; } catch (e) { err = e.message; }
    busy = false; await load(); render();
  }

  async function sendChallenge() {
    const lb = L(), rv = rivals.find(r => r.id === form.rival);
    if (!rv) throw new Error('Pick who to challenge.');
    const gold = Math.max(0, Math.floor(+form.gold || 0)), item = form.item || null;
    const d = dayOf(form.day), key = G.dayKey(d), end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const held = G.stakeDuel(gold, item); if (held.error) throw new Error(held.error);
    let id;
    try { id = await lb.rpc('duel_create', { opp: rv.id, duel_day: key, ends: end.toISOString(), wager: gold, item }); }
    catch (e) { G.payDuel(gold, [item]); throw e; }
    S.duels[id] = { gold, item }; G.save();
    form.item = '';
    return rv.name;
  }
  async function accept(d, item) {
    const lb = L();
    if (d.rival_item && !item) throw new Error('Pick an item from your bag to match theirs.');
    if (item && itemPrice(item) < itemPrice(d.rival_item)) throw new Error(`Your item has to be worth at least ${num(itemPrice(d.rival_item))} gold.`);
    const held = G.stakeDuel(d.gold, item || null); if (held.error) throw new Error(held.error);
    try { await lb.rpc('duel_respond', { did: d.id, accept: true, item: item || null }); }
    catch (e) { G.payDuel(d.gold, [item]); throw e; }
    S.duels[d.id] = { gold: d.gold, item: item || null }; G.save(); answering = null;
  }

  // ---------- drawing ----------
  // No duel today: the arena previews the challenge being set up below, and updates as you pick.
  function preview() {
    const rv = rivals.find(r => r.id === form.rival), gold = Math.max(0, Math.floor(+form.gold || 0)), it = form.item && I.byId[form.item];
    const coin = `<img src="${I.icon('E_Gold01')}" alt="">`, itImg = x => `<img src="${I.icon(x.icon)}" alt="">`;
    const when = form.day === 0 ? 'Today' : form.day === 1 ? 'Tomorrow' : dayOf(form.day).toLocaleDateString(undefined, { weekday: 'long' });
    const mine = [gold ? `${coin}${num(gold)}` : '', it ? `${itImg(it)}${esc(it.name)}` : ''].filter(Boolean).join('<span class="dim">+</span>') || '<span class="dim">No stake yet</span>';
    const theirs = gold || it ? `Matches ${[gold ? num(gold) : '', it ? 'an item' : ''].filter(Boolean).join(' + ')}` : 'Just bragging rights';
    const pot = gold || it ? `<div class="da-pot preview">
        <span class="da-pot-top"><span class="kicker">Winner takes</span>${gold ? `<b class="pot-gold">${coin}${num(gold * 2)} gold</b>` : ''}</span>
        ${it ? `<span class="da-pot-items">${itImg(it)}<span class="grow">Your ${esc(it.name)}</span><span class="dim">+</span><span class="da-mystery">?</span><span class="grow" style="text-align:right">${rv ? esc(rv.name) + "'s" : 'Their'} pick, worth ${num(it.price)}+</span></span>` : ''}
      </div>` : '<div class="da-pot preview"><span class="kicker">Winner takes</span><span class="small" style="color:#c9c2b4">Bragging rights. Add gold or an item below to raise the stakes.</span></div>';
    return `<section class="duel-arena scene-town"><div class="shade"></div>
      <div class="da-grid">
        <div class="da-side"><span class="kicker">You</span><b>${esc(L().auth.name)}</b><span class="small" style="color:#c9c2b4">Level ${S.level} · ${esc(G.outfitOf(S.outfit).name)}</span>
          <span class="da-stake">${mine}</span>
          ${heroSprite(S.outfit, { w: 220, h: 180, size: 2, dye: S.dye })}</div>
        <div class="da-mid">
          <span class="da-tag preview">Challenge preview · ${esc(when)}</span>
          <span class="da-vs">VS</span>
          <span class="small" style="color:#c9c2b4;text-align:center;line-height:1.5">${form.day === 0 ? 'From when they accept until midnight.' : 'Midnight to midnight.'} Whoever puts in more hours takes the pot.</span>
          ${pot}
          <div class="row da-send"><button class="btn go big" data-dact="send" ${busy || !rv ? 'disabled' : ''}>Send challenge</button>
            <span class="note">${rv ? `Your stake is held until ${esc(rv.name)} answers.` : 'Pick who to challenge below.'}</span></div>
        </div>
        <div class="da-side"><span class="kicker rv">Rival</span>${rv
          ? `<b>${esc(rv.name)}</b><span class="small" style="color:#c9c2b4">Level ${rv.level} · ${esc(rv.group_name)}</span><span class="da-stake theirs">${theirs}</span>
             <div class="da-rival-spr">${heroSprite(rv.outfit, { w: 220, h: 180, size: 2, flip: true, dye: rv.dye })}</div>`
          : `<b class="dim">Who's it going to be?</b><span class="small dim">Pick a rival below</span><span class="da-stake theirs">Waiting for a rival</span>
             <div class="da-rival-spr ghost">${heroSprite('wanderer', { w: 220, h: 180, size: 2, flip: true })}</div>`}</div>
      </div></section>`;
  }

  function arena(d) {
    if (!d && rivals.length) return preview();
    if (!d) return `<section class="duel-arena empty scene-town"><div class="shade"></div><div class="da-empty">
      <span class="pb-title">No duel today</span><span class="small" style="color:#c9c2b4">Challenge someone below. Whoever puts in more hours that day takes the pot.</span></div></section>`;
    const me = myLive(d), them = d.rival_seconds, total = me + them, myPct = total ? Math.round(100 * me / total) : 50;
    const left = new Date(d.ends_at) - Date.now(), diff = Math.abs(me - them);
    const lead = !total ? 'Nobody has started yet' : me === them ? 'Dead even' : me > them ? `You lead by ${dur(diff)}` : `${esc(d.rival_name)} leads by ${dur(diff)}`;
    const studying = !!d.rival_studying;
    const pot = [d.gold ? `<span class="pot-part"><img src="${I.icon('E_Gold01')}" alt="">${num(d.gold * 2)} gold</span>` : '',
      ...[d.my_item, d.rival_item].filter(Boolean).map(id => `<span class="pot-part"><img src="${I.icon(I.byId[id].icon)}" alt="">${esc(itemName(id))}</span>`)].filter(Boolean);
    return `<section class="duel-arena scene-town"><div class="shade"></div>
      <div class="da-grid">
        <div class="da-side"><span class="kicker">You</span><b>${esc(L().auth.name)}</b><span class="da-time">${dur(me)}</span>
          <span class="small ${G.studying() ? 'good' : 'dim-l'}">${G.studying() ? 'Working now' : 'Not working'}</span>
          ${heroSprite(S.outfit, { w: 220, h: 180, size: 2, dye: S.dye, fight: G.studying() })}</div>
        <div class="da-mid">
          <span class="da-tag">${d.day === G.dayKey() ? "Today's duel" : dayLabel(d.day)} · ${left > 0 ? dur(left / 1000) + ' left' : 'ending'}</span>
          <span class="da-vs">VS</span>
          <div class="da-bar"><span style="width:${myPct}%"></span></div>
          <span class="da-lead"><span>${myPct}%</span><span>${lead}</span><span>${100 - myPct}%</span></span>
          ${pot.length ? `<div class="da-pot"><span class="kicker">Pot</span>${pot.join('<span class="dim">+</span>')}</div>` : ''}
          ${G.studying() ? '<a class="btn" href="#study">Back to work</a>' : '<a class="btn go" href="#study" data-act="startStudy">Start working</a>'}
        </div>
        <div class="da-side"><span class="kicker rv">Rival</span><b>${esc(d.rival_name)}</b><span class="da-time">${dur(them)}</span>
          <span class="small ${studying ? 'good' : 'dim-l'}">${studying ? `Working now · ${dur((Date.now() - new Date(d.rival_studying)) / 1000)}` : 'Not working'}</span>
          ${heroSprite(d.rival_outfit, { w: 220, h: 180, size: 2, flip: true, fight: studying, dye: d.rival_dye })}</div>
      </div></section>`;
  }

  function render() {
    const root = $('duelsView'); if (!root) return;
    const head = `<div class="page-head"><div class="stack-s"><h1>Duels</h1><p class="dim">One day, two heroes. Whoever puts in more hours by midnight takes the pot.</p></div>`;
    if (!signedIn()) {
      root.innerHTML = head + `</div><div class="panel empty-note"><h2>Sign in to duel</h2><p>Duels are against people in your groups, so you need an account.</p><button class="btn go" data-act="showLogin">Sign up or log in</button></div>`;
      return;
    }
    if (!loaded) { root.innerHTML = head + '</div><p class="dim">Loading duels…</p>'; load(); return; }

    const done = list.filter(d => d.state === 'done'), wins = done.filter(d => d.winner === 'me').length, losses = done.filter(d => d.winner === 'rival').length;
    const net = done.reduce((s, d) => s + (d.winner === 'me' ? d.gold : d.winner === 'rival' ? -d.gold : 0), 0);
    const active = list.filter(d => d.state === 'active');
    const today = active.find(d => d.day === G.dayKey()) || null;
    const later = active.filter(d => d !== today);
    const incoming = list.filter(d => d.state === 'pending' && !d.i_challenged);
    const waiting = list.filter(d => d.state === 'pending' && d.i_challenged);
    const past = list.filter(d => !['pending', 'active'].includes(d.state)).slice(0, 8);

    const record = `<div class="duel-record"><span><b><span class="good">${wins}</span> – <span class="bad">${losses}</span></b><small>Wins – losses</small></span>
      <span><b class="${net >= 0 ? 'gold-t' : 'bad'}">${net >= 0 ? '+' : '−'}${num(Math.abs(net))}</b><small>Gold won overall</small></span></div></div>`;

    // challenge form
    const gear = bagGear();
    const rv = rivals.find(r => r.id === form.rival);
    const dayOpts = `<option value="" ${form.day < 2 ? 'selected' : ''} disabled>Another day…</option>` + [2, 3, 4, 5, 6, 7].map(n => `<option value="${n}" ${form.day === n ? 'selected' : ''}>${dayOf(n).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</option>`).join('');
    const challenge = `<section class="panel grow duel-form">
      <div class="stack-xs"><h2>Challenge a hero</h2><span class="dim small">Anyone in your groups. They have to accept and match your stake.</span></div>
      ${rivals.length ? `
      <fieldset><legend>1 · Who</legend><div class="rival-grid">${rivals.map((r, i) => `<button type="button" class="rival ${form.rival === r.id ? 'on' : ''}" data-rival="${r.id}">
        <span class="av" style="background:${COLORS[i % 5]}">${esc((r.name[0] || '?').toUpperCase())}</span><span class="stack-xs"><b>${esc(r.name)}</b><small class="dim">${esc(r.group_name)} · Lv ${r.level}</small></span></button>`).join('')}</div></fieldset>
      <fieldset><legend>2 · Which day</legend>
        <div class="seg" role="radiogroup">${[[0, 'Today'], [1, 'Tomorrow']].map(([n, l]) => `<button type="button" role="radio" aria-checked="${form.day === n}" class="${form.day === n ? 'on' : ''}" data-dday="${n}">${l}</button>`).join('')}
          <label class="seg-select ${form.day > 1 ? 'on' : ''}"><span class="sr">Another day</span><select id="duelDay">${dayOpts}</select></label></div>
        <span class="note">${form.day === 0 ? "A duel today only counts time worked after they accept, so a head start doesn't count." : 'It runs from midnight to midnight on that day.'}</span></fieldset>
      <fieldset><legend>3 · The stake</legend>
        <div class="row wrap"><label class="gold-input"><img src="${I.icon('E_Gold01')}" alt=""><span class="sr">Gold to wager</span><input id="duelGold" inputmode="numeric" value="${form.gold}" maxlength="7"><span class="dim small">gold</span></label>
          ${[100, 250, 500, 1000].map(a => `<button type="button" class="chip ${+form.gold === a ? 'on' : ''}" data-gold="${a}">${num(a)}</button>`).join('')}
          <span class="note">You have ${num(S.gold)}</span></div>
        <span class="small" style="color:#c9c2b4">Add an item <span class="dim">(optional, gear from your bag)</span></span>
        <div class="stake-items">${gear.length ? gear.map(it => `<button type="button" class="ibox-btn ${form.item === it.id ? 'on' : ''}" data-sitem="${it.id}" title="${esc(it.name)} · worth ${num(it.price)}" aria-label="${esc(it.name)}">
          <img src="${I.icon(it.icon)}" alt="">${form.item === it.id ? '<span class="tick">✓</span>' : ''}</button>`).join('') : '<span class="note">No gear in your bag to wager.</span>'}</div></fieldset>
      <div class="row wrap duel-send"><span class="grow small" style="color:#c9c2b4;line-height:1.5">${rv
        ? `${esc(rv.name)} puts up <b>${esc(stakeText(+form.gold || 0, ''))}</b>${form.item ? ` and an item worth at least the <b>${esc(itemName(form.item))}</b>` : ''}. Winner takes it all: <b class="gold-t">${esc(stakeText((+form.gold || 0) * 2, ''))}${form.item ? ' + 2 items' : ''}</b>.`
        : 'Pick someone to challenge.'}</span>
        <button class="btn go big" data-dact="send" ${busy || !rv ? 'disabled' : ''}>Send challenge</button></div>`
      : `<div class="empty-note"><p>You need someone to duel. Join or start a group, then challenge anyone in it.</p><a class="btn" href="#groups">Go to groups</a></div>`}
    </section>`;

    const incomingHtml = incoming.map(d => {
      const picking = answering && answering.id === d.id, need = d.rival_item ? itemPrice(d.rival_item) : 0;
      const ok = gear.filter(it => it.price >= need);
      return `<div class="panel you"><span class="kicker">Challenged you</span>
        <div class="row"><span class="av" style="background:#7ee08f">${esc((d.rival_name[0] || '?').toUpperCase())}</span>
          <span class="stack-xs grow"><b>${esc(d.rival_name)}</b><small style="color:#c9c2b4">${dayLabel(d.day)} · ${esc(stakeText(d.gold, d.rival_item))}</small></span>
          ${d.rival_item ? `<span class="ibox r-${I.byId[d.rival_item] ? I.byId[d.rival_item].rarity : 'Common'}" style="--s:40px"><img src="${I.icon(I.byId[d.rival_item].icon)}" alt="${esc(itemName(d.rival_item))}"></span>` : ''}</div>
        <span class="small" style="color:#c9c2b4">To accept, match ${num(d.gold)} gold${d.rival_item ? ` and an item worth at least ${num(need)}` : ''}.</span>
        ${picking && d.rival_item ? `<div class="stake-items">${ok.length ? ok.map(it => `<button type="button" class="ibox-btn ${answering.item === it.id ? 'on' : ''}" data-aitem="${it.id}" title="${esc(it.name)} · worth ${num(it.price)}" aria-label="${esc(it.name)}"><img src="${I.icon(it.icon)}" alt="">${answering.item === it.id ? '<span class="tick">✓</span>' : ''}</button>`).join('') : '<span class="note">No gear in your bag is worth enough.</span>'}</div>` : ''}
        <div class="row"><button class="btn go grow" data-dact="accept" data-id="${d.id}" ${busy || (picking && d.rival_item && !answering.item) ? 'disabled' : ''}>${d.rival_item && !picking ? 'Accept: pick an item' : 'Accept and match'}</button>
          <button class="btn" data-dact="decline" data-id="${d.id}" ${busy ? 'disabled' : ''}>Decline</button></div></div>`;
    }).join('');
    const listRow = (d, right) => `<div class="drow"><span class="grow"><b>${esc(d.rival_name)}</b> <span class="dim">· ${dayLabel(d.day)} · ${esc(stakeText(d.gold, d.i_challenged ? d.my_item : d.rival_item))}</span></span>${right}</div>`;
    const side = `<aside class="side">${incomingHtml}
      ${later.length ? `<div class="panel"><h2>Coming up</h2>${later.map(d => listRow(d, '<span class="dim small">Accepted</span>')).join('')}</div>` : ''}
      ${waiting.length ? `<div class="panel"><h2>Waiting on them</h2>${waiting.map(d => listRow(d, `<button class="btn sm" data-dact="cancel" data-id="${d.id}" ${busy ? 'disabled' : ''}>Cancel</button>`)).join('')}</div>` : ''}
      <div class="panel"><h2>Past duels</h2>${past.length ? past.map(d => {
        const [res, col, prize] = d.state === 'done'
          ? d.winner === 'me' ? ['W', 'good', [d.gold ? `+${num(d.gold)} gold` : '', itemName(d.rival_item)].filter(Boolean).join(' + ') || 'Won']
          : d.winner === 'rival' ? ['L', 'bad', [d.gold ? `−${num(d.gold)} gold` : '', itemName(d.my_item)].filter(Boolean).join(' · ') || 'Lost'] : ['T', 'dim', 'Tie']
          : ['–', 'dim', d.state === 'declined' ? 'Declined' : d.state === 'expired' ? 'Not answered' : 'Cancelled'];
        return `<div class="drow"><b class="${col}" style="width:22px">${res}</b><span class="stack-xs grow"><span><b>${esc(d.rival_name)}</b> <span class="dim">· ${dayLabel(d.day)}</span></span>
          ${d.state === 'done' ? `<small class="dim">${dur(d.my_seconds)} to ${dur(d.rival_seconds)}</small>` : ''}</span><b class="${col} small">${esc(prize)}</b></div>`;
      }).join('') : '<span class="note">No duels yet.</span>'}</div>
      <p class="note">Stakes are held until the duel ends at midnight (results are final an hour later). A tie hands them back. Only time with the timer running counts, up to 12 hours a day. Stakes come from, and go back to, your hero's gold and bag.</p>
    </aside>`;

    root.innerHTML = head + record + `${msg ? `<p class="msg ok">${msg}</p>` : ''}${err ? `<p class="msg err">${esc(err)}</p>` : ''}`
      + arena(today) + `<div class="cols">${challenge}${side}</div>`;
  }

  // ---------- events ----------
  document.addEventListener('click', e => {
    const root = $('duelsView'); if (!root || !root.contains(e.target)) return;
    const r = e.target.closest('[data-rival]'); if (r) { form.rival = r.dataset.rival; render(); return; }
    const dd = e.target.closest('[data-dday]'); if (dd) { form.day = +dd.dataset.dday; render(); return; }
    const g = e.target.closest('[data-gold]'); if (g) { form.gold = +g.dataset.gold; render(); return; }
    const si = e.target.closest('[data-sitem]'); if (si) { form.item = form.item === si.dataset.sitem ? '' : si.dataset.sitem; render(); return; }
    const ai = e.target.closest('[data-aitem]'); if (ai && answering) { answering.item = answering.item === ai.dataset.aitem ? '' : ai.dataset.aitem; render(); return; }
    const a = e.target.closest('[data-dact]'); if (!a) return;
    const d = list.find(x => x.id === a.dataset.id), lb = L();
    switch (a.dataset.dact) {
      case 'send': run(async () => { const n = await sendChallenge(); msg = `Challenge sent to ${esc(n)}. Your stake is held until they answer.`; }); break;
      case 'accept':
        if (!d) break;
        if (d.rival_item && !(answering && answering.id === d.id)) { answering = { id: d.id, item: '' }; render(); break; }
        run(() => accept(d, answering && answering.id === d.id ? answering.item : null), `Duel on! ${dayLabel(d.day)}, you against ${esc(d.rival_name)}.`); break;
      case 'decline': if (d && confirm(`Decline ${d.rival_name}'s challenge?`)) run(() => lb.rpc('duel_respond', { did: d.id, accept: false, item: null }), 'Challenge declined.'); break;
      case 'cancel': if (d && confirm(`Cancel your challenge to ${d.rival_name}? Your stake comes back.`)) run(() => lb.rpc('duel_cancel', { did: d.id }), 'Challenge cancelled.'); break;
    }
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'duelGold') { form.gold = e.target.value.replace(/\D/g, ''); }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'duelGold') render();
    if (e.target.id === 'duelDay') { form.day = +e.target.value; render(); }
  });
  document.addEventListener('lb:auth', () => { list = []; rivals = []; loaded = false; badge(); if (signedIn()) load(); });
  // Keep scores fresh: every minute on this screen, every few minutes elsewhere (for the badge and payouts).
  let ticks = 0;
  setInterval(() => { ticks++; if (!signedIn()) return; if (location.hash === '#duels' || ticks % 5 === 0) load(); }, 60e3);
  setInterval(() => { if (location.hash === '#duels' && loaded && list.some(d => d.state === 'active')) render(); }, 15e3);
  addEventListener('hashchange', () => { if (location.hash === '#duels') { msg = ''; if (loaded) load(); } });
  if (signedIn()) setTimeout(load, 1500);
  window.DUELS = { render, load, pick(id) { form.rival = id; } };   // pick: preselect a rival (from their profile)
})();
