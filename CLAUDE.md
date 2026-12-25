# CLAUDE.md

A small private web page, hosted on GitHub Pages and locked with a password. One person uses it, mostly on a phone. This repo is public, so everything in it can be read by anyone. The page itself is here only in encrypted form.

Address once Pages is on: https://jadia.dev/cards/. The user site `jadia/jadia.github.io` owns the domain `jadia.dev`, so every project repo with Pages appears at `jadia.dev/<repo>/`. No DNS or Cloudflare change is needed, and this project never needs a change in the `jadia.github.io` repo.

## Rules that must not be broken

1. **Never commit the readable page.** `page.html` is git-ignored. Don't force-add it, rename it, or paste parts of it into another file.
2. **Never reveal what the page is about** in this repo: no names, brands, amounts or topics from it in code, docs, commit messages, branch names, issues, pull requests or workflow output. Say "the page".
3. **Never ask for, type, print or store the password.** The owner enters it on GitHub or in their own terminal.
4. Don't add analytics, third-party scripts or outside requests to `index.html`. Anything running there could read the password.
5. No build step and no packages. Plain HTML, CSS, JavaScript and Node's own modules.

## Files

| File | What it is |
|---|---|
| `index.html` | The lock screen. Asks for the password, decrypts the page in the browser and shows it |
| `page.enc.json` | The page, encrypted. Made by `encrypt` |
| `keys/public.json` | Public key. Anyone can use it to lock a new version of the page, nobody can open one with it |
| `keys/private.enc.json` | Private key, itself encrypted with the password |
| `tools/lock.mjs` | `setup`, `encrypt` and `decrypt` |
| `.github/workflows/set-password.yml` | Runs `setup` with the password from the repo's secrets |
| `page.html` | The readable page. Only ever on your own machine |

## How the lock works

```
password --PBKDF2, 1,000,000 rounds--> password key --AES-GCM--> private key
private key --RSA-OAEP 3072--> page key --AES-GCM 256--> page
```

There are two layers so that the page can be updated without the password. `encrypt` needs only the public key. Opening the page needs the password.

"Keep this device unlocked" saves the password key, never the password, in the browser's local storage as `cardsKey`. The "Lock this page" button at the bottom of the open page removes it. Changing the password locks every device again.

Pages serves the `master` branch as it is. There is no deploy workflow, because the browser does the unlocking.

## First setup (the owner's steps)

1. **Settings > Secrets and variables > Actions > New repository secret.** Name `CARDS_PASSWORD`, at least 8 characters. Longer is safer: four or more random words, used nowhere else, is best.
2. **Actions > Set password > Run workflow.** It commits the two files in `keys/`.
3. `git pull`, put `page.html` in the folder, run `node tools/lock.mjs encrypt`, then commit `page.enc.json`.
4. Make the repo public: **Settings > General > Danger Zone > Change visibility**. Free GitHub accounts need this for Pages.
5. **Settings > Pages > Deploy from a branch > `master`, `/ (root)`.**

## Common tasks

**Change the page**

```bash
git pull
node tools/lock.mjs decrypt     # the owner types the password; skip if page.html is already there and current
# edit page.html
node tools/lock.mjs encrypt
git add page.enc.json && git commit -m "feat: update the page" && git push
```

Every `encrypt` gives a different file, even with no change, because the page key is new each time. The page's own editing notes are in a comment at the top of `page.html`.

**Change the password**

1. Save the current password as the secret `CARDS_PASSWORD_OLD` and the new one as `CARDS_PASSWORD`.
2. Run the **Set password** workflow, then delete `CARDS_PASSWORD_OLD`.

The page doesn't have to be encrypted again. If someone may have learned the old password, this isn't enough, because old copies in git history still open with it. Then delete `keys/`, run the workflow and `encrypt` again, and treat the old version as seen.

**Forgotten password:** nobody can recover it. Delete `keys/`, save a new password, run the workflow, and encrypt from a saved `page.html`.

**Test on your machine:** `python3 -m http.server`, then open http://localhost:8000. Opening the file directly doesn't work, because browsers block `fetch` there.

## Check before every push

- `git status` doesn't list `page.html`.
- `git diff --cached` shows no word from the page.
- After a push, open the site in a private window. The lock screen appears, a wrong password is refused, and the page's source shows nothing readable.

## Limits to know

- Anyone can download the encrypted files and guess passwords for as long as they like. The length of the password is what protects the page.
- Scripts on other pages of `jadia.dev` share the same local storage and could read `cardsKey` on a device that stays unlocked. The blog loads outside scripts, so untick "Keep this device unlocked" if that matters.
- The lock protects the page, not the fact that it exists. The lock screen asks search engines not to list it.

## Design

Light mode only, even on a phone in dark mode. Yellow `#ffd84a` for the main button, neon pink `#ff2d95` in small touches, dark text `#101418`. Mobile first: touch targets of at least 44px, inputs of at least 16px so that phones don't zoom in, and no sideways scrolling.
