// The main page (index.html): routes between screens by the address's #hash, and draws the Study, Hero,
// Inventory, Shop and History screens plus the session-finished pop-up. The battle itself is game.js;
// the Login, Leaderboard and Groups screens are leaderboard.js.
(() => {
  const el = id => document.getElementById(id);
  const I = ITEMS, G = GAME, S = GAME.S;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = n => Math.floor(n).toLocaleString();
  const clockFmt = sec => { sec = Math.floor(sec); return `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; };
  const pct = x => Math.round(x * 100) + '%';
  const slotName = id => (I.SLOTS.find(s => s.id === id) || {}).name || id;
  const heroName = () => (window.LEADERBOARD && LEADERBOARD.auth && LEADERBOARD.auth.name) || 'Adventurer';
  const ibox = (it, size = 56, extra = '') => it
    ? `<span class="ibox r-${it.rarity || 'Common'} ${extra}" style="--s:${size}px"><img src="${I.icon(it.icon)}" alt="">${it.up ? `<b class="upb">+${it.up}</b>` : ''}</span>`
    : `<span class="ibox empty ${extra}" style="--s:${size}px"></span>`;
  // Gear as it works now: worn pieces and bag pieces carry their merge level (items.js upgraded).
  const worn = sl => S.gear[sl] ? I.upgraded(I.byId[S.gear[sl]], (S.gearUp || {})[sl]) : null;
  const bagIt = b => b && I.upgraded(I.byId[b.id], b.up);
  const toast = (html, ms = 2600) => { const t = el('toast'); t.innerHTML = html; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); };
  const STAT_NOW = { str: v => v ? `+${v * 3} damage` : 'Nothing yet', vit: v => v ? `+${v * 20} HP` : 'Nothing yet', agi: v => v ? `+${v * 8}% speed` : 'Nothing yet', luk: v => v ? `+${v * 2}% crit, +${v * 5}% gold` : 'Nothing yet' };
  const STAT_EFFECT = { str: '+3 damage per point', vit: '+20 max HP per point', agi: '+8% attack speed per point; in the Arena also dodge chance and run speed', luk: '+2% crit and +5% gold per point' };

  // ---------- routing ----------
  const VIEWS = ['study', 'arena', 'hero', 'inventory', 'pets', 'shop', 'board', 'groups', 'history', 'duels', 'profile'];
  let view = 'study';
  function route() {
    const login = window.LEADERBOARD && LEADERBOARD.needsLogin;
    el('loginScreen').hidden = !login; el('app').hidden = login;
    loginShow(login); if (login) return;
    const h = location.hash.slice(1).split('/')[0];   // #profile/<id> is another player's profile
    view = VIEWS.includes(h) ? h : 'study';
    if (view === 'inventory' && prevView !== 'inventory') selected = null;
    if (prevView === 'inventory' && view !== 'inventory') G.clearFresh();
    prevView = view;
    document.querySelectorAll('.view').forEach(v => v.hidden = v.dataset.view !== view);
    document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + view));
    render();
    const on = document.querySelector('#nav a.on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 16;   // phones: keep the current tab in view
    scrollTo(0, 0);
  }
  let prevView = '';
  // Login art: every few seconds the scene crossfades to the next one and the hero comes back in another outfit.
  const LOGIN_LOOKS = ['wanderer', 'huntress', 'knight', 'archmage', 'ronin', 'sellsword', 'monk', 'queen', 'warlock', 'king'];
  let loginTimer = null, loginStep = 0;
  function loginPaint() {
    const phases = [...document.querySelectorAll('#loginScreen .phase')], p = phases[loginStep % phases.length], hero = el('loginHero');
    phases.forEach(x => x.classList.toggle('on', x === p));
    hero.style.top = p.dataset.ground + '%';
    hero.innerHTML = heroSprite(LOGIN_LOOKS[loginStep % LOGIN_LOOKS.length], { w: 648, h: 470, size: 4, ground: 0 });
  }
  function loginShow(on) {
    if (!on) { clearInterval(loginTimer); loginTimer = null; return; }
    if (!el('loginHero').firstChild) loginPaint();
    if (loginTimer || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    loginTimer = setInterval(() => {
      const hero = el('loginHero'); hero.classList.add('out');
      setTimeout(() => { loginStep++; loginPaint(); void hero.offsetWidth; hero.classList.remove('out'); }, 700);   // reflow first so the new outfit fades in
    }, 7000);
  }
  addEventListener('hashchange', route);
  // Jump to Study right after signing in (not on a token refresh or a rename), unless they were heading somewhere.
  let wasSignedIn = !!(window.LEADERBOARD && LEADERBOARD.auth);
  document.addEventListener('lb:auth', () => {
    const now = !!LEADERBOARD.auth;
    if (now && !wasSignedIn && !['#groups', '#profile'].includes(location.hash)) location.hash = '#study';
    wasSignedIn = now; route();
  });

  function render() {
    el('hdrGold').textContent = num(S.gold);
    el('heroName').textContent = heroName();
    ({ study: renderStudy, hero: renderHero, inventory: renderInventory, pets: renderPets, shop: renderShop, history: renderHistory,
      arena: () => window.ARENA && ARENA.render(), duels: () => window.DUELS && DUELS.render(), profile: () => window.PROFILE && PROFILE.render() }[view] || (() => {}))();
  }
  document.addEventListener('game:change', render);
  document.addEventListener('game:level', render);

  // ---------- study ----------
  function renderTimer() {
    const s = S.session, on = G.studying();
    el('clock').textContent = clockFmt(s ? s.sec : 0);
    el('clock').classList.toggle('on', on);
    el('tstate').classList.toggle('on', on);
    el('tstateText').textContent = on ? 'Working' : s ? 'Paused' : 'Not working';
    el('startBtn').textContent = s && !on ? 'Resume' : 'Start';
    el('startBtn').disabled = on || !!G.awaitingAway;
    el('pauseBtn').disabled = !on;
    el('stopBtn').disabled = !s;
    if (document.activeElement !== el('label') && s && s.label) el('label').value = s.label;
    el('rest').classList.toggle('hide', on || !!G.awaitingAway);
    el('restStart').textContent = s ? 'Resume working' : 'Start working';
    el('pill').classList.toggle('off', !on);
    el('pillText').textContent = s && s.label ? `Working on ${s.label}` : 'Working';
    el('pillClock').textContent = clockFmt(s ? s.sec : 0);
    el('today').textContent = G.fmtDur(S.days[G.dayKey()] || 0);
    el('week').textContent = G.fmtDur(G.weekSec());
    el('total').textContent = G.fmtDur(S.totalSec);
    el('ptsBadge').classList.toggle('some', S.points > 0);
    const pp = G.pouch(), chip = el('pouchChip');
    chip.hidden = !S.pet;
    if (S.pet) chip.innerHTML = `<i class="coin"></i>Pouch ${num(pp.gold)} / ${num(pp.cap)}${pp.gold ? ' · <u>Collect</u>' : ''}`;
  }
  el('pouchChip').onclick = () => { const g = G.collectPouch(); if (g) toast(`Collected <b>${num(g)} gold</b> from ${esc(G.petOf(S.pet).name)}'s pouch.`); };
  function renderStudy() {
    renderTimer();
    const notes = [];
    if (S.sage) notes.push("Sage's Draught: +25% gold until this session ends.");
    const sw = G.countInBag('secondwind'); if (sw) notes.push(`${sw} Scroll${sw > 1 ? 's' : ''} of Second Wind ready.`);
    el('buffNote').hidden = !notes.length; el('buffNote').textContent = notes.join(' ');
  }
  const start = () => G.startStudy(el('label').value);
  el('startBtn').onclick = start; el('restStart').onclick = start;
  el('label').addEventListener('keydown', e => { if (e.key === 'Enter' && !G.studying()) start(); });
  el('pauseBtn').onclick = () => G.pauseStudy();
  el('stopBtn').onclick = () => { G.stopStudy(); el('label').value = ''; };
  el('awayYes').onclick = () => G.answerAway(true);
  el('awayNo').onclick = () => G.answerAway(false);
  el('summaryOk').onclick = () => el('summary').classList.remove('show');
  setInterval(() => { if (view === 'study') renderTimer(); }, 250);

  // ---------- hero ----------
  function renderHero() {
    const need = G.xpNeed(S.level), left = need - S.xp, b = G.gearBonus();
    el('heroBig').innerHTML = heroSprite(S.outfit, { w: 480, h: 440, size: 4, ground: 120, dye: S.dye });
    el('heroBigName').textContent = heroName(); el('heroBigLvl').textContent = S.level;
    el('heroBigPrestige').textContent = S.prestige ? ` · Prestige ${S.prestige}` : '';
    { const R = G.RULES, p = S.prestige | 0, maxed = p >= R.prestigeMax, ready = S.level >= R.prestigeLevel;
      el('prestigeRank').textContent = p ? `${p} of ${R.prestigeMax}` : '';
      el('prestigeBonus').innerHTML = p ? `Now <b class="good">+${Math.round(p * R.prestigeXp * 100)}% XP · +${Math.round(p * R.prestigeGold * 100)}% gold</b>` : '';
      el('prestigeText').innerHTML = maxed ? 'You have reached the highest prestige. Your bonus is yours for good.'
        : `At level ${R.prestigeLevel}, start again from level 1 in the first zone, earning your stat points again as you level, and earn <b class="good">+${Math.round(R.prestigeXp * 100)}% XP</b> and <b class="good">+${Math.round(R.prestigeGold * 100)}% gold</b> for good. Each prestige adds more, up to ${R.prestigeMax}.`;
      el('prestigeBarWrap').hidden = maxed || ready;
      el('prestigeBar').style.width = Math.min(100, 100 * (S.level - 1) / (R.prestigeLevel - 1)) + '%';
      el('prestigeBtn').hidden = maxed;
      el('prestigeBtn').disabled = !ready;
      el('prestigeBtn').className = ready ? 'btn go' : 'btn';
      el('prestigeBtn').textContent = ready ? `Prestige ${p + 1}` : `Opens at level ${R.prestigeLevel} · you're ${S.level}`;
    }
    el('heroXpText').textContent = `XP ${num(S.xp)} / ${num(need)}`;
    el('heroXpEta').textContent = `About ${G.fmtDur(left / (G.RULES.xpPerMin * G.xpMult() * 2) * 60)} of work to level ${S.level + 1}`;   // kills add about as much XP as the time itself
    el('heroXpBar').style.width = (100 * S.xp / need) + '%';
    const base = G.power() - b.dmg;
    const cells = [
      ['Damage', G.power(), b.dmg ? `${base} + ${b.dmg} from gear` : 'Strength raises this'],
      ['Max HP', G.maxHp(), b.hp ? `+${b.hp} from gear` : `${S.hp} now`],
      ['Attack speed', (G.atkSpeed() / 1.25).toFixed(2) + '/s', b.spd ? `+${pct(b.spd)} from gear` : 'Agility raises this'],
      ['Crit chance', pct(G.crit()), b.crit ? `+${pct(b.crit)} from gear` : 'Luck raises this'],
      ['Gold bonus', '+' + pct(G.goldMult() - 1), S.sage ? "Includes Sage's Draught" : b.gold ? `+${pct(b.gold)} from gear` : 'Luck raises this'],
      ['Best stage', `Zone ${G.zoneOf(S.best) + 1} · ${G.waveOf(S.best)}`, 'Boss at wave 10'],
    ];
    el('heroDerived').innerHTML = cells.map(([l, v, n]) => `<div class="dcell"><span>${l}</span><b>${v}</b><small>${n}</small></div>`).join('');
    el('heroPts').textContent = `${S.points} point${S.points === 1 ? '' : 's'} to spend`; el('heroPts').classList.toggle('some', S.points > 0);
    el('heroStats').innerHTML = G.STATS.map(s => `<div class="hstat"><span class="ic"><img src="assets/icons/${s.icon}.svg" alt=""></span>
      <div class="stack-xs grow"><b style="font-size:15px">${s.name}</b><span class="dim small">${STAT_EFFECT[s.id]}</span></div>
      <div class="v"><b>${S.stats[s.id]}</b><small>${STAT_NOW[s.id](S.stats[s.id])}</small></div>
      <button data-hstat="${s.id}" ${S.points ? '' : 'disabled'} aria-label="Add a point to ${s.name}">+</button></div>`).join('');
    const spent = Object.values(S.stats).reduce((a, x) => a + x, 0);
    el('respecText').textContent = spent ? `Changed your mind? Get all ${spent} points back.` : 'Points you spend can be reset later for gold.';
    el('respecBtn').textContent = `Reset points · ${num(G.respecCost())} gold`; el('respecBtn').disabled = !spent;
    el('heroGear').innerHTML = I.SLOTS.map(sl => {
      const it = worn(sl.id), open = G.slotOpen(sl.id);
      return `<button class="gslot ${it ? '' : 'empty'}" data-goslot="${sl.id}"><span class="sl">${sl.name}</span>${ibox(it, 52)}
        <span class="nm">${it ? esc(it.name) : open ? 'Empty' : `Opens at level ${sl.lv}`}</span><span class="ef">${it ? I.effect(it) : ''}</span></button>`;
    }).join('');
    const gearInBag = S.bag.filter(x => I.byId[x.id].kind === 'gear').length, sup = S.bag.filter(x => I.byId[x.id].kind === 'supply').reduce((a, x) => a + x.n, 0);
    el('heroBagNote').innerHTML = S.bag.length ? `In your bag: <b class="txt">${gearInBag}</b> piece${gearInBag === 1 ? '' : 's'} of gear${sup ? `, <b class="txt">${sup}</b> older suppl${sup === 1 ? 'y' : 'ies'}` : ''}.` : 'Your bag is empty. Gear comes from the shop, mystery packs and bosses.';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-hstat]'); if (b) { G.spendPoint(b.dataset.hstat); return; }
    const g = e.target.closest('[data-goslot]'); if (g) { selected = { slot: g.dataset.goslot }; location.hash = '#inventory'; }
  });
  el('prestigeBtn').onclick = () => {
    const R = G.RULES, n = (S.prestige | 0) + 1;
    if (!confirm(`Prestige ${n}: go back to level 1 and the first zone. Your stat points reset, and you earn them again as you level.\n\nYou keep gear, outfits, pets, gold, hours and badges, and get +${Math.round(n * R.prestigeXp * 100)}% XP and +${Math.round(n * R.prestigeGold * 100)}% gold for good.`)) return;
    const r = G.prestige(); el('prestigeMsg').textContent = r.error || '';
    if (!r.error) toast(`<b>Prestige ${r.prestige}!</b> Back to level 1, stronger for good.`, 4000);
  };
  el('respecBtn').onclick = () => {
    if (!confirm(`Reset all stat points for ${num(G.respecCost())} gold?`)) return;
    const r = G.respec(); el('respecMsg').textContent = r.error || '';
  };

  // ---------- inventory ----------
  let selected = null, bagTab = 'all';   // selected: { i } a bag slot, or { slot } an equipped slot
  function renderInventory() {
    el('invHero').innerHTML = heroSprite(S.outfit, { w: 370, h: 320, size: 2.8, ground: 40, dye: S.dye });
    const cp = G.petOf(S.pet);
    el('invOutfit').innerHTML = esc(G.outfitOf(S.outfit).name) + (cp ? ` · with <b>${esc(cp.name)}</b>` : '');
    el('invPet').innerHTML = cp ? petHtml(cp.id, { size: 96, w: 120 }) : '';
    if (cp) { const pp = G.pouch();
      el('invCompanion').innerHTML = `<span class="ibox comp-box" style="--s:60px">${petHtml(cp.id, { size: 50, w: 56 })}</span>
        <span class="stack-xs grow"><span class="sl">Companion</span><b>${esc(cp.name)}</b><small class="dim">${pp.rate} gold/h · pouch <b class="gold-t">${num(pp.gold)}</b> / ${num(pp.cap)}</small></span><a href="#pets" class="small">Pets</a>`;
    } else el('invCompanion').innerHTML = `<span class="ibox empty" style="--s:60px"></span><span class="stack-xs grow"><span class="sl">Companion</span><small class="dim">None yet. A pet earns gold every hour, even while you're away.</small></span><a href="#pets" class="small">Find one</a>`;
    const dye = I.DYES.find(d => d.id === S.dye);
    el('invEquipped').innerHTML = I.SLOTS.map(sl => {
      const it = worn(sl.id), open = G.slotOpen(sl.id), sel = selected && selected.slot === sl.id;
      return `<button class="eq ${sel ? 'sel' : ''}" data-eq="${sl.id}">${ibox(it, 60)}<span class="sl">${sl.name}</span>
        <span class="nm ${it ? '' : 'dim'}">${it ? esc(it.name) : open ? 'Empty' : `Level ${sl.lv}`}</span></button>`;
    }).join('') + `<a class="eq" href="#inventory" data-scrollto="wardrobe"><span class="ibox r-Look" style="--s:60px"><img src="assets/items/Ac_Medal01.png" alt=""></span><span class="sl">Outfit</span><span class="nm">${esc(G.outfitOf(S.outfit).name)}</span></a>
      <a class="eq" href="#inventory" data-scrollto="dyes"><span class="ibox ${S.dye === 'none' ? 'empty' : 'r-Look'}" style="--s:60px">${S.dye === 'none' ? '' : `<i style="width:28px;height:28px;border-radius:50%;background:${dye.swatch}"></i>`}</span><span class="sl">Dye</span><span class="nm ${S.dye === 'none' ? 'dim' : ''}">${esc(dye.name)}</span></a>`;
    const b = G.gearBonus();
    const parts = [b.dmg && `+${b.dmg} damage`, b.hp && `+${b.hp} HP`, b.spd && `+${pct(b.spd)} speed`, b.crit && `+${pct(b.crit)} crit`, b.gold && `+${pct(b.gold)} gold`].filter(Boolean);
    const pk = I.perkHtml(G.outfitOf(S.outfit));
    el('invBonus').innerHTML = (parts.length ? `From gear: <b class="good">${parts.join(' · ')}</b>` : 'Nothing equipped yet. Pick gear from your bag to wear it.')
      + (pk ? `<br>From your outfit: <b class="good">${pk}</b>` : '');
    el('bagCount').textContent = `${S.bag.length} of ${I.BAG_SIZE} slots`;
    document.querySelectorAll('#bagTabs button').forEach(x => x.classList.toggle('on', x.dataset.bag === bagTab));
    el('bag').innerHTML = Array.from({ length: I.BAG_SIZE }, (_, i) => {
      const b = S.bag[i]; if (!b) return '<span class="cell empty"></span>';
      const it = bagIt(b), hide = bagTab !== 'all' && it.kind !== bagTab, mi = it.kind === 'gear' && G.mergeInfo(i);
      return `<button class="cell r-${it.rarity || 'Common'} ${selected && selected.i === i ? 'sel' : ''} ${hide ? 'dim-out' : ''} ${mi && mi.can ? 'can-merge' : ''}" data-cell="${i}" title="${esc(it.name)}${mi && mi.can ? ' · can merge' : ''}">
        <img src="${I.icon(it.icon)}" alt="${esc(it.name)}">${b.n > 1 ? `<span class="ct">${b.n}</span>` : ''}${b.up ? `<span class="ct up">+${b.up}</span>` : ''}${b.fresh ? '<span class="new">NEW</span>' : mi && mi.can ? '<span class="new mrg">MERGE</span>' : ''}</button>`;
    }).join('');
    el('wardrobe').innerHTML = I.OUTFITS.filter(o => !o.secret || S.looks.includes(o.id)).map(o => {
      const have = S.looks.includes(o.id), can = G.lookUnlocked(o), on = S.outfit === o.id;
      const state = on ? ['Wearing', 'gold-t'] : have ? ['Owned', 'good'] : o.drop ? [o.how, 'dim'] : can ? ['Claim in shop', 'gold-t'] : o.earn ? [G.earnProgress(o).short, 'dim'] : [`Shop · ${num(o.price)}`, 'dim'];
      return `<button class="look ${on ? 'on' : ''} ${have ? '' : 'locked'}" data-look="${o.id}">${heroSprite(o.id, { w: 124, h: 106, size: 1.25, dye: on ? S.dye : 'none' })}<b>${o.name}</b><small class="perk">${I.perkHtml(o) || 'No perk'}</small><small class="${state[1]}">${state[0]}</small></button>`;
    }).join('');
    el('dyes').innerHTML = I.DYES.filter(d => !d.secret || S.dyes.includes(d.id)).map(d => {
      const have = S.dyes.includes(d.id);
      return `<button class="dye ${S.dye === d.id ? 'on' : ''} ${have ? '' : 'locked'}" data-dye="${d.id}"><i style="background:${d.swatch}"></i>${d.name}${have ? '' : ` <small>${num(d.price)}</small>`}</button>`;
    }).join('');
    renderDetail();
  }
  function renderDetail() {
    const box = el('invDetail');
    let it = null, from = null;
    if (selected && selected.i != null && S.bag[selected.i]) { it = bagIt(S.bag[selected.i]); from = 'bag'; }
    else if (selected && selected.slot && S.gear[selected.slot]) { it = worn(selected.slot); from = 'slot'; }
    if (!it) {
      box.innerHTML = `<span class="kicker">Selected</span><span class="dim small" style="line-height:1.5">${selected && selected.slot ? `Nothing in your ${slotName(selected.slot).toLowerCase()} slot. Pick something from your bag, or find gear in the <a href="#shop">shop</a>.` : 'Pick something in your bag or an equipped slot to see what it does.'}</span>
        <span class="note">Selling gives back a third of the shop price. Outfits and dyes can't be sold.</span>`;
      return;
    }
    const isGear = it.kind === 'gear';
    let rows = '';
    if (isGear) {
      const slot = from === 'slot' ? selected.slot : (it.slot === 'charm' && S.gear.charm && G.slotOpen('charm2') && !S.gear.charm2 ? 'charm2' : it.slot);
      const cur = from === 'bag' ? worn(slot) : null;
      const stat = it.dmg ? ['Damage', 'dmg', G.power()] : it.hp ? ['Max HP', 'hp', G.maxHp()] : null;
      if (from === 'bag' && stat) { const after = stat[2] - (cur ? cur[stat[1]] || 0 : 0) + it[stat[1]]; rows += `<div><span>${stat[0]}</span><b class="${after >= stat[2] ? 'good' : 'bad'}">${stat[2]} → ${after}</b></div>`; }
      else rows += `<div><span>Gives</span><b class="good">${I.effect(it)}</b></div>`;
      if (from === 'bag') rows += `<div><span>${cur ? 'Replaces' : 'Slot'}</span><span>${cur ? `${esc(cur.name)} (${I.effect(cur)})` : slotName(slot) + ' (empty)'}</span></div>`;
      rows += `<div><span>Needs</span><span class="${S.level < it.lv ? 'bad' : ''}">Level ${it.lv}</span></div>`;
    } else rows = `<div><span>Effect</span><b class="good">${esc(it.effect)}</b></div><div><span>You have</span><span>${G.countInBag(it.id)}</span></div>`;
    // Gear: say what it replaces. With both charm slots full, pick which charm goes. Worn gear lists what in the bag could replace it.
    let equipBtns = '', swaps = '';
    if (isGear && from === 'bag') {
      const lock = S.level < it.lv ? 'disabled' : '';
      const slots = it.slot === 'charm' && G.slotOpen('charm2') && S.gear.charm && S.gear.charm2 ? ['charm', 'charm2'] : [null];
      equipBtns = slots.map(sl => {
        const at = sl || (it.slot === 'charm' && S.gear.charm && G.slotOpen('charm2') && !S.gear.charm2 ? 'charm2' : it.slot), cur = worn(at);
        return `<button class="btn go big" data-inv="equip" ${sl ? `data-slot="${sl}"` : ''} ${lock}>${cur ? `Replace ${esc(cur.name)}` : 'Equip'}</button>`;
      }).join('');
    }
    if (isGear && from === 'slot') {
      const fits = S.bag.map((b, i) => [bagIt(b), i]).filter(([x]) => x && x.kind === 'gear' && (x.slot === selected.slot || (x.slot === 'charm' && selected.slot === 'charm2')));
      if (fits.length) swaps = `<div class="stack-xs"><span class="kicker">Replace with</span>${fits.map(([x, i]) => `<div class="row" style="gap:10px">${ibox(x, 36)}<div class="stack-xs grow"><span class="small" style="font-weight:600">${esc(x.name)}</span><span class="small good">${I.effect(x)}</span></div><button class="btn sm go" data-inv="swapin" data-i="${i}" ${S.level < x.lv ? `disabled title="Needs level ${x.lv}"` : ''}>${S.level < x.lv ? `Lv ${x.lv}` : 'Swap in'}</button></div>`).join('')}</div>`;
    }
    // Merging: two of the same piece at the same level make one a level higher.
    let mergeHtml = '';
    if (isGear && from === 'bag') {
      const m = G.mergeInfo(selected.i), base = I.byId[it.id];
      if (m && m.max) mergeHtml = `<div class="merge done"><b>Fully merged</b><span class="dim small">+${I.MAX_UP} is as strong as it gets.</span></div>`;
      else if (m && m.can) {
        const nx = I.upgraded(base, m.next), poor = S.gold < m.fee;
        mergeHtml = `<div class="merge"><div class="row"><b class="good">Merge</b><span class="sp"></span><span class="dim small">2 of the same → 1 stronger</span></div>
          <div class="merge-eq">${ibox(it, 44)}<b class="dim">+</b>${ibox(m.slot ? worn(m.slot) : bagIt(S.bag[m.j]), 44)}<b class="good">→</b>${ibox(nx, 50)}</div>
          <div class="kv"><div><span>Now</span><b>${I.effect(it)}</b></div><div><span>After</span><b class="good">${I.effect(nx)}</b></div><div><span>Fee</span><span class="${poor ? 'bad' : 'gold-t'}">${num(m.fee)} gold</span></div></div>
          <button class="btn big merge-btn" data-inv="merge" ${poor ? `disabled title="Needs ${num(m.fee)} banked gold"` : ''}>Merge into ${esc(nx.name)}</button>
          ${m.slot ? `<span class="dim small">Merges with the one you're wearing, which stays on.</span>` : ''}</div>`;
      } else if (m) mergeHtml = `<span class="dim small">Find another <b class="txt">${esc(it.name)}</b> to merge it into a <b class="txt">+${m.next}</b>.</span>`;
    }
    if (isGear && from === 'slot') {
      const up = (S.gearUp || {})[selected.slot] || 0, k = S.bag.findIndex(b => b.id === it.id && (b.up || 0) === up);
      if (k >= 0 && up < I.MAX_UP) mergeHtml = `<button class="btn ghost big" data-cell="${k}">Another copy is in your bag: merge it</button>`;
    }
    const actions = from === 'slot'
      ? `<button class="btn big" data-inv="unequip">Take off</button>${swaps}`
      : isGear ? equipBtns
               : it.id === 'secondwind' ? '' : `<button class="btn go big" data-inv="use">${it.id === 'chest' ? 'Open it' : 'Use'}</button>`;
    box.innerHTML = `<span class="kicker">Selected</span>
      <div class="row" style="gap:12px">${ibox(it, 64)}<div class="stack-xs"><span style="font:700 17px var(--font)">${esc(it.name)}</span><span class="small ${isGear ? 'c-' + it.rarity : 'dim'}" style="font-weight:600">${isGear ? `${it.rarity} · ${slotName(it.slot)}` : 'Supply'}</span></div></div>
      <span class="dim small" style="line-height:1.5">${esc(it.note)}</span>
      <div class="kv">${rows}</div>
      ${mergeHtml}
      ${actions}
      ${from === 'bag' ? `<button class="btn ghost big" data-inv="sell">Sell${S.bag[selected.i].n > 1 ? ' one' : ''} for ${num(G.sellPrice(it.id, S.bag[selected.i].up))} gold</button>` : ''}
      <span class="msg err" id="invMsg"></span>
      <span class="note">Selling gives back a third of the shop price. Outfits and dyes can't be sold.</span>`;
  }
  function invResult(r, okMsg) { if (r.error) { const m = el('invMsg'); if (m) m.textContent = r.error; else toast(r.error); } else if (okMsg) toast(okMsg); }
  document.addEventListener('click', e => {
    if (view !== 'inventory') return;
    const c = e.target.closest('[data-cell]'); if (c) { selected = { i: +c.dataset.cell }; renderInventory(); return; }
    const q = e.target.closest('[data-eq]'); if (q) { selected = { slot: q.dataset.eq }; renderInventory(); return; }
    const t = e.target.closest('[data-bag]'); if (t) { bagTab = t.dataset.bag; renderInventory(); return; }
    const sc = e.target.closest('[data-scrollto]'); if (sc) { e.preventDefault(); el(sc.dataset.scrollto).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const lk = e.target.closest('[data-look]');
    if (lk) { const o = G.outfitOf(lk.dataset.look); if (S.looks.includes(o.id)) G.setOutfit(o.id); else location.hash = '#shop'; return; }
    const dy = e.target.closest('[data-dye]');
    if (dy) { if (S.dyes.includes(dy.dataset.dye)) G.setDye(dy.dataset.dye); else location.hash = '#shop'; return; }
    const a = e.target.closest('[data-inv]'); if (!a) return;
    const it = selected && (selected.i != null ? I.byId[(S.bag[selected.i] || {}).id] : I.byId[S.gear[selected.slot]]);
    switch (a.dataset.inv) {
      case 'equip': { const r = G.equip(selected.i, a.dataset.slot); if (!r.error) { const slot = a.dataset.slot || Object.keys(S.gear).find(k => S.gear[k] === it.id); selected = { slot }; } invResult(r); break; }
      case 'merge': { const r = G.merge(selected.i); if (!r.error) { selected = r.slot ? { slot: r.slot } : { i: r.i }; toast(`Merged: <b>${esc(I.byId[it.id].name)} +${r.up}</b>.`); } invResult(r); break; }
      case 'swapin': { const r = G.equip(+a.dataset.i, selected.slot); invResult(r); break; }
      case 'unequip': { const r = G.unequip(selected.slot); if (!r.error) selected = { i: S.bag.length - 1 }; invResult(r); break; }
      case 'use': { const r = G.useItem(selected.i); if (r.got) { selected = { i: S.bag.findIndex(b => b.id === r.got && b.fresh) }; toast(`The chest held <b>${I.byId[r.got].name}</b>!`, 3600); } else if (!S.bag[selected.i] || S.bag[selected.i].id !== it.id) selected = null; invResult(r, r.error || r.got ? '' : `Used ${it.name}.`); break; }
      case 'sell': {
        const sup = (S.bag[selected.i] || {}).up || 0;
        if (it.kind === 'gear' && (it.rarity === 'Epic' || it.price >= 1500 || sup) && !confirm(`Sell ${it.name}${sup ? ` +${sup}` : ''} for ${num(G.sellPrice(it.id, sup))} gold? You'd pay ${num(it.price)} to buy it back, if it's in the shop${sup ? ', and merge it again' : ''}.`)) break;
        const r = G.sell(selected.i); if (!S.bag[selected.i] || S.bag[selected.i].id !== it.id) selected = null; invResult(r, r.error ? '' : `Sold for ${num(r.gold)} gold.`); break;
      }
    }
    renderInventory();
  });

  // ---------- pets ----------
  let petSel = null, petTab = 'all';
  const zoneName = i => G.ZONES[i].title;
  function petState(p) {
    const have = S.pets.includes(p.id);
    if (S.pet === p.id) return ['Companion', 'gold-t'];
    if (have) return [p.secret ? 'Secret · found' : 'Yours', p.secret ? 'c-Epic' : 'good'];
    if (p.price) return [`Adopt · ${num(p.price)}`, 'dim'];
    if (p.earn) { const e = G.earnProgress(p); return G.petUnlocked(p) ? ['Ready to claim', 'gold-t'] : [`${e.short} · ${e.left}`, 'dim']; }
    if (p.wild != null) return [`Wild · ${zoneName(p.wild)}`, 'dim'];
    return ['', 'dim'];
  }
  function renderPouch() {
    const box = el('pouchPanel'), p = G.petOf(S.pet);
    if (!p) { box.innerHTML = `<h2 class="h2l sm">Pouch</h2><span class="dim small" style="line-height:1.5">A companion fills a pouch with gold every hour, even while you're away. Adopt a pet below, or find one while you work.</span>`; return; }
    const pp = G.pouch(), full = pp.gold >= pp.cap;
    box.innerHTML = `<div class="row" style="align-items:baseline"><h2 class="h2l sm">${esc(p.name)}'s pouch</h2><span class="sp"></span><span class="dim small">${pp.rate} gold an hour</span></div>
      <div class="row" style="gap:10px;align-items:center"><i class="coin big"></i><b class="pouch-num">${num(pp.gold)}</b><span class="dim">/ ${num(pp.cap)} gold</span></div>
      <div class="thin pouch-bar"><i style="width:${100 * pp.gold / pp.cap}%"></i></div>
      <span class="small ${full ? 'gold-t' : 'dim'}">${full ? 'Full. Collect it so it keeps filling.' : `Full in ${G.fmtDur(pp.fullIn)}`}</span>
      <button class="btn go big" data-pet="collect" ${pp.gold ? '' : 'disabled'}>${pp.gold ? `Collect ${num(pp.gold)} gold` : 'Nothing to collect yet'}</button>
      <span class="note">Your companion earns whether the timer runs or not. The pouch holds a day's worth, then waits for you. Gold goes straight to your bank.</span>`;
  }
  function renderPets() {
    const p = G.petOf(S.pet);
    el('petStand').innerHTML = p ? petHtml(p.id, { size: 210, w: 340 }) : '<span class="dim small pet-none">No companion yet. Adopt or find a pet below.</span>';
    el('petTag').innerHTML = p ? `Companion <b>${esc(p.name)}</b>` : '';
    el('petStand').parentNode.classList.toggle('empty', !p);
    renderPouch();
    const shown = I.PETS.filter(x => !x.secret || S.pets.includes(x.id));
    const hidden = I.PETS.length - shown.length;
    el('petCount').textContent = `${S.pets.length} of ${shown.length} found${hidden ? ` · ${hidden} secret${hidden === 1 ? '' : 's'} still hidden` : ''}`;
    document.querySelectorAll('#petTabs button').forEach(x => x.classList.toggle('on', x.dataset.ptab === petTab));
    const inTab = x => petTab === 'all' || (petTab === 'yours' ? S.pets.includes(x.id) : petTab === 'adopt' ? !!x.price : petTab === 'earn' ? !!x.earn : x.wild != null);
    el('petGrid').innerHTML = shown.filter(inTab).map(x => {
      const have = S.pets.includes(x.id), unknown = x.wild != null && !have, [st, cls] = petState(x);
      return `<button class="petcard ${S.pet === x.id ? 'on' : ''} ${have ? '' : 'locked'} ${petSel === x.id ? 'sel' : ''} ${x.secret ? 'secret' : ''}" data-petcard="${x.id}">
        <i class="r-dot ${x.rarity}" title="${x.rarity}"></i>${petHtml(x.id, { size: 72, unknown })}
        <b>${unknown ? '???' : esc(x.name)}</b><small class="${cls}">${st}</small><small class="dim">${I.PET_RATE[x.rarity]} gold/h</small></button>`;
    }).join('') || '<span class="dim small">None here yet.</span>';
    renderPetDetail();
  }
  function renderPetDetail() {
    const box = el('petDetail'), x = G.petOf(petSel || S.pet);
    if (!x) { box.innerHTML = `<span class="kicker">Selected</span><span class="dim small" style="line-height:1.5">Pick a pet to see what it earns and how to get it.</span>`; return; }
    const have = S.pets.includes(x.id), unknown = x.wild != null && !have, rate = I.PET_RATE[x.rarity];
    let btn = '';
    if (S.pet === x.id) btn = '<button class="btn big goldline" disabled>Your companion</button>';
    else if (have) btn = '<button class="btn go big" data-pet="use">Make companion</button>';
    else if (x.price) btn = S.gold >= x.price ? `<button class="btn go big" data-pet="buy">Adopt · ${num(x.price)} gold</button>` : `<button class="btn big ghost" disabled>Needs ${num(x.price)} banked gold</button>`;
    else if (x.earn) btn = G.petUnlocked(x) ? '<button class="btn go big" data-pet="buy">Claim it</button>' : `<button class="btn big ghost" disabled>${G.earnProgress(x).left}</button>`;
    const how = x.price ? `Adopt for ${num(x.price)} gold` : x.earn ? `${x.how}${G.earnProgress(x).you ? ` (${G.earnProgress(x).you})` : ''}` : x.how;
    const sw = S.pet && S.pet !== x.id && have ? G.pouch().gold : 0;
    box.innerHTML = `<span class="kicker">Selected</span>
      <div class="pet-portrait">${petHtml(x.id, { size: 104, unknown })}</div>
      <div class="stack-xs"><span style="font:700 19px var(--font)">${unknown ? '???' : esc(x.name)}</span><span class="small c-${x.rarity}" style="font-weight:600">${x.rarity}${x.wild != null ? ' · Wild pet' : x.secret ? ' · Secret' : ''}</span></div>
      <span class="dim small" style="line-height:1.5">${unknown ? `Something lives in ${zoneName(x.wild)}. Work there and it might follow you home.` : esc(x.note)}</span>
      <div class="kv"><div><span>Earns</span><b class="good">${rate} gold an hour</b></div><div><span>Pouch holds</span><span>${num(rate * G.RULES.pouchHours)} gold</span></div>${have ? '' : `<div><span>How</span><span style="text-align:right">${esc(how)}</span></div>`}</div>
      ${btn}<span class="msg err" id="petMsg"></span>
      <span class="note">${sw ? `Switching banks the ${num(sw)} gold in ${esc(G.petOf(S.pet).name)}'s pouch first, so nothing is lost. ` : 'Switching companions banks the pouch first. '}Pets can't be sold.</span>`;
  }
  document.addEventListener('click', e => {
    if (view !== 'pets') return;
    const c = e.target.closest('[data-petcard]'); if (c) { petSel = c.dataset.petcard; renderPets(); return; }
    const t = e.target.closest('[data-ptab]'); if (t) { petTab = t.dataset.ptab; renderPets(); return; }
    const a = e.target.closest('[data-pet]'); if (!a) return;
    const id = petSel || S.pet;
    if (a.dataset.pet === 'collect') { const g = G.collectPouch(); if (g) toast(`Collected <b>${num(g)} gold</b>.`); }
    else if (a.dataset.pet === 'use') { const r = G.setPet(id); if (r.error) el('petMsg').textContent = r.error; else toast(`<b>${esc(G.petOf(id).name)}</b> is your companion now.${r.banked ? ` Banked ${num(r.banked)} gold from the old pouch.` : ''}`); }
    else if (a.dataset.pet === 'buy') { const r = G.buy('pet', id); if (r.error) el('petMsg').textContent = r.error; else toast(`<b>${esc(G.petOf(id).name)}</b> joined your pets!`); }
    renderPets();
  });
  setInterval(() => { if (view === 'pets') renderPouch(); }, 5000);
  // A pet found while working (wild) or by a secret session name.
  let foundId = null;
  document.addEventListener('game:pet', e => {
    const x = G.petOf(e.detail.id); if (!x) return; foundId = x.id;
    el('petFoundArt').innerHTML = petHtml(x.id, { size: 120 });
    el('petFoundKicker').textContent = e.detail.secret ? 'Secret pet' : 'Rare encounter';
    el('petFoundKicker').classList.toggle('secret', !!e.detail.secret);
    el('petFoundTitle').textContent = e.detail.secret ? `You found ${x.name}!` : `A ${x.name} followed you!`;
    el('petFoundMsg').textContent = `It joined your pets. ${x.rarity} · ${I.PET_RATE[x.rarity]} gold an hour.`;
    el('petFoundUse').hidden = S.pet === x.id;
    el('petFound').classList.add('show');
  });
  el('petFoundOk').onclick = () => el('petFound').classList.remove('show');
  el('petFoundUse').onclick = () => { const r = G.setPet(foundId); el('petFound').classList.remove('show'); if (!r.error) toast(`<b>${esc(G.petOf(foundId).name)}</b> is your companion now.${r.banked ? ` Banked ${num(r.banked)} gold from the old pouch.` : ''}`); };

  // ---------- shop ----------
  function restockIn() {
    const next = new Date(G.dayKey() + 'T00:00'); next.setDate(next.getDate() + 1);
    const m = Math.max(1, Math.ceil((next - Date.now()) / 60e3)), h = Math.floor(m / 60);
    return h ? `${h} hour${h === 1 ? '' : 's'} ${m % 60} min` : `${m} min`;
  }
  const buyBtn = (kind, id, price, extra = {}) => {
    if (extra.locked) return `<button class="btn sm ghost" disabled>${extra.locked}</button>`;
    if (S.gold < price) return `<button class="btn sm ghost" disabled title="Needs ${num(price)} banked gold">${num(price)} g</button>`;
    return `<button class="btn sm go" data-buy="${kind}:${id}">Buy · ${num(price)}</button>`;
  };
  let lastPack = null;   // what the last mystery pack held, shown under the packs
  function renderShop() {
    el('restock').textContent = restockIn(); el('shopGold').textContent = num(S.gold);
    el('shopGear').innerHTML = G.shopStock().map(it => {
      const locked = S.level < it.lv, owned = S.bag.filter(b => b.id === it.id).length + Object.values(S.gear).filter(x => x === it.id).length;
      return `<div class="card ${locked ? 'locked' : ''}"><div class="row">${ibox(it, 56)}<div class="stack-xs"><span class="nm">${esc(it.name)}</span><span class="rr c-${it.rarity}">${it.rarity} · ${slotName(it.slot)}</span></div></div>
        <div class="ef">${I.effect(it)}</div>
        <div class="row" style="justify-content:space-between;gap:6px"><span class="req ${locked ? 'bad' : ''}">${locked ? `Needs level ${it.lv}` : owned ? `You have ${owned}` : `Level ${it.lv}+`}</span>${buyBtn('gear', it.id, it.price, { locked: locked && 'Locked' })}</div></div>`;
    }).join('');
    el('shopLooks').innerHTML = I.OUTFITS.filter(o => !o.secret && !o.drop).map(o => {
      const have = S.looks.includes(o.id), can = G.lookUnlocked(o), on = S.outfit === o.id;
      let btn;
      if (on) btn = '<button class="btn sm goldline" disabled>Wearing</button>';
      else if (have) btn = `<button class="btn sm" data-wear="${o.id}">Wear</button>`;
      else if (o.earn) btn = can ? `<button class="btn sm go" data-buy="outfit:${o.id}">Claim it</button>`
        : `<button class="btn sm ghost" disabled>${G.earnProgress(o).left}</button>`;
      else btn = buyBtn('outfit', o.id, o.price);
      const how = o.earn && G.earnProgress(o).you && !have ? `${o.how} (${G.earnProgress(o).you})` : o.how;
      return `<div class="lookcard ${on ? 'on' : ''}"><div class="stage">${heroSprite(o.id, { w: 200, h: 170, size: 2, ground: 10 })}</div>
        <div class="body"><b>${o.name}</b><small>${how}</small><small class="perk">${I.perkHtml(o) || 'No perk'}</small>${btn}</div></div>`;
    }).join('');
    el('shopDyes').innerHTML = '<span class="dim small" style="margin-right:4px">Dyes, for any outfit:</span>' + I.DYES.filter(d => d.price && !d.secret).map(d => {
      const have = S.dyes.includes(d.id);
      return have ? `<span class="dye ${S.dye === d.id ? 'on' : ''}"><i style="background:${d.swatch}"></i>${d.name} <small>owned</small></span>`
        : `<button class="dye" data-buy="dye:${d.id}" ${S.gold < d.price ? 'disabled' : ''}><i style="background:${d.swatch}"></i>${d.name} <small>${num(d.price)} g</small></button>`;
    }).join('');
    el('shopWalls').innerHTML = I.WALLS.filter(w => !w.arena || S.walls.includes(w.id)).map(w => {
      const have = S.walls.includes(w.id), on = S.wall === w.id;
      const btn = have ? (on ? '<button class="btn sm ghost" disabled>Showing</button>' : `<button class="btn sm" data-wall="${w.id}">Use it</button>`) : buyBtn('wall', w.id, w.price);
      return `<div class="wallcard ${on ? 'on' : ''}"><div class="wall-prev"><div class="wall-bg ${w.scene}" style="${w.filter ? `filter:${w.filter}` : ''}"></div>${heroSprite(S.outfit, { w: 120, h: 96, size: 1.1, ground: 6, dye: S.dye })}</div>
        <div class="body"><b>${w.name}</b><small class="dim">${w.arena ? 'Arena reward' : w.price ? (have ? 'Owned' : num(w.price) + ' gold') : 'Free'}</small>${btn}</div></div>`;
    }).join('');
    el('shopPacks').innerHTML = I.PACKS.map(p => {
      const left = G.packPool(p.id).length, odds = Object.entries(p.odds).map(([k, v]) => `${v}% ${k}`).join(' · ');
      return `<div class="card pack pack-${p.id}">${ibox({ ...p, rarity: p.id === 'skinpack' ? 'Epic' : 'Rare' }, 56)}
        <div class="stack-xs grow"><b class="nm">${esc(p.name)}</b><span class="ef">${esc(p.effect)}</span><small class="dim">${odds}${p.id === 'skinpack' ? ` · ${left} left to find` : ''}</small></div>
        ${left ? buyBtn('pack', p.id, p.price) : '<button class="btn sm ghost" disabled>All found</button>'}</div>`;
    }).join('');
    if (lastPack) { const g = lastPack;   // the last pack opened stays shown until the next one
      el('shopPacks').insertAdjacentHTML('beforeend', `<div class="pack-reveal r-${g.kind === 'gear' ? g.rarity : 'Look'}"><span class="dim small">You opened</span><b>${esc(g.name)}</b><small>${g.kind === 'gear' ? `${g.rarity} gear · in your bag` : `${g.kind[0].toUpperCase() + g.kind.slice(1)} · yours now`}</small>
        ${g.kind === 'gear' ? '<a href="#inventory" class="small">See it in your bag</a>' : g.kind === 'outfit' ? `<a href="#" data-wear="${g.id}" class="small">Wear it now</a>` : g.kind === 'wallpaper' ? `<a href="#" data-wall="${g.id}" class="small">Use it on your profile</a>` : '<a href="#inventory" class="small">Pick it in your inventory</a>'}</div>`); }
    el('shopEquipped').innerHTML = I.SLOTS.filter(sl => G.slotOpen(sl.id)).map(sl => {
      const it = worn(sl.id);
      return `<div class="eqrow">${ibox(it, 44)}<div class="stack-xs"><span>${sl.name}</span><b class="${it ? '' : 'dim'}">${it ? esc(it.name) : 'Empty'}</b>${it ? `<small>${I.effect(it)}</small>` : ''}</div></div>`;
    }).join('');
  }
  document.addEventListener('click', e => {
    if (view !== 'shop') return;
    const w = e.target.closest('[data-wear]'); if (w) { e.preventDefault(); G.setOutfit(w.dataset.wear); return; }
    const wl = e.target.closest('[data-wall]'); if (wl) { e.preventDefault(); G.setWall(wl.dataset.wall); return; }
    const b = e.target.closest('[data-buy]'); if (!b) return;
    const [kind, id] = b.dataset.buy.split(':');
    const r = G.buy(kind, id), m = el('shopMsg');
    if (kind === 'pack') { m.className = 'msg ' + (r.error ? 'err' : 'ok'); m.innerHTML = r.error || ''; if (r.got) { lastPack = r.got; toast(`The pack held <b>${esc(r.got.name)}</b>!`, 3600); renderShop(); } return; }
    const name = kind === 'outfit' ? G.outfitOf(id).name : kind === 'dye' ? I.DYES.find(d => d.id === id).name : kind === 'wall' ? I.wallOf(id).name : I.byId[id].name;
    m.className = 'msg ' + (r.error ? 'err' : 'ok');
    m.innerHTML = r.error || (kind === 'outfit' ? `<b>${name}</b> is yours. <a href="#" data-wear="${id}">Wear it now</a>` : kind === 'dye' ? `<b>${name}</b> dye is yours. Pick it in your <a href="#inventory">inventory</a>.` : kind === 'wall' ? `<b>${name}</b> is yours. <a href="#" data-wall="${id}">Show it on your profile</a>` : `Bought <b>${esc(name)}</b>. It's in your <a href="#inventory">bag</a>.`);
    if (!r.error) toast(kind === 'outfit' ? `${name} is yours!` : `Bought ${esc(name)}.`);
  });
  document.addEventListener('click', e => { const w = e.target.closest('a[data-wear]'); if (w) { e.preventDefault(); G.setOutfit(w.dataset.wear); toast('Looking sharp.'); } });

  // ---------- history ----------
  let showAll = false;
  (() => {   // day picker: today and the six days before it
    const opts = [];
    for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i);
      opts.push(`<option value="${G.dayKey(d)}">${i === 0 ? 'Today' : i === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</option>`); }
    el('logDate').innerHTML = opts.join('');
  })();
  function streak() {
    let n = 0; const d = new Date();
    if (!(S.days[G.dayKey(d)] >= 60)) d.setDate(d.getDate() - 1);   // today doesn't break the streak until it's over
    while (S.days[G.dayKey(d)] >= 60) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function renderHistory() {
    const st = streak();
    el('histTotals').innerHTML = [['Today', G.fmtDur(S.days[G.dayKey()] || 0), 'gold-t'], ['This week', G.fmtDur(G.weekSec()), ''], ['All time', G.fmtDur(S.totalSec), ''], ['Streak', `${st} day${st === 1 ? '' : 's'}`, st ? 'good' : '']]
      .map(([l, v, c]) => `<div class="tcard"><span>${l}</span><b class="${c}">${v}</b></div>`).join('');
    // 16 weeks, Monday to Sunday down each column, this week last
    const start = new Date(G.mondayKey() + 'T12:00'); start.setDate(start.getDate() - 7 * 15);
    const shades = ['#1e2029', '#4a3d22', '#8a6d35', '#c9a24f', '#e8c26a'], today = G.dayKey(), cells = [];
    for (let i = 0; i < 112; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i); const k = G.dayKey(d);
      if (k > today) { cells.push('<span></span>'); continue; }
      const sec = S.days[k] || 0, lvl = !sec ? 0 : sec < 3600 ? 1 : sec < 7200 ? 2 : sec < 10800 ? 3 : 4;
      cells.push(`<span class="${k === today ? 'today' : ''}" style="background:${shades[lvl]}" title="${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: ${sec ? G.fmtDur(sec) : 'nothing logged'}"></span>`);
    }
    el('heat').innerHTML = cells.join('');
    const live = S.session ? [{ live: true, end: Date.now(), sec: S.session.sec, label: S.session.label, stage: S.stage, bosses: S.session.bosses, gold: (S.session.banked || 0) + S.unbanked }] : [];
    const all = live.concat(S.sessions), list = showAll ? all : all.slice(0, 8);
    el('sessions').innerHTML = list.length ? list.map(x => {
      const d = new Date(x.end), isToday = G.dayKey(d) === today;
      const when = (isToday ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })) + (x.logged ? '' : ' ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }));
      const det = x.logged ? 'Added by hand' : [x.stage ? `Zone ${G.zoneOf(x.stage) + 1}` : '', x.bosses ? `${x.bosses} boss${x.bosses > 1 ? 'es' : ''}` : '', x.gold ? `+${num(x.gold)} gold` : '', x.falls ? `fell ${x.falls === 1 ? 'once' : x.falls + ' times'}` : ''].filter(Boolean).join(' · ');
      return `<div class="srow"><span class="when">${when}</span><span class="what"><b>${esc(x.label || (x.logged ? 'Worked away from the app' : 'Work session'))}</b><span>${det}</span></span>
        <span class="tag ${x.live ? 'live' : x.logged ? 'logged' : ''}">${x.live ? 'Live' : x.logged ? 'Logged' : 'Timer'}</span><b class="d">${G.fmtDur(x.sec)}</b></div>`;
    }).join('') : '<p class="note">No sessions yet. Start the timer on the Work page, or log time you worked away from the app.</p>';
    el('olderBtn').hidden = showAll || all.length <= 8;
    updateLogBtn();
  }
  function updateLogBtn() { const h = +el('logH').value || 0, m = +el('logM').value || 0; el('logBtn').textContent = `Add ${h}h ${m}m`; }
  el('logH').oninput = el('logM').oninput = updateLogBtn;
  el('olderBtn').onclick = () => { showAll = true; renderHistory(); };
  el('logForm').onsubmit = e => {
    e.preventDefault();
    const minutes = (+el('logH').value || 0) * 60 + (+el('logM').value || 0);
    const r = G.logPast({ minutes, date: el('logDate').value, label: el('logLabel').value });
    el('logMsg').className = 'msg ' + (r.error ? 'err' : 'ok');
    el('logMsg').innerHTML = r.error || r.summary;
    if (!r.error) el('logLabel').value = '';
  };

  // ---------- session finished ----------
  let rankBefore = 0;
  document.addEventListener('click', e => { if (e.target.id === 'stopBtn' && window.LEADERBOARD) rankBefore = LEADERBOARD.myRank(); }, true);
  document.addEventListener('game:finished', ({ detail: d }) => {
    if (!d.saved_) { toast('Session ended. Under a minute, so it wasn\'t saved.'); return; }
    const lv = d.levelTo - d.levelFrom, zFrom = G.zoneOf(d.bestFrom), zTo = G.zoneOf(d.best);
    el('doneHero').innerHTML = heroSprite(S.outfit, { w: 486, h: 210, size: 3, ground: 34, dye: S.dye });
    el('doneBadge').innerHTML = lv ? `<span>Level up · ${d.levelFrom} → ${d.levelTo}</span>` : '';
    el('doneTitle').textContent = d.sec >= 1800 ? `Nice session. ${G.fmtDur(d.sec)}.` : `Session saved. ${G.fmtDur(d.sec)}.`;
    el('doneSub').textContent = [d.label, `Today is now ${G.fmtDur(d.today)}`, `This week ${G.fmtDur(d.week)}`].filter(Boolean).join(' · ');
    el('doneGains').innerHTML = [[`+${num(d.xp)}`, 'XP earned', 'var(--xp)'], [`+${num(d.banked)}`, 'Gold banked', 'var(--gold)'],
      [`Zone ${G.zoneOf(d.stageTo) + 1}`, zTo > zFrom ? `Reached ${G.zoneTitle(d.best)}` : `Wave ${G.waveOf(d.stageTo)} · ${G.zoneTitle(d.stageTo)}`, 'var(--text)']]
      .map(([v, l, c]) => `<div><b style="color:${c}">${v}</b><span>${esc(l)}</span></div>`).join('');
    const ev = [];
    if (lv) ev.push(['assets/icons/upgrade.svg', `Level ${d.levelTo}. ${lv * G.RULES.pointsPerLevel} new stat points${d.points > lv * G.RULES.pointsPerLevel ? ` (${d.points} waiting in total)` : ''}.`]);
    if (d.bosses) ev.push(['assets/icons/magic-swirl.svg', `Beat ${d.bosses === 1 ? 'a boss' : d.bosses + ' bosses'}${zTo > zFrom ? ` and moved on to zone ${zTo + 1}` : ''}.`]);
    for (const id of d.drops) ev.push([I.icon(I.byId[id].icon), `Found <b>${esc(I.byId[id].name)}</b>${I.byId[id].from ? ', a monster trophy' : ''}. Equip it from your <a href="#inventory" data-close>inventory</a>.`]);
    for (const [id, g] of d.sold) ev.push([I.icon(I.byId[id].icon), `Found <b>${esc(I.byId[id].name)}</b>, but your bag was full, so it sold for ${num(g)} gold.`]);
    if (d.saved) ev.push([I.icon('I_Scroll'), `A Scroll of Second Wind saved you${d.saved > 1 ? ` ${d.saved} times` : ''}.`]);
    if (d.falls) ev.push(['assets/icons/dragon-head.svg', `Fell ${d.falls === 1 ? 'once' : d.falls + ' times'}. Stat points or better gear will help.`]);
    if (d.sage) ev.push([I.icon('P_Yellow01'), "Your Sage's Draught added 25% to the gold. It's worn off now."]);
    el('doneEvents').innerHTML = ev.map(([src, t]) => `<div class="ev"><span class="ibox"><img src="${src}" alt=""></span><span>${t}</span></div>`).join('');
    el('doneStanding').hidden = true;
    const more = el('doneMore');
    more.hidden = !S.points && !d.drops.length;
    more.textContent = S.points ? `Spend ${S.points} stat point${S.points === 1 ? '' : 's'}` : 'Open inventory';
    more.dataset.go = S.points ? '#hero' : '#inventory';
    el('finished').classList.add('show');
    if (window.LEADERBOARD && LEADERBOARD.auth) LEADERBOARD.sync(true).then(() => {
      const line = LEADERBOARD.standingLine(rankBefore); if (line) { el('doneStanding').innerHTML = line; el('doneStanding').hidden = false; }
    });
  });
  const closeDone = () => el('finished').classList.remove('show');
  el('doneOk').onclick = closeDone;
  el('doneMore').onclick = () => { closeDone(); location.hash = el('doneMore').dataset.go; };
  el('finished').addEventListener('click', e => { if (e.target === el('finished') || e.target.closest('[data-close]')) closeDone(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { closeDone(); el('summary').classList.remove('show'); } });

  document.addEventListener('game:ready', render);
  route();
})();
