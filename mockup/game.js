// Shared game logic. A page provides <canvas id="battle"> (sized before this script runs) and any of the optional
// elements this file looks up by id; anything missing is skipped. Options: window.GAME_OPTS = { canvasLabels, textScale }.
//
// The core loop: the hero only fights while the study timer runs. XP comes from time studied (honor system),
// each level gives stat points to spend, and the battle decides how far through the zones the hero gets.
const OPTS = Object.assign({ canvasLabels: true, textScale: 1 }, window.GAME_OPTS);

// ---------- data ----------
const STATS = [
  { id: 'str', name: 'Strength', icon: 'crossed-swords', effect: '+3 damage' },
  { id: 'vit', name: 'Vitality', icon: 'dragon-head',    effect: '+20 max HP' },
  { id: 'agi', name: 'Agility',  icon: 'hourglass',      effect: '+8% attack speed, nimbler in the Arena' },
  { id: 'luk', name: 'Luck',     icon: 'gems',           effect: '+2% crit, +5% gold' },
];
// topic labels for the coding page
const TOPICS = { arrays: ['Arrays', 'stack'], hash: ['Hash Maps', 'gems'], linked: ['Linked Lists', 'linked-rings'], trees: ['Trees', 'tree-branch'],
  graphs: ['Graphs', 'spider-web'], dp: ['Dynamic Prog.', 'brain'], recur: ['Recursion', 'magic-swirl'], sliding: ['Two Pointers', 'hourglass'] };
const SOLVE_XP = { Easy: 100, Medium: 250, Hard: 600 };   // bonus XP for a solved coding problem
// Scenes are stacks of CC0 parallax layers by ansimuz (assets/bg/*). `ref` is the height the layers were drawn
// for; each layer is [file, y in those units, drift speed in px/s]. `ground` paints a floor where a pack has none.
const ZONES = [
  { title: 'Hollowroot Forest', monsters: ['mushroom', 'goblin'], ref: 160,
    layers: [['forest/parallax-forest-back-trees', 0], ['forest/parallax-forest-lights', 0, 3], ['forest/parallax-forest-middle-trees', 0], ['forest/parallax-forest-front-trees', 0]] },
  { title: 'Mistcliff Coast', monsters: ['goblin', 'flying_eye'], ref: 304, ground: ['#7fa33a', '#1b2b25', '#101a17'],
    layers: [['cliffs/sky', 0], ['cliffs/clouds', -28, 4], ['cliffs/sea', 208], ['cliffs/far-grounds', 194]] },
  { title: 'Lantern Town', monsters: ['skeleton', 'flying_eye'], ref: 288, ground: ['#4a3b45', '#231c26', '#140f17'],
    layers: [['town/background', 0], ['town/middleground', 0]] },
  { title: 'Ashen Graveyard', monsters: ['skeleton', 'goblin', 'mushroom'], ref: 224,
    layers: [['cemetery/bg-moon', 0], ['cemetery/bg-mountains', 0, 1.5], ['cemetery/bg-graveyard', 0]] },
];
const MON_NAMES = { mushroom: 'Mushroom', goblin: 'Goblin', flying_eye: 'Flying Eye', skeleton: 'Skeleton', boss: 'Evil Wizard' };

// ---------- state and rules ----------
// Gold from monsters is "unbanked" until a boss dies or the study session ends; dying loses only unbanked gold.
// `stage` counts waves from the start of the game: zone 1 is stages 1-10, zone 2 is 11-20, and so on (every 10th is a boss).
// `farm` is a stage the hero can't get past yet: after a defeat it repeats the stage before it until it gets stronger.
const S = {
  level: 1, xp: 0, points: 0, stats: { str: 0, vit: 0, agi: 0, luk: 0 },
  gold: 0, unbanked: 0, loot: [],   // loot: gear picked up from monsters, kept at the next boss or the end of the session
  hp: 100, stage: 1, best: 1, kill: 0, farm: 0,
  totalSec: 0, days: {}, sessions: [], session: null, simUntil: 0, solved: 0,
  born: Date.now(),   // when this hero was created; the board ignores hours from heroes older than the last Start over
  // gear and looks (items.js): equipped item ids by slot, the bag ([{ id, n, fresh }]), owned outfits and dyes
  gear: { weapon: null, helm: null, armor: null, boots: null, charm: null, charm2: null },
  gearUp: {},       // merge level of each worn piece, by slot (bag pieces carry theirs as `up`)
  bag: [], looks: ['wanderer'], outfit: 'wanderer', dyes: ['none'], dye: 'none',
  walls: ['town'], wall: 'town',   // owned profile wallpapers and the one showing
  sage: false,      // Sage's Draught: +25% gold until the end of the current (or next) session
  wonWeek: '',      // the Monday of the first week this player won a group board (unlocks The Queen)
  tally: { bosses: 0, drops: 0, epics: 0, duelWins: 0 },   // counts for badges (badges.js)
  badges: {},       // badge id -> when it was earned
  duels: {},        // stakes this browser put into duels (duels.js): id -> { gold, item, done }
  pets: [], pet: null,   // owned pet ids and the companion (items.js PETS)
  pouchFrom: 0,     // when the companion's pouch started filling (pouch() below)
  arena: null,      // break play (arena.js): banked break time, best waves
  prestige: 0,      // times the hero went back to level 1 for a lasting bonus (prestige() below)
};
let duelDays = [];  // days with a duel running (set by duels.js): past time can't be logged on them
const RULES = {
  xpPerMin: 10, pointsPerLevel: 3, killsPerWave: 3, healPerKill: 0.05, healPerWave: 1, pushback: 3, downTime: 6, reviveHp: 1,
  restHealPerSec: 0.05,
  monHpGrowth: 0.1, monDmgGrowth: 0.07,   // per wave, linear so stat points keep up
  bossTime: 30, awayAskSec: 2 * 3600, dayCapSec: 12 * 3600, respecPerLevel: 30,
  dropChance: 0.004, bossDropChance: 0.2, lookDropChance: 0.0015, bossLookDropChance: 0.04, sellBack: 1 / 3, shopSize: 8,
  pouchHours: 24,     // a companion's pouch holds this many hours of gold, then stops filling until collected
  killXp: 1, bossXp: 15, bossXpPerZone: 5,   // XP for each kill on top of the 10 a minute, more for bosses in later zones
  wildPetHours: 12,   // on average, hours of work in a zone before its wild pet turns up
  prestigeLevel: 25, prestigeXp: 0.1, prestigeGold: 0.05, prestigeMax: 10,   // prestige: from level 25, back to 1 for +10% XP and +5% gold each time
};
// XP to go from level l to l+1. The first levels come almost at once and each one after takes a bit longer.
// Work gives 10 XP a minute, and every kill adds its own (killXp): with both, level 11 takes about 1.5 hours,
// level 21 about 11 hours and level 25 (prestige) about 20.
const xpNeed = l => Math.round((10 + 6 * Math.pow(l - 1, 1.9)) / 10) * 10;
const st = id => S.stats[id];
const IT = window.ITEMS;
let gbCache = null;   // summed stats of equipped gear; cleared whenever gear changes
function gearBonus() {
  if (gbCache) return gbCache;
  const b = { dmg: 0, hp: 0, spd: 0, crit: 0, gold: 0 };
  for (const [slot, id] of Object.entries(S.gear)) { const it = id && IT.upgraded(IT.byId[id], S.gearUp[slot]); if (it) for (const k in b) b[k] += it[k] || 0; }
  return gbCache = b;
}
// The worn outfit's perk (items.js): dmgPct and hpPct multiply, the rest add like gear.
const perk = () => ((IT.OUTFITS.find(o => o.id === S.outfit) || {}).perk) || {};
const power = () => Math.round((8 + S.level * 2 + st('str') * 3 + gearBonus().dmg) * (1 + (perk().dmgPct || 0)));
const atkSpeed = () => 1 + st('agi') * 0.08 + gearBonus().spd + (perk().spd || 0);
const crit = () => Math.min(0.6, 0.05 + st('luk') * 0.02 + gearBonus().crit + (perk().crit || 0));
const goldMult = () => 1 + st('luk') * 0.05 + gearBonus().gold + (perk().gold || 0) + (S.sage ? 0.25 : 0) + (S.prestige | 0) * RULES.prestigeGold;
const xpMult = () => 1 + (S.prestige | 0) * RULES.prestigeXp;
const maxHp = () => Math.round((100 + (S.level - 1) * 15 + st('vit') * 20 + gearBonus().hp) * (1 + (perk().hpPct || 0)));
const waveOf = st => (st - 1) % 10 + 1, zoneOf = st => Math.floor((st - 1) / 10);
const waveNow = () => waveOf(S.stage), zoneNow = () => zoneOf(S.stage), scene = () => ZONES[zoneNow() % ZONES.length];
const isBossStage = () => waveNow() === 10;
const tierNow = () => S.stage;
const monMaxHp = boss => Math.round((boss ? 120 : 60) * (1 + RULES.monHpGrowth * (tierNow() - 1)));
const monDamage = boss => Math.round((boss ? 10 : 7) * (1 + RULES.monDmgGrowth * (tierNow() - 1)));
// Gold is meant to be scarce: about 900 in the first hour of study, 13k by 10 hours, 35k by 20 (before gold bonuses).
// Monsters give a little more the further you get, but slowly (square root), so prices stay meaningful.
const monGold = boss => Math.round((boss ? 12 + zoneNow() * 5 : Math.ceil(Math.sqrt(tierNow()) / 2)) * goldMult());
const studying = () => !!(S.session && S.session.running);
const dayKey = (d = new Date()) => d.toLocaleDateString('en-CA');   // local YYYY-MM-DD
function weekSec() {   // Monday to today
  const d = new Date(), back = (d.getDay() + 6) % 7; let sum = 0;
  for (let i = 0; i <= back; i++) { const x = new Date(d); x.setDate(d.getDate() - i); sum += S.days[dayKey(x)] || 0; }
  return sum;
}

// The monster on the current wave (the live battle and the simulation agree on it).
function monKind(boss) { if (boss) return 'boss'; const z = ZONES[zoneOf(S.stage) % ZONES.length]; return z.monsters[(S.stage + S.kill) % z.monsters.length]; }

