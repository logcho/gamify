// Everything the shop sells and the bag can hold. Load before game.js.
// Gear makes the hero fight better; outfits give a small perk while worn; dyes only change how it looks. Nothing here adds study hours,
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
    { id: 'shortsword', name: 'Rusty Shortsword', slot: 'weapon', rarity: 'Common', lv: 1, price: 400, dmg: 3, icon: 'W_Sword001', note: 'Seen better days. Still sharp at the tip.' },
    { id: 'mace', name: 'Ironwood Mace', slot: 'weapon', rarity: 'Common', lv: 3, price: 900, dmg: 5, icon: 'W_Mace001', note: 'Heavy, honest, hard to break.' },
    { id: 'frostbite', name: 'Frostbite Sword', slot: 'weapon', rarity: 'Rare', lv: 4, price: 1500, dmg: 6, icon: 'W_Sword005', note: 'Cold to the touch, even in summer.' },
    { id: 'emberaxe', name: 'Ember Axe', slot: 'weapon', rarity: 'Rare', lv: 7, price: 3800, dmg: 9, icon: 'W_Axe005', note: 'The edge glows when it swings.' },
    { id: 'saber', name: 'Gilded Saber', slot: 'weapon', rarity: 'Epic', lv: 9, price: 7000, dmg: 12, icon: 'W_Sword015', note: 'A duelist\'s blade, lighter than it looks.' },
    { id: 'sunblade', name: 'Sunforged Blade', slot: 'weapon', rarity: 'Epic', lv: 12, price: 14000, dmg: 18, icon: 'W_Gold_Sword', note: 'Forged at noon on the longest day.' },
    // helms
    { id: 'wizardhat', name: 'Scholar\'s Hat', slot: 'helm', rarity: 'Rare', lv: 4, price: 1300, crit: 0.03, icon: 'C_Hat02', note: 'Helps you spot the weak point.' },
    { id: 'knighthelm', name: 'Knight\'s Helm', slot: 'helm', rarity: 'Rare', lv: 5, price: 1500, hp: 25, icon: 'C_Elm03', note: 'Dented in all the right places.' },
    { id: 'crownhelm', name: 'Crowned Helm', slot: 'helm', rarity: 'Epic', lv: 10, price: 6000, hp: 45, icon: 'C_Elm04', note: 'Fit for a ruler, or someone who works like one.' },
    // armor
    { id: 'leather', name: 'Leather Vest', slot: 'armor', rarity: 'Common', lv: 1, price: 500, hp: 15, icon: 'A_Armour01', note: 'Smells faintly of campfire.' },
    { id: 'plate', name: 'Iron Plate', slot: 'armor', rarity: 'Rare', lv: 5, price: 2200, hp: 35, icon: 'A_Armor04', note: 'Loud, but it works.' },
    { id: 'wyrmscale', name: 'Wyrmscale Mail', slot: 'armor', rarity: 'Epic', lv: 7, price: 4200, hp: 60, icon: 'A_Armor05', note: 'Scales still warm.' },
    { id: 'cuirass', name: 'Gilded Cuirass', slot: 'armor', rarity: 'Epic', lv: 11, price: 10000, hp: 90, icon: 'A_Armour03', note: 'Catches the light, and the blows.' },
    // boots
    { id: 'travelboots', name: 'Traveler\'s Boots', slot: 'boots', rarity: 'Common', lv: 2, price: 650, spd: 0.05, icon: 'A_Shoes01', note: 'Broken in on a thousand roads.' },
    { id: 'windstep', name: 'Windstep Boots', slot: 'boots', rarity: 'Rare', lv: 6, price: 1900, spd: 0.1, icon: 'A_Shoes07', note: 'Your feet feel lighter.' },
    { id: 'shadowstep', name: 'Shadowstep Boots', slot: 'boots', rarity: 'Epic', lv: 10, price: 6500, spd: 0.15, icon: 'A_Shoes05', note: 'Hardly touch the ground.' },
    // charms
    { id: 'luckyring', name: 'Lucky Ring', slot: 'charm', rarity: 'Common', lv: 3, price: 1100, gold: 0.1, icon: 'Ac_Ring02', note: 'Coins seem to find you.' },
    { id: 'tearpendant', name: 'Tear Pendant', slot: 'charm', rarity: 'Rare', lv: 4, price: 2000, spd: 0.12, icon: 'Ac_Necklace07', note: 'Hums when you hurry.' },
    { id: 'rubyamulet', name: 'Ruby Amulet', slot: 'charm', rarity: 'Rare', lv: 6, price: 2800, crit: 0.04, icon: 'Ac_Necklace01', note: 'A red glint before every crit.' },
    { id: 'clover', name: 'Gilded Clover', slot: 'charm', rarity: 'Rare', lv: 8, price: 3600, gold: 0.15, icon: 'I_Clover', note: 'Four leaves, all gold.' },
    // trophies: never in the shop, only dropped by the monster named in `from` (game.js rollDrop)
    { id: 'sporecharm', name: 'Sporecap Charm', slot: 'charm', rarity: 'Rare', lv: 2, price: 1400, gold: 0.08, hp: 10, icon: 'I_C_Mushroom', from: 'mushroom', note: 'Dropped by mushrooms. Smells like rain.' },
    { id: 'goblinshiv', name: 'Goblin\'s Shiv', slot: 'weapon', rarity: 'Rare', lv: 3, price: 1800, dmg: 5, crit: 0.02, icon: 'W_Dagger005', from: 'goblin', note: 'Dropped by goblins. Small, mean and quick.' },
    { id: 'watchereye', name: 'Watcher\'s Eye', slot: 'charm', rarity: 'Rare', lv: 5, price: 2600, crit: 0.05, icon: 'I_Eye', from: 'flying_eye', note: 'Dropped by flying eyes. It still blinks sometimes.' },
    { id: 'bonemail', name: 'Bonewoven Mail', slot: 'armor', rarity: 'Rare', lv: 6, price: 3000, hp: 45, icon: 'A_Armour02', from: 'skeleton', note: 'Dropped by skeletons. Rattles when you run.' },
    { id: 'wizardstaff', name: 'Wizard\'s Staff', slot: 'weapon', rarity: 'Epic', lv: 8, price: 8000, dmg: 14, crit: 0.03, icon: 'W_Staff05', from: 'boss', note: 'Dropped by the Evil Wizard. Crackles in the dark.' },
    { id: 'wizardhood', name: 'Wizard\'s Hood', slot: 'helm', rarity: 'Epic', lv: 9, price: 7000, hp: 25, crit: 0.05, icon: 'C_Hat01', from: 'boss', note: 'Dropped by the Evil Wizard. Still warm.' },
    { id: 'medal', name: 'Hero\'s Medal', slot: 'charm', rarity: 'Epic', lv: 12, price: 12000, dmg: 5, crit: 0.05, icon: 'Ac_Medal02', note: 'Awarded for hours nobody saw.' },
  ];

  // Mystery packs: bought with gold in the shop and opened at once (game.js openPack). They replaced supplies in the shop;
  // supplies already in a bag still work.
  const PACKS = [
    { id: 'gearpack', name: 'Gear Pack', price: 2500, icon: 'I_Chest02', effect: 'A random piece of gear for your level', odds: { Common: 60, Rare: 32, Epic: 8 } },
    { id: 'skinpack', name: 'Skin Pack', price: 4000, icon: 'I_Chest01', effect: "An outfit, dye or wallpaper you don't have yet", odds: { Outfit: 20, Dye: 40, Wallpaper: 40 } },
  ];
  const SUPPLIES = [
    { id: 'healing', name: 'Healing Draught', price: 120, icon: 'P_Red01', effect: 'Full heal, once', note: 'Drink it to heal to full right away.' },
    { id: 'secondwind', name: 'Scroll of Second Wind', price: 450, icon: 'I_Scroll', effect: 'Saves you from one defeat', note: 'Used by itself the moment you would fall: you stay up at full health and keep your unbanked gold.' },
    { id: 'sage', name: 'Sage\'s Draught', price: 700, icon: 'P_Yellow01', effect: '+25% gold for a session', note: 'Lasts until the end of your current session (or the next one, if the timer isn\'t running).' },
    { id: 'chest', name: 'Sealed Chest', price: 9000, icon: 'I_Chest01', effect: 'Random gear for your level', note: 'Open it from your bag for a random piece of gear you can wear now or soon.' },
  ];

  // Outfits swap the hero's sprite. `scale` keeps every figure about the same height in battle; `cx` is where the
