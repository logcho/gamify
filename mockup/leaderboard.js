// Leaderboards: hours studied this week and all time, per group and globally, shared through Supabase
// (see supabase/schema.sql). Talks to Supabase's REST endpoints with fetch, so there's no library to load.
// Load after game.js and config.js. The page provides #board (the whole panel); everything inside it is drawn here.
// An invite link is this page with ?join=CODE on the end.
(() => {
  const CFG = window.GAMIFY_CONFIG || {};
  const URL_ = (CFG.supabaseUrl || '').replace(/\/+$/, ''), KEY = CFG.supabaseKey || '';
  const configured = !!(URL_ && KEY);
  const AUTH_KEY = 'gamify:auth', SCOPE_KEY = 'gamify:scope', JOIN_KEY = 'gamify:join';
  const root = document.getElementById('board');
  if (!root) return;

  let auth = null;   // { access_token, refresh_token, expires_at, user: { id, email }, name }
  try { auth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch {}
  let rows = [], groups = [], standing = null, visible = true;
  let scope = localStorage.getItem(SCOPE_KEY) || '';          // a group id, or 'global'
  let tab = 'week', status = '', note = '', busy = false, lastPush = '', pushT = null;
  let manageOpen = false, preview = null;                   // preview: { code, name, member_count, owner_name, already_member }

  // An invite link (?join=CODE) is remembered until it's used, then removed from the address bar.
  const joinParam = new URLSearchParams(location.search).get('join');
  if (joinParam) {
    localStorage.setItem(JOIN_KEY, joinParam.trim().toUpperCase());
    history.replaceState(null, '', location.pathname + location.hash);
  }
  let pendingJoin = localStorage.getItem(JOIN_KEY) || '';
  if (pendingJoin) manageOpen = true;

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hours = sec => { const h = sec / 3600; return h >= 10 ? Math.round(h) + 'h' : h >= 1 ? h.toFixed(1) + 'h' : Math.round(sec / 60) + 'm'; };
  const monday = () => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return GAME.dayKey(d); };
  const inviteLink = code => location.origin + location.pathname + '?join=' + encodeURIComponent(code);
  const current = () => groups.find(g => g.id === scope);

  function saveAuth(a) { auth = a; if (a) localStorage.setItem(AUTH_KEY, JSON.stringify(a)); else localStorage.removeItem(AUTH_KEY); }
  function setScope(s) { scope = s; localStorage.setItem(SCOPE_KEY, s); }
  function clearPendingJoin() { pendingJoin = ''; localStorage.removeItem(JOIN_KEY); }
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

  // Send this browser's daily totals (last 30 days) and level. Skips the call if nothing changed.
  async function push(force = false) {
    if (!configured || !auth) return;
    const S = GAME.S, days = {}, cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 30);
    const min = GAME.dayKey(cutoff);
    for (const [d, sec] of Object.entries(S.days)) if (d >= min) days[d] = Math.round(sec);
    const payload = { days, lvl: S.level, display_name: auth.name };
    const sig = JSON.stringify(payload);
    if (!force && sig === lastPush) return;
    await rpc('report_days', payload);
    lastPush = sig;
  }
  async function load() {
    if (!configured || !auth) return;
    groups = await rpc('my_groups') || [];
    if (scope !== 'global' && !current()) setScope(groups[0] ? groups[0].id : 'global');
    const week_start = monday();
    if (scope === 'global') {
      const [r, s, p] = await Promise.all([
        rpc('leaderboard', { week_start, gid: null, by: tab === 'all' ? 'all' : 'week' }),
        rpc('global_standing', { week_start }),
        call(`/rest/v1/profiles?id=eq.${auth.user.id}&select=global_visible`)]);
      rows = r || []; standing = (s && s[0]) || null; if (p && p[0]) visible = p[0].global_visible;
    } else {
      rows = await rpc('leaderboard', { week_start, gid: scope }) || []; standing = null;
    }
  }
  async function sync(force) {
    if (busy) return; busy = true;
    try { await push(force); await load(); status = ''; }
    catch (e) { status = e.message; }
    busy = false; render();
    if (pendingJoin && auth && !preview) checkCode(pendingJoin);
  }
  function schedulePush() { clearTimeout(pushT); pushT = setTimeout(() => sync(false), 3000); }

  // ---------- group actions ----------
  async function act(fn, after) {
    status = ''; note = '';
    try { const out = await fn(); if (after) after(out); await load(); }
    catch (e) { status = e.message; }
    render();
  }
  async function checkCode(code) {
    code = code.trim(); if (!code) return;
    await act(async () => {
      const r = await rpc('preview_group', { invite_code: code });
      if (!r || !r[0]) { preview = null; clearPendingJoin(); throw new Error('No group has that code. Check it with whoever invited you.'); }
      preview = { code, ...r[0] }; manageOpen = true;
    });
  }
  const joinCode = code => act(() => rpc('join_group', { invite_code: code }), r => {
    clearPendingJoin(); preview = null; manageOpen = false;
    if (r && r[0]) { setScope(r[0].id); note = `You joined ${r[0].name}.`; }
  });
  const createGroup = name => act(() => rpc('create_group', { group_name: name }), r => {
    manageOpen = false;
    if (r && r[0]) { setScope(r[0].id); note = `Created ${r[0].name}. Share the invite link below.`; }
  });

  // ---------- drawing ----------
  function authForm() {
    return `<header><h2>Leaderboard</h2></header>
      <p class="note">${pendingJoin ? `You've been invited to a group (code <b>${esc(pendingJoin)}</b>). Sign up or log in to join it. ` : ''}Your game progress stays in this browser; only your name, level and daily study time are shared.</p>
      <form class="authform" id="authForm">
        <label>Name on the board<input name="nick" maxlength="24" placeholder="for signing up" autocomplete="nickname"></label>
        <label>Email<input name="email" type="email" required autocomplete="email"></label>
        <label>Password<input name="password" type="password" required minlength="6" autocomplete="current-password"></label>
        <label>Group code (optional)<input name="code" maxlength="20" value="${esc(pendingJoin)}" placeholder="from whoever invited you" autocomplete="off"></label>
        <div class="actions"><button class="btn go" value="login">Log in</button><button class="btn" value="signup">Sign up</button><span class="msg err">${esc(status)}</span></div>
      </form>`;
  }
  function managePanel() {
    if (!manageOpen) return '';
    const p = preview;
    return `<div class="groupbox">
      <form id="joinForm" class="row"><label>Join with a code<input name="code" maxlength="20" value="${esc(p ? p.code : pendingJoin)}" placeholder="e.g. LIBRARY-7KQ2" autocomplete="off"></label><button class="btn">Check code</button></form>
      ${p ? `<div class="preview"><span><b>${esc(p.name)}</b> · ${p.member_count} member${p.member_count === 1 ? '' : 's'} · run by ${esc(p.owner_name)}</span>
        ${p.already_member ? '<span class="msg ok">You\'re already in this group.</span>' : `<button class="btn go" id="joinBtn">Join ${esc(p.name)}</button>`}
        <small>The group will see your name, level and hours. You can leave any time.</small></div>` : ''}
      <form id="createForm" class="row"><label>Or start a group<input name="name" maxlength="40" placeholder="e.g. Finals study crew" autocomplete="off"></label><button class="btn">Create</button></form>
    </div>`;
  }
  function render() {
    if (!configured) {
      root.innerHTML = `<header><h2>Leaderboard</h2></header>
        <p class="note">Not connected yet. Once the group's Supabase project is set up and its URL and key are in <code>config.js</code>, everyone's weekly hours show up here. See SETUP.md.</p>`;
      return;
    }
    if (!auth) { root.innerHTML = authForm(); return; }
    const me = auth.user.id, key = tab === 'week' ? 'week_seconds' : 'total_seconds';
    const g = current(), isGlobal = scope === 'global';
    const sorted = rows.slice().sort((a, b) => b[key] - a[key] || b.total_seconds - a.total_seconds);
    const top = sorted[0] ? sorted[0][key] : 0;
    const canRemove = g && g.is_owner;
    const chips = groups.map(x => `<button class="chip ${x.id === scope ? 'on' : ''}" data-scope="${x.id}">${esc(x.name)}</button>`).join('')
      + `<button class="chip ${isGlobal ? 'on' : ''}" data-scope="global">Global</button>`
      + `<button class="btn link" id="manageBtn">${manageOpen ? 'Close' : groups.length ? '+ Join or start a group' : '+ Join a group with a code'}</button>`;
    let foot = '';
    if (g) {
      foot = `<div class="groupfoot"><span>Invite code <code>${esc(g.code)}</code></span><button class="btn" id="copyBtn">Copy invite link</button>
        <span class="sp"></span>${g.is_owner ? '<button class="btn" id="newCodeBtn">Make a new code</button><button class="btn stop" id="deleteBtn">Delete group</button>' : '<button class="btn" id="leaveBtn">Leave group</button>'}</div>`;
    } else if (isGlobal) {
      const s = standing;
      const where = s && s.my_rank && s.players ? `You're in the <b>top ${Math.max(1, Math.ceil(100 * s.my_rank / s.players))}%</b> this week, out of ${s.players} player${s.players === 1 ? '' : 's'}.`
        : s && s.players ? `${s.players} player${s.players === 1 ? '' : 's'} studied this week. Study a bit to get a rank.` : 'No one has studied this week yet.';
      foot = `<div class="groupfoot"><span>${where}${s && s.median_seconds ? ` Typical week so far: <b>${hours(s.median_seconds)}</b>.` : ''}</span><span class="sp"></span>
        <label class="check"><input type="checkbox" id="visibleBox" ${visible ? 'checked' : ''}> Show my name on the global board</label></div>`;
    }
    root.innerHTML = `<header><h2>${isGlobal ? 'Global board' : g ? esc(g.name) : 'Leaderboard'}</h2>
        <div class="tabs"><button class="${tab === 'week' ? 'on' : ''}" data-tab="week">This week</button><button class="${tab === 'all' ? 'on' : ''}" data-tab="all">All time</button></div></header>
      <div class="chips">${chips}</div>
      ${managePanel()}
      ${note ? `<p class="msg ok">${esc(note)}</p>` : ''}
      ${!groups.length && !isGlobal ? '<p class="note">You\'re not in a group yet. Join one with a code from a friend, or start your own.</p>' : ''}
      <ol class="board">${sorted.length ? sorted.map((r, i) => `<li class="${r.user_id === me ? 'me' : ''}">
          <span class="rk">${i + 1}</span><span class="nm">${esc(r.name)}<small>Lv ${r.level}</small></span>
          <span class="bar"><i style="width:${top ? Math.max(2, 100 * r[key] / top) : 0}%"></i></span><b>${hours(r[key])}</b>
          ${canRemove && r.user_id !== me ? `<button class="x" data-remove="${r.user_id}" data-name="${esc(r.name)}" aria-label="Remove ${esc(r.name)} from the group">Remove</button>` : ''}</li>`).join('')
        : '<li class="empty">No one has studied yet. Be the first.</li>'}</ol>
      ${foot}
      <div class="who">Signed in as <b>${esc(auth.name)}</b> · <button class="btn link" id="refreshBtn">Refresh</button> · <button class="btn link" id="logoutBtn">Log out</button>
        <span class="msg err">${esc(status)}</span></div>
      <p class="note">Weeks start on Monday. Hours sync from this browser; if you play on two devices, only the larger total for each day counts.${isGlobal ? ' The global board lists the top 100.' : ''}</p>`;
  }

  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-tab]');
    if (t) { tab = t.dataset.tab; if (scope === 'global') await act(() => Promise.resolve()); else render(); return; }
    const sc = e.target.closest('[data-scope]');
    if (sc) { setScope(sc.dataset.scope); note = ''; await act(() => Promise.resolve()); return; }
    const rm = e.target.closest('[data-remove]');
    if (rm) { if (confirm(`Remove ${rm.dataset.name} from ${current().name}? They can rejoin only with a new invite code if you change it.`)) await act(() => rpc('remove_member', { gid: scope, member: rm.dataset.remove })); return; }
    switch (e.target.id) {
      case 'logoutBtn': saveAuth(null); rows = []; groups = []; status = ''; note = ''; render(); break;
      case 'refreshBtn': sync(true); break;
      case 'manageBtn': manageOpen = !manageOpen; preview = null; render(); break;
      case 'joinBtn': if (preview) joinCode(preview.code); break;
      case 'copyBtn': {
        const link = inviteLink(current().code);
        try { await navigator.clipboard.writeText(link); note = 'Invite link copied.'; } catch { prompt('Copy this invite link:', link); }
        render(); break;
      }
      case 'newCodeBtn':
        if (confirm('Make a new invite code? The old code and link stop working. People already in the group stay.'))
          await act(() => rpc('new_group_code', { gid: scope }), () => { note = 'New code made. Share the new link.'; });
        break;
      case 'deleteBtn':
        if (confirm(`Delete ${current().name} for everyone? This can't be undone. Everyone's hours stay; only the group goes.`))
          await act(() => rpc('delete_group', { gid: scope }), () => { setScope(''); note = 'Group deleted.'; });
        break;
      case 'leaveBtn':
        if (confirm(`Leave ${current().name}? You'd need the code to rejoin.`))
          await act(() => rpc('leave_group', { gid: scope }), () => { setScope(''); note = 'You left the group.'; });
        break;
    }
  });
  root.addEventListener('change', async e => {
    if (e.target.id !== 'visibleBox') return;
    const v = e.target.checked;
    await act(() => call(`/rest/v1/profiles?id=eq.${auth.user.id}`, { method: 'PATCH', body: { global_visible: v } }), () => { visible = v; });
  });
  root.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    if (f.id === 'joinForm') { checkCode(f.code.value); return; }
    if (f.id === 'createForm') { const n = f.name.value.trim(); if (n) createGroup(n); else { status = 'Give the group a name.'; render(); } return; }
    const mode = e.submitter && e.submitter.value;
    const name = f.nick.value.trim(), email = f.email.value.trim(), password = f.password.value, code = f.code.value.trim();
    if (mode === 'signup' && !name) { status = 'Pick a name for the board to sign up.'; render(); return; }
    [...f.querySelectorAll('button')].forEach(b => b.disabled = true);
    try {
      if (mode === 'signup') await signUp(name, email, password); else await logIn(email, password);
      status = ''; await push(true);
      if (code) { await joinCode(code); return; }   // joinCode reloads and redraws
      await sync(true);
    } catch (err) {
      status = err.message; render();
      const g = root.querySelector('#authForm'); if (g) { g.nick.value = name; g.email.value = email; g.code.value = code; }
    }
  });

  document.addEventListener('game:change', schedulePush);
  document.addEventListener('game:level', schedulePush);
  setInterval(() => { if (GAME.studying()) sync(false); else if (auth) load().then(render, () => {}); }, 60e3);
  render();
  if (configured && auth) sync(true);
  window.LEADERBOARD = { sync, get auth() { return auth; }, configured };
})();