// Gear drops. Any monster can drop a piece of gear; bosses do it more often and lean rarer. Some drops are trophies
// that only one kind of monster carries (items.js, `from`). Gear from ordinary monsters rides along with the
// unbanked gold: it's kept at the next boss or when the session ends, and lost if the hero falls first.
function rollDrop(kind, boss) {
  if (Math.random() >= (boss ? RULES.bossDropChance : RULES.dropChance)) return null;
  const trophies = IT.GEAR.filter(g => g.from === kind);
  if (trophies.length && Math.random() < (boss ? 0.4 : 0.25)) return trophies[Math.floor(Math.random() * trophies.length)].id;
  const w = boss ? { Common: 2, Rare: 4, Epic: 2 } : { Common: 6, Rare: 3, Epic: 1 };
  const pool = IT.GEAR.filter(g => !g.from && g.lv <= S.level + 1);
  let t = Math.random() * pool.reduce((a, g) => a + w[g.rarity], 0);
  for (const g of pool) if ((t -= w[g.rarity]) < 0) return g.id;
  return null;
}
// Monster skins (items.js, `drop`): a rare outfit drop from its own kind of monster, kept at once.
function rollLookDrop(kind, boss) {
  const o = IT.OUTFITS.find(x => x.drop === kind && !S.looks.includes(x.id));
  if (!o || Math.random() >= (boss ? RULES.bossLookDropChance : RULES.lookDropChance)) return null;
  S.looks.push(o.id);
  log(`The ${MON_NAMES[kind] || 'monster'} dropped a monster skin: <b>${o.name}</b>!`);
  toast(`A monster skin dropped: <b>${o.name}</b>! Wear it from your Inventory.`, 6000);
  if (S.session) (S.session.looks = S.session.looks || []).push(o.id);
  return o.id;
}
// Moves carried loot into the bag. Anything that doesn't fit is sold on the spot.
function bankLoot() {
  const kept = [], sold = [];
  for (const id of S.loot) {
    if (!IT.byId[id]) continue;
    if (addToBag(id)) { kept.push(id); S.tally.drops++; if (IT.byId[id].rarity === 'Epic') S.tally.epics++; }
    else { const g = sellPrice(id); S.gold += g; sold.push([id, g]); }
  }
  S.loot = [];
  if (S.session && kept.length) (S.session.drops = S.session.drops || []).push(...kept);
  if (S.session && sold.length) (S.session.sold = S.session.sold || []).push(...sold);
  if (sold.length) log(`Your bag was full, so you sold ${sold.map(([id, g]) => `<b>${IT.byId[id].name}</b> (<span class="g">${fmt(g)} gold</span>)`).join(', ')}.`);
  return { kept, sold };
}

// --- progression shared by the live battle and the away-time simulation ---
function onKill(boss, kind = monKind(boss)) {
  const gold = monGold(boss), xp = Math.round((boss ? RULES.bossXp + RULES.bossXpPerZone * zoneOf(S.stage) : RULES.killXp) * xpMult());
  let banked = 0, zoneCleared = false, kept = [];
  const drop = rollDrop(kind, boss); if (drop) S.loot.push(drop);
  rollLookDrop(kind, boss);
  if (boss) {   // the boss is a checkpoint: everything picked up since the last one is banked
    banked = S.unbanked + gold; S.gold += banked; S.unbanked = 0; S.tally.bosses++;
    zoneCleared = S.stage >= S.best; S.kill = 0; S.hp = maxHp();
    if (!(S.farm && S.stage + 1 >= S.farm)) { S.stage++; S.best = Math.max(S.best, S.stage); }
    if (S.session) { S.session.banked = (S.session.banked || 0) + banked; S.session.bosses = (S.session.bosses || 0) + 1; }
    kept = bankLoot().kept;
  } else {
    S.unbanked += gold; S.kill++; S.hp = Math.min(maxHp(), S.hp + Math.round(maxHp() * RULES.healPerKill));
    if (S.kill >= RULES.killsPerWave) {
      S.kill = 0; S.hp = Math.min(maxHp(), S.hp + Math.round(maxHp() * RULES.healPerWave));
      if (!(S.farm && S.stage + 1 >= S.farm)) { S.stage++; S.best = Math.max(S.best, S.stage); }
    }
  }
  return { gold, xp, banked, zoneCleared, drop, kept };
}
// A Scroll of Second Wind in the bag stops a defeat: it's used up and the hero stays up at full health.
function useSecondWind() {
  if (!takeFromBag('secondwind')) return false;
  S.hp = maxHp(); if (S.session) S.session.saved = (S.session.saved || 0) + 1;
  return true;
}
function applyDeath() {
  if (S.session) S.session.falls = (S.session.falls || 0) + 1;
  const lost = S.unbanked, from = S.stage, lostLoot = S.loot.filter(id => IT.byId[id]);
  S.unbanked = 0; S.loot = []; S.farm = from; S.stage = Math.max(1, from - RULES.pushback); S.kill = 0;
  return { lost, from, lostLoot };
}
function applyRetreat() { S.farm = S.stage; S.stage = Math.max(1, S.stage - 1); S.kill = 0; }
function clearFarm() { if (!S.farm) return; S.farm = 0; log('Stronger now. <b>Pushing on</b> past the wall.'); }

// study time -> XP -> levels -> stat points
function creditStudy(sec, { date, live = false } = {}) {
  S.totalSec += sec; const d = date || dayKey(); S.days[d] = (S.days[d] || 0) + sec;
  if (S.session && !date) S.session.sec += sec;
  if (!date) rollWildPet(sec);   // only time with the timer running, not time logged afterwards
  return addXp(sec * RULES.xpPerMin / 60 * xpMult(), live);
}
function addXp(x, live) {
  const oldMax = maxHp(); let levels = 0;
  S.xp += x; xpSinceFloat += x;
  while (S.xp >= xpNeed(S.level)) { S.xp -= xpNeed(S.level); S.level++; S.points += RULES.pointsPerLevel; levels++; }
  if (levels) {
    S.hp = Math.min(maxHp(), S.hp + maxHp() - oldMax); clearFarm();
    log(`<b>Reached level ${S.level}!</b> <span class="xp">+${levels * RULES.pointsPerLevel} stat points</span> to spend.`);
    if (live) celebrate();
    renderStats();
    document.dispatchEvent(new CustomEvent('game:level', { detail: { level: S.level, points: S.points } }));
  }
  return levels;
}

// Resolves fights for time the page wasn't on screen. Uses average damage instead of animating every swing.
function simulate(sec) {
  const r = { kills: 0, gold: 0, deaths: 0, lost: 0, zones: 0, retreats: 0 };
  let t = sec, guard = 0;
  while (t > 0 && guard++ < 500000) {
    const boss = isBossStage(), mhp = monMaxHp(boss), mdps = monDamage(boss) / (boss ? 2.4 : 3.2);
    const dps = power() * (1 + crit()) * atkSpeed() / 1.25, ttk = mhp / dps + 0.8;
    const tDie = 1.2 + S.hp / mdps;
    if (tDie < ttk && (!boss || tDie < RULES.bossTime)) {
      if (tDie > t) break;
      if (useSecondWind()) { t -= tDie; r.saved = (r.saved || 0) + 1; continue; }
      t -= tDie + RULES.downTime; const d = applyDeath(); r.deaths++; r.lost += d.lost; if (d.lostLoot.length) (r.lostLoot = r.lostLoot || []).push(...d.lostLoot); S.hp = Math.round(maxHp() * RULES.reviveHp); continue;
    }
    if (boss && ttk > RULES.bossTime) { if (RULES.bossTime > t) break; t -= RULES.bossTime; applyRetreat(); r.retreats++; continue; }
    if (ttk > t) break;
    t -= ttk; S.hp = Math.max(1, S.hp - Math.round(mdps * Math.max(0, ttk - 1.2)));
    const k = onKill(boss); r.kills++; r.gold += k.gold; r.xp = (r.xp || 0) + k.xp; r.levels = (r.levels || 0) + (addXp(k.xp, false) || 0); if (k.zoneCleared) r.zones++; if (k.drop) (r.drops = r.drops || []).push(k.drop);
  }
  return r;
}
const fmtDur = sec => { const m = Math.round(sec / 60), h = Math.floor(m / 60); return h ? `${h}h ${m % 60}m` : `${m}m`; };
function describeAway(sec, levels, r, banked) {
  return [`Worked <b>${fmtDur(sec)}</b>`, `<span class="xp">+${fmt(Math.round(sec * RULES.xpPerMin / 60 * xpMult() + (r.xp || 0)))} XP</span>`,
    (levels = (levels || 0) + (r.levels || 0)) ? `<b>reached level ${S.level}</b>` : '', `defeated ${fmt(r.kills)} monster${r.kills === 1 ? '' : 's'}`,
    r.gold ? `<span class="g">+${fmt(r.gold)} gold</span>` : '', r.zones ? `cleared ${r.zones} zone${r.zones > 1 ? 's' : ''}` : '',
    r.deaths ? `fell ${r.deaths} time${r.deaths > 1 ? 's' : ''}${r.lost ? ` (lost ${fmt(r.lost)} unbanked gold)` : ''}` : '',
    r.saved ? `a Scroll of Second Wind saved you${r.saved > 1 ? ` ${r.saved} times` : ''}` : '',
    r.drops ? `found <b>${r.drops.map(id => IT.byId[id].name).join(', ')}</b>` : '',
    r.lostLoot ? `dropped <b>${r.lostLoot.map(id => IT.byId[id].name).join(', ')}</b> when you fell` : '',
    banked ? `banked <span class="g">${fmt(banked)} gold</span>` : ''].filter(Boolean).join(' · ');
}

