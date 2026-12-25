# cards

A private web page on a public host. The page lives in this public repo and on GitHub Pages, but only as scrambled text. Your browser turns it back into a page after you type the password.

**Live:** https://jadia.dev/cards/

There is no server, no login service, no framework and no package to install. It is one HTML file, one Node script and the encryption that is already built into every modern browser.

## The idea in one minute

A normal password page has a server that checks the password and then decides whether to send the page. GitHub Pages can't do that. It gives every file to everyone.

So nothing here is hidden behind a check. The page is **encrypted**, and the password is what the decryption key is made from. Anyone can download the files, but without the password they are noise. There is no "if the password is correct" line to skip or edit, because the page simply isn't there until the maths works out.

## How the scrambling works

There are three locks, one inside the other. Each one protects the key to the next.

```mermaid
flowchart TB
    P([Password]) -->|"PBKDF2<br/>1,000,000 rounds"| A[Password key]
    A -->|AES-GCM opens| B[Private key]
    B -->|RSA-OAEP opens| C[Page key]
    C -->|AES-GCM opens| D([The page])
```

### Step 1: turn the password into a key

Encryption needs a key of 256 random-looking bits, and a password isn't that. **PBKDF2** makes one from it by hashing the password with SHA-256 one million times in a row.

- **Why a million times?** You do it once and barely notice. Someone guessing passwords has to pay that price for every single guess.
- **What is the salt?** A random value mixed in with the password. It isn't secret. It makes the result unique to this page, so nobody can use a ready-made list of hashed passwords.

### Step 2: unlock the private key

The password key opens one small file, `keys/private.enc.json`. Inside is an **RSA private key**, locked with **AES-GCM**.

AES-GCM does two jobs. It scrambles the data, and it adds a seal that proves the data and the key are right. A wrong password gives a wrong key, the seal doesn't match, and decryption fails with an error. That error is the only way the page knows that a password was wrong.

### Step 3: unlock the page key

RSA keys come in pairs. What the **public key** locks, only the **private key** can open.

The page has its own random 256-bit key, made fresh every time the page is updated. The public key locks that page key, and the private key from step 2 opens it.

### Step 4: unlock the page

The page key opens the page itself, again with AES-GCM. The browser now holds the full HTML in memory and draws it in place of the lock screen. The readable page is never saved or sent anywhere.

### Why not lock the page with the password directly?

That would work, and it would be shorter. The extra layers buy one big thing: **updating without the password.** Locking a new version needs only the public key, which is right here in the repo. Whoever edits the page, a person or an AI agent, never has to be told the password.

RSA doesn't lock the page itself because it can only handle a few hundred bytes. Using RSA for a small key and AES for the big data is called **hybrid encryption**. HTTPS is built on the same idea of public keys protecting a fast shared key.

### Why it isn't just encoding

The files look like Base64, and Base64 alone can be undone by anyone in a second. Here Base64 is only the wrapping that lets raw bytes sit in a JSON file. Undo it and you get encrypted bytes, not the page.

## What happens when you open the page

```mermaid
sequenceDiagram
    participant You
    participant Browser
    participant Pages as GitHub Pages
    Browser->>Pages: Get index.html
    Pages-->>Browser: The lock screen
    Browser->>Pages: Get private.enc.json and page.enc.json
    Pages-->>Browser: Scrambled files
    You->>Browser: Type the password
    Note over Browser: Password key, private key,<br/>page key, page
    Browser-->>You: The page
```

The password never leaves your device. All of the work after the download happens in the browser, through its built-in [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API).

If you tick **Keep this device unlocked**, the browser saves the password key from step 1, not the password. The next visit starts from step 2. **Lock this page**, at the bottom of the open page, deletes it.

## What is in each file

| File | What it holds | Safe in public? |
|---|---|---|
| `index.html` | The lock screen and the unlocking code | Yes |
| `keys/public.json` | The public key, which can only lock | Yes |
| `keys/private.enc.json` | The private key, locked with the password, plus its salt and number of rounds | Yes, as strong as the password |
| `page.enc.json` | The locked page key and the locked page | Yes, as strong as the password |
| `tools/lock.mjs` | Makes the keys, locks the page and unlocks it for editing | Yes |
| `page.html` | The readable page | **No.** Git ignores it, so it stays on your machine |

The small `iv` value in the files is a random starting point for AES-GCM. It isn't secret, but it must be new every time, so that locking the same page twice never gives the same result.

## How deployment works

```mermaid
flowchart TB
    E["Edit page.html<br/>(your machine)"] -->|lock.mjs encrypt| F[page.enc.json]
    F -->|git push| G[master branch]
    G -->|GitHub Pages| H[jadia.dev/cards]
```

