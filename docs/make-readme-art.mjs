// Builds the animated pictures in docs/readme/ from the game's own sprite sheets.
// Each picture is one SVG with the sheets inlined, so it plays on GitHub with no other files.
// Run from the repo root after changing outfits, pets or monsters:  node docs/make-readme-art.mjs
import fs from 'node:fs';
import vm from 'node:vm';

const A = 'mockup/assets/';
const OUT = 'docs/readme/';
fs.mkdirSync(OUT, { recursive: true });

// The game's catalog (outfits, pets), read straight from items.js.
const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync("mockup/items.js", "utf8"), ctx);
const IT = ctx.window.ITEMS;
if (!IT || !IT.OUTFITS) throw new Error('Could not read OUTFITS from items.js');

// Not shown here: these packs' licences don't allow passing the art around outside the game.
const SKIP = new Set(['meowknight', 'necromancer']);

const MON = {
  mushroom: { file: 'monsters/mushroom/idle', n: 4, scale: 3.7, foot: 100, name: 'Mushroom' },
  goblin: { file: 'monsters/goblin/idle', n: 4, scale: 3.7, foot: 100, name: 'Goblin' },
  skeleton: { file: 'monsters/skeleton/idle', n: 4, scale: 3.7, foot: 100, name: 'Skeleton' },
  flying_eye: { file: 'monsters/flying_eye/flight', n: 8, scale: 3.5, foot: 112, name: 'Flying Eye', hover: 70 },
  boss: { file: 'boss/idle', n: 8, scale: 3.4, foot: 104, name: 'Evil Wizard' },
};

