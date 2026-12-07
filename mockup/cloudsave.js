// Cloud save: copies the hero (the game's whole save: level, gold, gear, stats, history) to the signed-in
// account so it follows the player across devices. Load after leaderboard.js.
//
// How the newest hero wins: the browser you're playing on uploads its changes every 20 seconds and when you
// leave; a browser that's been away checks the account's hero when it opens or comes back to the front, and
// switches to it if another device saved since. Uploads carry the version they started from, so an old device
// can never overwrite a newer hero (see hero_put in supabase/schema.sql). If both changed, the player picks.
(() => {
  const G = GAME, L = () => window.LEADERBOARD;
  const SYNC_KEY = 'gamify:cloud';   // { [user id]: { at: cloud version last seen, sig: the save as last synced, prev } }
  const EVERY = 20e3;
  let uid = null, synced = false, busy = false;

  // A stable fingerprint of a save: sorted keys (the database reorders them), without the fields that change
  // on their own (save time, current HP).
  const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
    : v && typeof v === 'object' ? '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
    : JSON.stringify(v);
  const sigOf = s => canon({ ...s, savedAt: undefined, hp: undefined });
  const marks = () => { try { return JSON.parse(localStorage.getItem(SYNC_KEY) || '{}'); } catch { return {}; } };
  const mark = (at, sig, prev) => { const m = marks(); m[uid] = prev === undefined ? { at, sig } : { at, sig, prev }; localStorage.setItem(SYNC_KEY, JSON.stringify(m)); };
  const fresh = s => (s.level || 1) <= 1 && (s.totalSec || 0) < 600;
  const brief = s => `level ${s.level || 1}, ${Math.floor(s.gold || 0).toLocaleString()} gold`;

  // Hours wait for this check, so a device holding an old hero can't put hours back after a reset elsewhere.
  let held = false;
  const done = () => { if (held) { held = false; L().sync(true); } };
  const hold = () => { held = true; };

  function take(cloud) { mark(cloud.saved_at, sigOf(cloud.save)); G.adoptSave(cloud.save); }

  async function upload(base) {
    const at = Date.now(), data = { ...G.S, savedAt: at }, sig = sigOf(data);
    const got = await L().rpc('hero_put', { data, at, base });
    if (got === at) { mark(at, sig); return true; }
    synced = false; setTimeout(pull, 0);   // another device saved first: look again
    return false;
  }

  // Compare this browser's hero with the account's and settle which one wins.
  async function pull() {
    const lb = L(); if (busy || !lb || !lb.configured || !lb.auth) return;
    uid = lb.auth.user.id; busy = true;
    try {
      const rows = await lb.rpc('hero_get'), cloud = rows && rows[0], rec = marks()[uid], here = sigOf(G.S);
      if (!cloud && rec) return G.resetProgress(true);   // we'd synced before, so the account was reset on another device
      if (!cloud) { await upload(null); synced = true; done(); return; }   // first cloud save for this account
      const there = sigOf(cloud.save);
      if (here === there) { mark(cloud.saved_at, here); synced = true; done(); return; }
      if (!rec) {   // this browser meets the account's hero for the first time
        if (fresh(G.S) || confirm(`Your account already has a hero (${brief(cloud.save)}).\n\nOK: play that hero here.\nCancel: keep this browser's hero (${brief(G.S)}) and save it to your account instead.`)) return take(cloud);
        await upload(cloud.saved_at); synced = true; done(); return;
      }
      if (cloud.saved_at === rec.at) { if (here !== rec.sig) await upload(rec.at); synced = true; done(); return; }
      if (rec.prev !== undefined && cloud.saved_at === rec.prev) { await upload(rec.prev); synced = true; done(); return; }   // our send on leaving didn't land
      // Another device saved since this browser last synced.
      if (here === rec.sig || confirm(`Your hero changed on another device (${brief(cloud.save)}) and here (${brief(G.S)}).\n\nOK: load the other device's hero.\nCancel: keep this one and save it to your account.`)) return take(cloud);
      await upload(cloud.saved_at); synced = true; done();
    } catch (e) { /* offline or signed out: try again later */ }
    finally { busy = false; }
  }

  // Upload if this browser has changes the account doesn't.
  async function flush() {
    const lb = L(); if (!synced || busy || !lb || !lb.auth || lb.auth.user.id !== uid) return;
    const rec = marks()[uid]; if (!rec || sigOf(G.S) === rec.sig) return;
    busy = true; try { await upload(rec.at); } catch {} finally { busy = false; }
  }

  // Leaving the page: there's no time to wait for an answer, so send it in the background.
  function leave() {
    const lb = L(); if (!synced || !lb || !lb.auth || lb.auth.user.id !== uid) return;
    const rec = marks()[uid]; if (!rec || sigOf(G.S) === rec.sig) return;
    const at = Date.now(), data = { ...G.S, savedAt: at }, body = JSON.stringify({ data, at, base: rec.at });
    if (body.length > 60000) return;   // too big for a background send; the next visit uploads it
    const CFG = window.GAMIFY_CONFIG;
    try {
      fetch(CFG.supabaseUrl.replace(/\/+$/, '') + '/rest/v1/rpc/hero_put', { method: 'POST', keepalive: true, body,
        headers: { apikey: CFG.supabaseKey, Authorization: 'Bearer ' + lb.auth.access_token, 'Content-Type': 'application/json' } });
      mark(at, sigOf(data), rec.at);   // if it didn't land, the next visit finds the cloud still at rec.at and uploads again
    } catch {}
  }

  document.addEventListener('lb:auth', () => {
    const a = L() && L().auth;
    if (!a) { uid = null; synced = false; return; }
    if (a.user.id !== uid) { synced = false; pull(); }   // a new sign-in (token refreshes keep the same user)
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else pull(); });
  addEventListener('pagehide', leave);
  setInterval(() => synced ? flush() : pull(), EVERY);   // keep trying if the first check failed (offline)
  pull();

  window.CLOUD = { pull, flush, hold, get synced() { return synced; } };
})();
