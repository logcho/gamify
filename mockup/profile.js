// The Profile screen (#profile): what others see on the boards, the account, and signing out.
// It also finishes a password reset when someone comes back from the reset email. Load after leaderboard.js.
(() => {
  const $ = id => document.getElementById(id);
  const G = GAME, S = GAME.S, I = ITEMS, L = () => window.LEADERBOARD;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const hrs = sec => { const h = sec / 3600; return h >= 10 ? Math.round(h) + 'h' : h >= 1 ? h.toFixed(1) + 'h' : Math.round(sec / 60) + 'm'; };
  let msg = '', err = '', busy = false;
  let card = { uid: null, data: null, err: '' };   // another player's profile (#profile/<id>), fetched once per visit

  // The banner: wallpaper, hero, name and four numbers. The same for your profile and anyone else's.
  function banner({ name, level, outfit, dye, wall, studying, sub, stats, pet }) {
    const w = I.wallOf(wall), o = G.outfitOf(outfit), pt = G.petOf(pet);
    return `<section class="profile-banner"><div class="pb-bg ${w.scene}" style="${w.filter ? `filter:${w.filter}` : ''}"></div><div class="shade"></div>
        <div class="pb-inner">
          <div class="pb-hero">${heroSprite(outfit, { w: 200, h: 210, size: 2.2, ground: 4, dye, fight: studying })}${pt ? `<span class="pb-pet">${petHtml(pt.id, { size: 80, w: 100 })}</span>` : ''}</div>
          <div class="stack-s pb-name"><span class="kicker">Level ${level} · ${esc(o.name)} outfit${pt ? ` · ${esc(pt.name)}` : ''}</span><span class="pb-title">${esc(name)}</span>
            <span class="small" style="color:#c9c2b4">${studying ? '<b class="good">Working now</b> · ' : ''}${sub}</span></div>
          <div class="pb-stats">${stats.map(([v, l]) => `<div class="pb-stat"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
        </div>
      </section>`;
  }
  // Badges: all of yours with progress; only the earned ones for someone else.
  function myBadges() {
    if (!window.BADGES) return '';
    const list = BADGES.progress(), n = list.filter(p => p.done).length;
    return `<div class="panel"><header><h2>Badges</h2><span class="dim small">${n} of ${list.length} earned · others see the ones you've earned</span></header>
      <div class="badge-grid">${list.map(p => `<div class="badge-cell ${p.done ? '' : 'off'}">${BADGES.html(p.b, p.done)}<b>${esc(p.b.name)}</b><small>${p.done ? esc(p.b.how) : esc(p.text)}</small></div>`).join('')}</div></div>`;
  }
  function theirBadges(ids) {
    if (!window.BADGES) return '';
    const list = BADGES.LIST.filter(b => ids.includes(b.id));
    return `<div class="panel"><header><h2>Badges</h2><span class="dim small">${list.length} of ${BADGES.LIST.length} earned</span></header>
      ${list.length ? `<div class="badge-grid">${list.map(b => `<div class="badge-cell">${BADGES.html(b)}<b>${esc(b.name)}</b><small>${esc(b.how)}</small></div>`).join('')}</div>` : '<p class="dim small">No badges yet.</p>'}</div>`;
  }
  const otherId = () => { const m = location.hash.match(/^#profile\/([0-9a-f-]{36})$/i), lb = L(); return m && !(lb && lb.auth && lb.auth.user.id === m[1]) ? m[1] : null; };
  async function loadCard(uid) {
    card = { uid, data: null, err: '' };
    try {
      const rows = await L().rpc('profile_card', { uid, week_start: G.mondayKey(), today: G.dayKey() });
      if (card.uid !== uid) return;
      card.data = rows && rows[0]; if (!card.data) card.err = 'No player with that profile.';
    } catch (e) { if (card.uid === uid) card.err = e.message; }
    render();
  }
  function renderOther(root, uid, lb) {
    const back = `<a href="#board" class="small">← Back to the leaderboard</a>`;
    if (!lb || !lb.auth) { root.innerHTML = `<div class="stack-s">${back}<h1>Player profile</h1></div><div class="panel empty-note"><h2>Sign in to see profiles</h2><p>Profiles are for players on the boards.</p><button class="btn go" data-act="showLogin">Sign up or log in</button></div>`; return; }
    if (card.uid !== uid) loadCard(uid);
    const p = card.uid === uid && card.data;
    if (!p) { root.innerHTML = `<div class="stack-s">${back}<h1>Player profile</h1></div>${card.err ? `<p class="msg err">${esc(card.err)}</p>` : '<p class="dim">Loading…</p>'}`; return; }
    const since = p.first_day ? new Date(p.first_day + 'T12:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : '';
    const shared = p.groups || [];
    root.innerHTML = `<div class="stack-s">${back}</div>` + banner({ name: p.name, level: p.level, outfit: p.outfit, dye: p.dye, wall: p.wall, pet: p.pet, studying: !!p.studying_since,
        sub: shared.length ? `In ${shared.length === 1 ? 'a group with you' : shared.length + ' groups with you'}` : 'On the global board',
        stats: [[hrs(p.total_seconds), 'All time'], [hrs(p.week_seconds), 'This week'], [`${p.streak} day${p.streak === 1 ? '' : 's'}`, 'Streak'], [hrs(p.today_seconds), 'Today']] }) + `
      <div class="cols">
        <section class="stack grow"><div class="panel"><h2>About</h2>
          ${G.petOf(p.pet) ? (x => `<div class="row divider-top"><span class="row-pet">${petHtml(x.id, { size: 34, w: 40, unknown: false })}</span><span class="stack-xs grow"><b>Companion · ${esc(x.name)}</b><small class="dim">${x.rarity}${x.wild != null ? ' · found in the wild' : x.secret ? ' · a secret pet' : x.earn ? ' · earned' : ' · adopted'}</small></span><a href="#pets" class="small">See all pets</a></div>`)(G.petOf(p.pet)) : ''}
          <div class="row divider-top"><span class="stack-xs grow"><b>Groups you share</b><small class="dim">${shared.length ? shared.map(esc).join(' · ') : 'None. You can see this profile because they show on the global board.'}</small></span></div>
          ${since ? `<div class="row divider-top"><span class="stack-xs grow"><b>Working since</b><small class="dim">${esc(since)}</small></span></div>` : ''}
          <div class="row divider-top"><span class="stack-xs grow"><b>Wallpaper</b><small class="dim">${esc(I.wallOf(p.wall).name)}</small></span><a href="#shop" class="small">Wallpapers in the shop</a></div>
        </div>
        ${theirBadges(p.badges || [])}</section>
        <aside class="side"><div class="panel you"><span class="kicker">Think you can outwork them?</span>
          <span class="small" style="color:#c9c2b4;line-height:1.55">${shared.length ? 'Challenge them to a duel: whoever works more that day takes the pot.' : 'Join a group with them to duel and compare hours on a group board.'}</span>
          ${shared.length ? `<a class="btn go" href="#duels" data-duel="${esc(p.id)}">Challenge to a duel</a>` : ''}</div></aside>
      </div>`;
  }

  function streak() {
    let n = 0; const d = new Date();
    if (!(S.days[G.dayKey(d)] >= 60)) d.setDate(d.getDate() - 1);   // today doesn't break the streak until it's over
    while (S.days[G.dayKey(d)] >= 60) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  // Where you stand on the board you last looked at, e.g. "2nd · Library crew".
  function rankCard() {
    const lb = L(); if (!lb || !lb.auth) return null;
    const g = lb.groups.find(x => x.id === lb.scope); if (!g) return null;
    const list = lb.rows.slice().sort((a, b) => b.week_seconds - a.week_seconds), i = list.findIndex(r => r.user_id === lb.auth.user.id);
    return i < 0 ? null : [ord(i + 1), g.name];
  }

  // Wipes the hero in this browser (level, gold, gear, local history). Hours already saved to an account stay on the boards.
  const startOver = signedIn => `<div class="panel${signedIn ? '' : ' narrow'}"><h2>Start over</h2>
    <span class="dim small" style="line-height:1.55">${signedIn ? 'Wipe your hero\'s level, gold, gear and history on every device, take your hours off the boards, and begin with a new hero.' : 'Wipe your level, gold, gear and history in this browser and begin with a new hero.'}</span>
    <button class="btn danger-line" data-pact="startover">Start over</button></div>`;

  function render() {
    const root = $('profileView'); if (!root) return;
    const lb = L(), auth = lb && lb.auth, uid = otherId();
    if (uid) return renderOther(root, uid, lb);
    const head = `<div class="stack-s"><h1>Your profile</h1><p class="dim">What others see on the board, your account, and signing out.</p></div>`;
    const flash = `${msg ? `<p class="msg ok">${esc(msg)}</p>` : ''}${err ? `<p class="msg err">${esc(err)}</p>` : ''}`;

    if (lb && lb.recovery) {   // back from a reset email
      root.innerHTML = head + flash + `<div class="panel accent narrow"><h2>Set a new password</h2>
        <form id="newPassForm" class="stack"><label class="field">New password<input name="password" type="password" minlength="6" required autocomplete="new-password"></label>
        <button class="btn go" ${busy ? 'disabled' : ''}>Save and sign in</button></form></div>`;
      return;
    }
    if (!lb || !lb.configured || !auth) {
      root.innerHTML = head + flash + `<div class="panel empty-note"><h2>You're playing without an account</h2>
        <p>Your hero is saved in this browser. Make an account to keep it safe on any device, show up on the boards, join groups and duel friends.</p>
        <button class="btn go" data-act="showLogin">Sign up or log in</button></div>` + myBadges() + startOver(false);
      return;
    }

    const rank = rankCard(), st = streak();
    const stats = [[hrs(S.totalSec), 'All time'], [hrs(G.weekSec()), 'This week'], [`${st} day${st === 1 ? '' : 's'}`, 'Streak'], rank || [String(lb.groups.length), lb.groups.length === 1 ? 'Group' : 'Groups']];
    const groups = lb.groups.map(g => esc(g.name) + (g.is_owner ? ' (owner)' : '')).join(' · ');
    root.innerHTML = head + flash + `
      ${banner({ name: auth.name, level: S.level, outfit: S.outfit, dye: S.dye, wall: S.wall, pet: S.pet, studying: G.studying(),
        sub: lb.groups.length ? `In ${lb.groups.length} group${lb.groups.length === 1 ? '' : 's'}` : 'Not in a group yet', stats })}
      <div class="cols">
        <section class="stack grow">
          <div class="panel">
            <h2>On the board</h2>
            <form id="renameForm" class="field">Hero name
              <span class="row"><input name="name" maxlength="24" value="${esc(auth.name)}" required autocomplete="nickname" class="grow"><button class="btn" ${busy ? 'disabled' : ''}>Save</button></span>
              <small>Shown on every board you're on. Up to 24 characters.</small></form>
            <label class="toggle divider-top"><span class="stack-xs grow"><b>Show my name on the global board</b><small class="dim">Off: you still count, but your name isn't listed. Group boards always show it.</small></span>
              <input type="checkbox" id="visibleBox2" ${lb.visible ? 'checked' : ''}><i></i></label>
            ${G.petOf(S.pet) ? `<div class="row divider-top"><span class="row-pet">${petHtml(S.pet, { size: 34, w: 40 })}</span><span class="stack-xs grow"><b>Companion · ${esc(G.petOf(S.pet).name)}</b><small class="dim">Stands beside your hero on the podium and on your profile.</small></span><a href="#pets" class="small">Change on Pets</a></div>`
              : `<div class="row divider-top"><span class="stack-xs grow"><b>Companion</b><small class="dim">None yet. Your companion stands beside your hero on the podium and on your profile.</small></span><a href="#pets" class="small">Find a pet</a></div>`}
            <div class="row divider-top"><span class="stack-xs grow"><b>Groups</b><small class="dim">${groups || 'None yet'}</small></span><a href="#groups" class="small">Manage groups</a></div>
          </div>
          <div class="panel">
            <header><h2>Wallpaper</h2><a href="#shop" class="small">More in the shop</a></header>
            <span class="dim small">The backdrop behind your hero. Anyone who opens your profile sees it.</span>
            <div class="wall-picks">${I.WALLS.filter(w => !w.arena || S.walls.includes(w.id)).map(w => { const have = S.walls.includes(w.id);
              return `<button class="wall-pick ${S.wall === w.id ? 'on' : ''} ${have ? '' : 'locked'}" data-pwall="${w.id}" title="${esc(w.name)}${have ? '' : ' · ' + w.price.toLocaleString() + ' gold in the shop'}">
                <span class="wall-bg ${w.scene}" style="${w.filter ? `filter:${w.filter}` : ''}"></span><small>${esc(w.name)}${have ? '' : ' · ' + (w.price / 1000) + 'k'}</small></button>`; }).join('')}</div>
          </div>
          ${myBadges()}
          <div class="panel">
            <h2>Account</h2>
            <div class="stack-xs"><small class="dim">Email</small><span>${esc(auth.user.email || '')}</span></div>
            <div class="row divider-top"><span class="stack-xs grow"><b>Password</b><small class="dim">We'll email you a link to set a new one.</small></span>
              <button class="btn" data-pact="reset" ${busy ? 'disabled' : ''}>Send reset link</button></div>
          </div>
        </section>
        <aside class="side">
          <div class="panel">
            <h2>Sign out</h2>
            <span class="dim small" style="line-height:1.55">Your hours and your hero are saved to your account, so you can sign back in on any device and pick up where you left off.</span>
            <button class="btn danger-line" data-act="logout"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>Sign out</button>
            ${G.studying() || S.session ? '<span class="note">Your current session finishes and is saved first.</span>' : ''}
          </div>
          <div class="panel you"><span class="kicker">Playing on another device?</span>
            <span class="small" style="color:#c9c2b4;line-height:1.55">Sign in there with the same email and your hero, gold and gear come with you. Whichever device you played on last wins.</span></div>
          ${startOver(true)}
        </aside>
      </div>`;
  }

  async function run(fn, ok) {
    busy = true; msg = ''; err = ''; render();
    try { await fn(); msg = ok || ''; } catch (e) { err = e.message; }
    busy = false; render();
  }
  document.addEventListener('submit', e => {
    const f = e.target;
    if (f.id === 'renameForm') { e.preventDefault(); const n = f.name.value; run(() => L().rename(n), 'Name saved. It shows on every board now.'); }
    if (f.id === 'newPassForm') { e.preventDefault(); const p = f.password.value; run(() => L().finishRecovery(p), 'New password saved. You\'re signed in.'); }
  });
  document.addEventListener('click', e => {
    const wp = e.target.closest('[data-pwall]');
    if (wp) { const id = wp.dataset.pwall; if (!S.walls.includes(id)) { location.hash = '#shop'; return; } G.setWall(id); const lb = L(); if (lb && lb.auth) lb.sync(true).catch(() => {}); return; }
    const du = e.target.closest('[data-duel]'); if (du && window.DUELS) { DUELS.pick(du.dataset.duel); return; }
    const a = e.target.closest('[data-pact]'); if (!a) return;
    if (a.dataset.pact === 'startover') {
      const lb = L();
      if (!lb || !lb.auth) return G.resetProgress();
      if (!confirm('Start over? This wipes your hero (level, gold, gear, stats and history) on every device and takes your hours off the boards.')) return;
      run(async () => { await lb.rpc('reset_progress', { at: Date.now() }); G.resetProgress(true); });
    }
    if (a.dataset.pact === 'reset') { const lb = L(); run(() => lb.sendReset(lb.auth.user.email), `Reset link sent to ${lb.auth.user.email}. Open it on this device.`); }
  });
  addEventListener('hashchange', () => { if (location.hash !== '#profile') { msg = ''; err = ''; } if (!otherId()) card = { uid: null, data: null, err: '' }; });
  document.addEventListener('lb:auth', render);
  window.PROFILE = { render };
})();