const size = f => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function Picture(w, h) {
  const defs = new Map(), body = [];
  const sheet = file => {
    if (!defs.has(file)) {
      const [sw, sh] = size(A + file + '.png'), id = 's' + defs.size;
      defs.set(file, { id, sw, sh, tag: `<image id="${id}" width="${sw}" height="${sh}" href="data:image/png;base64,${fs.readFileSync(A + file + '.png').toString('base64')}"/>` });
    }
    return defs.get(file);
  };
  return {
    add(s) { body.push(s); },
    // A looping sprite: its body's centre (cx, in sheet pixels) lands on x, its feet (foot) on groundY.
    sprite({ file, fw, fh, n, fps = 8, cx = fw / 2, foot = fh, s = 1, x, groundY, flip = false, row = 0, shadow = true }) {
      const d = sheet(file), W = fw * s, H = fh * s;
      const left = flip ? x - (fw - cx) * s : x - cx * s, top = groundY - foot * s;
      const frames = Array.from({ length: n }, (_, i) => -i * fw).join(';');
      if (shadow) body.push(`<ellipse cx="${x}" cy="${groundY + 2}" rx="${Math.max(14, 0.16 * W)}" ry="7" fill="#000" opacity=".35"/>`);
      body.push(`<svg x="${left}" y="${top}" width="${W}" height="${H}" viewBox="0 0 ${fw} ${fh}" overflow="hidden">` +
        `<g${flip ? ` transform="translate(${fw},0) scale(-1,1)"` : ''}><use href="#${d.id}" y="${-row * fh}">` +
        `<animate attributeName="x" values="${frames}" dur="${(n / fps).toFixed(3)}s" calcMode="discrete" repeatCount="indefinite"/></use></g></svg>`);
    },
    // A background layer stretched to the picture's height and tiled across.
    layer(file, y = 0, scale) {
      const d = sheet(file), lw = d.sw * scale;
      for (let x = 0; x < w; x += lw) body.push(`<use href="#${d.id}" transform="translate(${x.toFixed(1)},${y}) scale(${scale})"/>`);
    },
    save(name) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="image-rendering:optimizeSpeed;image-rendering:pixelated">` +
        `<defs>${[...defs.values()].map(d => d.tag).join('')}</defs>` +
        `<clipPath id="frame"><rect width="${w}" height="${h}" rx="14"/></clipPath><g clip-path="url(#frame)">${body.join('')}</g></svg>`;
      fs.writeFileSync(OUT + name, svg);
      console.log(OUT + name, (svg.length / 1024).toFixed(0) + ' KB');
    },
  };
}

const outfit = id => IT.OUTFITS.find(o => o.id === id);
const heroSprite = (o, x, groundY, k = 1, flip = false) => ({
  file: o.dir + '/' + o.anims.idle[0], fw: o.fw, fh: o.fh, n: o.anims.idle[1], fps: 9, cx: o.cx, foot: o.foot, s: o.scale * k, x, groundY, flip,
});
const monSprite = (id, x, groundY, k = 1) => { const m = MON[id]; return { file: m.file, fw: 150, fh: 150, n: m.n, fps: 8, cx: 75, foot: m.foot, s: m.scale * k, x, groundY: groundY - (m.hover || 0) * k, flip: true, shadow: !m.hover }; };
const petSprite = (p, x, groundY, s) => ({ file: 'pets/' + p.file, fw: p.fw, fh: p.fh, n: p.n, fps: p.fps, cx: p.cx || p.fw / 2, foot: p.fh, s, x, groundY: groundY - (p.fly ? 30 : 0), row: p.row, shadow: !p.fly });
const label = (pic, x, y, text, sub) => {
  pic.add(`<text x="${x}" y="${y}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="17" fill="#ece7dc" stroke="#0d0e13" stroke-width="4" paint-order="stroke">${esc(text)}</text>`);
  if (sub) pic.add(`<text x="${x}" y="${y + 19}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="12" fill="#d8b768" stroke="#0d0e13" stroke-width="3" paint-order="stroke">${esc(sub)}</text>`);
};

// 1. Banner: heroes facing the monsters in the Hollowroot Forest.
{
  const W = 1280, H = 420, G = H - 58, pic = Picture(W, H), sc = H / 160;
  for (const l of ['forest/parallax-forest-back-trees', 'forest/parallax-forest-lights', 'forest/parallax-forest-middle-trees', 'forest/parallax-forest-front-trees']) pic.layer('bg/' + l, 0, sc);
  pic.add(`<rect width="${W}" height="${H}" fill="url(#fade)"/><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0e13" stop-opacity=".55"/><stop offset=".35" stop-color="#0d0e13" stop-opacity="0"/></linearGradient></defs>`);
  const team = [['archmage', 120], ['huntress', 255], ['wanderer', 390], ['knight', 520]];
  for (const [id, x] of team) pic.sprite(heroSprite(outfit(id), x, G, 0.8));
  pic.sprite(petSprite(IT.PETS.find(p => p.id === 'kitty'), 600, G, 2.6));
  pic.sprite(monSprite('flying_eye', 800, G, 0.8));
  pic.sprite(monSprite('goblin', 900, G, 0.8));
  pic.sprite(monSprite('mushroom', 1010, G, 0.8));
  pic.sprite(monSprite('boss', 1150, G, 0.85));
  pic.save('banner.svg');
}

// 2. Wardrobe: every outfit that can be shown, with how to get it.
{
  const list = IT.OUTFITS.filter(o => !SKIP.has(o.id)), cols = 5, cw = 230, ch = 230, gap = 14;
  const rows = Math.ceil(list.length / cols), W = cols * cw + (cols + 1) * gap, H = rows * ch + (rows + 1) * gap, pic = Picture(W, H);
  pic.add(`<rect width="${W}" height="${H}" fill="#0d0e13"/>`);
  list.forEach((o, i) => {
    const x0 = gap + (i % cols) * (cw + gap), y0 = gap + Math.floor(i / cols) * (ch + gap), G = y0 + 168;
    const tag = o.secret ? 'Secret' : o.drop ? 'Monster drop' : o.earn ? 'Earned' : o.price ? `${o.price.toLocaleString('en-US')} gold` : 'Starting look';
    pic.add(`<rect x="${x0}" y="${y0}" width="${cw}" height="${ch}" rx="12" fill="#16171e" stroke="${o.secret ? '#7d5fb0' : o.drop ? '#8a4a45' : o.earn ? '#8a6d35' : '#2c2e3a'}" stroke-width="1.5"/>`);
    pic.add(`<svg x="${x0}" y="${y0}" width="${cw}" height="${ch}" overflow="hidden">`);
    pic.sprite(heroSprite(o, cw / 2, 168, 0.74));
    pic.add(`</svg>`);
    label(pic, x0 + cw / 2, G + 34, o.name, tag);
  });
  pic.save('wardrobe.svg');
}

// 3. Bestiary: the monsters of the four zones and the boss, in the Ashen Graveyard.
{
  const W = 1280, H = 380, G = H - 70, pic = Picture(W, H), sc = H / 224;
  for (const l of ['cemetery/bg-moon', 'cemetery/bg-mountains', 'cemetery/bg-graveyard']) pic.layer('bg/' + l, 0, sc);
  pic.add(`<rect y="${G + 4}" width="${W}" height="${H - G}" fill="#0d0e13" opacity=".55"/>`);
  const mons = [['mushroom', 170], ['goblin', 410], ['skeleton', 650], ['flying_eye', 880], ['boss', 1110]];
  for (const [id, x] of mons) { pic.sprite(monSprite(id, x, G, 0.7)); label(pic, x, G + 32, MON[id].name, id === 'boss' ? 'Zone boss' : null); }
  pic.save('bestiary.svg');
}

// 4. Pets: every companion, on a strip of grass.
{
  const list = IT.PETS, W = 1280, H = 230, G = 140, pic = Picture(W, H), step = W / list.length;
  pic.add(`<rect width="${W}" height="${H}" fill="#16171e"/><rect y="${G}" width="${W}" height="${H - G}" fill="#1e2b22"/><rect y="${G}" width="${W}" height="5" fill="#5e8f3e"/>`);
  list.forEach((p, i) => {
    const x = step * (i + 0.5), s = 3 * 32 / Math.max(p.fw * 0.75, p.fh, 32);
    pic.sprite(petSprite(p, x, G, s));
    pic.add(`<text x="${x}" y="${G + 34 + (i % 2) * 22}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="12" fill="#d8d2c6">${esc(p.name)}</text>`);
  });
  pic.save('pets.svg');
}
