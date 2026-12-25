#!/usr/bin/env node
// Locks and unlocks the page. Needs Node 20 or newer and no packages.
//   node tools/lock.mjs setup      make the keys, or change the password (run by the "Set password" workflow)
//   node tools/lock.mjs encrypt    page.html -> page.enc.json (needs no password)
//   node tools/lock.mjs decrypt    page.enc.json -> page.html (asks for the password)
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

async function setup() {
  const now = env('CARDS_PASSWORD'), old = env('CARDS_PASSWORD_OLD');
  if (!now) stop('The CARDS_PASSWORD secret is missing.');
  if (now.length < 8) stop('CARDS_PASSWORD is too short. Use at least 8 characters. Longer is safer.');
  if (!has('keys/private.enc.json')) {
    const pair = await subtle.generateKey({ ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
    mkdirSync(path('keys'), { recursive: true });
    save('keys/public.json', await subtle.exportKey('jwk', pair.publicKey));
    save('keys/private.enc.json', await wrap(await subtle.exportKey('pkcs8', pair.privateKey), now));
    return console.log('The keys are made. Now run: node tools/lock.mjs encrypt');
  }
  if (await unwrap(now)) return console.log('This password already opens the page. Nothing to change.');
  const key = old && await unwrap(old);
  if (!key) stop('This is a new password. Put the current one in the CARDS_PASSWORD_OLD secret and run this again.');
  save('keys/private.enc.json', await wrap(key, now));
  console.log('The password is changed.');
}
async function encrypt() {
  if (!has('page.html')) stop('page.html is missing. Get it back with: node tools/lock.mjs decrypt');
  if (!has('keys/public.json')) stop('There are no keys yet. Run the "Set password" workflow first, then git pull.');
  const pub = await subtle.importKey('jwk', read('keys/public.json'), RSA, false, ['encrypt']), raw = rnd(32), iv = rnd(12);
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  save('page.enc.json', { key: b64(await subtle.encrypt(RSA, pub, raw)), iv: b64(iv), data: b64(await subtle.encrypt({ name: 'AES-GCM', iv }, key, readFileSync(path('page.html')))) });
  console.log('page.enc.json is ready to commit.');
}
async function decrypt() {
  const pkcs8 = await unwrap(env('CARDS_PASSWORD') || await ask('Password: '));
  if (!pkcs8) stop('That password does not work.');
  const p = read('page.enc.json'), raw = await subtle.decrypt(RSA, await subtle.importKey('pkcs8', pkcs8, RSA, false, ['decrypt']), un(p.key));
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  writeFileSync(path('page.html'), Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv: un(p.iv) }, key, un(p.data))));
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