// ---------- sprites ----------
// The hero's sheet comes from the outfit it's wearing (items.js); `big` is how much taller than the default figure
// the outfit's sprite is drawn, used to frame the portrait.
const outfitOf = id => IT.OUTFITS.find(o => o.id === id) || IT.OUTFITS[0];
const outfitSheet = o => ({ dir: o.dir, fw: o.fw, cx: o.cx, anims: { ...o.anims }, scale: o.scale, foot: o.foot, big: o.big, flip: false, outfit: o.id });
const SHEETS = {
  hero: null,   // set from S.outfit once the save is loaded
  mushroom: { dir: 'monsters/mushroom', fw: 150, anims: { idle: 4, attack: 8, take_hit: 4, death: 4 }, scale: 3.7, foot: 100, flip: true },
  goblin:   { dir: 'monsters/goblin',   fw: 150, anims: { idle: 4, attack: 8, take_hit: 4, death: 4 }, scale: 3.7, foot: 100, flip: true },
  skeleton: { dir: 'monsters/skeleton', fw: 150, anims: { idle: 4, attack: 8, take_hit: 4, death: 4 }, scale: 3.7, foot: 100, flip: true },
  flying_eye:{ dir: 'monsters/flying_eye', fw: 150, anims: { idle: ['flight', 8], attack: 8, take_hit: 4, death: 4 }, scale: 3.5, foot: 112, flip: true, hover: true },
  boss:     { dir: 'boss', fw: 150, anims: { idle: 8, attack: 8, take_hit: 4, death: 5 }, scale: 3.4, foot: 104, flip: true },
};
const BG = {};
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
function loadSheet(s) {
  s.img = {};
  return Promise.all(Object.entries(s.anims).map(([a, v]) => {
    const [file, n] = Array.isArray(v) ? v : [a, v];
    s.anims[a] = n;
    return loadImg(`assets/${s.dir}/${file}.png`).then(i => s.img[a] = i);
  }));
}
async function loadAll() {
  SHEETS.hero = outfitSheet(outfitOf(S.outfit));
  const jobs = Object.values(SHEETS).map(loadSheet);
  for (const z of ZONES) for (const [file] of z.layers) jobs.push(loadImg(`assets/bg/${file}.png`).then(i => BG[file] = i));
  jobs.push(loadPet());
  await Promise.all(jobs);
}
const dyeFilter = () => (IT.DYES.find(d => d.id === S.dye) || IT.DYES[0]).filter;

const flashCv = document.createElement('canvas'); flashCv.width = 200; flashCv.height = 200;
const flashCtx = flashCv.getContext('2d');
class Actor {
  constructor(kind, x) { this.kind = kind; this.s = SHEETS[kind]; this.x = x; this.play('idle'); this.flash = 0; this.alpha = 1; }
  play(anim, { fps = 10, loop = true, onEnd, onFrame } = {}) {
    this.anim = anim; this.t = 0; this.fps = fps; this.loop = loop; this.onEnd = onEnd; this.onFrame = onFrame; this.fired = false;
  }
  get frame() { const n = this.s.anims[this.anim]; const f = Math.floor(this.t * this.fps); return this.loop ? f % n : Math.min(f, n - 1); }
  update(dt) {
    this.t += dt; this.flash = Math.max(0, this.flash - dt * 4);
    const n = this.s.anims[this.anim];
    if (this.onFrame && !this.fired && this.frame >= this.onFrame[0]) { this.fired = true; this.onFrame[1](); }
    if (!this.loop && this.t * this.fps >= n) { const cb = this.onEnd; this.onEnd = null; cb && cb(); }
  }
  draw(ctx, groundY, time) {
    const s = this.s, img = s.img[this.anim], fh = img.height, sc = s.scale;
    const w = s.fw * sc, h = fh * sc, bob = s.hover ? Math.sin(time * 3) * 6 : 0;
    const top = groundY - s.foot * sc + bob;
    ctx.save(); ctx.globalAlpha = this.alpha;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(this.x, groundY + 2, 34 * sc / 2.4, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(this.x, 0); if (s.flip) ctx.scale(-1, 1);
    ctx.filter = 'drop-shadow(0 0 1.5px #000) drop-shadow(0 0 5px rgba(0,0,0,.55))' + (this.kind === 'hero' ? ' ' + dyeFilter() : '');
    const left = s.cx ? -s.cx * sc : -w / 2;   // outfits are placed by their body, not their frame
    ctx.drawImage(img, this.frame * s.fw, 0, s.fw, fh, left, top, w, h);
    ctx.filter = 'none';
    if (this.flash > 0) {
      // tint only the sprite's own pixels, using an offscreen copy of the frame
      flashCtx.clearRect(0, 0, s.fw, fh); flashCtx.globalCompositeOperation = 'source-over';
      flashCtx.drawImage(img, this.frame * s.fw, 0, s.fw, fh, 0, 0, s.fw, fh);
      flashCtx.globalCompositeOperation = 'source-atop'; flashCtx.fillStyle = this.flashColor || '#fff'; flashCtx.fillRect(0, 0, s.fw, fh);
      ctx.globalAlpha = this.alpha * this.flash * 0.8;
      ctx.drawImage(flashCv, 0, 0, s.fw, fh, left, top, w, h);
    }
    ctx.restore();
  }
}

// ---------- live battle ----------
const cv = document.getElementById('battle'), ctx = cv.getContext('2d');
let GROUND = 362, HERO_X = 270, MON_X = 690;   // set from the canvas size at start
let hero, mon, floaters = [], particles = [], shake = 0, heroTimer = 0, monTimer = 0, bossTimer = 0, busy = false, time = 0, powerQueue = 0, down = 0;
let xpSinceFloat = 0, awaitingAway = 0;

function float(x, y, text, color, size, life = 1.1, vy = -60) { floaters.push({ x, y, vy, life, text, color, size: size * OPTS.textScale }); }

function spawn() {
  const z = scene(), isBoss = isBossStage();
  const kind = monKind(isBoss);
  mon = new Actor(kind, MON_X); mon.hp = mon.maxHp = monMaxHp(isBoss); mon.alpha = 0; mon.boss = isBoss;
  mon.name = MON_NAMES[kind];
  bossTimer = isBoss ? RULES.bossTime : 0; monTimer = 1.2;
  renderWaves();
}
function dismissMon() { if (mon && !mon.gone) { mon.dead = true; mon.fading = true; if (mon.anim !== 'death') mon.play('idle', { fps: 8 }); } }
function hit(dmg, isCrit, big) {
  if (!mon || mon.dead) return;
  mon.hp = Math.max(0, mon.hp - dmg); mon.flash = 1;
  float(mon.x + (Math.random() * 40 - 20), GROUND - 195, (isCrit ? 'CRIT ' : '') + fmt(dmg), big ? '#7fd0ff' : isCrit ? '#ffd76a' : '#fff', big ? 34 : isCrit ? 26 : 20, 1.1, -45);
  if (big) { shake = 12; burst(mon.x, GROUND - 120, '#7fd0ff', 26); }
  if (mon.hp <= 0) kill(); else if (mon.anim !== 'attack') mon.play('take_hit', { fps: 12, loop: false, onEnd: () => mon.play('idle', { fps: 8 }) });
}
function kill() {
  mon.dead = true;
  const m = mon, hpBefore = S.hp, k = onKill(m.boss); addXp(k.xp, true);
  if (m.boss) { float(m.x, GROUND - 312, `Banked ${fmt(k.banked)} gold`, '#e8c26a', 24, 1.8, -35); log(`<b>Defeated the ${m.name}!</b> Banked <span class="g">${fmt(k.banked)} gold</span> ${k.zoneCleared ? ' · zone cleared' : ''}`); }
  else float(m.x, GROUND - 312, `+${k.gold} gold`, '#e8c26a', 22, 1.4, -40);
  if (xpSinceFloat >= 1) { const x = Math.floor(xpSinceFloat); xpSinceFloat -= x; float(hero.x, GROUND - 336, `+${x} XP`, '#7fd0ff', 20, 1.4, -40); }
  if (S.hp > hpBefore) float(hero.x, GROUND - 312, `+${S.hp - hpBefore} HP`, '#7ee08f', 18, 1.2, -40);
  if (m.boss) enterZone();
  if (k.drop) {
    const it = IT.byId[k.drop], kept = k.kept.includes(k.drop);
    float(m.x, GROUND - 350, it.name, IT.RARITY[it.rarity], 20, 2, -30);
    log(`The ${m.name} dropped <b>${it.name}</b>. ${kept ? "It's in your bag." : 'Beat the next boss or finish the session to keep it.'}`);
    setTimeout(() => toast(kept ? `Found <b>${it.name}</b>! It's in your bag.` : `Picked up <b>${it.name}</b>! Beat the next boss or finish your session to keep it.`, 4200), 1400);
    emit();
  } else if (k.kept.length) { log(`Kept ${k.kept.map(id => `<b>${IT.byId[id].name}</b>`).join(', ')}. It's in your bag.`); emit(); }
  renderHud(); renderWaves();
  burst(m.x, GROUND - 60, '#e8c26a', 14);
  m.play('death', { fps: 9, loop: false, onEnd: () => setTimeout(() => { m.gone = true; }, 450) });
}
function damageHero(d) {
  if (down || !hero) return;
  S.hp = Math.max(0, S.hp - d); hero.flash = .7; hero.flashColor = '#ff8a80';
  float(hero.x + (Math.random() * 30 - 15), GROUND - 195, '-' + fmt(d), '#ff6b6b', 20, 1.1, -45);
  if (S.hp <= 0) heroDies();
  else if (!busy) hero.play('take_hit', { fps: 10, loop: false, onEnd: () => hero.play('idle', { fps: 10 }) });
  renderHud();
}
function heroDies() {
  if (useSecondWind()) {
    hero.flash = 0; burst(hero.x, GROUND - 100, '#e8c26a', 30);
    float(hero.x, GROUND - 312, 'Second Wind!', '#e8c26a', 24, 1.6, -35);
    log('A <b>Scroll of Second Wind</b> kept you on your feet.'); toast('A <b>Scroll of Second Wind</b> kept you on your feet.');
    renderHud(); save(); emit(); return;
  }
  const { lost, from, lostLoot } = applyDeath();
  down = RULES.downTime; busy = true; bossTimer = 0;
  hero.play('death', { fps: 9, loop: false });
  dismissMon(); shake = 6;
  log(`<b>Defeated</b> on ${stageName(from)}${lost ? ` · lost <span class="g">${fmt(lost)} unbanked gold</span>` : ''}${lostLoot.length ? ` and <b>${lostLoot.map(id => IT.byId[id].name).join(', ')}</b>` : ''} · back to ${stageName(S.stage)}`);
  showDown(lost, from, lostLoot);
  renderHud(); renderWaves();
}
function revive(full) {
  down = 0; S.hp = Math.round(maxHp() * (full ? 1 : RULES.reviveHp)); busy = false;
  hero.play('idle', { fps: 10 }); hero.flash = 0;
  burst(hero.x, GROUND - 100, full ? '#7fd0ff' : '#7ee08f', 26);
  hideDown(); renderHud();
  log(full ? '<b>Revived at full strength</b> by solving a problem' : 'Got back up, ready to fight.');
}
function bossFail() {
  // running out of time is a retreat, not a death: no loot is lost
  bossTimer = 0; applyRetreat(); dismissMon();
  toast('The Evil Wizard is too strong for now. Keep working to level up, or spend stat points.', 4200);
  log('Retreated from the <b>Evil Wizard</b>. Needs more power.');
  renderWaves();
}
function enterZone() {
  const z = scene();
  set('zoneTitle', z.title); set('zoneLabel', `Zone ${zoneNow() + 1}`); set('zoneNum', zoneNow() + 1);
  toast(`Entered <b>${z.title}</b>`);
}
function celebrate() {
  set('lvlMsg', `Level ${S.level} · +${RULES.pointsPerLevel} stat points`);
  const el = $('levelup'); if (el) { el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  if (hero) burst(hero.x, GROUND - 100, '#e8c26a', 40);
}
function heroAttack(strike = false) {
  busy = true;
  const anim = strike ? 'attack3' : 'attack1', n = hero.s.anims[anim];   // outfits have shorter swings than the default hero
  // Long monster swings play faster, so they don't slow the attacks; very fast heroes swing faster still, so speed past ~1.8× isn't wasted.
  hero.play(anim, { fps: Math.max(strike ? 14 : 13, n / 0.75) * Math.max(1, atkSpeed() / 1.8), loop: false,
    onFrame: [Math.min(strike ? 4 : 3, n - 2), () => {
      if (strike) hit(Math.round(power() * 12), true, true);
      else { const c = Math.random() < crit(); hit(Math.round(power() * (c ? 2 : 1) * (0.9 + Math.random() * 0.2)), c, false); }
    }],
    onEnd: () => { hero.play('idle', { fps: 10 }); busy = false; } });
}
function monAttack() {
  if (!mon || mon.dead || mon.alpha < 1) return;
  const boss = mon.boss;
  mon.play('attack', { fps: 12, loop: false, onFrame: [5, () => { if (!mon.dead) damageHero(monDamage(boss)); }],
    onEnd: () => !mon.dead && mon.play('idle', { fps: 8 }) });
}
function burst(x, y, color, n) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 220; particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: .6 + Math.random() * .5, color }); } }

