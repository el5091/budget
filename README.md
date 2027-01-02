# Budget tracker — your own installable app

A budget tracker that installs like an app on your iPhone and your PC, works offline, and syncs between them through **your own** free Supabase database. Everything is encrypted on your device with your passphrase before it leaves, so the database only ever holds scrambled data.

Setup takes about 30–45 minutes, once.

```
Your iPhone ─┐                                  ┌─ Your PC
 encrypted   │  sealed records only (ciphertext) │  encrypted
 local copy  ├────────► Supabase (yours) ◄───────┤  local copy
 + offline   │         one table, owner-only     │  + offline
```

## What's in this folder

| File | What it is |
|---|---|
| `src/`, `public/index.html` | The app, in TypeScript. `npm run build` turns it into the site in `dist/` |
| `public/fonts/` | The app's two fonts, bundled so nothing is requested from Google |
| `public/config.js` | Where your Supabase details go (step 3) |
| `public/supabase.js` | Supabase's sign-in and sync library, bundled so the app works offline |
| `src/pdf/` | Reads PDF bank statements on your device, with Mozilla's PDF.js (Apache 2.0 license) |
| `public/sw.js` | Lets the app open with no connection |
| `public/manifest.webmanifest`, `public/icons/` | App name and icons for your home screen and desktop |
| `supabase-setup.sql` | Creates the sync table and its privacy rules (step 2) |

---

## Step 1 — Create your Supabase project (5 min)

1. Go to **supabase.com** and sign up (free).
2. **New project.** Name it `budget`, set a strong database password (save it in your password manager; the app never uses it), pick the region closest to you (East US), and create it.
3. Wait a minute or two for it to finish setting up.

## Step 2 — Create the sync table (2 min)

1. In your project, open **SQL Editor** → **New query**.
2. Open `supabase-setup.sql` from this folder, copy all of it, paste it in, and press **Run**.
3. You should see "Success. No rows returned."

This creates one table and a rule that each signed-in account can only see and change its own rows. It's safe to run again.

## Step 3 — Connect the app to your project (3 min)

1. In Supabase, open **Project Settings → API Keys** (or the **Connect** button at the top of the project).
2. Copy your **Project URL** (looks like `https://abcd1234.supabase.co`) and your **Publishable key** (starts with `sb_publishable_`). If you only see a "Create new API keys" button, click it first.
3. Open `public/config.js` in any text editor and replace the two placeholders:

```js
window.BT_CONFIG = {
  supabaseUrl: 'https://abcd1234.supabase.co',
  supabaseKey: 'sb_publishable_...',
};
```

Both values are meant to be public. They only work together with the privacy rule from step 2, and your data is encrypted anyway. **Never** paste the *secret* key (`sb_secret_...`) anywhere in this app.

## Step 4 — Sign-in settings (2 min)

In Supabase, open **Authentication → Sign In / Providers**:

