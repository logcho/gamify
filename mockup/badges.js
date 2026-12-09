// Badges: milestones earned by working (hours, streaks, a long day) and by playing (levels, bosses, drops, duels).
// Earned badges are kept in the save (S.badges: id -> when) and sent with your hours, so they show on your profile
// for other players too. Load after game.js.
window.BADGES = (() => {
  const G = GAME, S = GAME.S, H = 3600;
  const best = () => {   // longest run of days with at least a minute of work, and the biggest single day
    const days = Object.keys(S.days).filter(d => S.days[d] >= 60).sort();
    let run = 0, top = 0, prev = null;
    for (const d of days) {
      const t = new Date(d + 'T12:00').getTime();
      run = prev !== null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1; prev = t; top = Math.max(top, run);
    }
    return { streak: top, day: Math.max(0, ...Object.values(S.days)) };
  };
  const hrs = n => ({ goal: n, have: () => S.totalSec / H, unit: 'h' });
  const arenaWave = n => ({ goal: n, have: () => (S.arena && S.arena.best) || 0, unit: '', pre: 'Wave ' });
  // [id, name, icon (assets/items), what it takes, check: { goal, have(), unit } or a function]
  const LIST = [
    ['hour1', 'First Hour', 'I_Clock', 'Work your first hour.', hrs(1)],
    ['hour10', 'Tenfold', 'I_BronzeCoin', 'Work 10 hours in total.', hrs(10)],
    ['hour50', 'Half Century', 'I_SilverCoin', 'Work 50 hours in total.', hrs(50)],
    ['hour100', 'Centurion', 'I_GoldCoin', 'Work 100 hours in total.', hrs(100)],
    ['hour250', 'Hoursworn', 'I_GoldBar', 'Work 250 hours in total.', hrs(250)],
    ['marathon', 'Marathon', 'A_Shoes07', 'Work 4 hours in a single day.', { goal: 4, have: x => x.day / H, unit: 'h' }],
    ['streak3', 'Kindling', 'I_Torch01', 'Work at least a minute 3 days in a row.', { goal: 3, have: x => x.streak, unit: ' days' }],
    ['streak7', 'Week of Fire', 'I_Torch02', 'Work 7 days in a row.', { goal: 7, have: x => x.streak, unit: ' days' }],
    ['streak30', 'Unbroken', 'I_Crystal03', 'Work 30 days in a row.', { goal: 30, have: x => x.streak, unit: ' days' }],
    ['level10', 'Seasoned', 'Ac_Medal01', 'Reach level 10.', { goal: 10, have: () => Math.max(S.level, S.prestige ? 10 : 0), unit: '', pre: 'Level ' }],
    ['level20', 'Veteran', 'Ac_Medal03', 'Reach level 20.', { goal: 20, have: () => Math.max(S.level, S.prestige ? 20 : 0), unit: '', pre: 'Level ' }],
    ['prestige1', 'Reborn', 'S_Holy03', 'Prestige once: go back to level 1 from level 25.', { goal: 1, have: () => S.prestige | 0, unit: '' }],
    ['prestige5', 'Ascendant', 'S_Holy07', 'Prestige 5 times.', { goal: 5, have: () => S.prestige | 0, unit: '' }],
    ['boss', 'Wizard Slayer', 'W_Staff05', 'Defeat the Evil Wizard at the end of a zone.', { goal: 1, have: () => Math.max(S.tally.bosses, G.zoneOf(S.best) > 0 ? 1 : 0), unit: '' }],
    ['graveyard', 'Grave Walker', 'E_Bones02', 'Fight your way to the Ashen Graveyard.', { goal: 4, have: () => G.zoneOf(S.best) + 1, unit: '', pre: 'Zone ' }],
    ['drop', 'Finders Keepers', 'I_Chest02', 'Keep a piece of gear a monster dropped.', { goal: 1, have: () => S.tally.drops, unit: '' }],
    ['epic', 'Epic Find', 'I_Diamond', 'Keep an Epic piece of gear a monster dropped.', { goal: 1, have: () => S.tally.epics, unit: '' }],
    ['duel', 'Duelist', 'W_Sword005', 'Win a duel.', { goal: 1, have: () => S.tally.duelWins, unit: '' }],
    ['champion', 'Champion', 'Ac_Medal04', 'Finish first for a week on a group board.', { goal: 1, have: () => S.wonWeek ? 1 : 0, unit: '' }],
    ['wardrobe', 'Wardrobe', 'A_Clothing01', 'Own 3 outfits.', { goal: 3, have: () => S.looks.length, unit: '' }],
    ['arena5', 'Arena Rookie', 'W_Sword001', 'Reach wave 5 in the Arena.', arenaWave(5)],
    ['arena20', 'Gladiator', 'A_Armour03', 'Reach wave 20 in the Arena.', arenaWave(20)],
    ['arena30', 'Arena Champion', 'W_Gold_Sword', 'Reach wave 30 in the Arena.', arenaWave(30)],
  ].map(([id, name, icon, how, c]) => ({ id, name, icon, how, ...c }));
  const byId = Object.fromEntries(LIST.map(b => [b.id, b]));

  // Progress toward each badge, e.g. { b, done: false, text: '6.2h of 10h' }.
  function progress() {
    const x = best();
    return LIST.map(b => {
      const have = b.have(x), done = !!S.badges[b.id] || have >= b.goal;
      const show = v => (b.pre || '') + (b.unit === 'h' ? (v < 10 ? Math.floor(v * 10) / 10 : Math.floor(v)) : Math.floor(v)) + b.unit;
      return { b, done, at: S.badges[b.id] || 0, text: done ? 'Earned' : b.goal === 1 ? 'Not yet' : `${show(have)} of ${show(b.goal).slice((b.pre || '').length)}` };
    });
  }
  // Award anything newly earned. Badges are never taken away (except by Start over).
  function check() {
    const fresh = progress().filter(p => p.done && !S.badges[p.b.id]);
    if (!fresh.length) return;
    for (const p of fresh) S.badges[p.b.id] = Date.now();
    G.save();
    if (fresh.length <= 2) setTimeout(() => fresh.forEach((p, i) => setTimeout(() => { if (typeof toast === 'function') toast(`Badge earned: <b>${p.b.name}</b>`, 3200); }, i * 2800)), 600);
  }
  // A badge as a medallion. `on` false draws it greyed out.
  const html = (b, on = true, size = 54) => `<span class="badge-medal ${on ? '' : 'off'}" style="--s:${size}px" title="${b.name}: ${b.how}"><img src="assets/items/${b.icon}.png" alt=""></span>`;
  const earnedIds = () => LIST.filter(b => S.badges[b.id]).map(b => b.id);

  document.addEventListener('game:change', check);
  setTimeout(check, 0);
  return { LIST, byId, progress, check, html, earnedIds };
})();
