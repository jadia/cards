# CLAUDE.md

A small private web page, hosted on GitHub Pages and locked with a password. One person uses it, mostly on a phone. This repo is public, so everything in it can be read by anyone. The page itself is here only in encrypted form.

Address once Pages is on: https://jadia.dev/cards/. The user site `jadia/jadia.github.io` owns the domain `jadia.dev`, so every project repo with Pages appears at `jadia.dev/<repo>/`. No DNS or Cloudflare change is needed, and this project never needs a change in the `jadia.github.io` repo.

## Rules that must not be broken

1. **Never commit the readable page.** `page.html` is git-ignored. Don't force-add it, rename it, or paste parts of it into another file.
2. **Never reveal what the page is about** in this repo: no names, brands, amounts or topics from it in code, docs, commit messages, branch names, issues, pull requests or workflow output. Say "the page".
3. **The owner may give you the password, and then you may use it.** They prefer that to handing over files. Use it only with `tools/lock.mjs` for this page. Keep it only in `.password`, which git ignores. Never put it in code, docs, commit messages, workflow inputs, logs or your replies.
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

The private key is there so that the page can be updated without the password. `encrypt` needs only the public key. Opening the page needs the password.

"Keep this device unlocked" saves the password key, never the password, in the browser's local storage as `cardsKey`. The "Lock this page" button at the bottom of the open page removes it. Changing the password locks every device again.

Pages serves the `master` branch as it is. There is no deploy workflow, because the browser does the unlocking.

## First setup (the owner's steps)

1. **Settings > Secrets and variables > Actions > New repository secret.** Name `CARDS_PASSWORD`, at least 8 characters. Longer is safer: four or more random words, used nowhere else, is best.
2. **Actions > Set password > Run workflow.** It makes the two files in `keys/` and commits them.
3. `git pull`, put `page.html` in the folder, run `node tools/lock.mjs encrypt`, then commit `page.enc.json`.
4. Make the repo public: **Settings > General > Danger Zone > Change visibility**. Free GitHub accounts need this for Pages.
5. **Settings > Pages > Deploy from a branch > `master`, `/ (root)`.**

## Common tasks

**Who can do what**

| Task | An agent alone | Needs the owner |
|---|---|---|
| Change the page | Yes, with the password or a current `page.html` | To give you one of the two, once |
| Change the lock screen, tools or docs | Yes | |
| Change the password | Yes, with the current and the new password | To give you both, or to do it on GitHub |
| Make the repo public or private, turn Pages on or off, edit the About box | Only with admin access and the owner's yes | Otherwise the owner |

**Change the page**

You need the readable `page.html` first. Use the first of these that fits:

1. **The password (preferred).** If `.password` is there, go on. If not, ask the owner for the password and save it as one line in `.password`. `decrypt` then writes the current `page.html` by itself. The file stays, so nobody has to give it again on that computer.
2. **A `page.html` from the owner.** Put it in the folder and skip `decrypt`. Ask whether it's the latest version, because `encrypt` replaces the live page with it.
3. **The owner's own terminal.** If you can't or won't handle a password, ask them to run `decrypt` and type it there.

```bash
git pull                        # always first: the public key changes with the password
node tools/lock.mjs decrypt     # uses .password, or asks. It overwrites page.html
# edit page.html
node tools/lock.mjs encrypt     # needs no password
git add page.enc.json && git commit -m "feat: update the page" && git push
```

Every `encrypt` gives a different file, even with no change, because the page key is new each time. If git reports a conflict in `page.enc.json`, don't merge it: take the remote version, check that `page.html` has both changes, and run `encrypt` again. The page's own editing notes are in a comment at the top of `page.html`.

On a shared or cloud computer, delete `.password` and `page.html` when you're done. On the owner's own laptop, leave them.

**Change the password, on the owner's computer**

With the current password in `.password` and the new one from the owner:

```bash
git pull
CARDS_PASSWORD='the new one' node tools/lock.mjs setup    # also updates .password
git add keys page.enc.json && git commit -m "chore: update the lock" && git push
gh secret set CARDS_PASSWORD < .password                  # keeps the copy on GitHub the same
```

If `gh` isn't there, ask the owner to update the `CARDS_PASSWORD` secret on GitHub. The page works either way. Only the workflow uses the secret.

**Change the password, on GitHub**

This way needs no computer and no agent sees a password. The owner does steps 1, 2 and 5.

1. **Settings > Secrets and variables > Actions:** add `CARDS_PASSWORD_OLD` with the current password.
2. Edit `CARDS_PASSWORD` and enter the new one, at least 8 characters.
3. **Actions > Set password > Run workflow.** An agent can start it too:
   `gh api -X POST repos/jadia/cards/actions/workflows/set-password.yml/dispatches -f ref=master`
4. Check that the run is green and that it committed new files in `keys/` and a new `page.enc.json`. The owner then unlocks the page with the new password.
5. Delete the `CARDS_PASSWORD_OLD` secret.

What `setup` does in both cases: it opens the page in memory with the old password, makes a **new key pair**, locks the page with it and wraps the new private key with the new password. It has to be a new pair. The old private key file stays in git history, so if the pair were kept, the old password would open every later version as well.

A failed run changes nothing. The messages mean:

| Message | Fix |
|---|---|
| The CARDS_PASSWORD secret is missing | Save it, with exactly that name |
| CARDS_PASSWORD is too short | Use at least 8 characters |
| This is a new password. Put the current one in CARDS_PASSWORD_OLD | Step 1 was skipped, or the old password has a typo |
| This password already opens the page | `CARDS_PASSWORD` wasn't changed |
| The page was locked with other keys | Someone ran `encrypt` without `git pull`. Pull, then `encrypt` again from `page.html` |

After a change, every other clone needs a `git pull` before the next `encrypt`. A page locked with the old public key can't be opened.

**Forgotten password:** nobody can recover it. The owner saves a new `CARDS_PASSWORD`. Delete the `keys` folder, commit and push, run the workflow, `git pull`, then `encrypt` from a saved `page.html` and push. Without a saved `page.html` the page is lost.

**Leaked password:** change it as above. Versions from before the change stay readable to anyone who has the old password, because git history keeps them. Tell the owner so.

**Take the page offline:** the owner unpublishes it under **Settings > Pages**, or makes the repo private.

**Lock another page:** copy the repo without `keys/` and `page.enc.json`, change the repo name in the docs, give `cardsKey` in `index.html` another name (all pages on `jadia.dev` share one storage), and follow "First setup".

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