1. Under **Email**, turn **Confirm email** off and save, or leave it on if you go on to step 9. (It's only you, so there's no need for a confirmation email. If you leave it on, also set **Authentication → URL Configuration → Site URL** to your app's address from step 5, so the email link comes back to the app.)
2. You'll come back after step 6 to turn off new sign-ups.

## Step 5 — Put the app online with GitHub Pages (10 min)

1. Sign in at **github.com** → **New repository**. Name it `budget`, set it to **Public** (free GitHub Pages needs public; there's nothing private in these files), and create it.
2. Push this folder to it with Git or GitHub Desktop. (Leave out `node_modules` and `dist`; Git skips them by itself.)
3. Go to **Settings → Pages**. Under **Build and deployment**, set **Source: GitHub Actions**. Then open **Actions**, choose **Check and publish**, and press **Run workflow**. It tests the app and puts it online, which takes a few minutes.
4. When it finishes, **Settings → Pages** shows your address: `https://YOUR-USERNAME.github.io/budget/`. Open it to check. You should see the sign-in screen.

> Prefer something else? Run `npm ci` and `npm run build`, then drag the `dist` folder onto the "deploy" page of Netlify or Vercel. Any static host with HTTPS works.

## Step 6 — First run (5 min)

1. Open your app address.
2. Tap **New here? Create your account** (if you see **I have an invitation** instead, remove `inviteOnly` from `public/config.js` for now) and enter your email and an **sign-in password**. This is your sync login.
3. Create your **passphrase**. This encrypts your budget. Use at least 12 characters; **Suggest a strong one** makes one for you.
4. Answer two questions: what is in the account you spend from, and when your next payday is. You can skip both. Overview then names what is left to set up, one step at a time: savings, cards and loans, how you split your pay, and a backup.

**You'll have two different secrets.** Keep both in your password manager:

| | What it does | If you forget it |
|---|---|---|
| Sign-in password | Signs a device in to sync | Tap **Forgot your password?** for a code by email (after step 9), or reset it from Supabase (Authentication → Users) |
| Passphrase | Encrypts and decrypts your data | **Nobody can reset it for you.** After five entries or three days, the app asks you to make a **recovery key**; you can do it sooner in My account. Keep it on paper or in a password manager: it lets you set a new passphrase. Without one, your data can only be erased and started over, or restored from a backup made with a passphrase you remember |

Now go back to Supabase → **Authentication → Sign In / Providers** and turn **off "Allow new users to sign up"**, then save. This stops anyone who finds your app's address from creating an account on your database. They couldn't see your data anyway, but they could use up your free storage.

## Step 7 — Install it

**iPhone:** open your app address in **Safari** → tap **Share** → **Add to Home Screen** → **Add**. Open it from the new icon, sign in, enter your passphrase, and leave "Stay unlocked on this device" checked.

**PC (Chrome or Edge):** open your app address → click the **install icon** at the right end of the address bar (or menu **⋮ → Cast, save and share → Install page as app** in Chrome, **… → Apps → Install this site as an app** in Edge). It gets its own window, Start menu entry and taskbar icon.

## Step 8 — Bring over your data from the Claude version

1. In the **old tracker on Claude**, unlock it → **Backup & restore** → **Download backup**, or **Copy backup text** and paste it into a note.
2. In the **new app** → **My account** → **Your data** → **Backup & restore** → choose the file (or paste the text) → enter the passphrase you used **in the old tracker** → **Restore**.
3. Check that your accounts and balances look right. You can then stop using the Claude version.

## Step 9 — Invite other people (optional)

Each person gets their own account and their own encrypted budget. Nobody can see anyone else's, and neither can you.

1. **Update the database.** Run `supabase-setup.sql` again (step 2). It adds the storage limits and lets people delete their own account. Then run `supabase-separation-test.sql`: it should say `ALL 17 CHECKS PASSED`.
2. **Use your own email sender.** Supabase's built-in one only writes to your own team, two emails an hour. In **Authentication → Emails → SMTP Settings**, enter the details of an email service.
3. **Send codes, not links.** In **Authentication → Emails → Templates**, replace three templates with the files in `supabase/emails/`: *Invite user* (`invite.html`), *Reset password* (`reset-password.html`) and *Change email address* (`change-email.html`). A link would open in Safari instead of the installed app.
4. **Set your address** in **Authentication → URL Configuration → Site URL**. The invitation links to it.
5. In **Authentication → Sign In / Providers → Email**, check:
   - **Confirm email** is on, unlike in step 4. With it off, Supabase changes an email after only one of the two codes.
   - **Secure email change** is on, so a change needs a code from both addresses.
   - **Secure password change** is on.
   - **Require current password when updating** is off. The app checks the password itself, and with this on, invited people could not choose their first one.
   - **Email OTP expiration** is 3600 seconds. The app says codes last an hour.
   - **Allow new users to sign up** stays off.
6. In `public/config.js`, keep `inviteOnly: true` and set `accountsReady: true`. Until then the app hides invitations, **Forgot your password?**, **Change email** and **Delete account**, since they would not work yet.
7. To invite someone: **Authentication → Users → Add user → Send invitation**. They open the app, tap **I have an invitation**, and enter the code.

---

## Everyday use

- **Auto-lock:** the app asks for your passphrase after an hour unused. Change that per device in My account (the person icon, top right).
- **Offline:** everything works. The dot by the title shows "Offline · 3 changes waiting", and they upload automatically when you're back online.
- **Two devices editing the same entry at once:** the change that reaches the server last wins, and both devices end up matching.
- **Back up monthly:** Backup & restore → Download backup. Free Supabase projects have no automatic backups, so this file is your safety net.
- **Signing out** removes the app's copy from that device. Anything not yet synced is lost, and the button warns you first.

## Free plan notes

- **Pausing:** Supabase pauses free projects after about a week of low activity. Using the app every few days keeps it awake. If it does pause, the app keeps working offline. Open the Supabase dashboard, click **Resume project**, and everything syncs again. You'll get a warning email before a pause.
- **Limits:** a budget uses a tiny fraction of the free plan (500 MB database).

## Automatic share prices (optional)

The **Invest** tab works without this if you type prices in. To have them fetched for you:

1. Make a free account at [finnhub.io](https://finnhub.io/register) and copy the **API key** from its dashboard. The free plan is for personal use and allows 60 lookups a minute.
2. In Supabase, open **Edge Functions** → **Secrets**. Add `FINNHUB_KEY` with that key as the value, and save. Never put this key in the app, in GitHub or in a chat.
3. Go to **Edge Functions** → **Deploy a new function** → **Via Editor**. Name it exactly `prices`, replace everything in the editor with `supabase/functions/prices/index.ts`, and deploy. Leave JWT verification on.
4. Open the app → **Invest** → **Refresh prices**.

**Charts of past prices** need a second free key:

1. Make a free account at [twelvedata.com](https://twelvedata.com/register) and copy its **API key**. The free plan is for personal use only and allows 8 lookups a minute, so the first charts take a few minutes to fill.
2. In Supabase, add it under **Edge Functions** → **Secrets** as `TWELVEDATA_KEY`.

Crypto prices come from Coinbase and need no key.

If the file changes later, paste it in again: **Edge Functions** → `prices` → **Code**, then deploy.

Finnhub, Twelve Data and Coinbase see which ticker symbols were looked up, and Finnhub what was typed to find a stock, coming from Supabase. They never see you, your share counts or your balances. In your database they are stored encrypted, like everything else.

## Updating the app later

Push changes to `main`. GitHub checks them, and the app updates only if every check passes. Each device picks up the new version the next time it opens the app online. If an update changes `supabase.js`, the fonts or the icons, also change `VERSION` in `public/sw.js` (for example `bt-v4`) so devices refresh their offline copy.

## Troubleshooting

| You see | Do this |
|---|---|
| "This copy is not connected to a sync server yet" | `public/config.js` still has placeholders. Redo step 3 and push it. |
| "Sync paused — retrying" | Check you're online. If it stays, your Supabase project may be paused. Resume it in the dashboard. |
| Sign-in says "Email not confirmed" | Turn off **Confirm email** (step 4), or click the link in the confirmation email. |
| "That email or password is not right" | That's the sign-in password, not your passphrase. |
| The iPhone app asks you to sign in again after weeks unused | iPhone sometimes clears storage for apps not opened in a while. Sign in and enter your passphrase; your data comes back from sync. |

## What's private, exactly

- **Encrypted on your device before upload** (AES-256-GCM, with a key protected by your passphrase): every amount, name, account, note, date and setting.
- **Visible to the database:** your email, how many records you have, which list each belongs to (expenses, accounts, and so on), and when each was saved.
- **Never leaves your device:** your passphrase.
