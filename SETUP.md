# Setting up the leaderboards

The leaderboards use a free [Supabase](https://supabase.com) project. It stores each player's board name, level, how long they studied each day, and which groups they're in. Game progress itself stays in each player's browser.

This takes about 5 minutes and is done once, by one person.

1. **Create the project.**
   - Sign in at supabase.com.
   - Click **New project**, give it a name (for example, "hoursworn") and choose a region near your group.
   - The free plan is enough. Save the database password somewhere, though the game never needs it.
2. **Create the tables.**
   - Open **SQL Editor** and start a new query.
   - Paste in all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. It should say "Success. No rows returned".
3. **Turn off email confirmation.** Go to **Authentication → Sign In / Providers → Email** and switch off **Confirm email**.
   - This lets friends sign up with just an email and password, without waiting for a confirmation email.
   - Supabase's built-in email sender only allows a few emails an hour.
4. **Copy the connection details.** Go to **Project Settings → API Keys** and copy two things:
   - the **Project URL**, which looks like `https://abcdefghijkl.supabase.co`;
   - the **publishable key**, which starts with `sb_publishable_`.

   Paste them into [`mockup/config.js`](mockup/config.js), or send them to Claude to do it.
   - The publishable key is designed to be public, because it can only do what the database rules allow.
   - **Never** share the **secret** key (`sb_secret_…`) or the old `service_role` key.

5. **Style the password reset email (optional).** Go to **Authentication → Emails → Templates → Reset password**.
   - Set the subject to `Reset your Hoursworn password`.
   - Replace the message body with all of [`supabase/templates/recovery.html`](supabase/templates/recovery.html) and click **Save**.
   - Supabase fills in the reset link and the player's email itself.

After that, each player opens the game, scrolls down to **Leaderboard**, picks a board name, and signs up with an email and password.

## Groups

- Anyone can start a group from the Leaderboard (**+ Join or start a group**). It gets an invite code like `LIBRARY-7KQ2` and an invite link (the game's address with `?join=CODE` on the end).
- Friends join by opening the link, by typing the code when they sign up, or later with **Join with a code**. They see the group's name, size and owner before they join.
- A player can be in up to 20 groups, and a group holds up to 50 people. Each player can run up to 10 groups.
- The person who started a group can remove members, make a new code (the old code and link stop working), or delete the group. Everyone else can leave.

## The global board

- The **Global** tab lists the top 100 players by hours, plus you.
- It also shows where you stand this week as a percentage, and the typical week. Those count everyone, so one person logging huge hours barely moves them.
- Each player can switch off **Show my name on the global board**. They still see their own standing.

## What the database rules allow

- Only signed-in players can see anything.
- You can see your own data, and the name, level and daily hours of people who share a group with you. Strangers only appear on the global board, and only if they left their name switched on.
- Each player can only write their own name, level and daily hours.
- Groups can only be changed through the game's actions (create, join, leave, remove, new code, delete), which check who's asking.
- A day's total can't go above 12 hours, and it can only go up, never down. That means a second device with less time can't wipe out the first device's total.

## Already set up the old version?

Run all of [`supabase/schema.sql`](supabase/schema.sql) again in the SQL Editor. It keeps everyone's data, adds groups, and tightens who can read what. Until players join a group, their board shows only themselves and the Global tab.

Run it again after any update to this file too. The latest version adds each player's outfit (shown on the podium), "studying now" (shown only while the player's game has checked in during the last 5 minutes), hours today, and the Highest level tab. The page needs this version: an older database makes the leaderboard show an error.

## Putting the site online (Vercel)

The game is plain files in `mockup/` with no build step. Supabase does all the server work.

1. Push this repo to GitHub (a private repo is fine).
2. At vercel.com, sign in with GitHub, choose **Add New → Project** and import the repo.
   - Set **Root Directory** to `mockup`.
   - Leave **Framework Preset** as "Other" and the build command empty.
3. Click **Deploy**. Every later push to `main` goes live by itself; other branches get their own preview link.
4. Add the domain under **Project → Settings → Domains** (for example `hoursworn.com`).
5. In Supabase, go to **Authentication → URL Configuration** and set **Site URL** to the site's address.

`mockup/vercel.json` sets caching for the large Python runner files and art, plus basic security headers.
While Hoursworn is invite-only, `mockup/robots.txt` and a `noindex` header keep it out of search results.
To open it up later, delete the two lines in `robots.txt` and the `X-Robots-Tag` header in `vercel.json`.