// ---------- study timer ----------
function syncLive() {   // credit the time since the last frame
  if (!studying()) return;
  const now = Date.now(), gap = (now - S.simUntil) / 1000;
  if (gap > 0) creditStudy(gap, { live: true });
  S.simUntil = now;
}
function startStudy(label = '') {
  if (awaitingAway) return;
  if (!S.session) { S.session = { startedAt: Date.now(), sec: 0, label: label.trim(), running: true, lvl0: S.level, stage0: S.stage, best0: S.best }; log(`Started working${S.session.label ? ` <b>${escHtml(S.session.label)}</b>` : ''}. To battle!`); }
  else { S.session.running = true; if (label.trim()) S.session.label = label.trim(); log('Back to work.'); }
  S.simUntil = Date.now(); save(); emit();
  if (/\bmeow\b/i.test(S.session.label)) setTimeout(() => findSecret('meowknight'), 1200);
  if (/\b(witch|potions?)\b/i.test(S.session.label)) setTimeout(() => findSecret('bluewitch'), 1200);
  if (/\bmoon\b/i.test(S.session.label)) setTimeout(() => findSecret('moon'), 1200);
  if (/\b(necro(mancer)?s?|hex)\b/i.test(S.session.label)) setTimeout(() => findSecret('necromancer'), 1200);
  if (/\b(slimes?|goo)\b/i.test(S.session.label)) setTimeout(() => findSecret('goo'), 1200);
  if (/\bpenguins?\b/i.test(S.session.label)) setTimeout(() => findSecret('penguin'), 1200);
  if (/\bdonuts?\b/i.test(S.session.label)) setTimeout(() => findSecret('donut'), 1200);
  if (/\b(lunch|burgers?)\b/i.test(S.session.label)) setTimeout(() => findSecret('burger'), 1200);
}
function pauseStudy() { if (!studying()) return; syncLive(); S.session.running = false; log('Paused. The hero rests.'); save(); emit(); }
function stopStudy(endAt = Date.now()) {
  if (!S.session) return;
  if (studying() && endAt > S.simUntil) syncLive();
  const s = S.session, banked = S.unbanked;
  S.gold += banked; S.unbanked = 0; bankLoot();
  const detail = { sec: s.sec, label: s.label, xp: Math.round(s.sec * RULES.xpPerMin / 60 * xpMult()), banked: (s.banked || 0) + banked,
    levelFrom: s.lvl0 ?? S.level, levelTo: S.level, points: S.points, stageFrom: s.stage0 ?? S.stage, stageTo: S.stage,
    bestFrom: s.best0 ?? S.best, best: S.best, bosses: s.bosses || 0, drops: s.drops || [], sold: s.sold || [], falls: s.falls || 0, saved: s.saved || 0,
    sage: S.sage, today: S.days[dayKey()] || 0, week: weekSec(), saved_: s.sec >= 60 };
  if (s.sec >= 60) S.sessions.unshift({ start: s.startedAt, end: endAt, sec: Math.round(s.sec), label: s.label,
    stage: S.stage, bosses: s.bosses || 0, gold: detail.banked, falls: s.falls || 0 });
  S.sessions.length = Math.min(S.sessions.length, 100);
  log(`Finished a <b>${fmtDur(s.sec)}</b> session${banked ? ` · banked <span class="g">${fmt(banked)} gold</span>` : ''}.`);
  if (S.sage) { S.sage = false; log("The Sage's Draught wore off."); }
  S.session = null; dismissMon(); renderHud(); save(); emit();
  document.dispatchEvent(new CustomEvent('game:finished', { detail }));
}
function resetBattle() {   // after state changed outside the live battle
  if (mon) { mon.dead = true; mon.gone = true; }
  if (down) { down = 0; busy = false; hideDown(); if (hero) hero.play('idle', { fps: 10 }); }
  renderHud(); renderWaves(); enterZone();
}
function catchUp(gap) {
  if (gap > RULES.awayAskSec && $('away')) {
    awaitingAway = gap;
    set('awayMsg', `The timer kept running for ${fmtDur(gap)} while this page was closed or asleep.`);
    $('away').classList.add('show'); emit(); return;
  }
  runAway(gap);
}
function runAway(gap) {
  const levels = creditStudy(gap), r = simulate(gap);
  S.simUntil = Date.now(); resetBattle();
  const msg = describeAway(gap, levels, r);
  log('While you were away: ' + msg); showSummary('While you were away', msg); save(); emit();
}
function answerAway(countIt) {
  const gap = awaitingAway; if (!gap) return;
  awaitingAway = 0; if ($('away')) $('away').classList.remove('show');
  if (countIt) runAway(gap); else { S.session.running = false; stopStudy(S.simUntil); }
}
// Log time studied away from the app (honor system). Returns { error } or { summary }.
function logPast({ minutes, date, label = '' }) {
  const sec = Math.round(minutes * 60), today = dayKey();
  if (!(sec >= 60)) return { error: 'Enter at least 1 minute.' };
  if (date > today) return { error: "That date hasn't happened yet." };
  if (duelDays.includes(date)) return { error: "You have a duel that day, so only time with the timer running counts." };
  if ((S.days[date] || 0) + sec > RULES.dayCapSec) return { error: `That would be more than ${RULES.dayCapSec / 3600} hours on ${date}. Check the numbers?` };
  if (studying()) syncLive();
  const levels = creditStudy(sec, { date }), r = simulate(sec), banked = S.unbanked;
  S.gold += banked; S.unbanked = 0; if (!studying()) bankLoot();
  const end = date === today ? Date.now() : new Date(date + 'T20:00').getTime();
  S.sessions.unshift({ start: end - sec * 1000, end, sec, label: label.trim(), logged: true });
  S.sessions.sort((a, b) => b.end - a.end); S.sessions.length = Math.min(S.sessions.length, 100);
  resetBattle();
  const msg = describeAway(sec, levels, r, banked);
  log(`Logged ${date === today ? 'a session' : `a session on ${date}`}${label.trim() ? ` (<b>${escHtml(label.trim())}</b>)` : ''}: ${msg}`);
  save(); emit();
  return { summary: msg };
}
function showSummary(title, html) {
  if (!$('summary')) { toast(html, 6000); return; }
  set('summaryTitle', title); $('summaryMsg').innerHTML = html; $('summary').classList.add('show');
}

// ---------- stats ----------
function spendPoint(id) {
  if (S.points <= 0 || !(id in S.stats)) return;
  const oldMax = maxHp(); S.points--; S.stats[id]++;
  S.hp = Math.min(maxHp(), S.hp + maxHp() - oldMax);
  clearFarm(); renderStats(); renderHud(); save(); emit();
}
const respecCost = () => S.level * RULES.respecPerLevel;
// Prestige: from level 25, start again at level 1 with no stat points spent and back in the first zone,
// for a lasting +10% XP and +5% gold each time (up to 10 times). Gear, outfits, pets, gold, hours and badges stay.
function prestige() {
  if (S.level < RULES.prestigeLevel) return { error: `Prestige opens at level ${RULES.prestigeLevel}.` };
  if ((S.prestige | 0) >= RULES.prestigeMax) return { error: `You've reached the highest prestige (${RULES.prestigeMax}).` };
  if (studying()) return { error: 'Finish your work session first.' };
  const from = S.level;
  S.prestige = (S.prestige | 0) + 1;
  S.level = 1; S.xp = 0; S.points = 0; for (const k in S.stats) S.stats[k] = 0;
  S.stage = 1; S.kill = 0; S.farm = 0;
  gbCache = null; S.hp = maxHp();
  log(`<b>Prestige ${S.prestige}!</b> Back to level 1 from level ${from}, now with <span class="xp">+${Math.round(S.prestige * RULES.prestigeXp * 100)}% XP</span> and <span class="g">+${Math.round(S.prestige * RULES.prestigeGold * 100)}% gold</span> for good.`);
  renderStats(); renderHud(); renderWaves(); enterZone(); save(); emit();
  document.dispatchEvent(new CustomEvent('game:level', { detail: { level: S.level, points: S.points } }));
  return { prestige: S.prestige };
}
function respec() {
  const spent = Object.values(S.stats).reduce((a, b) => a + b, 0);
  if (!spent) return { error: 'No points spent yet.' };
  if (S.gold < respecCost()) return { error: `Needs ${respecCost()} banked gold.` };
  S.gold -= respecCost(); S.points += spent; for (const k in S.stats) S.stats[k] = 0;
  S.hp = Math.min(S.hp, maxHp()); log(`Reset stat points for <span class="g">${respecCost()} gold</span>.`);
  renderStats(); renderHud(); save(); emit(); return {};
}

