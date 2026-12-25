#!/usr/bin/env node
// Locks and unlocks the page. Needs Node 20 or newer and no packages.
//   node tools/lock.mjs setup      make the keys, or change the password (run by the "Set password" workflow)
//   node tools/lock.mjs encrypt    page.html -> page.enc.json (needs no password)
//   node tools/lock.mjs decrypt    page.enc.json -> page.html (needs the password)
// The password comes from CARDS_PASSWORD, then from a file named .password (ignored by git), then it asks.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const { subtle } = webcrypto, ROOT = new URL('../', import.meta.url);
const path = n => fileURLToPath(new URL(n, ROOT)), has = n => existsSync(path(n));
const read = n => JSON.parse(readFileSync(path(n), 'utf8')), save = (n, o) => writeFileSync(path(n), JSON.stringify(o) + '\n');
const rnd = n => webcrypto.getRandomValues(new Uint8Array(n)), b64 = b => Buffer.from(b).toString('base64'), un = s => new Uint8Array(Buffer.from(s, 'base64'));
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' }, ROUNDS = 1000000;

async function passwordKey(password, salt, rounds) {
  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrap(pkcs8, password) {
  const salt = rnd(16), iv = rnd(12);
  return { salt: b64(salt), rounds: ROUNDS, iv: b64(iv), data: b64(await subtle.encrypt({ name: 'AES-GCM', iv }, await passwordKey(password, salt, ROUNDS), pkcs8)) };
}
async function unwrap(password) {
  const k = read('keys/private.enc.json');
  return subtle.decrypt({ name: 'AES-GCM', iv: un(k.iv) }, await passwordKey(password, un(k.salt), k.rounds), un(k.data)).catch(() => null);
}
const stop = m => { console.log((process.env.GITHUB_ACTIONS ? '::error::' : '') + m); process.exit(1); };
const env = n => (process.env[n] || '').trim();
const filed = () => has('.password') ? readFileSync(path('.password'), 'utf8').trim() : '';

async function newKeys(password) {
  const pair = await subtle.generateKey({ ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  return { pub: await subtle.exportKey('jwk', pair.publicKey), priv: await wrap(await subtle.exportKey('pkcs8', pair.privateKey), password) };
}
function saveKeys(k) {
  mkdirSync(path('keys'), { recursive: true });
  save('keys/public.json', k.pub);
  save('keys/private.enc.json', k.priv);
}
async function sealPage(jwk, page) {
  const pub = await subtle.importKey('jwk', jwk, RSA, false, ['encrypt']), raw = rnd(32), iv = rnd(12);
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  return { key: b64(await subtle.encrypt(RSA, pub, raw)), iv: b64(iv), data: b64(await subtle.encrypt({ name: 'AES-GCM', iv }, key, page)) };
}
async function openPage(pkcs8) {
  const p = read('page.enc.json'), own = await subtle.importKey('pkcs8', pkcs8, RSA, false, ['decrypt']);
  const raw = await subtle.decrypt(RSA, own, un(p.key)).catch(() => stop('The page was locked with other keys. Run git pull, then lock it again from page.html: node tools/lock.mjs encrypt'));
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  return subtle.decrypt({ name: 'AES-GCM', iv: un(p.iv) }, key, un(p.data));
}

async function setup() {
  const now = env('CARDS_PASSWORD') || filed(), old = env('CARDS_PASSWORD_OLD') || filed();
  if (!now) stop('The CARDS_PASSWORD secret is missing.');
  if (now.length < 8) stop('CARDS_PASSWORD is too short. Use at least 8 characters. Longer is safer.');
  if (!has('keys/private.enc.json')) {
    saveKeys(await newKeys(now));
    return console.log('The keys are made. Now lock the page: node tools/lock.mjs encrypt');
  }
  if (await unwrap(now)) return console.log('This password already opens the page. Nothing to change.');
  const pkcs8 = old && await unwrap(old);
  if (!pkcs8) stop('This is a new password. Put the current one in the CARDS_PASSWORD_OLD secret and run this again.');
  // New keys, not just a new lock on the old ones: the old key file stays in git history,
  // and the old password must not open anything made from now on.
  const keys = await newKeys(now), page = has('page.enc.json') && await sealPage(keys.pub, await openPage(pkcs8));
  saveKeys(keys);
  if (page) save('page.enc.json', page);
  if (has('.password')) writeFileSync(path('.password'), now + '\n');
  console.log('The password is changed, and the page is locked again with new keys.');
}
async function encrypt() {
  if (!has('page.html')) stop('page.html is missing. Get it back with: node tools/lock.mjs decrypt');
  if (!has('keys/public.json')) stop('There are no keys yet. Run the "Set password" workflow first, then git pull.');
  save('page.enc.json', await sealPage(read('keys/public.json'), readFileSync(path('page.html'))));
  console.log('page.enc.json is ready to commit.');
}
async function decrypt() {
  const pkcs8 = await unwrap(env('CARDS_PASSWORD') || filed() || await ask('Password: '));
  if (!pkcs8) stop('That password does not work.');
  writeFileSync(path('page.html'), Buffer.from(await openPage(pkcs8)));
  console.log('page.html is written. Git ignores it, so keep it that way.');
}
function ask(label) { // reads a line without showing it
  return new Promise(done => {
    const i = process.stdin; let s = ''; process.stdout.write(label); i.setRawMode?.(true); i.resume(); i.setEncoding('utf8');
    i.on('data', d => { for (const c of d) {
      if (c === '\r' || c === '\n') { i.setRawMode?.(false); i.pause(); process.stdout.write('\n'); return done(s.trim()); }
      if (c === '\u0003') process.exit(130);
      s = c === '\u007f' ? s.slice(0, -1) : s + c;
    } });
  });
}
const run = { setup, encrypt, decrypt }[process.argv[2]];
if (run) await run(); else stop('Use: node tools/lock.mjs setup | encrypt | decrypt');