1. **Locking happens before the push**, on your machine. Only the locked file goes to GitHub.
2. **A push to `master` starts the deploy.** GitHub Pages is set to publish that branch from its root folder. There is nothing to build, and `.nojekyll` tells GitHub to serve the files as they are.
3. **The address comes for free.** The repo `jadia.github.io` owns the domain `jadia.dev`, so any other repo with Pages turned on appears at `jadia.dev/<repo name>`.

### Where the password is used

The deploy doesn't need it. It is stored once, as a GitHub Actions secret named `CARDS_PASSWORD`, and only the **Set password** workflow reads it. You run that workflow by hand, the first time and whenever the password changes. It makes the keys, or replaces them when the password changes, and commits the result. GitHub never shows a saved secret again, not even to the repo's owner, so keep the password in your password manager.

## Update the page

You need Node 20 or newer.

```bash
git pull
node tools/lock.mjs decrypt     # asks for the password and writes page.html
# edit page.html
node tools/lock.mjs encrypt     # needs no password
git add page.enc.json
git commit -m "feat: update the page"
git push
```

If you already have the latest `page.html`, skip `decrypt`. Always start with `git pull`, because the public key changes whenever the password does.

## Change the password

You do this on GitHub, and it works from a phone. **You never give the password to an AI agent**, neither the old one nor the new one.

1. Open [the repo's secrets](https://github.com/jadia/cards/settings/secrets/actions).
2. Add a secret named `CARDS_PASSWORD_OLD` with your **current** password.
3. Edit `CARDS_PASSWORD` and enter the **new** one. It needs at least 8 characters, and longer is safer.
4. Open [the Set password workflow](https://github.com/jadia/cards/actions/workflows/set-password.yml), tap **Run workflow**, and wait for the green tick.
5. Open the page and unlock it with the new password. Your devices ask for it again.
6. Delete the `CARDS_PASSWORD_OLD` secret.

**Why does it need the old password?** The page can only be opened with it. The workflow opens the page in memory, makes a completely new pair of keys, locks the page with them and commits the result. Nothing readable is saved or printed. Because the keys are new, the old password can't open anything made after the change, even with the old files from git history.

If the run fails, nothing has changed and your current password still works on the page. The error on the run's page says what to fix.

## Things you may need later

| You want to | What to do | Needs the password? |
|---|---|---|
| Change what the page says | [Update the page](#update-the-page), or ask an AI agent and give it `page.html` | Only to get `page.html` back with `decrypt` |
| Change the look of the lock screen | Edit `index.html` and push | No |
| Change the password | [The steps above](#change-the-password) | Yes, typed by you on GitHub |
| Set a new one after forgetting it | Nobody can recover it. Delete the `keys` folder, save a new `CARDS_PASSWORD`, run **Set password**, then `git pull`, `encrypt` and push. This needs a saved `page.html` | A new one |
| Act on a leaked password | Change it. Then assume that someone has read the versions up to that day, because those stay in git history | Yes |
| Lock a lost phone out | Change the password. The key saved on that phone stops working on the site | Yes |
| Go back to an older version | Before a password change: `git revert` the commit that updated `page.enc.json`. After one, older files no longer fit the new keys, so edit `page.html` instead | No |
| Take the page offline | **Settings > Pages > Unpublish site**, or make the repo private | No |
| Lock another page the same way | Copy this repo without `keys` and `page.enc.json`, then follow the first setup in [CLAUDE.md](CLAUDE.md) | A new one |

Keep a copy of `page.html` somewhere private. It's your backup if you ever forget the password.

## Working with an AI agent

Point the agent at this repo. [CLAUDE.md](CLAUDE.md) tells it the rules, the commands and what it must never do.

- **It can do alone:** change the page if you give it `page.html`, change the lock screen, and push.
- **It needs you for:** anything with the password. You run `decrypt` on your own computer and type it there, or you save it as a secret on GitHub.
- **Don't paste the password into a chat.** Chats are saved. If it happens, change the password.

## What it doesn't protect against

- **Guessing.** Anyone can download the files and try passwords for as long as they like, with nothing to slow them down except the million rounds. The lock is only as strong as the password.
- **Old versions.** Git keeps every version. After a password change, the old password still opens the copies from before it, but nothing newer.
- **Your own device.** If you keep a device unlocked, anyone who can use its browser can open the page.
- **Being noticed.** People can see that a locked page exists, just not what it says.

## Words used here

| Word | Meaning |
|---|---|
| **AES-GCM** | Fast encryption where the same key locks and unlocks, with a seal that shows tampering or a wrong key |
| **RSA-OAEP** | Encryption with a key pair: one key locks, the other unlocks. Slow, and only for small data |
| **PBKDF2** | A deliberately slow way to turn a password into a key |
| **Salt** | A random, public value that makes a password's key unique |
| **IV** | A random, public starting value, new for every encryption |
| **Base64** | A way to write raw bytes as plain letters. Not encryption |