// ---------- gear, bag, shop, looks ----------
// Every action returns {} on success or { error } with a sentence to show.
const bagFree = () => IT.BAG_SIZE - S.bag.length;
const slotOpen = slot => { const s = IT.SLOTS.find(x => x.id === slot); return !!s && !(s.lv && S.level < s.lv); };
function changed(hpBefore) {   // gear changed: recompute stats, keep HP in step with the new max
  gbCache = null; S.hp = Math.max(1, Math.min(maxHp(), S.hp + (maxHp() - hpBefore)));
  renderStats(); renderHud(); save(); emit();
}
function addToBag(id) {
  const it = IT.byId[id]; if (!it) return false;
  const stack = it.kind === 'supply' && S.bag.find(b => b.id === id);
  if (stack) { stack.n++; stack.fresh = true; return true; }
  if (!bagFree()) return false;
  S.bag.push({ id, n: 1, fresh: true }); return true;
}
function takeFromBag(id) {   // the least merged copy goes first
  let i = -1; S.bag.forEach((b, k) => { if (b.id === id && (i < 0 || (b.up || 0) < (S.bag[i].up || 0))) i = k; }); if (i < 0) return false;
  if (--S.bag[i].n <= 0) S.bag.splice(i, 1);
  return true;
}
const countInBag = id => S.bag.reduce((n, b) => n + (b.id === id ? b.n : 0), 0);
// Duel stakes: gold and an item leave the purse/bag while a duel runs and come back (doubled, for the winner) after.
function stakeDuel(gold, item) {
  if (S.gold < gold) return { error: `You need ${fmt(gold)} banked gold for that.` };
  if (item && !countInBag(item)) return { error: "That item isn't in your bag." };
  S.gold -= gold; if (item) takeFromBag(item);
  renderHud(); save(); emit(); return {};
}
function payDuel(gold, items) {   // returns the items that didn't fit in the bag
  S.gold += gold; const left = items.filter(id => id && IT.byId[id] && !addToBag(id));
  renderHud(); save(); emit(); return left;
}
// A random piece of gear the hero can wear now or within a level (boss drops, Sealed Chests).
function grantRandomGear() {
  if (!bagFree()) return null;
  const pool = IT.GEAR.filter(g => !g.from && g.lv <= S.level + 1);
  const it = pool[Math.floor(Math.random() * pool.length)];
  return it && addToBag(it.id) ? it.id : null;
}
// The Monday this week, local time. Group boards reset when it changes.
function mondayKey(d = new Date()) { const x = new Date(d); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return dayKey(x); }
// Gear in the shop changes every day at local midnight: the day seeds the shuffle, so it's the same all day.
function shopStock() {
  let seed = [...dayKey()].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
  const pool = IT.GEAR.filter(g => !g.from);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, RULES.shopSize).sort((a, b) => a.lv - b.lv || a.price - b.price).map(g => IT.byId[g.id]);
}
function lookUnlocked(o) {
  if (S.looks.includes(o.id)) return true;
  if (o.earn && o.earn.hours) return S.totalSec >= o.earn.hours * 3600;
  const p = earnProgress(o); return !!p && p.have >= p.goal;
}
// Longest run of days with at least a minute of work.
function bestStreak() {
  const days = Object.keys(S.days).filter(d => S.days[d] >= 60).sort();
  let run = 0, top = 0, prev = null;
  for (const d of days) { const t = new Date(d + 'T12:00').getTime(); run = prev !== null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1; prev = t; top = Math.max(top, run); }
  return top;
}
// How far along an earned outfit is: { have, goal, left } where `left` reads like '42h to go'.
function earnProgress(o) {
  const e = o.earn; if (!e) return null;
  const p = e.hours ? { have: S.totalSec / 3600, goal: e.hours, unit: 'h' } : e.streak ? { have: bestStreak(), goal: e.streak, unit: ' days' }
    : e.duels ? { have: S.tally.duelWins, goal: e.duels, unit: ' wins' } : e.week ? { have: S.wonWeek ? 1 : 0, goal: 1, unit: '' } : null;
  if (!p) return null;
  const n = Math.ceil(p.goal - p.have);
  p.left = e.week ? 'Not yet won' : e.hours ? `${n}h to go` : `${n} more ${e.streak ? (n === 1 ? 'day' : 'days') : (n === 1 ? 'win' : 'wins')}`;
  p.short = e.hours ? `${e.hours}h worked` : e.streak ? `${e.streak}-day streak` : e.duels ? `${e.duels} duel wins` : 'Win a week';
  p.you = e.week ? '' : e.hours ? `you: ${Math.floor(p.have)}h` : e.streak ? `your best: ${p.have} days` : `you: ${p.have}`;
  return p;
}
// Mystery packs (items.js PACKS): pay, then get one thing at random right away.
function packPool(id) {
  if (id === 'gearpack') return IT.GEAR.filter(g => !g.from && g.lv <= S.level + 1);
  return [
    ...IT.OUTFITS.filter(o => o.price && !o.secret && !o.drop && !o.earn && !S.looks.includes(o.id)).map(o => ({ kind: 'Outfit', id: o.id, name: o.name })),
    ...IT.DYES.filter(d => d.price && !d.secret && !S.dyes.includes(d.id)).map(d => ({ kind: 'Dye', id: d.id, name: d.name })),
    ...IT.WALLS.filter(w => w.price && !w.arena && !S.walls.includes(w.id)).map(w => ({ kind: 'Wallpaper', id: w.id, name: w.name })),
  ];
}
function pickWeighted(groups, odds) {   // groups: { name: [items] }; empty groups drop out and the rest share their odds
  const live = Object.keys(odds).filter(k => groups[k] && groups[k].length), total = live.reduce((a, k) => a + odds[k], 0);
  let r = Math.random() * total;
  for (const k of live) { r -= odds[k]; if (r < 0) return groups[k][Math.floor(Math.random() * groups[k].length)]; }
  return null;
}
function openPack(id) {
  const p = IT.PACKS.find(x => x.id === id); if (!p) return { error: 'Not for sale.' };
  const pool = packPool(id);
  if (!pool.length) return { error: id === 'skinpack' ? 'You already own every outfit, dye and wallpaper a pack can hold.' : 'No gear for your level yet.' };
  if (S.gold < p.price) return { error: `Needs ${fmt(p.price)} banked gold.` };
  if (id === 'gearpack' && !bagFree()) return { error: 'Your bag is full. Sell something first.' };
  const by = {}; for (const x of pool) (by[x.rarity || x.kind] = by[x.rarity || x.kind] || []).push(x);
  const got = pickWeighted(by, p.odds); if (!got) return { error: 'Nothing to find.' };
  S.gold -= p.price;
  let res;
  if (id === 'gearpack') { addToBag(got.id); res = { kind: 'gear', id: got.id, name: got.name, rarity: got.rarity }; }
  else {
    if (got.kind === 'Outfit') S.looks.push(got.id); else if (got.kind === 'Dye') S.dyes.push(got.id); else S.walls.push(got.id);
    res = { kind: got.kind.toLowerCase(), id: got.id, name: got.name, rarity: got.kind };
  }
  log(`Opened a <b>${p.name}</b>: found <b>${res.name}</b>${id === 'skinpack' ? ` (${got.kind.toLowerCase()})` : ` (${got.rarity})`}.`);
  renderHud(); save(); emit(); return { got: res };
}
function buy(kind, id) {
  if (kind === 'pack') return openPack(id);
  if (kind === 'gear' || kind === 'supply') {
    const it = IT.byId[id]; if (!it) return { error: 'Not for sale.' };
    if (kind === 'gear' && !shopStock().some(g => g.id === id)) return { error: "That's not in the shop today." };
    if (it.lv && S.level < it.lv) return { error: `Needs level ${it.lv}.` };
    if (S.gold < it.price) return { error: `Needs ${fmt(it.price)} banked gold.` };
    if (!addToBag(id)) return { error: 'Your bag is full. Sell something first.' };
    S.gold -= it.price; log(`Bought <b>${it.name}</b> for <span class="g">${fmt(it.price)} gold</span>.`);
  } else if (kind === 'outfit') {
    const o = IT.OUTFITS.find(x => x.id === id); if (!o || o.secret || o.drop) return { error: 'Not for sale.' };
    if (S.looks.includes(id)) return { error: 'You already have it.' };
    if (o.earn) { if (!lookUnlocked(o)) return { error: o.how + '.' }; }
    else { if (S.gold < o.price) return { error: `Needs ${fmt(o.price)} banked gold.` }; S.gold -= o.price; }
    S.looks.push(id); log(`${o.earn ? 'Earned' : 'Bought'} the <b>${o.name}</b> outfit.`);
  } else if (kind === 'dye') {
    const d = IT.DYES.find(x => x.id === id); if (!d || d.secret) return { error: 'Not for sale.' };
    if (S.dyes.includes(id)) return { error: 'You already have it.' };
    if (S.gold < d.price) return { error: `Needs ${fmt(d.price)} banked gold.` };
    S.gold -= d.price; S.dyes.push(id); log(`Bought the <b>${d.name}</b> dye.`);
  } else if (kind === 'wall') {
    const w = IT.WALLS.find(x => x.id === id); if (!w || !w.price) return { error: 'Not for sale.' };
    if (S.walls.includes(id)) return { error: 'You already have it.' };
    if (S.gold < w.price) return { error: `Needs ${fmt(w.price)} banked gold.` };
    S.gold -= w.price; S.walls.push(id); log(`Bought the <b>${w.name}</b> profile wallpaper.`);
  } else if (kind === 'pet') {
    const p = petOf(id); if (!p || !(p.price || p.earn)) return { error: 'Not for sale.' };
    if (S.pets.includes(id)) return { error: 'You already have it.' };
    if (p.earn) { if (!petUnlocked(p)) return { error: p.how + '.' }; }
    else { if (S.gold < p.price) return { error: `Needs ${fmt(p.price)} banked gold.` }; S.gold -= p.price; }
    gainPet(id); log(`${p.earn ? 'Earned' : 'Adopted'} <b>${p.name}</b>.`);
  } else return { error: 'Not for sale.' };
  renderHud(); save(); emit(); return {};
}
// A merged piece is worth the copies that went into it: twice as much per level.
const sellPrice = (id, up = 0) => Math.floor((IT.byId[id] ? IT.byId[id].price : 0) * RULES.sellBack * Math.pow(2, up | 0));
function sell(i) {
  const b = S.bag[i]; if (!b) return { error: 'Nothing there.' };
  const it = IT.upgraded(IT.byId[b.id], b.up), price = sellPrice(b.id, b.up);
  if (--b.n <= 0) S.bag.splice(i, 1);
  S.gold += price; log(`Sold <b>${it.name}</b> for <span class="g">${fmt(price)} gold</span>.`);
  renderHud(); save(); emit(); return { gold: price };
}
// Put on the gear in bag slot i. `slot` picks which charm slot; otherwise an empty one is used if there is one.
function equip(i, slot) {
  const b = S.bag[i], it = b && IT.byId[b.id];
  if (!it || it.kind !== 'gear') return { error: "That can't be worn." };
  if (S.level < it.lv) return { error: `Needs level ${it.lv}.` };
  if (!slot) slot = it.slot === 'charm' && S.gear.charm && slotOpen('charm2') && !S.gear.charm2 ? 'charm2' : it.slot;
  if (slot !== it.slot && !(it.slot === 'charm' && slot === 'charm2')) return { error: "It doesn't go there." };
  if (!slotOpen(slot)) return { error: 'That slot opens at level 10.' };
  const hpBefore = maxHp(), old = S.gear[slot], oldUp = S.gearUp[slot] || 0;
  S.gear[slot] = it.id; S.gearUp[slot] = b.up || 0;
  if (old) S.bag[i] = { id: old, n: 1, ...(oldUp ? { up: oldUp } : {}) }; else S.bag.splice(i, 1);   // the old piece takes its place in the bag
  log(`Equipped <b>${IT.upgraded(it, b.up).name}</b>${old ? `, swapped out ${IT.upgraded(IT.byId[old], oldUp).name}` : ''}.`);
  changed(hpBefore); return {};
}
function unequip(slot) {
  const id = S.gear[slot]; if (!id) return { error: 'Nothing equipped there.' };
  if (!bagFree()) return { error: 'Your bag is full.' };
  const hpBefore = maxHp(), up = S.gearUp[slot] || 0; S.gear[slot] = null; S.gearUp[slot] = 0; S.bag.push({ id, n: 1, ...(up ? { up } : {}) });
  log(`Took off <b>${IT.upgraded(IT.byId[id], up).name}</b>.`); changed(hpBefore); return {};
}
// Merging: the bag piece at i joins another copy at the same level, in the bag or worn, to make one a level higher.
// A worn copy is the one kept (it stays on). The fee grows with the level.
const mergeFee = (id, up) => Math.max(25, Math.round((IT.byId[id] ? IT.byId[id].price : 0) * 0.1 * ((up | 0) + 1)));
function mergeInfo(i) {
  const b = S.bag[i], it = b && IT.byId[b.id]; if (!it || it.kind !== 'gear') return null;
  const up = b.up || 0; if (up >= IT.MAX_UP) return { max: true, up };
  const j = S.bag.findIndex((x, k) => k !== i && x.id === b.id && (x.up || 0) === up);
  const slot = j < 0 ? Object.keys(S.gear).find(sl => S.gear[sl] === b.id && (S.gearUp[sl] || 0) === up) : null;
  return { up, next: up + 1, fee: mergeFee(b.id, up), j, slot, can: j >= 0 || !!slot };
}
function merge(i) {
  const m = mergeInfo(i); if (!m) return { error: "That can't be merged." };
  if (m.max) return { error: `Already +${IT.MAX_UP}, as strong as it gets.` };
  if (!m.can) return { error: 'You need another copy at the same level.' };
  if (S.gold < m.fee) return { error: `Needs ${fmt(m.fee)} banked gold.` };
  const b = S.bag[i], it = IT.byId[b.id];
  S.gold -= m.fee;
  if (m.slot) {
    const hpBefore = maxHp(); S.gearUp[m.slot] = m.next; S.bag.splice(i, 1);
    log(`Merged two ${it.name}s into <b>${it.name} +${m.next}</b> and kept it on.`); changed(hpBefore);
    return { up: m.next, slot: m.slot };
  }
  b.up = m.next; b.fresh = true; S.bag.splice(m.j, 1);
  log(`Merged two ${it.name}s into <b>${it.name} +${m.next}</b>.`); renderHud(); save(); emit();
  return { up: m.next, i: m.j < i ? i - 1 : i };
}
// Use a supply from bag slot i.
function useItem(i) {
  const b = S.bag[i], it = b && IT.byId[b.id];
  if (!it || it.kind !== 'supply') return { error: "That can't be used." };
  if (it.id === 'healing') {
    if (down) return { error: 'You need to be on your feet to drink it.' };
    if (S.hp >= maxHp()) return { error: 'Already at full health.' };
    S.hp = maxHp(); if (hero) { burst(hero.x, GROUND - 100, '#7ee08f', 22); float(hero.x, GROUND - 312, 'Healed!', '#7ee08f', 22, 1.3, -40); }
    log('Drank a <b>Healing Draught</b>. Back to full health.');
  } else if (it.id === 'sage') {
    if (S.sage) return { error: "A Sage's Draught is already working." };
    S.sage = true; log(`Drank a <b>Sage's Draught</b>: +25% gold until the end of ${studying() ? 'this' : 'your next'} session.`);
  } else if (it.id === 'chest') {
    takeFromBag('chest');
    const got = grantRandomGear();
    if (!got) { addToBag('chest'); return { error: 'Make room in your bag first.' }; }
    log(`Opened a <b>Sealed Chest</b>: found <b>${IT.byId[got].name}</b>.`);
    renderHud(); save(); emit(); return { got };
  } else if (it.id === 'secondwind') return { error: 'It works by itself: it saves you the next time you would fall.' };
  takeFromBag(it.id); renderHud(); save(); emit(); return {};
}
// Easter eggs: secret outfits that are never for sale, found by naming a work session (startStudy).
// Finding one adds it to the wardrobe.
function findSecret(id) {
  const pet = petOf(id);
  if (pet) { if (pet.secret && gainPet(id)) { log(`You found a secret pet: <b>${pet.name}</b>!`); document.dispatchEvent(new CustomEvent('game:pet', { detail: { id, secret: true } })); } return; }
  const o = IT.OUTFITS.find(x => x.id === id), d = !o && IT.DYES.find(x => x.id === id);
  const what = o ? 'outfit' : 'dye', list = o ? S.looks : S.dyes, it = o || d;
  if (!it || !it.secret || list.includes(id)) return;
  list.push(id); log(`You found a secret ${what}: <b>${it.name}</b>!`);
  toast(`You found a secret ${what}: <b>${it.name}</b>! ${o ? 'Wear' : 'Use'} it from your Inventory.`, 6000);
  save(); emit();
}
function setOutfit(id) {
  const o = IT.OUTFITS.find(x => x.id === id);
  if (!o || !S.looks.includes(id)) return { error: "You don't have that outfit yet." };
  const hpBefore = maxHp(); S.outfit = id; changed(hpBefore);   // its perk changes the stats
  const sheet = outfitSheet(o);
  loadSheet(sheet).then(() => { if (S.outfit !== id) return; SHEETS.hero = sheet; if (hero) { hero.s = sheet; hero.play(down ? 'death' : 'idle', { fps: 10, loop: !down }); } emit(); });
  return {};
}
function setDye(id) {
  if (!S.dyes.includes(id)) return { error: "You don't have that dye yet." };
  S.dye = id; save(); emit(); return {};
}
function setWall(id) {
  if (!S.walls.includes(id)) return { error: "You don't have that wallpaper yet." };
  S.wall = id; save(); emit(); return {};
}
// Called by the leaderboard when this player finished a past week first on a group board.
function markWeekWon(week) {
  if (S.wonWeek) return;
  S.wonWeek = week; log('<b>You won a week!</b> The Queen outfit is yours to claim in the shop.');
  toast('<b>You won a week!</b> The Queen outfit is yours to claim.', 5000); save(); emit();
}
// ---------- pets ----------
// One owned pet is the companion. It fills a pouch with gold every real hour, whether or not the timer runs,
// until the pouch holds RULES.pouchHours of gold; collecting banks it. Switching companions banks the pouch first.
const petOf = id => IT.PETS.find(p => p.id === id);
const petRate = () => { const p = petOf(S.pet); return p ? IT.PET_RATE[p.rarity] : 0; };
function pouch() {
  const rate = petRate(); if (!rate) return { gold: 0, cap: 0, rate: 0, fullIn: 0 };
  const now = Date.now(), cap = rate * RULES.pouchHours;
  if (!(S.pouchFrom <= now)) S.pouchFrom = now;   // a clock that went backwards
  const raw = (now - S.pouchFrom) / 3600e3 * rate;
  return { gold: Math.min(cap, Math.floor(raw)), cap, rate, fullIn: Math.max(0, (cap - raw) / rate * 3600) };
}
function collectPouch(quiet = false) {
  const p = pouch(); if (!p.gold) return 0;
  S.gold += p.gold;
  S.pouchFrom = p.gold >= p.cap ? Date.now() : S.pouchFrom + p.gold / p.rate * 3600e3;   // keep the part-coin already earned
  if (!quiet) { log(`Collected <span class="g">${fmt(p.gold)} gold</span> from ${petOf(S.pet).name}'s pouch.`); renderHud(); save(); emit(); }
  return p.gold;
}
function petUnlocked(p) { if (S.pets.includes(p.id)) return true; const e = earnProgress(p); return !!e && e.have >= e.goal; }
// Adds a pet; the first one becomes the companion. Returns false if it was already owned.
function gainPet(id) {
  if (!petOf(id) || S.pets.includes(id)) return false;
  S.pets.push(id);
  if (!S.pet) { S.pet = id; S.pouchFrom = Date.now(); loadPet(); }
  save(); emit(); return true;
}
function setPet(id) {
  if (!S.pets.includes(id)) return { error: "You don't have that pet yet." };
  if (S.pet === id) return { banked: 0 };
  const banked = collectPouch(true);
  if (banked) log(`Banked <span class="g">${fmt(banked)} gold</span> from ${petOf(S.pet).name}'s pouch.`);
  S.pet = id; S.pouchFrom = Date.now(); loadPet(); renderHud(); save(); emit();
  return { banked };
}
// Each zone has a wild pet. While the timer runs there, it turns up about once per RULES.wildPetHours of work.
function rollWildPet(sec) {
  const p = IT.PETS.find(x => x.wild === zoneNow() % ZONES.length);
  if (!p || S.pets.includes(p.id) || Math.random() >= sec / (RULES.wildPetHours * 3600)) return;
  gainPet(p.id);
  log(`A wild <b>${p.name}</b> followed you out of ${ZONES[p.wild].title}! It joined your pets.`);
  document.dispatchEvent(new CustomEvent('game:pet', { detail: { id: p.id, wild: true } }));
}
// The companion in the battle scene: a little sprite standing behind the hero.
let petSprite = null;
function loadPet() {
  const p = petOf(S.pet); if (!p) { petSprite = null; return Promise.resolve(); }
  if (petSprite && petSprite.id === p.id) return Promise.resolve();
  return loadImg(`assets/pets/${p.file}.png`).then(img => {
    if (S.pet !== p.id) return;
    // how far above the frame's bottom edge the pet's feet are, so it stands on the ground
    const c = document.createElement('canvas'); c.width = p.fw; c.height = p.fh;
    const x = c.getContext('2d'); x.drawImage(img, 0, p.row * p.fh, p.fw, p.fh, 0, 0, p.fw, p.fh);
    let pad = 0;
    try { const a = x.getImageData(0, 0, p.fw, p.fh).data; for (let y = p.fh - 1; y >= 0; y--) { let any = false; for (let i = 0; i < p.fw; i++) if (a[(y * p.fw + i) * 4 + 3] > 20) { any = true; break; } if (any) break; pad++; } } catch {}
    petSprite = { id: p.id, p, img, pad, sc: Math.min(3.5, 96 / p.fh) };
  }).catch(() => {});
}
function drawPet() {
  if (!petSprite || !hero) return;
  const { p, img, pad, sc } = petSprite, f = Math.floor(time * p.fps) % p.n;
  const w = p.fw * sc, h = p.fh * sc, cx = (p.cx ?? p.fw / 2) * sc, x = hero.x - 150;
  const lift = p.fly ? 46 + Math.sin(time * 3) * 6 : 0, top = GROUND - h + pad * sc - lift;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x, GROUND + 2, Math.min(w, 60) / 2.4, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.filter = 'drop-shadow(0 0 1.5px #000)';
  ctx.drawImage(img, f * p.fw, p.row * p.fh, p.fw, p.fh, Math.round(x - cx), Math.round(top), w, h);
  ctx.restore();
}
function clearFresh() { let any = false; for (const b of S.bag) if (b.fresh) { delete b.fresh; any = true; } if (any) save(); }

