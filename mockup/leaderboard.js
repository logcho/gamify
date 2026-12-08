// Leaderboards and groups, shared through Supabase (see supabase/schema.sql). Talks to Supabase's REST endpoints
// with fetch, so there's no library to load. Load after game.js, config.js and sprites.js.
//
// It draws into whichever of these the page has: #authBox (sign up / log in form), #board (the Leaderboard
// screen), #groupsView (the Groups screen), #miniBoard (the short "This week" card) and #whoami (the header).
// An invite link is this page with ?join=CODE on the end. Fires 'lb:auth' when someone signs in or out.
(() => {
  const CFG = window.GAMIFY_CONFIG || {};
  const URL_ = (CFG.supabaseUrl || '').replace(/\/+$/, ''), KEY = CFG.supabaseKey || '';
  const configured = !!(URL_ && KEY);
  const AUTH_KEY = 'gamify:auth', SCOPE_KEY = 'gamify:scope', JOIN_KEY = 'gamify:join', GUEST_KEY = 'gamify:guest';
  const $ = id => document.getElementById(id);

  let auth = null;   // { access_token, refresh_token, expires_at, user: { id, email }, name }
  try { auth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch {}
  let rows = [], groups = [], standing = null, visible = true, lastWeek = [], detail = {};   // detail: group id -> rows
  let scope = localStorage.getItem(SCOPE_KEY) || '';          // a group id, or 'global'
  let tab = 'week', status = '', note = '', busy = false, lastPush = '', lastPushAt = 0, pushT = null, again = false, autoTried = false;
  let authMode = 'signup', preview = null;                    // preview: { code, name, member_count, owner_name, already_member }

  // An invite link (?join=CODE) is remembered until it's used, then removed from the address bar.
  const joinParam = new URLSearchParams(location.search).get('join');
  if (joinParam) {
    localStorage.setItem(JOIN_KEY, joinParam.trim().toUpperCase());
    history.replaceState(null, '', location.pathname + location.hash);
  }
  let pendingJoin = localStorage.getItem(JOIN_KEY) || '';
  // A code given at sign-up (typed, or filled in from an invite link) is joined automatically, but only once the
  // first hours sync has made the player's profile: join_group refuses until then.
  const AUTOJOIN_KEY = 'gamify:joinauto';

  // A password-reset email brings people back with #access_token=…&type=recovery in the address. Keep the
  // session it carries, tidy the address, and let the Profile screen ask for a new password.
  let recovery = null;   // { access_token, refresh_token, expires_in } until the new password is saved
  {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get('type') === 'recovery' && h.get('access_token')) {
      recovery = { access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: +h.get('expires_in') || 3600 };
      history.replaceState(null, '', location.pathname + location.search + '#profile');
    } else if (h.get('error_description')) {
      history.replaceState(null, '', location.pathname + location.search + '#profile');
      setTimeout(() => alert(h.get('error_description').replace(/\+/g, ' ') + '. Ask for a new reset link from your Profile.'), 300);
    }
  }

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hours = sec => { const h = sec / 3600; return h >= 10 ? Math.round(h) + 'h' : h >= 1 ? h.toFixed(1) + 'h' : Math.round(sec / 60) + 'm'; };
  const dur = sec => GAME.fmtDur(sec);
  const monday = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7 - 7 * back); return GAME.dayKey(d); };
  const inviteLink = code => location.origin + location.pathname + '?join=' + encodeURIComponent(code);
  const current = () => groups.find(g => g.id === scope);
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const RANK = ['#e8c26a', '#c9d1d9', '#d39a6a'];
  const keyOf = t => t === 'all' ? 'total_seconds' : t === 'level' ? 'level' : 'week_seconds';
  const sortRows = (list, t) => list.slice().sort((a, b) => b[keyOf(t)] - a[keyOf(t)] || b.total_seconds - a.total_seconds);
  const ago = iso => {
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    return m < 60 ? 'Seen just now' : m < 24 * 60 ? `Last seen ${Math.round(m / 60)}h ago` : m < 48 * 60 ? 'Last seen yesterday' : `Last seen ${Math.round(m / 1440)} days ago`;
  };
  // Someone is studying right now: they've synced a running timer recently (or it's you with the timer on).
  const isStudying = r => auth && r.user_id === auth.user.id ? GAME.studying() : !!r.studying_since;
  function statusOf(r) {
    if (auth && r.user_id === auth.user.id) return GAME.studying() ? ['You · working now', '#7ee08f'] : ['You', '#d8b768'];
    if (r.studying_since) return [`Working now · ${dur((Date.now() - new Date(r.studying_since)) / 1000)}`, '#7ee08f'];
    return r.last_seen ? [ago(r.last_seen), '#8f8a80'] : ['', '#8f8a80'];
  }

  function saveAuth(a) {
    auth = a; if (a) { localStorage.setItem(AUTH_KEY, JSON.stringify(a)); localStorage.removeItem(GUEST_KEY); } else localStorage.removeItem(AUTH_KEY);
    document.dispatchEvent(new CustomEvent('lb:auth'));
  }
  function setScope(s) { scope = s; localStorage.setItem(SCOPE_KEY, s); }
  function clearPendingJoin() { pendingJoin = ''; localStorage.removeItem(JOIN_KEY); localStorage.removeItem(AUTOJOIN_KEY); }
  function sessionFrom(data, name) {
    return { access_token: data.access_token, refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
      user: { id: data.user.id, email: data.user.email }, name };
  }
  async function call(path, { method = 'GET', body, signedIn = true } = {}) {
    const headers = { apikey: KEY, 'Content-Type': 'application/json' };
    if (signedIn) { const a = await freshAuth(); if (!a) throw new Error('Please log in again.'); headers.Authorization = 'Bearer ' + a.access_token; }
    let r;
    try { r = await fetch(URL_ + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw new Error("Couldn't reach the leaderboard. Check your connection."); }
    const text = await r.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!r.ok) {
      if (r.status === 401 && signedIn) { saveAuth(null); render(); }
      throw new Error((data && (data.msg || data.message || data.error_description || data.error)) || `Error ${r.status}`);
    }
    return data;
  }
  const rpc = (fn, body = {}) => call('/rest/v1/rpc/' + fn, { method: 'POST', body });
  async function freshAuth() {
    if (!auth) return null;
    if (auth.expires_at * 1000 - 60e3 > Date.now()) return auth;
    try {
      const data = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: auth.refresh_token }, signedIn: false });
      saveAuth(sessionFrom(data, auth.name)); return auth;
    } catch { saveAuth(null); render(); return null; }
  }

  async function signUp(name, email, password) {
    const data = await call('/auth/v1/signup', { method: 'POST', body: { email, password, data: { name } }, signedIn: false });
    if (!data || !data.access_token) throw new Error('Account created, but email confirmation is still turned on in Supabase. Turn it off (see SETUP.md), or confirm the email, then log in.');
    saveAuth(sessionFrom(data, name));
  }
  async function logIn(email, password) {
    const data = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password }, signedIn: false });
    saveAuth(sessionFrom(data, (data.user.user_metadata && data.user.user_metadata.name) || email.split('@')[0]));
    try {   // the name they picked may have changed since sign-up
      const p = await call(`/rest/v1/profiles?id=eq.${auth.user.id}&select=name`);
      if (p && p[0]) saveAuth({ ...auth, name: p[0].name });
    } catch {}
  }

  // Finish the recovery: the reset link signed them in; now save the new password and keep them signed in.
  async function finishRecovery(password) {
    const r = recovery; if (!r) throw new Error('That reset link has already been used.');
    const res = await fetch(URL_ + '/auth/v1/user', { method: 'PUT', headers: { apikey: KEY, 'Content-Type': 'application/json', Authorization: 'Bearer ' + r.access_token }, body: JSON.stringify({ password }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.msg || data.error_description || data.message || 'The reset link has expired. Ask for a new one.');
    const user = data.user || data;
    let name = (user.user_metadata && user.user_metadata.name) || (user.email || '').split('@')[0];
    saveAuth({ access_token: r.access_token, refresh_token: r.refresh_token, expires_at: Math.floor(Date.now() / 1000) + r.expires_in, user: { id: user.id, email: user.email }, name });
    try { const p = await call(`/rest/v1/profiles?id=eq.${user.id}&select=name`); if (p && p[0]) saveAuth({ ...auth, name: p[0].name }); } catch {}
    recovery = null; sync(true);
  }
  // Email a password-reset link. The link comes back to this site.
  async function sendReset(email) {
    await call('/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { method: 'POST', body: { email }, signedIn: false });
  }
  // A new hero name for every board.
  async function rename(name) {
    name = name.trim().slice(0, 24);
    if (!name) throw new Error('Give your hero a name.');
    await call(`/rest/v1/profiles?id=eq.${auth.user.id}`, { method: 'PATCH', body: { name } });
    saveAuth({ ...auth, name }); lastPush = ''; await load(); render();
  }
  async function setVisible(v) {
    await call(`/rest/v1/profiles?id=eq.${auth.user.id}`, { method: 'PATCH', body: { global_visible: v } });
    visible = v;
  }
  // Sign out: a running session is finished first, and the latest hours are sent before the session ends.
  async function logout() {
    if (GAME.S.session) GAME.stopStudy();
    try { await push(true); } catch {}
    try { if (window.CLOUD) await window.CLOUD.flush(); } catch {}
    saveAuth(null); rows = []; groups = []; detail = {}; status = ''; note = ''; render();
  }

  // Send this browser's daily totals (last 30 days), level, outfit and whether the timer is running.
  // Skips the call if nothing changed, except while the timer runs: then it checks in at least every 2 minutes,
  // because the board only shows someone as working if their game checked in during the last 5. (A background
  // tab doesn't draw frames, so its hours stand still and would otherwise look unchanged.)
  let petsInDb = true;   // false once report_days turns out not to take a companion yet
  async function push(force = false) {
    if (!configured || !auth) return;
    if (window.CLOUD && !window.CLOUD.synced) { window.CLOUD.hold(); return; }   // sent once the cloud save has checked in
    const S = GAME.S, days = {}, cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 30);
    const min = GAME.dayKey(cutoff);
    for (const [d, sec] of Object.entries(S.days)) if (d >= min) days[d] = Math.round(sec);
    const payload = { days, lvl: S.level, display_name: auth.name, look: S.outfit, studying: GAME.studying(), born: S.born || 0, tint: S.dye || 'none', backdrop: S.wall || 'town',
      honors: window.BADGES ? BADGES.earnedIds() : null };
    if (petsInDb) payload.companion = S.pet || '';
    const sig = JSON.stringify(payload);
    if (!force && sig === lastPush && !(payload.studying && Date.now() - lastPushAt > 110e3)) return;
    try { await rpc('report_days', payload); }
    catch (e) {   // a database that hasn't had the pets update yet: send without the companion
      if (!petsInDb || !/could not find the function/i.test(e.message)) throw e;
      petsInDb = false; delete payload.companion; await rpc('report_days', payload);
    }
    lastPush = sig; lastPushAt = Date.now();
  }
  async function load() {
    if (!configured || !auth) return;
    groups = await rpc('my_groups') || [];
    if (scope !== 'global' && !current()) setScope(groups[0] ? groups[0].id : 'global');
    const week_start = monday(), today = GAME.dayKey(), gid = scope === 'global' ? null : scope;
    const jobs = [rpc('leaderboard', { week_start, gid, by: tab, today }), rpc('leaderboard', { week_start: monday(1), gid, by: 'week', today })];
    if (!gid) jobs.push(rpc('global_standing', { week_start }), call(`/rest/v1/profiles?id=eq.${auth.user.id}&select=global_visible`));
    const [r, lw, s, p] = await Promise.all(jobs);
    rows = r || []; lastWeek = sortRows((lw || []).filter(x => x.week_seconds > 0), 'week').slice(0, 3);
    standing = gid ? null : (s && s[0]) || null; if (p && p[0]) visible = p[0].global_visible;
    checkWin(gid, lw || []);
  }
  // Winning last week on a group board (with at least one other person who studied) earns The Queen outfit.
  function checkWin(gid, lw) {
    if (!gid || GAME.S.wonWeek) return;
    const top = sortRows(lw.filter(x => x.week_seconds > 0), 'week');
    if (top.length >= 2 && top[0].user_id === auth.user.id) GAME.markWeekWon(monday(1));
  }
  // The Groups screen shows every group's members and where you stand in each.
  async function loadDetail() {
    if (!configured || !auth || !groups.length) return;
    const week_start = monday(), today = GAME.dayKey();
    const all = await Promise.all(groups.map(g => rpc('leaderboard', { week_start, gid: g.id, by: 'week', today }).catch(() => [])));
    detail = {}; groups.forEach((g, i) => detail[g.id] = sortRows(all[i] || [], 'week'));
  }
  const onGroupsPage = () => location.hash === '#groups';
  async function sync(force) {
    if (busy) { again = true; return; } busy = true;
    try { await push(force); await load(); if (onGroupsPage()) await loadDetail(); status = ''; }
    catch (e) { status = e.message; }
    busy = false; render();
    // Join a pending invite on its own when it came with sign-up, or when you're in no group yet (an invite
    // link opened before signing up). Otherwise show it on the Groups page to confirm. Needs the profile, which
    // exists once an hours sync has gone through (lastPush).
    if (again) { again = false; return sync(true); }
    if (pendingJoin && auth && lastPush && !status && !autoTried && (localStorage.getItem(AUTOJOIN_KEY) === '1' || !groups.length)) joinCode(pendingJoin, true);
    else if (pendingJoin && auth && !preview) checkCode(pendingJoin);
  }
  function schedulePush() { clearTimeout(pushT); pushT = setTimeout(() => sync(false), 3000); }

  // ---------- group actions ----------
  async function act(fn, after) {
    status = ''; note = '';
    try { const out = await fn(); if (after) after(out); await load(); if (onGroupsPage()) await loadDetail(); }
    catch (e) { status = e.message; }
    render();
  }
  async function checkCode(code) {
    code = code.trim(); if (!code) return;
    await act(async () => {
      const r = await rpc('preview_group', { invite_code: code });
      if (!r || !r[0]) { preview = null; clearPendingJoin(); throw new Error('No group has that code. Check it with whoever invited you.'); }
      preview = { code, ...r[0] };
    });
  }
  const joinCode = (code, auto = false) => (autoTried = autoTried || auto, act(() => rpc('join_group', { invite_code: code }), r => {
    clearPendingJoin(); preview = null;
    if (r && r[0]) { setScope(r[0].id); note = `You joined ${r[0].name}.`; if (auto && typeof toast === 'function') toast(`You joined <b>${esc(r[0].name)}</b>.`, 4000); }
  }).then(() => {   // a code that doesn't work goes back to the Groups page to be checked
    if (status && auto) { localStorage.removeItem(AUTOJOIN_KEY); if (typeof toast === 'function') toast(`Couldn't join the group: ${esc(status)}`, 6000); }
  }));
  const createGroup = name => act(() => rpc('create_group', { group_name: name }), r => {
    if (r && r[0]) { setScope(r[0].id); note = `Created ${r[0].name}. Share the invite code or link.`; }
  });
  async function copyInvite(g) {
    const link = inviteLink(g.code);
    try { await navigator.clipboard.writeText(link); note = `Invite link for ${g.name} copied.`; } catch { prompt('Copy this invite link:', link); }
    render();
  }

  // ---------- drawing ----------
  const notConnected = `<div class="panel empty-note"><h2>Not connected yet</h2><p>Once the Supabase project is set up and its URL and key are in <code>config.js</code>, everyone's hours show up here. See SETUP.md.</p></div>`;
  const signedOut = `<div class="panel empty-note"><h2>Sign in to see the board</h2><p>Your hero keeps fighting either way. Make an account to compare hours with friends.</p><button class="btn go" data-act="showLogin">Sign up or log in</button></div>`;

  function renderAuth() {
    const box = $('authBox'); if (!box) return;
    if (!configured) { box.innerHTML = ''; return; }
    const up = authMode === 'signup';
    box.innerHTML = `<div class="seg two"><button class="${up ? 'on' : ''}" data-mode="signup" type="button">Sign up</button><button class="${up ? '' : 'on'}" data-mode="login" type="button">Log in</button></div>
      <div class="auth-head"><h2>${up ? 'Create your hero' : 'Welcome back'}</h2>
        <p>${up ? 'Takes a minute. Your name, level and hours go on the board; your hero is saved to your account so it follows you to any device.' : 'Log in to see your groups and the board.'}</p></div>
      ${pendingJoin ? `<p class="invite-note">You've been invited to a group (code <b>${esc(pendingJoin)}</b>). ${up ? 'Sign up' : 'Log in'} to join it.</p>` : ''}
      <form id="authForm" class="stack">
        ${up ? '<label class="field">Hero name<input name="nick" maxlength="24" required autocomplete="nickname"><small>Shown on the leaderboard</small></label>' : ''}
        <label class="field">Email<input name="email" type="email" required autocomplete="email"></label>
        <label class="field">Password<input name="password" type="password" required minlength="6" autocomplete="${up ? 'new-password' : 'current-password'}"></label>
        <label class="field"><span>Group code <span class="opt">(optional)</span></span><input name="code" maxlength="20" value="${esc(pendingJoin)}" autocomplete="off" class="code-input"><small>From whoever invited you. No code? Skip it: you can join a group later.</small></label>
        <button class="btn go big">${up ? 'Create hero and start' : 'Log in'}</button>
        ${up ? '' : '<button class="btn link" type="button" data-act="forgot">Forgot your password?</button>'}
        <span class="msg err">${esc(status)}</span>
      </form>`;
  }
  function box_note(text) { const m = document.querySelector('#authForm .msg'); if (m) { m.className = 'msg ok'; m.textContent = text; } }
  function renderWho() {
    const w = $('whoami'); if (!w) return;
    w.innerHTML = auth ? `<a href="#profile" class="who-link"><span class="av" style="background:#e8c26a">${esc((auth.name || '?')[0].toUpperCase())}</span><b>${esc(auth.name)}</b></a>` : configured ? `<button class="btn link" data-act="showLogin">Sign in</button>` : '';
  }
  function chipsHtml() {
    return groups.map(x => `<button class="chip ${x.id === scope ? 'on' : ''}" data-scope="${x.id}">${esc(x.name)}</button>`).join('')
      + `<button class="chip ${scope === 'global' ? 'on' : ''}" data-scope="global">Global</button>`
      + `<a href="#groups" class="chip-link">+ Join or create a group</a>`;
  }
  // A player's companion pet id, if they have one (your own comes from this browser, so it shows before the next sync).
  const petOf = r => { const id = auth && r.user_id === auth.user.id ? GAME.S.pet : r.pet; return id && ITEMS.PETS.some(x => x.id === id) ? id : null; };
  function renderBoard() {
    const root = $('board'); if (!root) return;
    if (!configured) { root.innerHTML = notConnected; return; }
    if (!auth) { root.innerHTML = signedOut; return; }
    const me = auth.user.id, g = current(), isGlobal = scope === 'global', key = keyOf(tab);
    const sorted = sortRows(rows, tab), top = sorted[0] ? sorted[0][key] : 0;
    const title = isGlobal ? 'Global board' : g ? esc(g.name) : 'Leaderboard';
    const wk = new Date(monday() + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const sub = tab === 'week' ? `Hours worked · week of ${wk} · resets Monday at midnight, your time.` : tab === 'all' ? 'Hours worked, all time.' : 'Highest level reached.';
    const val = r => tab === 'level' ? `Lv ${r.level}` : hours(r[key]);
    const podium = sorted.slice(0, 3);
    const podiumHtml = podium.length ? [1, 0, 2].filter(i => podium[i]).map(i => { const p = podium[i]; return `<a class="pod" href="#profile/${p.user_id}" title="See ${esc(p.name)}'s profile">
        <span class="pod-fig">${heroSprite(p.outfit, { w: 220, h: 170, size: 2, flip: i === 2, fight: isStudying(p), dye: p.dye })}${petOf(p) ? `<span class="pod-pet ${i === 2 ? 'r' : ''}">${petHtml(petOf(p), { size: 64, w: 80, flip: i === 2 })}</span>` : ''}</span>
        <div class="pod-name"><span>${esc(p.name)}</span><b>${val(p)}</b><small>${isStudying(p) ? '<i class="live">Working now</i> · ' : ''}Level ${p.level}</small></div>
        <div class="pod-step" style="height:${[110, 78, 56][i]}px;border-color:${RANK[i]}"><span style="color:${RANK[i]}">${i + 1}</span></div></a>`; }).join('') : '';
    const myIdx = sorted.findIndex(r => r.user_id === me);
    let you = '';
    if (myIdx >= 0 && tab === 'week') {
      const mine = sorted[myIdx], above = sorted[myIdx - 1], below = sorted[myIdx + 1];
      const head = myIdx === 0 ? (below ? `${dur(mine.week_seconds - below.week_seconds)} ahead of ${esc(below.name)}` : 'Top of the board') : `${dur(above.week_seconds - mine.week_seconds)} behind ${esc(above.name)}`;
      const subl = myIdx === 0 ? 'Keep it up: the board resets Monday.' : below ? `${dur(mine.week_seconds - below.week_seconds)} ahead of ${esc(below.name)}.` : 'Every minute counts.';
      you = `<div class="panel you"><span class="kicker">You're ${ord(myIdx + 1)}</span><span class="big-line">${head}</span><span class="dim">${subl}</span>
        ${GAME.studying() ? '<a class="btn go" href="#study">Back to work</a>' : '<a class="btn go" href="#study" data-act="startStudy">Start working</a>'}</div>`;
    }
    const lw = lastWeek.length ? `<div class="panel"><h2>Last week's top 3</h2>${lastWeek.map((r, i) => `<div class="lw"><span><b style="color:${RANK[i]}">${i + 1}</b> ${esc(r.name)}</span><b>${hours(r.week_seconds)}</b></div>`).join('')}</div>` : '';
    let side = '';
    if (g) side = `<div class="panel"><h2>Invite a friend</h2><span class="dim">Share the code. Friends enter it at sign-up, or any time on the Groups page.</span>
        <div class="codebox"><span class="code">${esc(g.code)}</span><button class="btn" data-act="copy" data-gid="${g.id}">Copy link</button></div></div>`;
    else if (isGlobal) {
      const s = standing;
      const where = s && s.my_rank && s.players ? `You're in the <b>top ${Math.max(1, Math.ceil(100 * s.my_rank / s.players))}%</b> this week, out of ${s.players} player${s.players === 1 ? '' : 's'}.`
        : s && s.players ? `${s.players} player${s.players === 1 ? '' : 's'} put in hours this week. Log some time to get a rank.` : 'No one has logged hours this week yet.';
      side = `<div class="panel"><h2>Everyone on Hoursworn</h2><span class="dim">${where}${s && s.median_seconds ? ` A typical week so far: <b>${hours(s.median_seconds)}</b>.` : ''}</span>
        <label class="toggle"><input type="checkbox" id="visibleBox" ${visible ? 'checked' : ''}><i></i>Show my name on the global board</label></div>`;
    }
    root.innerHTML = `<div class="page-head">
        <div class="stack-s"><div class="chips">${chipsHtml()}</div><h1>${title}</h1><p class="dim">${sub}</p></div>
        <div class="seg" role="tablist">${[['week', 'This week'], ['all', 'All time'], ['level', 'Highest level']].map(([t, l]) => `<button class="${tab === t ? 'on' : ''}" data-tab="${t}">${l}</button>`).join('')}</div>
      </div>
      ${note ? `<p class="msg ok">${esc(note)}</p>` : ''}${status ? `<p class="msg err">${esc(status)}</p>` : ''}
      ${podiumHtml ? `<section class="podium scene-town"><div class="shade"></div><div class="pods">${podiumHtml}</div></section>` : ''}
      <div class="cols">
        <section class="panel table grow">
          <div class="trow thead"><span>Rank</span><span>Hero</span><span>${tab === 'all' ? 'All time' : 'This week'}</span><span>Today</span><span>Level</span></div>
          ${sorted.length ? sorted.map((r, i) => { const [stxt, scol] = statusOf(r), h = tab === 'all' ? r.total_seconds : r.week_seconds, ref = tab === 'all' ? sorted.reduce((m, x) => Math.max(m, x.total_seconds), 0) : sorted.reduce((m, x) => Math.max(m, x.week_seconds), 0); return `<a class="trow ${r.user_id === me ? 'me' : ''}" href="#profile/${r.user_id}" title="See ${esc(r.name)}'s profile">
            <span class="rk" style="color:${RANK[i] || '#8f8a80'}">${i + 1}</span>
            <span class="who-cell">${petOf(r) ? `<span class="row-pet" title="${esc((ITEMS.PETS.find(x => x.id === petOf(r)) || {}).name)}">${petHtml(petOf(r), { size: 34, w: 40 })}</span>` : '<span class="row-pet none"></span>'}<span class="who2"><b>${esc(r.name)}</b><small style="color:${scol}">${stxt}</small></span></span>
            <span class="hrs"><b>${hours(h)}</b><i><i style="width:${ref ? Math.max(2, 100 * h / ref) : 0}%"></i></i></span>
            <span class="dim">${r.today_seconds ? dur(r.today_seconds) : '—'}</span><span class="dim">Lv ${r.level}</span></a>`; }).join('')
          : '<div class="trow empty">No one has logged hours yet. Be the first.</div>'}
        </section>
        <aside class="side">${you}${lw}${side}</aside>
      </div>
      <div class="who">Signed in as <b>${esc(auth.name)}</b> · <button class="btn link" data-act="refresh">Refresh</button> · <button class="btn link" data-act="logout">Log out</button></div>
      <p class="note">Hours sync from this browser; if you play on two devices, only the larger total for each day counts.${isGlobal ? ' The global board lists the top 100.' : ''}</p>`;
  }
  function renderMini() {
    const root = $('miniBoard'); if (!root) return;
    const head = `<header><h2>This week</h2><span class="dim small">Resets Monday</span></header>`;
    if (!configured || !auth) { root.innerHTML = head + `<p class="note">${configured ? 'Sign in to see how your hours compare with friends.' : 'The leaderboard turns on once Supabase is set up (see SETUP.md).'}</p>${configured ? '<button class="btn" data-act="showLogin">Sign up or log in</button>' : ''}`; return; }
    const sorted = sortRows(rows, 'week').slice(0, 5), top = sorted[0] ? sorted[0].week_seconds : 0;
    root.innerHTML = head + `<div class="minilist">${sorted.length ? sorted.map((r, i) => `<a class="mrow ${r.user_id === auth.user.id ? 'me' : ''}" href="#profile/${r.user_id}">
        <span class="rk" style="color:${RANK[i] || '#6f6b64'}">${i + 1}</span>
        <span class="stack-xs"><span class="nm">${esc(r.name)} <small>Lv ${r.level}</small></span><span class="thin"><i style="width:${top ? Math.max(2, 100 * r.week_seconds / top) : 0}%"></i></span></span>
        <b>${hours(r.week_seconds)}</b></a>`).join('') : '<p class="note">No one has logged hours yet this week.</p>'}</div>
      <a href="#board" class="small">Full leaderboard</a>`;
  }
  function renderGroups() {
    const root = $('groupsView'); if (!root) return;
    const head = `<div class="stack-s"><a href="#board" class="small">← Back to leaderboard</a><h1>Your groups</h1>
      <p class="dim">Each group has its own board. Join as many as you like: your hours count on all of them.</p></div>`;
    if (!configured) { root.innerHTML = head + notConnected; return; }
    if (!auth) { root.innerHTML = head + signedOut; return; }
    const me = auth.user.id, p = preview;
    const cards = groups.map(g => {
      const list = detail[g.id] || [], idx = list.findIndex(r => r.user_id === me), weekTotal = list.reduce((s, r) => s + r.week_seconds, 0);
      const members = g.is_owner && list.length ? `<div class="members"><div class="row"><b>Members</b><span class="dim small">Only you can manage this group</span>
          <button class="btn sm" data-act="newCode" data-gid="${g.id}">Make a new code</button></div>
          <div class="mgrid">${list.map((r, i) => `<div class="mem"><span class="av" style="background:${['#e8c26a', '#7fd0ff', '#7ee08f', '#c79bff', '#ff9b94'][i % 5]}">${esc(r.name[0] || '?')}</span>
            <span class="nm">${esc(r.name)}${r.user_id === me ? ' (you)' : ''}</span><span class="dim">Lv ${r.level}</span>
            ${r.user_id === me ? '' : `<button class="btn link" data-act="remove" data-gid="${g.id}" data-uid="${r.user_id}" data-name="${esc(r.name)}">Remove</button>`}</div>`).join('')}</div></div>` : '';
      return `<div class="panel gcard ${g.is_owner ? 'owner' : ''}">
        <div class="row"><div class="stack-xs"><span class="gname">${esc(g.name)}</span><span class="dim small">${g.member_count} member${g.member_count === 1 ? '' : 's'}${g.is_owner ? ' · started by you' : ''}${list.length ? ` · ${hours(weekTotal)} this week` : ''}</span></div>
          <span class="badge ${g.is_owner ? 'gold' : ''}">${g.is_owner ? 'Owner' : 'Member'}</span>
          <span class="sp"></span>${idx >= 0 ? `<span class="dim small">You're <b class="gold-t">${ord(idx + 1)}</b> this week</span>` : ''}</div>
        <div class="row"><span class="dim small">Invite code</span><span class="code">${esc(g.code)}</span><button class="btn sm" data-act="copy" data-gid="${g.id}">Copy invite link</button><span class="sp"></span>
          ${g.is_owner ? `<button class="btn sm danger" data-act="delete" data-gid="${g.id}">Delete group</button>` : `<button class="btn sm" data-act="leave" data-gid="${g.id}">Leave</button>`}
          <button class="btn sm go" data-act="open" data-gid="${g.id}">Open board</button></div>
        ${members}</div>`;
    }).join('');
    const s = standing;
    root.innerHTML = head + `${note ? `<p class="msg ok">${esc(note)}</p>` : ''}${status ? `<p class="msg err">${esc(status)}</p>` : ''}
      <div class="cols">
        <section class="stack grow">${cards || '<div class="panel empty-note"><h2>No groups yet</h2><p>Join one with a code from a friend, or start your own on the right.</p></div>'}
          <div class="panel row global"><div class="stack-xs grow"><span class="gname">Global board</span><span class="dim small">Everyone on Hoursworn.${s && s.my_rank && s.players ? ` You're in the <b class="gold-t">top ${Math.max(1, Math.ceil(100 * s.my_rank / s.players))}%</b> this week.` : ''}</span></div>
            <label class="toggle"><input type="checkbox" id="visibleBox" ${visible ? 'checked' : ''}><i></i>Show my hero name there</label></div>
        </section>
        <aside class="side">
          <div class="panel accent"><h2>Join a group</h2>
            <form id="joinForm" class="stack"><label class="field">Invite code<input name="code" maxlength="20" value="${esc(p ? p.code : pendingJoin)}" placeholder="e.g. LIBRARY-7KQ2" autocomplete="off" class="code-input"></label>
              ${p ? `<div class="gpreview"><span class="av sq">${esc(p.name[0] || '?')}</span><div class="stack-xs"><b>${esc(p.name)}</b><span class="dim small">${p.member_count} member${p.member_count === 1 ? '' : 's'} · run by ${esc(p.owner_name)}</span></div></div>
                ${p.already_member ? '<span class="msg ok">You\'re already in this group.</span>' : `<button class="btn go" type="button" data-act="join">Join ${esc(p.name)}</button>`}`
                : '<button class="btn">Check code</button>'}
              <span class="note">The group will see your hero name, level and hours. You can leave any time.</span></form></div>
          <div class="panel"><h2>Start a group</h2>
            <form id="createForm" class="stack"><label class="field">Group name<input name="name" maxlength="40" placeholder="e.g. Deep work crew" autocomplete="off"></label>
              <button class="btn">Create and get a code</button><span class="note">You'll get an invite code and link to share. Up to 50 members.</span></form></div>
        </aside>
      </div>`;
  }
  function render() { renderAuth(); renderWho(); renderBoard(); renderMini(); renderGroups(); }

  // ---------- events ----------
  document.addEventListener('click', async e => {
    const mode = e.target.closest('[data-mode]');
    if (mode && $('authBox') && $('authBox').contains(mode)) { authMode = mode.dataset.mode; status = ''; renderAuth(); return; }
    const t = e.target.closest('[data-tab]');
    if (t && $('board') && $('board').contains(t)) { tab = t.dataset.tab; await act(() => Promise.resolve()); return; }
    const sc = e.target.closest('[data-scope]');
    if (sc) { setScope(sc.dataset.scope); note = ''; await act(() => Promise.resolve()); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    const g = groups.find(x => x.id === a.dataset.gid);
    switch (a.dataset.act) {
      case 'showLogin': localStorage.removeItem(GUEST_KEY); document.dispatchEvent(new CustomEvent('lb:auth')); break;
      case 'guest': localStorage.setItem(GUEST_KEY, '1'); document.dispatchEvent(new CustomEvent('lb:auth')); break;
      case 'logout': if (confirm('Sign out of Hoursworn on this browser?')) logout(); break;
      case 'refresh': sync(true); break;
      case 'forgot': {
        const f = $('authForm'), email = f && f.email.value.trim();
        if (!email) { status = 'Type your email above first, then press "Forgot your password?".'; renderAuth(); break; }
        try { await sendReset(email); status = ''; renderAuth(); const g = $('authForm'); if (g) g.email.value = email;
          box_note(`If ${email} has an account, a reset link is on its way. Open it on this device.`); }
        catch (err) { status = err.message; renderAuth(); }
        break;
      }
      case 'startStudy': GAME.startStudy(''); break;
      case 'join': if (preview) joinCode(preview.code); break;
      case 'copy': if (g) copyInvite(g); break;
      case 'open': if (g) { setScope(g.id); location.hash = '#board'; await act(() => Promise.resolve()); } break;
      case 'newCode':
        if (g && confirm(`Make a new invite code for ${g.name}? The old code and link stop working. People already in the group stay.`))
          await act(() => rpc('new_group_code', { gid: g.id }), () => { note = 'New code made. Share the new link.'; });
        break;
      case 'delete':
        if (g && confirm(`Delete ${g.name} for everyone? This can't be undone. Everyone's hours stay; only the group goes.`))
          await act(() => rpc('delete_group', { gid: g.id }), () => { if (scope === g.id) setScope(''); note = 'Group deleted.'; });
        break;
      case 'leave':
        if (g && confirm(`Leave ${g.name}? You'd need the code to rejoin.`))
          await act(() => rpc('leave_group', { gid: g.id }), () => { if (scope === g.id) setScope(''); note = `You left ${g.name}.`; });
        break;
      case 'remove':
        if (g && confirm(`Remove ${a.dataset.name} from ${g.name}? They can rejoin only with a new invite code if you change it.`))
          await act(() => rpc('remove_member', { gid: g.id, member: a.dataset.uid }));
        break;
    }
  });
  document.addEventListener('change', async e => {
    if (e.target.id !== 'visibleBox' && e.target.id !== 'visibleBox2') return;
    const v = e.target.checked;
    await act(() => setVisible(v));
  });
  document.addEventListener('submit', async e => {
    const f = e.target;
    if (f.id === 'joinForm') { e.preventDefault(); checkCode(f.code.value); return; }
    if (f.id === 'createForm') { e.preventDefault(); const n = f.name.value.trim(); if (n) createGroup(n); else { status = 'Give the group a name.'; render(); } return; }
    if (f.id !== 'authForm') return;
    e.preventDefault();
    const up = authMode === 'signup';
    const name = up ? f.nick.value.trim() : '', email = f.email.value.trim(), password = f.password.value, code = f.code.value.trim();
    [...f.querySelectorAll('button')].forEach(b => b.disabled = true);
    try {
      if (up) await signUp(name, email, password); else await logIn(email, password);
      status = ''; lastPush = ''; autoTried = false;
      if (code) { pendingJoin = code.toUpperCase(); localStorage.setItem(JOIN_KEY, pendingJoin); localStorage.setItem(AUTOJOIN_KEY, '1'); }
      await sync(true);   // joins the code once the hours sync has set up the profile (maybe after the cloud save checks in)
    } catch (err) {
      status = err.message; renderAuth();
      const g = $('authForm'); if (g) { if (g.nick) g.nick.value = name; g.email.value = email; g.code.value = code; }
    }
  });
  addEventListener('hashchange', () => { if (onGroupsPage() && auth) loadDetail().then(render, () => {}); });

  document.addEventListener('visibilitychange', () => { if (document.hidden && auth && GAME.studying()) push(true).catch(() => {}); });
  document.addEventListener('game:change', schedulePush);
  document.addEventListener('game:level', schedulePush);
  setInterval(() => { if (GAME.studying()) sync(false); else if (auth) load().then(render, () => {}); }, 60e3);
  render();
  if (configured && auth) sync(true);

  // Where you stand on the current group's weekly board, for the session-finished pop-up.
  function standingLine(beforeRank) {
    if (!auth || scope === 'global' || !current()) return '';
    const list = sortRows(rows, 'week'), i = list.findIndex(r => r.user_id === auth.user.id);
    if (i < 0) return '';
    const above = list[i - 1], passed = beforeRank && beforeRank > i + 1 ? list[i + 1] : null;
    return `${passed ? `<b class="gold-t">You passed ${esc(passed.name)}.</b> ` : ''}${ord(i + 1)} this week in ${esc(current().name)}${above ? `, ${dur(above.week_seconds - list[i].week_seconds)} behind ${esc(above.name)}` : ', top of the board'}.`;
  }
  const myRank = () => { if (!auth) return 0; const i = sortRows(rows, 'week').findIndex(r => r.user_id === auth.user.id); return i + 1; };
  window.LEADERBOARD = {
    configured, sync, standingLine, myRank, rpc, call, rename, sendReset, finishRecovery, setVisible, logout, monday, isStudying,
    get groups() { return groups; }, get rows() { return rows; }, get visible() { return visible; }, get scope() { return scope; },
    get recovery() { return !!recovery; },
    get auth() { return auth; }, get guest() { return localStorage.getItem(GUEST_KEY) === '1'; },
    get needsLogin() { return configured && !auth && !recovery && localStorage.getItem(GUEST_KEY) !== '1'; },
  };
})();
