// The Arena: something to do with your hero on a break. You control the hero (move, jump, dodge roll, attack,
// a special) against endless waves of monsters until you fall or your break time runs out.
//
// Rules that keep it a break and not a way around working:
// - Strength comes only from the hero: level, stats, gear and the outfit's perk (game.js power, maxHp, ...).
//   Attack speed makes every swing faster, so more hits land and the special charges sooner.
// - Break time is earned by working: 5 minutes per 25 minutes worked, banked up to 30 minutes, plus 5 free
//   minutes every 24 hours for players who drop in without working. The clock only runs while you're fighting.
// - It's hard on purpose: monsters get much tougher each wave and the hero heals only after a boss, so a run
//   ends early if you're not good yet.
// A run carries on across breaks: when break time runs out (or the page closes) the run is saved at the wave
// you were on, and the next start continues it. Falling or ending a run starts over from wave 1.
// Flying monsters cruise above head height: jump to hit them, or catch them when they dive to attack.
// Kills pay gold, a little XP and the odd item, carried until the next boss banks them. Falling or quitting
// loses what you carry; the break running out keeps it. Wave milestones (a badge, a wallpaper, a dye, two
// more badges) and a best-wave board per group and week. Load after game.js, sprites.js, leaderboard.js, badges.js.
window.ARENA = (() => {
  const G = GAME, S = GAME.S, I = ITEMS;
  const el = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mmss = sec => { sec = Math.max(0, Math.ceil(sec)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
  const LB = () => window.LEADERBOARD;

  // ---------- break time ----------
  const EARN_EVERY = 25 * 60, EARN = 5 * 60, CAP = 30 * 60, DAILY = 5 * 60, DAY = 24 * 3600 * 1000;
  function A() {
    const fresh = { bank: 0, from: S.totalSec, best: 0, week: '', weekBest: 0, runs: 0, daily: 0 };
    if (!S.arena || typeof S.arena !== 'object') S.arena = fresh;
    const a = S.arena;
    for (const [k, v] of Object.entries(fresh)) if (a[k] === undefined || a[k] === null) a[k] = v;
    return a;
  }
  // Credit break time for hours worked since the last credit, and the free 5 minutes once every 24 hours.
  // A full bank doesn't fill further (the daily gift waits until there's room).
  function credit() {
    const a = A(), now = Date.now();
    if (!(a.daily <= now)) a.daily = 0;   // a clock set back, or a save from elsewhere
    if (now - a.daily >= DAY && a.bank < CAP) { a.bank = Math.min(CAP, a.bank + DAILY); a.daily = now; }
    if (!(a.from <= S.totalSec)) a.from = S.totalSec;   // Start over, or a save from elsewhere
    const n = Math.floor((S.totalSec - a.from) / EARN_EVERY);
    if (n > 0) { a.bank = Math.min(CAP, a.bank + n * EARN); a.from += n * EARN_EVERY; }
    if (a.bank >= CAP) { a.bank = CAP; a.from = S.totalSec; }
    return a;
  }
  const dailyIn = () => Math.max(0, (A().daily + DAY - Date.now()) / 1000);
  const nextIn = () => { const a = credit(); return a.bank >= CAP ? 0 : EARN_EVERY - (S.totalSec - a.from); };
  const week = () => (LB() && LB().monday ? LB().monday() : G.mondayKey());
  const weekBest = () => { const a = A(); return a.week === week() ? a.weekBest : 0; };

  // ---------- milestones ----------
  const MILESTONES = [
    { wave: 5, text: 'Badge: Arena Rookie', grant: () => {} },   // badges.js awards the badges itself
    { wave: 10, text: 'Wallpaper: The Pit', grant: () => { if (!S.walls.includes('pit')) S.walls.push('pit'); } },
    { wave: 15, text: 'Dye: Bloodsand', grant: () => { if (!S.dyes.includes('bloodsand')) S.dyes.push('bloodsand'); } },
    { wave: 20, text: 'Badge: Gladiator', grant: () => {} },
    { wave: 30, text: 'Badge: Arena Champion', grant: () => {} },
  ];
  // Anything earned by a best of `best` that the save doesn't have yet (also fixes a save from before a reward existed).
  function grantMilestones() { const b = A().best; for (const m of MILESTONES) if (b >= m.wave) m.grant(); }

  // ---------- sprites ----------
  const W = 1280, H = 560, GROUND = H - 66;
  const MON = {
    mushroom: { dir: 'monsters/mushroom', move: ['run', 8], anims: { idle: 4, attack: 8, take_hit: 4, death: 4 }, foot: 100, scale: 3.5, hp: 1, dmg: 1, speed: 150, range: 105 },
    goblin: { dir: 'monsters/goblin', move: ['run', 8], anims: { idle: 4, attack: 8, take_hit: 4, death: 4 }, foot: 100, scale: 3.5, hp: 1, dmg: 1, speed: 125, range: 110 },
    skeleton: { dir: 'monsters/skeleton', move: ['walk', 4], anims: { idle: 4, attack: 8, take_hit: 4, death: 4 }, foot: 100, scale: 3.5, hp: 1.6, dmg: 1.2, speed: 85, range: 115 },
    flying_eye: { dir: 'monsters/flying_eye', move: ['flight', 8], anims: { idle: ['flight', 8], attack: 8, take_hit: 4, death: 4 }, foot: 112, scale: 3.3, hp: 0.7, dmg: 0.9, speed: 115, range: 110, hover: 175, dive: 55 },
    boss: { dir: 'boss', move: ['move', 8], anims: { idle: 8, attack: 8, take_hit: 4, death: 5 }, foot: 104, scale: 3.4, hp: 12, dmg: 2.4, speed: 75, range: 175, boss: true },
  };
  const NAMES = { mushroom: 'Mushroom', goblin: 'Goblin', skeleton: 'Skeleton', flying_eye: 'Flying Eye', boss: 'Evil Wizard' };
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const BG = {};
  let loaded = null, heroSheet = null;
  function sheetFor(dir, anims) {
    const s = { img: {}, n: {} };
    return Promise.all(Object.entries(anims).map(([a, v]) => {
      const [file, n] = Array.isArray(v) ? v : [a, v];
      s.n[a] = n;
      return loadImg(`assets/${dir}/${file}.png`).then(img => { s.img[a] = img; });
    })).then(() => s);
  }
  function loadHero() {
    const o = G.outfitOf(S.outfit);
    if (heroSheet && heroSheet.id === o.id) return Promise.resolve(heroSheet);
    const an = o.anims;
    return sheetFor(o.dir, { idle: an.idle, run: an.run, attack1: an.attack1, attack3: an.attack3, take_hit: an.take_hit, death: an.death })
      .then(s => (heroSheet = Object.assign(s, { id: o.id, fw: o.fw, cx: o.cx, foot: o.foot, scale: o.scale * 0.95 })));
  }
  function loadAll() {
    if (loaded) return loaded.then(loadHero);
    const jobs = Object.entries(MON).map(([k, m]) => sheetFor(m.dir, { ...m.anims, move: m.move }).then(s => { m.s = s; }));
    for (const z of G.ZONES) for (const [file] of z.layers) jobs.push(loadImg(`assets/bg/${file}.png`).then(i => { BG[file] = i; }).catch(() => {}));
    loaded = Promise.all(jobs);
    return loaded.then(loadHero);
  }

  // ---------- the run ----------
  let cv, ctx, run = null, raf = 0, last = 0, keys = {}, pressed = {};
  const RULE = { heroSpeed: 330, jumpV: 760, gravity: 2100, dodgeTime: 0.32, dodgeSpeed: 720, dodgeCd: 0.8, invulnHit: 0.6,
    reach: 160, specialPerHit: 0.06, specialPerKill: 0.1, whirlRange: 270, whirlMult: 3,
    swing: 0.44, minSwing: 0.2,             // seconds per swing at 1.0× attack speed, and the fastest allowed
    hpGrowth: 0.2, dmgGrowth: 0.15, baseDmg: 15,
    flyReach: 85,                           // how close in height the hero must be to hit a flyer
    contact: 55, contactDmg: 0.45, contactPush: 260,   // touching a monster hurts: distance, share of its hit, knockback
    evadePer: 0.015, evadeMax: 0.3,         // Agility: chance to sidestep a hit, per point and at most
    dodgeCdPer: 0.02, dodgeCdMin: 0.45,     // Agility: dodge roll cooldown 2% shorter a point, never under 0.45 s
    movePer: 0.015, moveMax: 0.3 };         // Agility: run speed per point and at most
  // What a kill pays. Gold follows the main game's curve (square root, so prices stay meaningful); XP is small
  // next to working (10 XP a minute), so the arena helps but never replaces it.
  const killGold = (n, boss) => Math.max(1, Math.round((boss ? 10 + 3 * n : Math.ceil(Math.sqrt(n) / 2)) * G.goldMult()));
  const killXp = (n, boss) => Math.round((boss ? 5 * n : 2 + Math.floor(n / 5)) * G.xpMult());
  const swingTime = () => Math.max(RULE.minSwing, RULE.swing / Math.max(0.6, G.atkSpeed()));
  // Agility points (not gear) also make the hero nimble here: a chance to sidestep a hit, a quicker dodge roll
  // and faster feet. Each is capped so a full-Agility build still has to play carefully.
  const agi = () => (S.stats && S.stats.agi) || 0;
  const evadeChance = () => Math.min(RULE.evadeMax, agi() * RULE.evadePer);
  const dodgeCd = () => Math.max(RULE.dodgeCdMin, RULE.dodgeCd * (1 - agi() * RULE.dodgeCdPer));
  const moveSpeed = () => RULE.heroSpeed * (1 + Math.min(RULE.moveMax, agi() * RULE.movePer));

  function newRun() {
    const hp = G.maxHp();
    return {
      wave: 0, toSpawn: 0, spawnT: 0, gap: 1.5, banner: '', bannerT: 0, mons: [], floaters: [], parts: [],
      hero: { x: W * 0.4, y: 0, vy: 0, face: 1, hp, maxHp: hp, anim: 'idle', t: 0, atk: null, combo: 0, comboT: 0, inv: 0, dodge: 0, dodgeCd: 0, hurt: 0, special: 0, whirl: 0, dead: 0, knock: 0 },
      carry: { gold: 0, xp: 0, loot: [] }, got: { gold: 0, xp: 0, items: [], sold: 0, looks: [], levels: 0 }, lost: null,
      kills: 0, bosses: 0, combo: 0, bestCombo: 0, used: 0, paused: false, over: null, shake: 0, time: 0, zone: 0, worstHit: null,
    };
  }

  function waveSetup(n, resumed) {
    const r = run; r.wave = n; r.zone = Math.floor((n - 1) / 5) % G.ZONES.length;
    const boss = n % 5 === 0;
    r.toSpawn = boss ? 2 + Math.floor(n / 5) : 4 + Math.floor(n * 1.4);   // a boss comes with escorts
    r.bossPending = boss; r.spawnT = 0.6;
    const afterBoss = !resumed && n > 1 && (n - 1) % 5 === 0;
    if (afterBoss) { const h = r.hero; h.hp = h.maxHp; float(h.x, GROUND - 200, 'Healed', '#8fe39a', 26, 1.4); }
    r.banner = resumed ? `Back on wave ${n}` : boss ? `Wave ${n} · Boss` : afterBoss ? `Wave ${n} · Healed` : `Wave ${n}`; r.bannerT = 2;
    checkpoint(); G.save();
  }
  // The run as it stands, kept in the save so the next break continues it (end() clears it on a fall or quit).
  function checkpoint() { const r = run, h = r.hero; A().saved = { wave: r.wave, hp: Math.max(0.05, h.hp / h.maxHp), special: h.special, at: Date.now() }; }
  // A boss kill banks everything carried: gold, XP and items go to the hero at once.
  function bank() {
    const r = run, c = r.carry, g = r.got;
    if (c.gold) { S.gold += c.gold; g.gold += c.gold; }
    if (c.xp) { g.levels += G.addXp(c.xp, false) || 0; g.xp += c.xp; }
    for (const id of c.loot) { if (G.addToBag(id)) g.items.push(id); else { const p = G.sellPrice(id); S.gold += p; g.gold += p; g.sold++; } }
    const any = c.gold || c.xp || c.loot.length;
    r.carry = { gold: 0, xp: 0, loot: [] };
    if (any) { G.save(); G.renderHud && G.renderHud(); }
    return any;
  }
  const kindsFor = n => n < 3 ? ['mushroom', 'goblin'] : n < 6 ? ['mushroom', 'goblin', 'skeleton'] : ['mushroom', 'goblin', 'skeleton', 'flying_eye'];
  function spawn() {
    const r = run, n = r.wave, kind = r.bossPending ? 'boss' : kindsFor(n)[Math.floor(Math.random() * kindsFor(n).length)];
    r.bossPending = false;
    const m = MON[kind], side = Math.random() < 0.5 ? -1 : 1;
    const hpMul = 1 + RULE.hpGrowth * (n - 1), dmgMul = 1 + RULE.dmgGrowth * (n - 1);
    const maxHp = Math.round(40 * m.hp * hpMul);
    r.mons.push({ kind, m, x: side < 0 ? -60 : W + 60, face: -side, hp: maxHp, maxHp, dmg: Math.round(RULE.baseDmg * m.dmg * dmgMul),
      speed: m.speed * Math.min(1.35, 1 + 0.012 * n), rest: Math.max(0.35, 1 - 0.02 * n), atkRate: Math.min(1.6, 1.15 + 0.02 * n), lift: m.hover || 0,
      state: 'move', t: 0, poise: 0, cd: 0.3 + Math.random() * 0.4, vx: 0, flash: 0, alpha: 1, hit: false, bob: Math.random() * 6 });
    r.toSpawn--;
  }
  const alive = () => run.mons.filter(x => x.state !== 'dead');
  const maxAlive = n => Math.min(7, 2 + Math.floor(n / 2.5));
  const spawnGap = n => Math.max(0.45, 1.05 - 0.025 * n) + Math.random() * 0.5;

  function float(x, y, text, color, size = 22, life = 0.9) { run.floaters.push({ x, y, text, color, size, life, vy: -70 }); }
  function burst(x, y, color, n = 12) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 240; run.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, life: 0.5 + Math.random() * 0.4, color }); } }

  function hurtMon(mo, dmg, crit, dir, knock = 240) {
    if (mo.state === 'dead') return;
    mo.hp -= dmg; mo.flash = 1; mo.vx = dir * knock * (mo.m.boss ? 0.25 : 1);
    float(mo.x, GROUND - 150 - mo.lift, crit ? `${dmg}!` : String(dmg), crit ? '#ffe08a' : '#ece7dc', crit ? 28 : 20);
    burst(mo.x, GROUND - 70 - mo.lift, crit ? '#ffe08a' : '#e5534b', crit ? 14 : 8);
    const h = run.hero; h.special = Math.min(1, h.special + RULE.specialPerHit);
    run.combo++; run.bestCombo = Math.max(run.bestCombo, run.combo);
    if (mo.hp <= 0) {
      mo.state = 'dead'; mo.t = 0; run.kills++;
      h.special = Math.min(1, h.special + RULE.specialPerKill);
      const n = run.wave, boss = !!mo.m.boss, c = run.carry, gold = killGold(n, boss);
      c.gold += gold; c.xp += killXp(n, boss);
      float(mo.x + 34, GROUND - 120 - mo.lift, `+${gold}g`, '#f2c95b', boss ? 24 : 16, 1.1);
      const drop = G.rollDrop(mo.kind, boss);
      if (drop) { c.loot.push(drop); float(mo.x, GROUND - 190 - mo.lift, `${I.byId[drop].name}!`, '#b98cff', 22, 1.8); }
      const look = G.rollLookDrop(mo.kind, boss); if (look) run.got.looks.push(look);
      if (boss) { run.bosses++; run.shake = 10; if (bank()) { run.banner = 'Loot banked'; run.bannerT = 1.6; } }
    } else if ((!mo.m.boss || crit) && mo.poise <= 0 && mo.state !== 'attack') { mo.state = 'hurt'; mo.t = 0; mo.poise = 2; }   // flinches now and then, never out of a swing it has started
  }
  function hurtHero(dmg, mo) {
    const h = run.hero; if (h.inv > 0 || h.dead || h.whirl > 0) return false;
    if (Math.random() < evadeChance()) {   // sidestepped: no damage, a short grace so the same swing can't land again
      h.inv = 0.3; float(h.x, GROUND - 170 - h.y, 'Dodged', '#9fd8ff', 18, 0.8); return false;
    }
    h.hp -= dmg; h.inv = RULE.invulnHit; h.hurt = 0.3; h.atk = null; run.combo = 0; run.shake = 6;
    float(h.x, GROUND - 170 - h.y, `−${dmg}`, '#ff9b94', 20);
    if (!run.worstHit || dmg > run.worstHit.dmg) run.worstHit = { dmg, kind: mo.kind, wave: run.wave };
    if (h.hp <= 0) { h.hp = 0; h.dead = 0.001; h.t = 0; }
    return true;
  }
  // Walking into a monster (or one walking into you) hurts and bumps you back. A dodge roll passes through safely.
  function contactHits() {
    const h = run.hero; if (h.dead || h.inv > 0 || h.whirl > 0 || h.dodge > 0) return;
    for (const mo of alive()) {
      if (mo.state === 'hurt') continue;
      const dx = h.x - mo.x, reach = RULE.contact + (mo.m.boss ? 30 : 0);
      const level = mo.m.hover ? Math.abs(h.y - mo.lift) < 60 : h.y < 70;
      if (Math.abs(dx) < reach && level && hurtHero(Math.max(1, Math.round(mo.dmg * RULE.contactDmg)), mo)) {
        h.knock = (Math.sign(dx) || -mo.face) * RULE.contactPush; break;
      }
    }
  }

  function heroAttack() {
    const h = run.hero; if (h.atk || h.dead || h.dodge > 0 || h.whirl > 0) return;
    // Not steering? Swing at the nearest monster, even one behind you.
    if (!keys.left && !keys.right) {
      let near = null; for (const mo of alive()) if (!near || Math.abs(mo.x - h.x) < Math.abs(near.x - h.x)) near = mo;
      if (near && Math.abs(near.x - h.x) < RULE.reach + 60) h.face = Math.sign(near.x - h.x) || h.face;
    }
    const which = h.comboT > 0 && h.combo % 2 === 1 ? 'attack3' : 'attack1';
    h.combo = which === 'attack1' ? 1 : 2; h.comboT = 0;
    h.atk = { anim: which, t: 0, dur: swingTime(), hit: false };
  }
  function heroSpecial() {
    const h = run.hero; if (h.special < 1 || h.dead || h.whirl > 0) return;
    h.special = 0; h.whirl = 0.6; h.atk = null; run.shake = 8;
    for (const mo of alive()) {
      const dx = mo.x - h.x; if (Math.abs(dx) > RULE.whirlRange) continue;
      const crit = Math.random() < G.crit(); hurtMon(mo, Math.round(G.power() * RULE.whirlMult * (crit ? 2 : 1)), crit, Math.sign(dx) || 1, 420);
    }
    for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; run.parts.push({ x: h.x + Math.cos(a) * 40, y: GROUND - 80 - h.y + Math.sin(a) * 20, vx: Math.cos(a) * 420, vy: Math.sin(a) * 120 - 60, life: 0.5, color: '#7fb4ff' }); }
  }
  function heroDodge() {
    const h = run.hero; if (h.dodgeCd > 0 || h.dead || h.whirl > 0) return;
    const dir = keys.left ? -1 : keys.right ? 1 : h.face;
    h.face = dir; h.dodge = RULE.dodgeTime; h.dodgeCd = dodgeCd(); h.inv = Math.max(h.inv, RULE.dodgeTime + 0.08); h.atk = null;
  }
  function heroJump() { const h = run.hero; if (h.y > 0 || h.dead || h.dodge > 0) return; h.vy = RULE.jumpV; }

  function step(dt) {
    const r = run, h = r.hero;
    r.time += dt; r.used += dt;
    A().bank = Math.max(0, A().bank - dt);
    if (A().bank <= 0 && !h.dead) return end('time');
    // input
    if (pressed.attack) heroAttack();
    if (pressed.special) heroSpecial();
    if (pressed.dodge) heroDodge();
    if (pressed.jump) heroJump();
    pressed = {};
    // hero
    h.inv = Math.max(0, h.inv - dt); h.dodgeCd = Math.max(0, h.dodgeCd - dt); h.hurt = Math.max(0, h.hurt - dt);
    h.comboT = Math.max(0, h.comboT - dt); h.whirl = Math.max(0, h.whirl - dt);
    if (h.dead) { h.dead += dt; if (h.dead > 1.6) return end('fell'); }
    else {
      let vx = 0;
      if (h.dodge > 0) { h.dodge -= dt; vx = h.face * RULE.dodgeSpeed; }
      else if (!h.atk && h.hurt <= 0) { if (keys.left) vx -= moveSpeed(); if (keys.right) vx += moveSpeed(); if (vx) h.face = Math.sign(vx); }
      else if (h.atk && (keys.left || keys.right)) vx = (keys.left ? -1 : 1) * moveSpeed() * 0.25;   // a little drift while swinging
      if (h.knock) { vx += h.knock; h.knock *= Math.pow(0.004, dt); if (Math.abs(h.knock) < 10) h.knock = 0; }
      h.x = Math.max(50, Math.min(W - 50, h.x + vx * dt));
      if (h.y > 0 || h.vy > 0) { h.vy -= RULE.gravity * dt; h.y = Math.max(0, h.y + h.vy * dt); if (h.y === 0) h.vy = 0; }
      if (h.atk) {
        const a = h.atk; a.t += dt;
        if (!a.hit && a.t >= a.dur * 0.45) {
          a.hit = true;
          for (const mo of alive()) {
            const dx = (mo.x - h.x) * h.face, high = mo.m.hover ? Math.abs(h.y - mo.lift) < RULE.flyReach : h.y < 110;
            if (dx > -45 && dx < RULE.reach + (mo.m.boss ? 40 : 0) && high) {
              const crit = Math.random() < G.crit();
              hurtMon(mo, Math.round(G.power() * (a.anim === 'attack3' ? 1.2 : 1) * (crit ? 2 : 1)), crit, h.face);
            }
          }
        }
        if (a.t >= a.dur) { h.atk = null; h.comboT = 0.35; }
      }
      h.anim = h.whirl > 0 ? 'attack3' : h.hurt > 0 ? 'take_hit' : h.atk ? h.atk.anim : (vx && !h.atk) || h.dodge > 0 ? 'run' : 'idle';
    }
    h.t += dt;
    // waves
    if (r.bannerT > 0) r.bannerT -= dt;
    if (!r.wave) waveSetup(r.from ? r.from.wave : 1, !!r.from);
    if (r.toSpawn > 0) { r.spawnT -= dt; if (r.spawnT <= 0 && alive().length < maxAlive(r.wave)) { spawn(); r.spawnT = spawnGap(r.wave); } }
    else if (!alive().length && !h.dead && r.mons.every(mo => mo.alpha <= 0)) { r.gap -= dt; if (r.gap <= 0) { r.gap = 1.5; waveSetup(r.wave + 1); } }
    // monsters
    for (const mo of r.mons) {
      mo.t += dt; mo.flash = Math.max(0, mo.flash - dt * 4); mo.cd -= dt; mo.poise -= dt;
      if (mo.m.hover) { const to = mo.state === 'attack' ? mo.m.dive : mo.m.hover; mo.lift += (to - mo.lift) * Math.min(1, dt * (mo.state === 'attack' ? 7 : 3)); }
      mo.x += mo.vx * dt; mo.vx *= Math.pow(0.02, dt);
      const m = mo.m, dx = h.x - mo.x, dist = Math.abs(dx);
      if (mo.state === 'dead') { if (mo.t > m.s.n.death / 10 + 0.2) mo.alpha = Math.max(0, mo.alpha - dt * 2.5); continue; }
      if (mo.state === 'hurt') { if (mo.t > 0.3) { mo.state = 'move'; mo.t = 0; } continue; }
      if (mo.state === 'attack') {
        const dur = m.s.n.attack / 10 / mo.atkRate;
        if (!mo.hit && mo.t >= dur * 0.7) {
          mo.hit = true;
          if (Math.abs(h.x - mo.x) < m.range + 35 && (m.hover ? Math.abs(h.y - mo.lift) < 100 : h.y < 90) && !h.dead) hurtHero(mo.dmg, mo);
        }
        if (mo.t >= dur) { mo.state = 'move'; mo.t = 0; mo.cd = (m.boss ? 0.75 : 0.6) * mo.rest + Math.random() * 0.35; }
        continue;
      }
      // move toward the hero, or wait at range and attack
      mo.face = Math.sign(dx) || mo.face;
      if (dist > m.range) { mo.x += Math.sign(dx) * mo.speed * dt; mo.state = 'move'; }
      else if (mo.cd <= 0 && !h.dead) { mo.state = 'attack'; mo.t = 0; mo.hit = false; }
      else mo.state = 'wait';
    }
    contactHits();
    // keep monsters from standing inside each other
    const live = alive().sort((a, b) => a.x - b.x);
    for (let i = 1; i < live.length; i++) { const a = live[i - 1], b = live[i]; if (!!a.m.hover !== !!b.m.hover) continue; const gap = b.x - a.x; if (gap < 55) { a.x -= (55 - gap) / 2; b.x += (55 - gap) / 2; } }
    r.mons = r.mons.filter(mo => mo.alpha > 0);
    r.floaters.forEach(f => { f.y += f.vy * dt; f.life -= dt; }); r.floaters = r.floaters.filter(f => f.life > 0);
    r.parts.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; p.life -= dt; }); r.parts = r.parts.filter(p => p.life > 0);
    r.shake = Math.max(0, r.shake - dt * 30);
  }

  // ---------- drawing ----------
  function drawBg() {
    const z = G.ZONES[run.zone], sc = H / z.ref;
    ctx.fillStyle = '#0d0c12'; ctx.fillRect(0, 0, W, H);
    for (const [file, y, speed = 0] of z.layers) {
      const img = BG[file]; if (!img) continue;
      const w = img.width * sc, h = img.height * sc; let x = -((run.time * speed * sc) % w);
      for (; x < W; x += w) ctx.drawImage(img, Math.floor(x), Math.round(y * sc), Math.ceil(w) + 1, Math.ceil(h));
    }
    if (z.ground) {
      const [edge, top, bottom] = z.ground, gy = GROUND - 10;
      const fg = ctx.createLinearGradient(0, gy, 0, H); fg.addColorStop(0, top); fg.addColorStop(1, bottom);
      ctx.fillStyle = fg; ctx.fillRect(0, gy, W, H - gy);
      ctx.fillStyle = edge; for (let x = 0; x < W; x += 6) ctx.fillRect(x, gy - 3 - ((x * 7) % 5), 6, 6);
    }
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(10,10,14,.55)'); g.addColorStop(.35, 'rgba(10,10,14,.12)'); g.addColorStop(1, 'rgba(10,10,14,.45)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  const flashCv = document.createElement('canvas'), flashCtx = flashCv.getContext('2d');
  // Draws frame `f` of animation `anim` with the feet at (x, ground - lift). Art faces right; face -1 mirrors it.
  function drawSprite(s, anim, f, x, lift, face, { scale, foot, cx, fw, alpha = 1, flash = 0, flashColor = '#fff', filter = '' }) {
    const img = s.img[anim]; if (!img) return;
    const fh = img.height, w = fw * scale, hgt = fh * scale, top = GROUND - foot * scale - lift, left = -(cx ?? fw / 2) * scale;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(x, GROUND + 2, 30 * scale / 2.4, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(x, 0); if (face < 0) ctx.scale(-1, 1);
    ctx.filter = 'drop-shadow(0 0 1.5px #000)' + (filter ? ' ' + filter : '');
    ctx.drawImage(img, f * fw, 0, fw, fh, left, top, w, hgt);
    ctx.filter = 'none';
    if (flash > 0) {
      flashCv.width = fw; flashCv.height = fh; flashCtx.clearRect(0, 0, fw, fh); flashCtx.globalCompositeOperation = 'source-over';
      flashCtx.drawImage(img, f * fw, 0, fw, fh, 0, 0, fw, fh);
      flashCtx.globalCompositeOperation = 'source-atop'; flashCtx.fillStyle = flashColor; flashCtx.fillRect(0, 0, fw, fh);
      ctx.globalAlpha = alpha * flash * 0.8; ctx.drawImage(flashCv, 0, 0, fw, fh, left, top, w, hgt);
    }
    ctx.restore();
  }
  function draw() {
    const r = run, h = r.hero;
    ctx.imageSmoothingEnabled = false;
    ctx.save(); if (r.shake) ctx.translate((Math.random() - .5) * r.shake, (Math.random() - .5) * r.shake);
    drawBg();
    for (const mo of r.mons) {
      const m = mo.m, s = m.s, anim = mo.state === 'dead' ? 'death' : mo.state === 'hurt' ? 'take_hit' : mo.state === 'attack' ? 'attack' : mo.state === 'wait' ? 'idle' : 'move';
      const n = s.n[anim], fps = anim === 'attack' ? 10 * mo.atkRate : anim === 'death' ? 10 : 9;
      const f = anim === 'death' || anim === 'attack' ? Math.min(n - 1, Math.floor(mo.t * fps)) : Math.floor(mo.t * fps) % n;
      const lift = m.hover ? mo.lift + Math.sin(r.time * 3 + mo.bob) * 6 : 0;
      drawSprite(s, anim, f, mo.x, lift, mo.face, { scale: m.scale, foot: m.foot, fw: 150, alpha: mo.alpha, flash: mo.flash });
      if (mo.state !== 'dead' && (mo.hp < mo.maxHp || m.boss)) {
        const bw = m.boss ? 160 : 70, by = GROUND - (m.boss ? 250 : 150) - lift;
        ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(mo.x - bw / 2 - 2, by - 2, bw + 4, 9);
        ctx.fillStyle = '#e5534b'; ctx.fillRect(mo.x - bw / 2, by, bw * Math.max(0, mo.hp / mo.maxHp), 5);
        if (m.boss) { ctx.font = '700 14px Cinzel, Georgia, serif'; ctx.fillStyle = '#ece7dc'; ctx.textAlign = 'center'; ctx.fillText(NAMES.boss, mo.x, by - 8); }
      }
    }
    if (heroSheet) {
      const s = heroSheet, an = h.dead ? 'death' : h.anim, n = s.n[an];
      let f;
      if (h.dead) f = Math.min(n - 1, Math.floor(h.t * 9));
      else if (h.atk) f = Math.min(n - 1, Math.floor(h.atk.t / h.atk.dur * n));
      else if (h.whirl > 0) f = Math.min(n - 1, Math.floor((0.6 - h.whirl) / 0.6 * n));
      else f = Math.floor(h.t * (an === 'run' ? 12 : 10)) % n;
      const blink = h.inv > 0 && h.dodge <= 0 && !h.dead && Math.floor(r.time * 20) % 2 ? 0.45 : 1;
      if (h.dodge > 0) for (let i = 1; i <= 3; i++) drawSprite(s, 'run', f, h.x - h.face * i * 26, h.y, h.face, { scale: s.scale, foot: s.foot, cx: s.cx, fw: s.fw, alpha: 0.18 * (4 - i), filter: dyeFilter() });
      drawSprite(s, an, f, h.x, h.y, h.face, { scale: s.scale, foot: s.foot, cx: s.cx, fw: s.fw, alpha: h.dodge > 0 ? 0.75 : blink, flash: h.hurt > 0 ? h.hurt * 3 : 0, flashColor: '#ff6a5a', filter: dyeFilter() });
    }
    r.parts.forEach(p => { ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, 4, 4); }); ctx.globalAlpha = 1;
    ctx.restore();
    r.floaters.forEach(f => { ctx.globalAlpha = Math.min(1, f.life * 2); ctx.font = `800 ${f.size}px Cinzel, Georgia, serif`; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#000a'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y); }); ctx.globalAlpha = 1;
    if (r.bannerT > 0) {
      ctx.globalAlpha = Math.min(1, r.bannerT * 1.5); ctx.font = '700 52px Cinzel, Georgia, serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 6; ctx.strokeStyle = '#000b'; ctx.strokeText(r.banner, W / 2, H * 0.36); ctx.fillStyle = r.banner.includes('Boss') ? '#ff9b94' : '#ece7dc'; ctx.fillText(r.banner, W / 2, H * 0.36);
      ctx.globalAlpha = 1;
    }
  }
  const dyeFilter = () => (I.DYES.find(d => d.id === S.dye) || I.DYES[0]).filter;

  // ---------- HUD ----------
  let hudT = 0;
  function hud(force) {
    hudT -= 1; if (hudT > 0 && !force) return; hudT = 6;
    const r = run, h = r.hero;
    el('arHp').style.width = (100 * h.hp / h.maxHp) + '%';
    el('arHpText').textContent = `${Math.max(0, Math.ceil(h.hp))} / ${h.maxHp}`;
    el('arSp').style.width = (100 * h.special) + '%';
    el('arSpBtn').style.setProperty('--p', (h.special * 100) + '%');
    el('arSpBtn').classList.toggle('ready', h.special >= 1);
    el('arWave').textContent = r.wave ? `Wave ${r.wave}` : '';
    el('arLeft').textContent = `${alive().length + r.toSpawn} left · best ${Math.max(A().best, r.wave)}`;
    el('arClock').textContent = mmss(A().bank);
    el('arClock').classList.toggle('low', A().bank < 60);
    el('arCombo').textContent = r.combo > 1 ? `×${r.combo}` : '—';
    el('arDodgeBtn').style.setProperty('--cd', (100 * h.dodgeCd / dodgeCd()) + '%');
    const c = r.carry;
    el('arPouch').textContent = c.gold || c.xp || c.loot.length ? `${c.gold}g · ${c.xp} XP${c.loot.length ? ` · ${c.loot.length} item${c.loot.length > 1 ? 's' : ''}` : ''}` : '—';
  }

  // ---------- loop and lifecycle ----------
  const portraitPhone = () => matchMedia('(pointer: coarse) and (orientation: portrait)').matches;
  function loop(now) {
    raf = 0; if (!run || run.over) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    const rotate = portraitPhone();
    el('arRotate').hidden = !rotate;
    if (!run.paused && !rotate) step(dt);
    if (!run) return;
    if (!run.over) { draw(); hud(); raf = requestAnimationFrame(loop); }
  }
  async function start(over) {
    if (G.studying()) return toastMsg("You're working right now. Pause or finish your session first.");
    credit();
    if (A().bank < 10) return toastMsg('No break time left. Every 25 minutes of work earns 5 more, and 5 come free every 24 hours.');
    el('arStart').disabled = true;
    try { await loadAll(); } catch { el('arStart').disabled = false; return toastMsg("Couldn't load the arena. Check your connection and try again."); }
    el('arStart').disabled = false;
    if (over) delete A().saved;
    run = newRun(); keys = {}; pressed = {};
    const sv = A().saved;
    if (sv && sv.wave > 1) { run.from = sv; run.hero.hp = Math.max(1, Math.round(sv.hp * run.hero.maxHp)); run.hero.special = sv.special || 0; }
    el('arenaLobby').hidden = true; el('arenaOver').hidden = true; el('arenaStage').hidden = false; el('arPause').hidden = true;
    const stage = el('arenaStage');
    if (matchMedia('(pointer: coarse)').matches) {   // phones: fill the screen, held sideways
      stage.classList.add('full');
      try { await (stage.requestFullscreen ? stage.requestFullscreen() : Promise.resolve()); } catch {}
      try { await screen.orientation.lock('landscape'); } catch {}
    }
    hud(true); last = performance.now(); raf = requestAnimationFrame(loop);
  }
  function pause(on = true) {
    if (!run || run.over) return;
    run.paused = on; el('arPause').hidden = !on;
    const c = run.carry;
    el('arPauseNote').textContent = c.gold || c.xp || c.loot.length ? `Ending now loses what you carry (${c.gold} gold, ${c.xp} XP${c.loot.length ? `, ${c.loot.length} item${c.loot.length > 1 ? 's' : ''}` : ''}). Beat the next boss to bank it.` : '';
    if (!on) last = performance.now();
    G.save();
  }
  function quit() { if (run && !run.over) end('quit'); }
  function leaveFull() {
    const stage = el('arenaStage'); stage.classList.remove('full');
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch {}
    try { screen.orientation.unlock(); } catch {}
  }
  function end(why) {
    const r = run; if (!r || r.over) return;
    r.over = why; cancelAnimationFrame(raf); raf = 0; leaveFull();
    const a = A(), reached = r.wave || 1, oldBest = a.best, wk = week();
    a.runs++;
    if (why === 'time') { bank(); checkpoint(); }   // not your fault: keep what you carry, and continue next break
    else delete a.saved;
    if (why !== 'time' && (r.carry.gold || r.carry.xp || r.carry.loot.length)) r.lost = r.carry;
    a.best = Math.max(a.best, reached);
    if (a.week !== wk) { a.week = wk; a.weekBest = 0; }
    const oldWeek = a.weekBest; a.weekBest = Math.max(a.weekBest, reached);
    const fresh = MILESTONES.filter(m => reached >= m.wave && oldBest < m.wave);
    grantMilestones();
    G.save(); document.dispatchEvent(new CustomEvent('game:change'));
    if (a.weekBest > oldWeek) report();
    showOver(r, { why, reached, oldBest, fresh });
    run = null;
  }
  const toastMsg = html => { const t = el('toast'); if (!t) return; t.innerHTML = html; t.classList.add('show'); clearTimeout(toastMsg.t); toastMsg.t = setTimeout(() => t.classList.remove('show'), 3200); };

  // ---------- input ----------
  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', ArrowDown: 'dodge', KeyS: 'dodge', Space: 'attack', KeyE: 'special', KeyJ: 'attack', KeyK: 'dodge', KeyL: 'special' };
  addEventListener('keydown', e => {
    if (!run || run.over) return;
    if (e.code === 'Escape' || e.code === 'KeyP') { pause(!run.paused); e.preventDefault(); return; }
    const k = KEYMAP[e.code]; if (!k) return;
    e.preventDefault();
    if (run.paused) return;
    if (k === 'left' || k === 'right') keys[k] = true;
    else if (!e.repeat) pressed[k] = true;
    else if (k === 'attack') pressed.attack = true;   // hold to keep swinging
  });
  addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k === 'left' || k === 'right') keys[k] = false; });
  addEventListener('blur', () => { keys = {}; if (run && !run.over) pause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && run && !run.over) pause(true); });
  // touch buttons: data-k="left|right" are held, the rest are taps
  function touch(e, down) {
    const b = e.target.closest('[data-k]'); if (!b || !run || run.over) return;
    e.preventDefault();
    const k = b.dataset.k; b.classList.toggle('held', down);
    if (k === 'left' || k === 'right') keys[k] = down;
    else if (down && !run.paused) pressed[k] = true;
  }
  document.addEventListener('pointerdown', e => touch(e, true));
  document.addEventListener('pointerup', e => touch(e, false));
  document.addEventListener('pointercancel', e => touch(e, false));
  document.addEventListener('pointerleave', e => { if (e.target.closest && e.target.closest('[data-k]')) touch(e, false); }, true);
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-arena]'); if (!t) return;
    const act = t.dataset.arena;
    if (act === 'start') start();
    else if (act === 'fresh') start(true);
    else if (act === 'pause') pause(true);
    else if (act === 'resume') pause(false);
    else if (act === 'quit') quit();
    else if (act === 'lobby') { el('arenaOver').hidden = true; el('arenaStage').hidden = true; el('arenaLobby').hidden = false; render(); }
  });

  // ---------- the board ----------
  let board = null, boardFor = '';
  async function report() {
    const lb = LB(); if (!lb || !lb.auth) return;
    try { await lb.rpc('report_arena', { wk: week(), wave: A().weekBest }); boardFor = ''; } catch {}
  }
  async function loadBoard() {
    const lb = LB(); if (!lb || !lb.auth) { board = null; return; }
    const gid = lb.scope && lb.scope !== 'global' ? lb.scope : null, key = week() + '|' + (gid || 'global');
    if (boardFor === key) return; boardFor = key;
    try { board = { gid, rows: (await lb.rpc('arena_board', { wk: week(), gid })) || [] }; }
    catch { board = { gid, rows: [], err: true }; }
    if (view() === 'arena') renderBoard();
  }
  const view = () => (location.hash.slice(1).split('/')[0] || 'study');
  function renderBoard() {
    const box = el('arBoard'); if (!box) return;
    const lb = LB(), g = lb && lb.groups && board && lb.groups.find(x => x.id === board.gid);
    const title = `<header><h2>Best wave this week</h2><span class="dim small">${g ? esc(g.name) : 'Global'} · resets Monday</span></header>`;
    if (!lb || !lb.auth) { box.innerHTML = title + '<p class="dim small">Sign in to see how your group does.</p>'; return; }
    if (!board) { box.innerHTML = title + '<p class="dim small">Loading…</p>'; return; }
    if (board.err) { box.innerHTML = title + '<p class="dim small">The arena board isn\'t available yet.</p>'; return; }
    const me = lb.auth.user.id;
    let rows = board.rows.slice();
    if (!rows.some(x => x.user_id === me) && weekBest()) rows.push({ user_id: me, name: lb.auth.name || 'You', level: S.level, outfit: S.outfit, dye: S.dye, wave: weekBest() });
    rows.sort((a, b) => b.wave - a.wave || b.level - a.level);
    box.innerHTML = title + (rows.length ? `<div class="ar-rows">${rows.slice(0, 10).map((x, i) => `<div class="ar-row ${x.user_id === me ? 'me' : ''}">
      <b class="rk">${i + 1}</b><span class="row-hero">${heroSprite(x.outfit || 'wanderer', { w: 40, h: 40, size: 0.7, ground: 3, dye: x.dye || 'none' })}</span>
      <span class="grow">${esc(x.name)}${x.user_id === me ? ' <small class="gold-t">you</small>' : ''}</span><small class="dim">Lv ${x.level}</small><b>Wave ${x.wave}</b></div>`).join('')}</div>`
      : '<p class="dim small">Nobody has fought this week yet. Be the first.</p>')
      + '<a href="#board" class="small">Switch group on the Leaderboard</a>';
  }

  // ---------- lobby and results ----------
  function render() {
    if (!el('arenaLobby')) return;
    if (run && !run.over) return;   // a run is showing
    credit();
    const a = A(), bank = a.bank, nx = nextIn();
    el('arBank').textContent = mmss(bank);
    el('arBankBar').style.width = (100 * bank / CAP) + '%';
    const di = dailyIn();
    el('arNext').textContent = bank >= CAP ? 'Your bank is full' : `Next 5 min after ${mmss(nx)} more work, or free in ${di > 3600 ? `${Math.ceil(di / 3600)} h` : `${Math.ceil(di / 60)} min`}`;
    el('arBest').textContent = a.best ? `Best: wave ${a.best}` : 'No runs yet';
    const busy = G.studying();
    el('arStart').disabled = busy || bank < 10;
    const sv = a.saved && a.saved.wave > 1 ? a.saved : null;
    el('arStart').textContent = sv ? `Continue from wave ${sv.wave}` : 'Start a run';
    el('arFresh').hidden = !sv;
    el('arSaved').hidden = !sv;
    if (sv) el('arSaved').textContent = `Your run is waiting on wave ${sv.wave} with ${Math.round(sv.hp * 100)}% health.`;
    el('arStartNote').textContent = busy ? "You're working. Pause or finish your session to play." : bank < 10 ? 'Out of break time. Work 25 minutes to earn 5 more, or come back tomorrow for 5 free.' : 'Uses break time only while you fight';
    el('arLobbyHero').innerHTML = heroSprite(S.outfit, { w: 420, h: 330, size: 4, ground: 34, dye: S.dye });
    const p = G.perk(), o = G.outfitOf(S.outfit);
    el('arFighter').innerHTML = `
      <div class="ar-stats">
        <div><small>Damage</small><b>${G.power()}</b></div><div><small>Max HP</small><b>${G.maxHp()}</b></div>
        <div><small>Attack speed</small><b>${G.atkSpeed().toFixed(2)}×</b></div><div><small>Crit</small><b>${Math.round(G.crit() * 100)}%</b></div>
      </div>
      <div class="ar-line"><span class="dim">Swings</span><span><b>${(1 / swingTime()).toFixed(1)} a second</b> (${swingTime().toFixed(2)} s each). Agility and fast gear make them quicker, so more hits land and Whirlwind charges sooner.</span></div>
      <div class="ar-line"><span class="dim">Agility</span><span>${agi() ? `<b>${Math.round(evadeChance() * 100)}%</b> chance to sidestep a hit · dodge roll every <b>${dodgeCd().toFixed(2)} s</b> · <b>+${Math.round(Math.min(RULE.moveMax, agi() * RULE.movePer) * 100)}%</b> run speed` : 'Each point adds a 1.5% chance to sidestep a hit, a quicker dodge roll and 1.5% run speed.'}</span></div>
      <div class="ar-line"><span class="dim">Outfit</span><span>${esc(o.name)}${I.perkHtml(o) ? ` · ${I.perkHtml(o)}` : ''}</span></div>
      <div class="ar-line"><span class="dim">Special</span><span><b>Whirlwind</b> hits everything near you. It charges as you land hits.</span></div>
      <p class="note">Straight from your hero. Levels, stat points and gear come from work, plus a little XP and loot from here.</p>`;
    el('arMiles').innerHTML = MILESTONES.map(m => {
      const done = a.best >= m.wave, next = !done && MILESTONES.find(x => a.best < x.wave) === m;
      return `<div class="ar-mile ${done ? 'done' : next ? 'next' : ''}"><b>Wave ${m.wave}</b><span class="grow">${m.text}</span><span>${done ? '✓' : next ? `${m.wave - a.best} to go` : '—'}</span></div>`;
    }).join('');
    renderBoard(); loadBoard();
  }
  function showOver(r, { why, reached, oldBest, fresh }) {
    el('arenaStage').hidden = true; el('arenaOver').hidden = false;
    const a = A(), newBest = reached > oldBest;
    const head = why === 'time' ? `Break's over on wave ${reached}` : why === 'quit' ? `You left on wave ${reached}` : `You fell on wave ${reached}`;
    const next = MILESTONES.find(m => a.best < m.wave);
    const tip = r.worstHit ? `What hurt most: ${/^[AEIOU]/.test(NAMES[r.worstHit.kind]) ? 'an' : 'a'} <b>${NAMES[r.worstHit.kind]}</b> hit for ${r.worstHit.dmg} on wave ${r.worstHit.wave}. More Vitality or better armor would help, and both come from working.` : 'Not a scratch. Nicely done.';
    const g = r.got, L = r.lost, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const itemsHtml = g.items.map(id => `<b>${esc(I.byId[id].name)}</b>`).concat(g.looks.map(id => `<b>${esc((I.OUTFITS.find(o => o.id === id) || {}).name || id)}</b> (monster skin)`));
    const rewards = `<div class="ar-sum ar-loot"><div><b class="gold-t">${g.gold}</b><small>Gold banked</small></div><div><b>${g.xp}</b><small>XP${g.levels ? ` · +${plural(g.levels, 'level')}` : ''}</small></div><div><b>${g.items.length + g.looks.length}</b><small>Items</small></div></div>
      ${itemsHtml.length ? `<p class="small center-t">Found: ${itemsHtml.join(', ')}${g.sold ? ` <span class="dim">(${plural(g.sold, 'item')} sold: your bag was full)</span>` : ''}</p>` : ''}
      ${L ? `<p class="small center-t bad-t">Lost what you carried since the last boss: ${L.gold} gold, ${L.xp} XP${L.loot.length ? `, ${plural(L.loot.length, 'item')}` : ''}.</p>` : ''}`;
    el('arOverBox').innerHTML = `
      <div class="stack-xs center-t"><span class="kicker ${why === 'fell' ? 'bad' : ''}">${head}</span>
        <h1>${newBest ? `New best: Wave ${reached}` : `Wave ${reached}`}</h1>
        <span class="dim">${newBest && oldBest ? `${reached - oldBest} past your old best.` : newBest ? 'Your first best. Now beat it.' : `Your best is wave ${a.best}.`}</span></div>
      <div class="ar-sum"><div><b>${r.kills}</b><small>Monsters</small></div><div><b>${r.bosses}</b><small>Bosses</small></div><div><b>×${r.bestCombo}</b><small>Best combo</small></div><div><b>${mmss(r.used)}</b><small>Break used</small></div></div>
      ${rewards}
      ${fresh.map(m => `<div class="ar-unlock"><span>🏅</span><div class="stack-xs"><b>Unlocked: ${m.text.replace(/^[^:]+: /, '')}</b><small class="dim">For reaching wave ${m.wave}.</small></div></div>`).join('')}
      ${next ? `<div class="stack-xs"><div class="row small"><span class="dim">Next: <b class="txt">${m2(next)}</b></span><span class="sp"></span><span class="dim">${next.wave - a.best} waves to go</span></div><div class="bar xp"><i style="width:${Math.min(100, 100 * a.best / next.wave)}%"></i></div></div>` : ''}
      <p class="ar-tip">${tip}</p>
      ${why === 'time' ? `<p class="small center-t gold-t">Your run is saved on wave ${reached}. Earn more break time and pick up right where you stopped.</p>` : ''}
      <div class="row"><button class="btn go grow" data-arena="start" ${A().bank < 10 ? 'disabled' : ''}>${why === 'time' ? (A().bank < 10 ? 'Continue after more work' : `Continue · ${mmss(A().bank)} left`) : `Run again · ${mmss(A().bank)} left`}</button><button class="btn grow" data-arena="lobby">Back to the lobby</button></div>
      <p class="note center-t">Bosses bank what you carry. Falling or ending the run early loses it; running out of break time keeps it.</p>`;
  }
  const m2 = m => { const [kind, name] = m.text.split(': '); return `the ${name} ${kind.toLowerCase()}`; };

  // ---------- setup ----------
  function init() {
    cv = el('arenaCanvas'); if (!cv) return;
    ctx = cv.getContext('2d'); cv.width = W; cv.height = H;
    A(); grantMilestones();
  }
  init();
  document.addEventListener('game:change', () => { if (view() === 'arena' && !(run && !run.over)) render(); });
  addEventListener('hashchange', () => { if (view() !== 'arena' && run && !run.over) pause(true); });
  return { render, start, pause, credit, get running() { return !!(run && !run.over); }, MILESTONES, CAP, EARN, EARN_EVERY };
})();
