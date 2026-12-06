// Everything the shop sells and the bag can hold. Load before game.js.
// Gear makes the hero fight better; outfits and dyes only change how it looks. Nothing here adds study hours,
// so the leaderboard can't be bought.
//
// Gear stats: dmg (flat damage), hp (flat max HP), spd (attack speed, 0.06 = +6%), crit (0.04 = +4% crit chance),
// gold (0.1 = +10% gold). `lv` is the level needed to buy and wear it. Icons are in assets/items (CC0, 7Soul1).
window.ITEMS = (() => {
  const SLOTS = [
    { id: 'weapon', name: 'Weapon' }, { id: 'helm', name: 'Helm' }, { id: 'armor', name: 'Armor' },
    { id: 'boots', name: 'Boots' }, { id: 'charm', name: 'Charm' }, { id: 'charm2', name: 'Charm 2', lv: 10 },
  ];
  const RARITY = { Common: '#b5b0a6', Rare: '#7fb4ff', Epic: '#c79bff' };

  const GEAR = [
    // weapons
    { id: 'shortsword', name: 'Rusty Shortsword', slot: 'weapon', rarity: 'Common', lv: 1, price: 250, dmg: 3, icon: 'W_Sword001', note: 'Seen better days. Still sharp at the tip.' },
    { id: 'mace', name: 'Ironwood Mace', slot: 'weapon', rarity: 'Common', lv: 3, price: 550, dmg: 5, icon: 'W_Mace001', note: 'Heavy, honest, hard to break.' },
    { id: 'frostbite', name: 'Frostbite Sword', slot: 'weapon', rarity: 'Rare', lv: 4, price: 800, dmg: 6, icon: 'W_Sword005', note: 'Cold to the touch, even in summer.' },
    { id: 'emberaxe', name: 'Ember Axe', slot: 'weapon', rarity: 'Rare', lv: 7, price: 1900, dmg: 9, icon: 'W_Axe005', note: 'The edge glows when it swings.' },
    { id: 'saber', name: 'Gilded Saber', slot: 'weapon', rarity: 'Epic', lv: 9, price: 3200, dmg: 12, icon: 'W_Sword015', note: 'A duelist\'s blade, lighter than it looks.' },
    { id: 'sunblade', name: 'Sunforged Blade', slot: 'weapon', rarity: 'Epic', lv: 12, price: 5200, dmg: 18, icon: 'W_Gold_Sword', note: 'Forged at noon on the longest day.' },
    // helms
    { id: 'wizardhat', name: 'Scholar\'s Hat', slot: 'helm', rarity: 'Rare', lv: 4, price: 700, crit: 0.03, icon: 'C_Hat02', note: 'Helps you spot the weak point.' },
    { id: 'knighthelm', name: 'Knight\'s Helm', slot: 'helm', rarity: 'Rare', lv: 5, price: 800, hp: 25, icon: 'C_Elm03', note: 'Dented in all the right places.' },
    { id: 'crownhelm', name: 'Crowned Helm', slot: 'helm', rarity: 'Epic', lv: 10, price: 2600, hp: 45, icon: 'C_Elm04', note: 'Fit for a ruler, or someone who studies like one.' },
    // armor
    { id: 'leather', name: 'Leather Vest', slot: 'armor', rarity: 'Common', lv: 1, price: 300, hp: 15, icon: 'A_Armour01', note: 'Smells faintly of campfire.' },
    { id: 'plate', name: 'Iron Plate', slot: 'armor', rarity: 'Rare', lv: 5, price: 1100, hp: 35, icon: 'A_Armor04', note: 'Loud, but it works.' },
    { id: 'wyrmscale', name: 'Wyrmscale Mail', slot: 'armor', rarity: 'Epic', lv: 7, price: 1800, hp: 60, icon: 'A_Armor05', note: 'Scales still warm.' },
    { id: 'cuirass', name: 'Gilded Cuirass', slot: 'armor', rarity: 'Epic', lv: 11, price: 4200, hp: 90, icon: 'A_Armour03', note: 'Catches the light, and the blows.' },
    // boots
    { id: 'travelboots', name: 'Traveler\'s Boots', slot: 'boots', rarity: 'Common', lv: 2, price: 400, spd: 0.03, icon: 'A_Shoes01', note: 'Broken in on a thousand roads.' },
    { id: 'windstep', name: 'Windstep Boots', slot: 'boots', rarity: 'Rare', lv: 6, price: 950, spd: 0.06, icon: 'A_Shoes07', note: 'Your feet feel lighter.' },
    { id: 'shadowstep', name: 'Shadowstep Boots', slot: 'boots', rarity: 'Epic', lv: 10, price: 2800, spd: 0.1, icon: 'A_Shoes05', note: 'Hardly touch the ground.' },
    // charms
    { id: 'luckyring', name: 'Lucky Ring', slot: 'charm', rarity: 'Common', lv: 3, price: 650, gold: 0.1, icon: 'Ac_Ring02', note: 'Coins seem to find you.' },
    { id: 'tearpendant', name: 'Tear Pendant', slot: 'charm', rarity: 'Rare', lv: 4, price: 1000, spd: 0.08, icon: 'Ac_Necklace07', note: 'Hums when you hurry.' },
    { id: 'rubyamulet', name: 'Ruby Amulet', slot: 'charm', rarity: 'Rare', lv: 6, price: 1400, crit: 0.04, icon: 'Ac_Necklace01', note: 'A red glint before every crit.' },
    { id: 'clover', name: 'Gilded Clover', slot: 'charm', rarity: 'Rare', lv: 8, price: 1600, gold: 0.15, icon: 'I_Clover', note: 'Four leaves, all gold.' },
    { id: 'medal', name: 'Hero\'s Medal', slot: 'charm', rarity: 'Epic', lv: 12, price: 4800, dmg: 5, crit: 0.05, icon: 'Ac_Medal02', note: 'Awarded for hours nobody saw.' },
  ];

  const SUPPLIES = [
    { id: 'healing', name: 'Healing Draught', price: 150, icon: 'P_Red01', effect: 'Full heal, once', note: 'Drink it to heal to full right away.' },
    { id: 'secondwind', name: 'Scroll of Second Wind', price: 300, icon: 'I_Scroll', effect: 'Saves you from one defeat', note: 'Used by itself the moment you would fall: you stay up at full health and keep your unbanked gold.' },
    { id: 'sage', name: 'Sage\'s Draught', price: 400, icon: 'P_Yellow01', effect: '+25% gold for a session', note: 'Lasts until the end of your current study session (or the next one, if you aren\'t studying).' },
    { id: 'chest', name: 'Sealed Chest', price: 5000, icon: 'I_Chest01', effect: 'Random gear for your level', note: 'Open it from your bag for a random piece of gear you can wear now or soon.' },
  ];

  // Outfits swap the hero's sprite. `scale` keeps every figure about the same height in battle; `cx` is where the
// figure's body is across its frame (in sheet pixels), so it can be centered whatever the frame's padding.
  // `earn` outfits can't be bought: 'hours' needs that many hours studied, 'week' needs a weekly win.
  const OUTFITS = [
    { id: 'wanderer', cx: 79, name: 'Wanderer', how: 'Your starting look', price: 0, dir: 'hero', fw: 162, fh: 162, foot: 112, scale: 3.4, big: 1,
      anims: { idle: ['idle', 10], attack1: ['attack1', 7], attack3: ['attack3', 8], take_hit: ['take_hit', 3], run: ['run', 8], death: ['death', 7] } },
    { id: 'sellsword', cx: 85, name: 'Sellsword', how: 'Bearded veteran in leather', price: 2500, dir: 'skins/medieval-warrior', fw: 184, fh: 137, foot: 124, scale: 2.55, big: 1.45,
      anims: { idle: ['Idle', 6], attack1: ['Attack1', 4], attack3: ['Attack1', 4], take_hit: ['TakeHit', 3], run: ['Run', 8], death: ['Death', 9] } },
    { id: 'knight', cx: 95, name: 'Hero Knight', how: 'Silver armor, red sash', price: 3000, dir: 'skins/hero-knight', fw: 180, fh: 180, foot: 113, scale: 3.4, big: 1,
      anims: { idle: ['Idle', 11], attack1: ['Attack1', 7], attack3: ['Attack1', 7], take_hit: ['TakeHit', 4], run: ['Run', 8], death: ['Death', 11] } },
    { id: 'ronin', cx: 98, name: 'Ronin', how: 'Wandering swordsman', price: 3500, dir: 'skins/martial-hero', fw: 200, fh: 200, foot: 122, scale: 3.4, big: 1,
      anims: { idle: ['Idle', 8], attack1: ['Attack1', 6], attack3: ['Attack1', 6], take_hit: ['TakeHit', 4], run: ['Run', 8], death: ['Death', 6] } },
    { id: 'king', cx: 65, name: 'The King', how: 'Earned at 100 hours studied', earn: { hours: 100 }, dir: 'skins/medieval-king', fw: 155, fh: 155, foot: 116, scale: 2.55, big: 1.45,
      anims: { idle: ['Idle', 6], attack1: ['Attack1', 6], attack3: ['Attack1', 6], take_hit: ['TakeHit', 4], run: ['Run', 8], death: ['Death', 11] } },
    { id: 'queen', cx: 81, name: 'The Queen', how: 'Earned by winning a week on a group board', earn: { week: true }, dir: 'skins/medieval-king-2', fw: 160, fh: 111, foot: 104, scale: 3.4, big: 1,
      anims: { idle: ['Idle', 8], attack1: ['Attack1', 4], attack3: ['Attack1', 4], take_hit: ['TakeHit', 4], run: ['Run', 8], death: ['Death', 6] } },
  ];

  // Dyes tint the hero (any outfit). Looks only.
  const DYES = [
    { id: 'none', name: 'None', price: 0, filter: '', swatch: 'conic-gradient(#8f8a80 0 50%, #3a3d4c 0)' },
    { id: 'frost', name: 'Frostwake', price: 500, filter: 'hue-rotate(180deg) saturate(1.2)', swatch: '#6fb6ff' },
    { id: 'verdant', name: 'Verdant', price: 500, filter: 'hue-rotate(80deg) saturate(1.1)', swatch: '#5ec27a' },
    { id: 'ember', name: 'Ember', price: 500, filter: 'hue-rotate(-25deg) saturate(1.5)', swatch: '#e5734b' },
    { id: 'shadow', name: 'Shadow', price: 500, filter: 'grayscale(.7) brightness(.75)', swatch: '#2c2e3a' },
  ];

  const byId = {};
  for (const g of GEAR) byId[g.id] = { ...g, kind: 'gear' };
  for (const s of SUPPLIES) byId[s.id] = { ...s, kind: 'supply' };
  const icon = name => `assets/items/${name}.png`;
  // A short description of a piece of gear's stats, e.g. "+6 damage · +4% crit".
  function effect(it) {
    if (!it) return '';
    if (it.kind === 'supply') return it.effect;
    return [it.dmg && `+${it.dmg} damage`, it.hp && `+${it.hp} max HP`, it.spd && `+${Math.round(it.spd * 100)}% attack speed`,
      it.crit && `+${Math.round(it.crit * 100)}% crit`, it.gold && `+${Math.round(it.gold * 100)}% gold`].filter(Boolean).join(' · ');
  }
  return { SLOTS, RARITY, GEAR, SUPPLIES, OUTFITS, DYES, byId, icon, effect, BAG_SIZE: 30 };
})();