// figure's body is across its frame (in sheet pixels), so it can be centered whatever the frame's padding.
  // `perk` is a bonus while the outfit is worn: dmgPct and hpPct multiply damage and max HP (0.1 = +10%), spd, crit
  // and gold add like gear. Perks only help the battle; nothing raises XP, so the level board stays about study time.
  // `earn` outfits can't be bought: 'hours' needs that many hours worked, 'week' a weekly win on a group board,
  // 'streak' that many days in a row (best run ever), 'duels' that many duel wins.
  // `secret` outfits are easter eggs: never in the shop, and only in the wardrobe once found (game.js, findSecret).
  // `drop` outfits are monster skins: never sold, they drop (rarely) from that kind of monster (game.js, rollLookDrop).
  // Monster skins trade a weakness for a bigger strength, so their perks have a negative part.
  const OUTFITS = [
    { id: 'wanderer', cx: 79, name: 'Wanderer', how: 'Your starting look', price: 0, perk: {}, dir: 'hero', fw: 162, fh: 162, foot: 112, scale: 3.4, big: 1,
      anims: { idle: ['idle', 10], attack1: ['attack1', 7], attack3: ['attack3', 8], take_hit: ['take_hit', 3], run: ['run', 8], death: ['death', 7] } },
    { id: 'sellsword', cx: 85, name: 'Sellsword', how: 'Bearded veteran in leather', price: 5000, perk: { gold: 0.12 }, dir: 'skins/medieval-warrior', fw: 184, fh: 137, foot: 124, scale: 2.55, big: 1.45,
      anims: { idle: ['Idle', 6], attack1: ['Attack1', 4], attack3: ['Attack1', 4], take_hit: ['TakeHit', 3], run: ['Run', 8], death: ['Death', 9] } },
    { id: 'knight', cx: 95, name: 'Hero Knight', how: 'Silver armor, red sash', price: 6500, perk: { hpPct: 0.12 }, dir: 'skins/hero-knight', fw: 180, fh: 180, foot: 113, scale: 3.4, big: 1,
      anims: { idle: ['Idle', 11], attack1: ['Attack1', 7], attack3: ['Attack1', 7], take_hit: ['TakeHit', 4], run: ['Run', 8], death: ['Death', 11] } },
    { id: 'ronin', cx: 98, name: 'Ronin', how: 'Wandering swordsman', price: 8000, perk: { spd: 0.08, crit: 0.03 }, dir: 'skins/martial-hero', fw: 200, fh: 200, foot: 122, scale: 3.4, big: 1,
      anims: { idle: ['Idle', 8], attack1: ['Attack1', 6], attack3: ['Attack1', 6], take_hit: ['TakeHit', 4], run: ['Run', 8], death: ['Death', 6] } },
    { id: 'king', cx: 65, name: 'The King', how: 'Earned at 100 hours worked', earn: { hours: 100 }, perk: { dmgPct: 0.1, gold: 0.15 }, dir: 'skins/medieval-king', fw: 155, fh: 155, foot: 116, scale: 2.55, big: 1.45,
      anims: { idle: ['Idle', 6], attack1: ['Attack1', 6], attack3: ['Attack1', 6], take_hit: ['TakeHit', 4], run: ['Run', 8], death: ['Death', 11] } },
    { id: 'queen', cx: 81, name: 'The Queen', how: 'Earned by winning a week on a group board', earn: { week: true }, perk: { dmgPct: 0.08, hpPct: 0.08, spd: 0.06 }, dir: 'skins/medieval-king-2', fw: 160, fh: 111, foot: 104, scale: 3.4, big: 1,
      anims: { idle: ['Idle', 8], attack1: ['Attack1', 4], attack3: ['Attack1', 4], take_hit: ['TakeHit', 4], run: ['Run', 8], death: ['Death', 6] } },
    { id: 'huntress', cx: 75, name: 'Huntress', how: 'Spear and a hooded cloak', price: 9000, perk: { crit: 0.06, spd: 0.04 }, dir: 'skins/huntress', fw: 150, fh: 150, foot: 96, scale: 4.4, big: 0.8,
      anims: { idle: ['Idle', 8], attack1: ['Attack1', 5], attack3: ['Attack2', 5], take_hit: ['TakeHit', 3], run: ['Run', 8], death: ['Death', 8] } },
    { id: 'monk', cx: 101, name: 'Wandering Monk', how: 'Earned by working 14 days in a row', earn: { streak: 14 }, perk: { spd: 0.1, hpPct: 0.05 }, dir: 'skins/martial-hero-2', fw: 200, fh: 200, foot: 127, scale: 3.2, big: 1.05,
      anims: { idle: ['Idle', 4], attack1: ['Attack1', 4], attack3: ['Attack2', 4], take_hit: ['TakeHit', 3], run: ['Run', 8], death: ['Death', 7] } },
    { id: 'warlock', cx: 135, name: 'Warlock', how: 'Earned by winning 3 duels', earn: { duels: 3 }, perk: { dmgPct: 0.1, crit: 0.04 }, dir: 'skins/evil-wizard-2', fw: 250, fh: 250, foot: 166, scale: 2.45, big: 1.4,
      anims: { idle: ['Idle', 8], attack1: ['Attack1', 8], attack3: ['Attack2', 8], take_hit: ['TakeHit', 3], run: ['Run', 8], death: ['Death', 7] } },
    { id: 'archmage', cx: 106, name: 'Archmage', how: 'Earned at 250 hours worked', earn: { hours: 250 }, perk: { dmgPct: 0.12, gold: 0.1 }, dir: 'skins/wizard', fw: 231, fh: 190, foot: 140, scale: 2.15, big: 1.55,
      anims: { idle: ['Idle', 6], attack1: ['Attack1', 8], attack3: ['Attack2', 8], take_hit: ['TakeHit', 4], run: ['Run', 8], death: ['Death', 7] } },
    { id: 'meowknight', cx: 26, name: 'Meow Knight', how: 'A secret: start a work session called "meow"', secret: true, perk: { spd: 0.08, gold: 0.08 }, dir: 'skins/meow-knight', fw: 52, fh: 28, foot: 26, scale: 6.5, big: 0.4,
      anims: { idle: ['Idle', 6], attack1: ['Attack1', 4], attack3: ['Attack2', 10], take_hit: ['TakeHit', 3], run: ['Run', 8], death: ['Death', 6] } },
    { id: 'bluewitch', cx: 87, name: 'Blue Witch', how: 'A secret: start a work session called "potion" or "witch"', secret: true, perk: { dmgPct: 0.08, crit: 0.05 }, dir: 'skins/blue-witch', fw: 174, fh: 50, foot: 48, scale: 4.2, big: 0.55,
      anims: { idle: ['Idle', 6], attack1: ['Attack1', 9], attack3: ['Attack2', 5], take_hit: ['TakeHit', 3], run: ['Run', 8], death: ['Death', 12] } },
    // Necromancer by CreativeKind (free for commercial use, not to be redistributed on its own): creativekind.itch.io/necromancer-free
    { id: 'necromancer', cx: 80, name: 'Necromancer', how: 'A secret: start a work session called "necro" or "hex"', secret: true, perk: { dmgPct: 0.06, crit: 0.06 }, dir: 'skins/necromancer', fw: 160, fh: 128, foot: 114, scale: 3.8, big: 0.85,
      anims: { idle: ['Idle', 8], attack1: ['Attack1', 13], attack3: ['Attack2', 13], take_hit: ['TakeHit', 5], run: ['Run', 8], death: ['Death', 9] } },
    { id: 'rat', cx: 35, name: 'Sewer Rat', how: 'Dropped by Goblins, rarely', drop: 'goblin', perk: { gold: 0.25, hpPct: -0.1 }, dir: 'skins/monster-rat', fw: 70, fh: 70, foot: 45, scale: 5.6, big: 0.55,
      anims: { idle: ['idle', 10], attack1: ['attack_bite', 12], attack3: ['attack_bite', 12], take_hit: ['hurt', 3], run: ['run', 8], death: ['rat-death', 6] } },
    { id: 'bat', cx: 47, name: 'Night Bat', how: 'Dropped by Flying Eyes, rarely', drop: 'flying_eye', perk: { spd: 0.18, dmgPct: -0.08 }, dir: 'skins/monster-bat', fw: 87, fh: 87, foot: 78, scale: 2.9, big: 1.2,
      anims: { idle: ['fly', 11], attack1: ['attack', 11], attack3: ['attack', 11], take_hit: ['hurt', 3], run: ['fly', 11], death: ['death', 4] } },
    { id: 'mimic', cx: 77, name: 'Mimic', how: 'Dropped by the Evil Wizard, rarely', drop: 'boss', perk: { dmgPct: 0.25, spd: -0.12 }, dir: 'skins/monster-mimic', fw: 146, fh: 146, foot: 83, scale: 4.4, big: 0.8,
      anims: { idle: ['idle_transformed', 9], attack1: ['attack_1', 14], attack3: ['attack_2', 13], take_hit: ['hurt', 3], run: ['walk', 6], death: ['death', 6] } },
    { id: 'goo', cx: 77, name: 'Slime', how: 'A secret: start a work session called "slime"', secret: true, perk: { hpPct: 0.3, spd: -0.1 }, dir: 'skins/monster-slime', fw: 156, fh: 156, foot: 87, scale: 5.6, big: 0.6,
      anims: { idle: ['idle', 14], attack1: ['attack', 19], attack3: ['attack', 19], take_hit: ['hurt', 3], run: ['walk', 6], death: ['death', 11] } },
  ];

  // Dyes tint the hero (any outfit). Looks only.
  // A dye tints the whole hero: sepia(1) first washes every color to one warm tone, so the hue-rotate after it
  // lands on the dye's color whatever the outfit's colors were (hue-rotate alone just shifts each color around).
  const DYES = [
    { id: 'none', name: 'None', price: 0, filter: '', swatch: 'conic-gradient(#8f8a80 0 50%, #3a3d4c 0)' },
    { id: 'frost', name: 'Frostwake', price: 1500, filter: 'sepia(1) hue-rotate(175deg) saturate(2.2) brightness(.95)', swatch: '#6fb6ff' },
    { id: 'verdant', name: 'Verdant', price: 1500, filter: 'sepia(1) hue-rotate(70deg) saturate(2.4) brightness(.9)', swatch: '#5ec27a' },
    { id: 'ember', name: 'Ember', price: 1500, filter: 'sepia(1) hue-rotate(-12deg) saturate(3) brightness(.95)', swatch: '#e5734b' },
    { id: 'shadow', name: 'Shadow', price: 1500, filter: 'grayscale(.7) brightness(.75)', swatch: '#2c2e3a' },
    { id: 'bloodsand', name: 'Bloodsand', secret: true, arena: 15, how: 'Reach wave 15 in the Arena', price: 0, filter: 'sepia(1) hue-rotate(-48deg) saturate(3.4) brightness(.72)', swatch: '#b5502f' },
    { id: 'moon', name: 'Moonwhite', secret: true, how: 'A secret: start a work session called "moon"', price: 0, filter: 'grayscale(1) contrast(.55) brightness(2.2)', swatch: '#ece9e2' },
  ];

  // Profile wallpapers: the backdrop behind your hero on your profile, which other players see too. Looks only.
  const WALLS = [
    { id: 'town', name: 'Town at dusk', price: 0, scene: 'scene-town', filter: '' },
    { id: 'forest', name: 'Deep forest', price: 2000, scene: 'scene-forest', filter: '' },
    { id: 'cliffs', name: 'Sea cliffs', price: 2500, scene: 'scene-cliffs', filter: '' },
    { id: 'yard', name: 'Graveyard', price: 3000, scene: 'scene-yard', filter: '' },
    { id: 'frostwood', name: 'Frozen wood', price: 4500, scene: 'scene-forest', filter: 'hue-rotate(185deg) saturate(.8) brightness(1.1)' },
    { id: 'bloodmoon', name: 'Blood moon', price: 6000, scene: 'scene-yard', filter: 'hue-rotate(60deg) saturate(1.4)' },
    { id: 'pit', name: 'The Pit', price: 0, arena: 10, how: 'Reach wave 10 in the Arena', scene: 'scene-town', filter: 'sepia(.7) hue-rotate(-25deg) saturate(1.8) brightness(.8)' },
  ];
  const wallOf = id => WALLS.find(w => w.id === id) || WALLS[0];

  // Pets (CazBee, free to use; sprites in assets/pets). One is your companion: it follows the hero and fills a gold
  // pouch every real hour, timer or not (PET_RATE gold an hour by rarity), up to a day's worth (game.js pouch).
  // The sheet: `sheet` is its size in px, `fw` × `fh` frames, animation on row `row` with `n` frames; `cx` is the body's center in a frame.
  // Ways to get one: `price` (adopt on the Pets tab), `earn` (like earned outfits), `wild` (the zone index where it
  // turns up while you work there) or `secret` (a session name, game.js startStudy).
  const PET_RATE = { Common: 10, Rare: 20, Epic: 30 };
  const PETS = [
    { id: 'kitty', name: 'Ginger', rarity: 'Common', file: 'kitty', fw: 32, fh: 32, sheet: [256, 256], row: 0, n: 8, fps: 8, price: 2500, note: 'A ginger cat with whiskers that twinkle.' },
    { id: 'piggy', name: 'Piggy', rarity: 'Common', file: 'piggy', fw: 32, fh: 32, sheet: [160, 64], row: 0, n: 5, fps: 7, price: 2000, note: 'Snuffles for coins in the grass.' },
    { id: 'ducky', name: 'Ducky', rarity: 'Common', file: 'ducky', fw: 32, fh: 32, sheet: [192, 128], row: 2, n: 4, fps: 7, price: 1500, note: 'Bounces when it is happy, which is always.' },
    { id: 'hen', name: 'Hen', rarity: 'Common', file: 'hen', fw: 40, fh: 40, sheet: [320, 240], row: 0, n: 8, fps: 8, price: 1800, note: 'Pecks at nothing. Pecks at everything.' },
    { id: 'bear', name: 'Little Bear', rarity: 'Common', file: 'bear', fw: 32, fh: 32, sheet: [128, 32], row: 0, n: 4, fps: 6, price: 3000, note: 'Small, round and very determined.' },
    { id: 'froggy', name: 'Froggy', rarity: 'Common', file: 'froggy', fw: 64, fh: 32, sheet: [448, 128], row: 0, n: 4, fps: 6, cx: 15, price: 3500, note: 'Catches flies, and the occasional coin.' },
    { id: 'slime', name: 'Slime Blob', rarity: 'Rare', file: 'slime-blob', fw: 32, fh: 32, sheet: [128, 64], row: 0, n: 4, fps: 6, earn: { streak: 7 }, how: 'Work 7 days in a row', note: 'Wobbles along beside you, a little sticky.' },
    { id: 'dapper', name: 'Dapper Ducky', rarity: 'Epic', file: 'dapper-ducky', fw: 32, fh: 32, sheet: [192, 128], row: 1, n: 6, fps: 8, earn: { hours: 100 }, how: 'Work 100 hours', note: 'Top hat, tailcoat, impeccable timekeeping.' },
    { id: 'goldpig', name: 'Golden Piggy', rarity: 'Epic', file: 'golden-piggy', fw: 32, fh: 32, sheet: [160, 64], row: 0, n: 5, fps: 7, earn: { streak: 30 }, how: 'Work 30 days in a row', note: 'Solid gold, and it knows it.' },
    { id: 'shroom', name: 'Blue Shroomie', rarity: 'Rare', file: 'blue-shroomie', fw: 32, fh: 32, sheet: [128, 96], row: 2, n: 4, fps: 7, wild: 0, how: 'Wild in Hollowroot Forest', note: 'Wandered out of the Hollowroot undergrowth and refused to leave.' },
    { id: 'lilpen', name: 'Lil Penguin', rarity: 'Rare', file: 'lil-penguin', fw: 32, fh: 32, sheet: [128, 32], row: 0, n: 4, fps: 6, wild: 1, how: 'Wild on Mistcliff Coast', note: 'Waddled up out of the sea mist.' },
    { id: 'bat', name: 'Bat', rarity: 'Rare', file: 'bat', fw: 32, fh: 32, sheet: [64, 32], row: 0, n: 2, fps: 6, wild: 2, fly: true, how: 'Wild in Lantern Town', note: 'Lives under the lanterns. Likes you anyway.' },
    { id: 'ghost', name: 'Ghost', rarity: 'Rare', file: 'ghost', fw: 48, fh: 48, sheet: [384, 48], row: 0, n: 8, fps: 8, wild: 3, fly: true, how: 'Wild in the Ashen Graveyard', note: 'Followed you home from the graveyard. Harmless. Probably.' },
    { id: 'penguin', name: 'Penguin', rarity: 'Rare', file: 'penguin', fw: 38, fh: 24, sheet: [76, 24], row: 0, n: 2, fps: 3, cx: 9, secret: true, how: 'A secret: start a work session called "penguin"', note: 'Showed up the moment you said its name.' },
    { id: 'donut', name: 'Donut', rarity: 'Rare', file: 'donut', fw: 32, fh: 32, sheet: [320, 160], row: 1, n: 5, fps: 7, secret: true, how: 'A secret: start a work session called "donut"', note: 'Sprinkles included.' },
    { id: 'burger', name: 'Burger', rarity: 'Rare', file: 'burger', fw: 32, fh: 32, sheet: [192, 160], row: 1, n: 6, fps: 8, secret: true, how: 'A secret: start a work session called "lunch" or "burger"', note: 'Extra cheese. Extra loyal.' },
  ];

  const byId = {};
  for (const g of GEAR) byId[g.id] = { ...g, kind: 'gear' };
  for (const s of SUPPLIES) byId[s.id] = { ...s, kind: 'supply' };
  const icon = name => `assets/items/${name}.png`;
  // A short description of a piece of gear's stats, e.g. "+6 damage · +4% crit".
  // Merged gear (game.js merge): two of the same piece at the same level make one a level higher, up to +5.
  // Each level adds a third of the base stats. upgraded() is the piece as it works at level `up`.
  const MAX_UP = 5, UP_STEP = 1 / 3;
  function upgraded(it, up) {
    up = up | 0; if (!it || it.kind !== 'gear' || !up) return it;
    const m = 1 + UP_STEP * up, r = (v, d) => v ? Math.round(v * m * d) / d : v;
    return { ...it, up, name: `${it.name} +${up}`, dmg: r(it.dmg, 1), hp: r(it.hp, 1), spd: r(it.spd, 100), crit: r(it.crit, 100), gold: r(it.gold, 100) };
  }
  function effect(it) {
    if (!it) return '';
    if (it.kind === 'supply') return it.effect;
    return [it.dmg && `+${it.dmg} damage`, it.hp && `+${it.hp} max HP`, it.spd && `+${Math.round(it.spd * 100)}% attack speed`,
      it.crit && `+${Math.round(it.crit * 100)}% crit`, it.gold && `+${Math.round(it.gold * 100)}% gold`].filter(Boolean).join(' · ');
  }
  // A short description of an outfit's perk, e.g. "+12% max HP".
  // Strengths come first; a monster skin's weakness is a negative number, e.g. "+25% gold · −10% max HP".
  function perkParts(o) {
    const p = (o && o.perk) || {}, f = (v, what) => v ? [v, `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}% ${what}`] : null;
    return [f(p.dmgPct, 'damage'), f(p.hpPct, 'max HP'), f(p.spd, 'attack speed'), f(p.crit, 'crit'), f(p.gold, 'gold')]
      .filter(Boolean).sort((a, b) => (b[0] > 0) - (a[0] > 0));
  }
  function perkText(o) { return perkParts(o).map(x => x[1]).join(' · '); }
  // The same, as HTML with the weakness marked (class "debuff").
  function perkHtml(o) { return perkParts(o).map(([v, t]) => v < 0 ? `<span class="debuff">${t}</span>` : t).join(' · '); }
  return { PACKS, MAX_UP, upgraded, perkText, perkHtml, SLOTS, RARITY, GEAR, SUPPLIES, OUTFITS, DYES, WALLS, wallOf, PETS, PET_RATE, byId, icon, effect, BAG_SIZE: 30 };
})();
