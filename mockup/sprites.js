// Animated hero sprites for the page (podium, hero card, wardrobe, shop). Pure CSS: each outfit's idle sheet
// scrolls with steps(). Load after items.js.
(() => {
  const css = [];
  for (const o of ITEMS.OUTFITS) {
    const file = o.anims.idle[0], n = o.anims.idle[1];
    css.push(`@keyframes idle-${o.id}{to{background-position-x:calc(var(--fw) * -${n})}}`);
    css.push(`.spr-${o.id}{background-image:url(assets/${o.dir}/${file}.png);animation:idle-${o.id} ${(n / 10).toFixed(2)}s steps(${n}) infinite}`);
    // fighting: the attack swing on a loop, shown for players who are studying right now
    const [af, an] = o.anims.attack1;
    css.push(`@keyframes fight-${o.id}{to{background-position-x:calc(var(--fw) * -${an})}}`);
    css.push(`.spr-${o.id}.fight{background-image:url(assets/${o.dir}/${af}.png);animation:fight-${o.id} ${(an / 9).toFixed(2)}s steps(${an}) infinite}`);
  }
  // pets: the same idea, scaled by --s
  for (const p of ITEMS.PETS) {
    css.push(`@keyframes pet-${p.id}{to{background-position-x:calc(var(--s) * ${-p.n * p.fw}px)}}`);
    css.push(`.pet-${p.id}{background-image:url(assets/pets/${p.file}.png);width:calc(var(--s) * ${p.fw}px);height:calc(var(--s) * ${p.fh}px);background-size:calc(var(--s) * ${p.sheet[0]}px) calc(var(--s) * ${p.sheet[1]}px);background-position-y:calc(var(--s) * ${-p.row * p.fh}px);animation:pet-${p.id} ${(p.n / p.fps).toFixed(2)}s steps(${p.n}) infinite}`);
  }
  css.push('@media (prefers-reduced-motion: reduce){.spr,.pet{animation:none!important}}');
  const st = document.createElement('style'); st.textContent = css.join('\n'); document.head.appendChild(st);

  // A hero standing (or, with `fight`, swinging) in a box `w` × `h` px with its feet `ground` px above the bottom. `size` is how tall the default
  // figure should look (about 55 px of sprite at scale 1); other outfits are scaled to match.
  window.heroSprite = (outfit, { w = 200, h = 170, ground = 6, size = 2, dye = 'none', flip = false, fight = false } = {}) => {
    const o = ITEMS.OUTFITS.find(x => x.id === outfit) || ITEMS.OUTFITS[0];
    const sc = size * o.scale / 3.4, fw = o.fw * sc, fh = o.fh * sc;
    const body = (flip ? o.fw - o.cx : o.cx) * sc, top = h - ground - o.foot * sc;   // left is from the box's center, so a squeezed box stays centered
    const filter = (ITEMS.DYES.find(d => d.id === dye) || {}).filter || '';
    return `<span class="spr-box" style="width:${w}px;height:${h}px"><span class="spr spr-${o.id}${fight ? ' fight' : ''}" style="--fw:${fw}px;width:${fw}px;height:${fh}px;left:calc(50% - ${body}px);top:${top}px;background-size:auto ${fh}px;${filter ? `filter:${filter};` : ''}${flip ? 'transform:scaleX(-1);' : ''}"></span></span>`;
  };

  // A pet in a box about `size` px tall (the size a 32 px pet is drawn; bigger sheets are scaled to match).
  // `unknown` draws it as a dark silhouette, for wild pets not met yet.
  // `w` sets the box width (default 1.4 × size); `flip` turns it to face left.
  window.petHtml = (id, { size = 96, unknown = false, w = 0, flip = false } = {}) => {
    const p = ITEMS.PETS.find(x => x.id === id); if (!p) return '';
    const s = size / 96 * Math.min(3.5, 96 / p.fh), cx = (flip ? p.fw - (p.cx ?? p.fw / 2) : (p.cx ?? p.fw / 2)) * s;
    return `<span class="pet-box" style="width:${Math.round(w || size * 1.4)}px;height:${Math.round(size * (p.fly ? 1.25 : 1))}px"><span class="pet pet-${p.id}${unknown ? ' unknown' : ''}${p.fly ? ' fly' : ''}" style="--s:${s};left:calc(50% - ${cx}px)${flip ? ';transform:scaleX(-1)' : ''}"></span></span>`;
  };
})();
