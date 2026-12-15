<p align="center">
  <img src="docs/readme/banner.svg" alt="Heroes of Hoursworn facing goblins, a mushroom, a flying eye and the Evil Wizard in the Hollowroot Forest" width="100%">
</p>

<h1 align="center">⚔️ Hoursworn</h1>

<p align="center">
  <b>A focus timer with a hero attached.</b><br>
  Start the timer when you work. Your hero fights while you do.<br>
  Work alongside friends and see who puts in the hours.
</p>

<p align="center">
  <a href="https://www.hoursworn.com"><b>▶ Play it at hoursworn.com</b></a>
  &nbsp;·&nbsp; <a href="#-run-it-on-your-computer">Run it yourself</a>
  &nbsp;·&nbsp; <a href="#-host-your-own-copy">Host your own copy</a>
</p>

---

## 🕯️ What it is

Hoursworn is an idle RPG that only moves while you're working.

1. **Start a work session** and give it a name ("thesis", "leetcode", "taxes").
2. **Your hero fights on its own** through four zones of monsters while the timer runs. Kills give gold, XP and the odd piece of gear.
3. **Stop or pause** when you take a break. Gear, stats and outfits make the hero stronger, but none of them add hours.
4. **The leaderboard counts hours worked, nothing else.** You can't buy your way up it, so it stays about who actually put the time in.

It's plain HTML, CSS and JavaScript with no build step. Progress saves in the browser, and an optional free [Supabase](https://supabase.com) project adds accounts, leaderboards, groups, duels and a cloud save.

## ✨ What's in it

| | |
|---|---|
| 🗡️ **Idle battles** | Four zones (Hollowroot Forest, Mistcliff Coast, Lantern Town, Ashen Graveyard) with waves of monsters and a boss. |
| 📈 **Levels and stats** | Level up from the time you put in and spend points on Strength, Agility, Vitality and Luck. Prestige opens at level 25. |
| 🛡️ **Gear** | A shop with stock that changes every day, monster drops, mystery packs, and merging two of the same piece into a stronger one (up to +5). |
| 👘 **Outfits** | Bought, earned from hours, streaks, duels or weekly wins, dropped by monsters, or found as secrets. Each one gives a small perk. |
| 🐈 **Pets** | Companions that fill a gold pouch while you work. Some are wild in a zone and some are secret. |
| 🏟️ **The Arena** | Something to do on a break. You control your hero against endless waves. Break time is earned by working: 5 minutes per 25 worked. |
| 🏆 **Leaderboards** | Weekly, all-time and highest-level boards, a global board, and private groups with invite codes. |
| ⚔️ **Duels** | Challenge a friend to out-work you on a given day, with gold or an item at stake. |
| 🏅 **Badges and profiles** | Milestones for hours, streaks, bosses and drops, shown on a profile with a wallpaper and your companion. |
| 🧩 **Coding problems** | Optional bonus XP for solving problems in Python or JavaScript, run right in the browser. |
| 🤫 **Secrets** | Some outfits and pets only appear when you name a work session the right word. Try a few. |

### The wardrobe

<img src="docs/readme/wardrobe.svg" alt="Every outfit: Wanderer, Sellsword, Hero Knight, Ronin, The King, The Queen, Huntress, Wandering Monk, Warlock, Archmage, Blue Witch and the monster skins" width="100%">

### The bestiary

<img src="docs/readme/bestiary.svg" alt="Mushroom, Goblin, Skeleton, Flying Eye and the Evil Wizard boss in the Ashen Graveyard" width="100%">

### The companions

<img src="docs/readme/pets.svg" alt="All the pets, from Ginger the cat to the Burger" width="100%">

---

## 💻 Run it on your computer

You need nothing but Python 3 (already on macOS and most Linux), or any other static file server.

```bash
git clone https://github.com/logcho/gamify.git
```

```bash
cd gamify
```

```bash
python3 -m http.server 8766 --directory mockup
```

Then open <http://localhost:8766>.

- The game works on its own like this. Your hero saves in the browser's local storage.
- Accounts, leaderboards, groups, duels and the cloud save talk to the Supabase project named in [`mockup/config.js`](mockup/config.js). Point that at your own project (see below) before you invite anyone.
- Opening `index.html` straight from disk (`file://`) won't work, because browsers block some of what the game loads. Use a server like the one above.

## 🌍 Host your own copy

If hoursworn.com ever goes away, anyone can bring it back. Fork the repo and follow these steps. It takes about 15 minutes, and both services have free plans that are enough for a group of friends.