// ---------- drawing ----------
function drawBg() {
  const z = scene(), sc = cv.height / z.ref;
  ctx.fillStyle = '#0d0c12'; ctx.fillRect(0, 0, cv.width, cv.height);
  for (const [file, y, speed = 0] of z.layers) {
    const img = BG[file], w = img.width * sc, h = img.height * sc;
    let x = -((time * speed * sc) % w);
    for (; x < cv.width; x += w) ctx.drawImage(img, Math.floor(x), Math.round(y * sc), Math.ceil(w) + 1, Math.ceil(h));
  }
  if (z.ground) {   // a simple floor: a lit top edge fading into dark earth
    const [edge, top, bottom] = z.ground, gy = GROUND - 10;
    const fg = ctx.createLinearGradient(0, gy, 0, cv.height); fg.addColorStop(0, top); fg.addColorStop(1, bottom);
    ctx.fillStyle = fg; ctx.fillRect(0, gy, cv.width, cv.height - gy);
    ctx.fillStyle = edge; for (let x = 0; x < cv.width; x += 6) ctx.fillRect(x, gy - 3 - ((x * 7) % 5), 6, 6);
  }
  const g = ctx.createLinearGradient(0, 0, 0, cv.height); g.addColorStop(0, 'rgba(10,10,14,.6)'); g.addColorStop(.35, 'rgba(10,10,14,.18)'); g.addColorStop(1, 'rgba(10,10,14,.4)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
  if (down) { ctx.fillStyle = 'rgba(40,0,0,.35)'; ctx.fillRect(0, 0, cv.width, cv.height); }
  else if (!studying()) { ctx.fillStyle = 'rgba(8,10,24,.42)'; ctx.fillRect(0, 0, cv.width, cv.height); }
}
function drawHpBar(x, y, w, frac, label, sub, color = '#e5534b') {
  const bh = OPTS.canvasLabels ? 10 : 16;
  ctx.fillStyle = 'rgba(0,0,0,.6)'; roundRect(x - 2, y - 2, w + 4, bh + 4, 7); ctx.fill();
  ctx.fillStyle = '#2a1413'; roundRect(x, y, w, bh, 5); ctx.fill();
  ctx.fillStyle = color; roundRect(x, y, Math.max(0, w * frac), bh, 5); ctx.fill();
  if (!OPTS.canvasLabels) return;
  ctx.font = '700 15px Cinzel, Georgia, serif'; ctx.fillStyle = '#ece7dc'; ctx.textAlign = 'center'; ctx.shadowColor = '#000'; ctx.shadowBlur = 4;
  ctx.fillText(label, x + w / 2, y - 8); ctx.shadowBlur = 0;
  if (sub) { ctx.font = '500 11px Inter, system-ui'; ctx.fillStyle = '#ece7dcbb'; ctx.fillText(sub, x + w / 2, y + 26); }
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
const heroHpColor = () => S.hp / maxHp() < .3 ? '#e5534b' : '#5ec27a';

let last = performance.now(), hudT = 0;
function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; time += dt;
  ctx.imageSmoothingEnabled = false;
  // study clock: credit live time, or resolve a long gap (tab hidden, laptop asleep) in one go
  if (studying() && !awaitingAway) { const gap = (Date.now() - S.simUntil) / 1000; if (gap > 15) catchUp(gap); else syncLive(); }
  const fighting = studying() && !awaitingAway;
  // logic
  if (down > 0) { down -= dt; set('downT', Math.max(1, Math.ceil(down))); if (down <= 0) revive(false); }
  if (!fighting && !down) {
    if (mon && !mon.gone && !mon.fading) dismissMon();
    if (S.hp < maxHp()) { S.hp = Math.min(maxHp(), S.hp + Math.max(1, Math.round(maxHp() * RULES.restHealPerSec * dt))); }
  }
  if (mon && mon.fading) { mon.alpha = Math.max(0, mon.alpha - dt * 2); if (mon.alpha <= 0) mon.gone = true; }
  else if (mon && !mon.dead && mon.alpha < 1) mon.alpha = Math.min(1, mon.alpha + dt * 3);
  if (fighting && !down && (!mon || mon.gone)) spawn();
  if (fighting && !down && mon && !mon.dead && mon.alpha >= 1) {
    heroTimer -= dt * atkSpeed();
    if (!busy && powerQueue > 0) { powerQueue--; heroAttack(true); }
    else if (!busy && heroTimer <= 0) { heroTimer = 1.25; heroAttack(false); }
    monTimer -= dt; if (monTimer <= 0) { monTimer = mon.boss ? 2.4 : 3.2; monAttack(); }
    if (mon.boss) { bossTimer -= dt; if (bossTimer <= 0) bossFail(); }
  }
  hero.update(dt); mon && mon.update(dt);
  floaters.forEach(f => { f.y += f.vy * dt; f.life -= dt; }); floaters = floaters.filter(f => f.life > 0);
  particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; p.life -= dt; }); particles = particles.filter(p => p.life > 0);
  shake = Math.max(0, shake - dt * 40);
  hudT -= dt; if (hudT <= 0) { hudT = 0.25; renderHud(); }
  // draw
  ctx.save(); if (shake) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  drawBg(); drawPet(); hero.draw(ctx, GROUND, time); mon && !mon.gone && mon.draw(ctx, GROUND, time);
  particles.forEach(p => { ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, 4, 4); }); ctx.globalAlpha = 1;
  ctx.restore();
  const barY = GROUND - 280;
  if (mon && !mon.dead) drawHpBar(mon.x - 90, barY, 180, mon.hp / mon.maxHp, mon.name + (mon.boss ? ' · Boss' : ''), mon.boss ? `${Math.ceil(bossTimer)}s left · ${fmt(mon.hp)} HP` : `${fmt(mon.hp)} HP`);
  drawHpBar(hero.x - 70, barY, 140, S.hp / maxHp(), 'You', `${S.hp} / ${maxHp()} HP`, heroHpColor());
  floaters.forEach(f => { ctx.globalAlpha = Math.min(1, f.life * 2); ctx.font = `800 ${f.size}px Cinzel, Georgia, serif`; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#000a'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y); }); ctx.globalAlpha = 1;
  drawPortrait();
  requestAnimationFrame(frame);
}

// ---------- portrait ----------
const portraitEl = document.getElementById('portrait'), pc = portraitEl && portraitEl.getContext('2d');
if (pc) pc.imageSmoothingEnabled = false;
function drawPortrait() {
  if (!pc) return;
  const s = hero.s, img = s.img.idle, size = 50 * s.big; pc.clearRect(0, 0, 64, 64);
  pc.filter = dyeFilter() || 'none';
  pc.drawImage(img, (hero.anim === 'idle' ? hero.frame : 0) * s.fw + (s.cx || s.fw / 2) - size / 2, s.foot - 60 * s.big, size, size, 0, 2, 64, 64);
  pc.filter = 'none';
}

// ---------- UI hooks (all optional) ----------
const $ = id => document.getElementById(id);
const set = (id, v) => { const e = $(id); if (e) e.textContent = v; };
const stageName = st => `zone ${zoneOf(st) + 1} wave ${waveOf(st)}`;
const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : String(n);
const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const emit = () => document.dispatchEvent(new CustomEvent('game:change'));
function renderHud() {
  set('lvl', S.level); set('xp', Math.floor(S.xp)); set('xpNext', xpNeed(S.level));
  if ($('xpBar')) $('xpBar').style.width = (100 * S.xp / xpNeed(S.level)) + '%';
  if ($('hpBar')) { $('hpBar').style.width = (100 * S.hp / maxHp()) + '%'; $('hpBar').classList.toggle('low', S.hp / maxHp() < .3); }
  set('hp', S.hp); set('hpMax', maxHp());
  set('power', power()); set('gold', fmt(S.gold));
  const n = S.loot.length, carry = n ? ` · ${n} item${n === 1 ? '' : 's'}` : '';
  set('unbanked', S.unbanked || n ? `+${fmt(S.unbanked)} unbanked${carry}` : 'none unbanked');
  if ($('unbanked')) $('unbanked').classList.toggle('some', S.unbanked > 0 || n > 0);
}
function renderWaves() {
  const w = waveNow(), wall = S.farm && zoneOf(S.farm) === zoneNow() ? waveOf(S.farm) : 0;
  if ($('waves')) $('waves').innerHTML = Array.from({ length: 10 }, (_, i) => `<i class="${i + 1 < w ? 'done' : i + 1 === w ? 'cur' : ''} ${i === 9 ? 'boss' : ''} ${i + 1 === wall ? 'wall' : ''}"></i>`).join('');
  set('waveNum', w);
  set('waveInfo', w === 10 ? 'Boss wave' : `Wave ${w} · ${S.kill}/${RULES.killsPerWave}`);
  set('farmInfo', S.farm ? `Can't beat ${stageName(S.farm)} yet. Level up or spend stat points to push on.` : '');
}
function renderStats() {
  if (!$('stats')) return;
  set('points', S.points);
  $('stats').innerHTML = STATS.map(s => `<div class="stat"><div class="ic"><img src="assets/icons/${s.icon}.svg" alt=""></div>
    <div class="n">${s.name}<em>${S.stats[s.id]}</em></div><div class="p">${s.effect} per point</div>
    <button data-stat="${s.id}" ${S.points ? '' : 'disabled'} aria-label="Add a point to ${s.name}">+</button></div>`).join('');
  set('derived', `Damage ${power()} · ${maxHp()} HP · ${atkSpeed().toFixed(2)}× speed · ${Math.round(crit() * 100)}% crit · ${goldMult().toFixed(2)}× gold`);
  set('respecCost', respecCost());
}
document.addEventListener('click', e => { const b = e.target.closest('#stats button[data-stat]'); if (b) spendPoint(b.dataset.stat); });
function showDown(lost, from, lostLoot = []) {
  const what = [lost ? `${fmt(lost)} unbanked gold` : '', ...lostLoot.map(id => IT.byId[id].name)].filter(Boolean);
  set('downMsg', `${what.length ? `Lost ${what.join(', ')} · ` : ''}back to ${stageName(S.stage)}`);
  set('downT', RULES.downTime);
  if ($('down')) $('down').classList.add('show');
  else toast(`Defeated on ${stageName(from)}. Back to ${stageName(S.stage)}.`, 4000);
  document.dispatchEvent(new CustomEvent('game:down', { detail: { lost, from, to: S.stage } }));
}
function hideDown() { if ($('down')) $('down').classList.remove('show'); document.dispatchEvent(new CustomEvent('game:up')); }
function log(html) {
  const f = $('feed'); if (!f) return;
  const li = document.createElement('li'); li.innerHTML = html; f.prepend(li); while (f.children.length > 30) f.lastChild.remove();
}
let toastT; function toast(html, ms = 2600) { const t = $('toast'); if (!t) return; t.innerHTML = html; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }

// A solved coding problem (code.html): bonus XP and a power strike.
function solve(q) {
  const gain = SOLVE_XP[q.diff] || 100; S.solved++;
  log(`Solved <b>${escHtml(q.title)}</b> <span class="xp">+${gain} XP</span>`);
  float(hero.x, GROUND - 336, `+${gain} XP`, '#7fd0ff', 28, 1.6, -40);
  burst(hero.x, GROUND - 120, '#7fd0ff', 18);
  const levels = addXp(gain, true);
  if (down) revive(true);
  powerQueue++;
  renderHud(); save();
  document.dispatchEvent(new CustomEvent('game:solve', { detail: { quest: q, gain, leveled: levels > 0, level: S.level } }));
}

// ---------- save ----------
// Progress lives in this browser's localStorage and saves itself every few seconds and when the tab is hidden.
// cloudsave.js copies it to the player's account so it follows them across devices.
const SAVE_KEY = 'gamify:save:v2';
let loaded = false, resetting = false;
function loadSave() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!d) return false;
    for (const k of Object.keys(S)) if (k in d) S[k] = k === 'stats' || k === 'gear' ? Object.assign(S[k], d[k]) : d[k];
    S.born = +d.born || 0;   // saves from before this field existed count as old
    S.stage = Math.max(1, S.stage | 0);
    S.bag = (S.bag || []).filter(b => b && IT.byId[b.id]);   // drop anything a newer catalog removed
    for (const k in S.gear) if (S.gear[k] && !IT.byId[S.gear[k]]) S.gear[k] = null;
    if (!S.gearUp || typeof S.gearUp !== 'object') S.gearUp = {};
    for (const k in S.gearUp) if (!S.gear[k]) delete S.gearUp[k];
    if (!S.looks.includes('wanderer')) S.looks.unshift('wanderer');
    if (!S.looks.includes(S.outfit)) S.outfit = 'wanderer';
    if (!S.dyes.includes('none')) S.dyes.unshift('none');
    if (!S.dyes.includes(S.dye)) S.dye = 'none';
    if (!Array.isArray(S.walls)) S.walls = ['town'];
    S.walls = S.walls.filter(w => IT.WALLS.some(x => x.id === w)); if (!S.walls.includes('town')) S.walls.unshift('town');
    if (!S.walls.includes(S.wall)) S.wall = 'town';
    if (!S.duels || typeof S.duels !== 'object') S.duels = {};
    S.loot = (Array.isArray(S.loot) ? S.loot : []).filter(id => IT.byId[id]);
    S.tally = Object.assign({ bosses: 0, drops: 0, epics: 0, duelWins: 0 }, S.tally);
    if (!S.badges || typeof S.badges !== 'object') S.badges = {};
    S.pets = (Array.isArray(S.pets) ? S.pets : []).filter(id => petOf(id));
    if (!S.pets.includes(S.pet)) S.pet = S.pets[0] || null;
    S.pouchFrom = +S.pouchFrom || Date.now();
    gbCache = null;
    if (!studying()) S.hp = maxHp();   // rested while away
    if (!(S.hp > 0)) S.hp = Math.round(maxHp() * RULES.reviveHp);   // closed the tab while down
    S.hp = Math.min(S.hp, maxHp());
    return true;
  } catch { return false; }
}
function save() { if (resetting) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...S, savedAt: Date.now() })); } catch {} }
// Swap in a save from elsewhere (the cloud save) and restart the page with it.
function adoptSave(d) {
  resetting = true;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } catch {}
  location.reload();
}
// force: skip the question (the caller already asked, or the account was reset on another device).
function resetProgress(force = false) {
  if (!force && !confirm('Start over? This wipes your hero\'s level, gold, gear, stats and history.')) return;
  resetting = true;   // stop the autosave from writing the old state back while the page unloads
  localStorage.removeItem(SAVE_KEY); localStorage.removeItem('gamify:solved'); localStorage.removeItem('gamify:cloud');
  location.reload();
}
loaded = loadSave();
setInterval(save, 5000);
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