### 1. The database (Supabase)

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, paste all of [`supabase/schema.sql`](supabase/schema.sql) and run it. It builds every table, rule and function the game uses. It's safe to run again, and you run it again after every update to the file.
3. Under **Authentication → Sign In / Providers → Email**, turn off **Confirm email**, so friends can sign up with just an email and password.
4. From **Project Settings → API Keys**, copy the **Project URL** and the **publishable key** (`sb_publishable_…`) into [`mockup/config.js`](mockup/config.js).

> [!CAUTION]
> Only the *publishable* key goes in `config.js`. It's meant to be public, because the database rules decide what it can do. Never put the **secret** key (`sb_secret_…`) or the old `service_role` key anywhere in this repo.

[`SETUP.md`](SETUP.md) covers each step in more detail, including the styled password reset email and exactly what the database rules allow.

If you use the Supabase CLI, step 2 can also be done from a terminal once the project is linked:

```bash
supabase db query --linked -f supabase/schema.sql
```

### 2. The website (Vercel, or any static host)

The site is just the files in `mockup/`, so any static host works: Vercel, Netlify, Cloudflare Pages or GitHub Pages.

On **Vercel**, which is how hoursworn.com runs:

1. At [vercel.com](https://vercel.com), choose **Add New → Project** and import your fork.
2. Set **Root Directory** to `mockup`. Leave the framework as **Other** and the build command empty.
3. Click **Deploy**. Every push to `main` then goes live by itself, and other branches get preview links.
4. Optionally, add your own domain under **Settings → Domains**.
5. Back in Supabase, set **Authentication → URL Configuration → Site URL** to your site's address, so password reset links point to it.

[`mockup/vercel.json`](mockup/vercel.json) sets caching and security headers.

> [!NOTE]
> The site is set to stay out of search engines. To list it publicly, delete the two lines in [`mockup/robots.txt`](mockup/robots.txt) and the `X-Robots-Tag` header in `vercel.json`.

### 3. Keeping it updated

- **Code changes:** push to `main`. There's no build step, so what's in `mockup/` is what's served.
- **Database changes:** whenever `supabase/schema.sql` changes, run it again. It keeps everyone's data.
- **README pictures:** after changing outfits, pets or monsters, rebuild them with `node docs/make-readme-art.mjs`. It reads the game's own sprite sheets.

---

## 🗺️ How it fits together

```
 Browser (mockup/)                                   Supabase (supabase/schema.sql)
 ┌─────────────────────────────────────┐             ┌──────────────────────────────┐
 │ game.js      timer, battles, save   │  hours,     │ profiles     name, level,    │
 │ items.js     gear, outfits, pets    │  level,     │              outfit, badges  │
 │ arena.js     break-time Arena       │  looks ───► │ study_days   seconds per day │
 │ app.js       screens: shop, bag...  │             │ groups       invite codes    │
 │ leaderboard.js / duels.js / profile │ ◄─── boards │ duels        day-long duels  │
 │ cloudsave.js copies the hero ───────┼────────────►│ heroes       cloud save      │
 └─────────────────────────────────────┘             └──────────────────────────────┘
   saves to localStorage                               all access goes through
   (works offline, no account needed)                  row-level rules and functions
```

| Path | What's there |
|---|---|
| `mockup/` | The whole site. `index.html` is the app; `code.html` is the coding problem page. |
| `mockup/assets/` | Sprites, backgrounds and icons. See the credits below. |
| `mockup/vendor/` | CodeMirror and Pyodide, copied in so the site doesn't depend on a CDN. |
| `supabase/schema.sql` | Every table, rule and function. Run it to set up or update. |
| `supabase/templates/` | The password reset email. |
| `docs/` | The README pictures and the script that makes them. |

## 🎨 Credits

The art is by generous pixel artists, mostly **[Luiz Melo](https://luizmelo.itch.io)** (heroes, monsters and the boss, CC0), **[Luis Zuno / ansimuz](https://opengameart.org/users/ansimuz)** (backgrounds, CC0), **[CazBee](https://caz-bee.itch.io)** (pets), **9E0** and **CreativeKind** (secret outfits), Henrique Lazarini (item icons, CC0) and game-icons.net (skill icons, CC-BY 3.0).

Every pack and its licence is listed in [`mockup/CREDITS.md`](mockup/CREDITS.md).

> [!IMPORTANT]
> Not every pack is CC0. The Meow Knight (9E0) and Necromancer (CreativeKind) packs are free to use in a game but not to pass around on their own. If you host a copy, download those packs from their creators' pages, or remove those two outfits.

<p align="center"><sub>Made for people who'd rather be working, and for the heroes who fight while they do.</sub></p>