window.GAME = {
  S, RULES, STATS, perk, TOPICS, ZONES, SOLVE_XP, maxHp, power, atkSpeed, crit, goldMult, gearBonus, xpNeed, weekSec, dayKey, mondayKey, fmtDur, fmt, studying,
  startStudy, pauseStudy, stopStudy, answerAway, logPast, spendPoint, respec, respecCost, solve, save, resetProgress, adoptSave, prestige, xpMult,
  zoneTitle: st => ZONES[zoneOf(st) % ZONES.length].title, zoneOf, waveOf, stageName,
  pouch, collectPouch, setPet, petOf, petUnlocked,
  shopStock, buy, packPool, sell, sellPrice, equip, unequip, merge, mergeInfo, useItem, setOutfit, setDye, setWall, lookUnlocked, earnProgress, bestStreak, markWeekWon, clearFresh,
  bagFree, slotOpen, countInBag, outfitOf, addXp, addToBag, rollDrop, rollLookDrop, log, renderHud, stakeDuel, payDuel, setDuelDays: d => { duelDays = d; },
  get mon() { return mon; }, get down() { return down; }, get awaitingAway() { return awaitingAway; },
};

// ---------- start ----------
loadAll().then(() => {
  GROUND = cv.height - 58; HERO_X = Math.round(cv.width * .28); MON_X = Math.round(cv.width * .72);
  hero = new Actor('hero', HERO_X); hero.play('idle', { fps: 10 });
  renderHud(); renderStats(); renderWaves(); enterZone();
  log(loaded ? `Welcome back, <b>level ${S.level}</b>.` : 'A new adventure begins. Start the timer and your hero goes to battle.');
  document.dispatchEvent(new CustomEvent('game:ready'));
  emit();
  requestAnimationFrame(frame);
});
