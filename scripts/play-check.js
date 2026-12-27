import http from 'http';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const port = Number(process.env.PORT) || 8780;

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : JSON.stringify(body);
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path,
      method,
      headers: data ? {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      } : {},
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
        if (res.statusCode >= 400) reject(new Error(json.error || text || String(res.statusCode)));
        else resolve({ status: res.statusCode, text, json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function snapshot(token) {
  return new Promise((resolve, reject) => {
    const req = http.get({
      hostname: '127.0.0.1',
      port,
      path: `/api/events?token=${encodeURIComponent(token)}`,
    }, (res) => {
      let buf = '';
      res.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        const match = buf.match(/^data: (\{.*\})\n\n/m);
        if (!match) return;
        res.destroy();
        resolve(JSON.parse(match[1]));
      });
      res.on('error', (err) => {
        if (err.code !== 'ECONNRESET') reject(err);
      });
    });
    req.on('error', reject);
    req.setTimeout(8000, () => {
      req.destroy();
      reject(new Error('event timeout'));
    });
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const home = await request('GET', '/');
assert.match(home.text, /Screen Queen/);
assert.doesNotMatch(home.text, /Track Attack/);
const css = await request('GET', '/style.css');
assert.match(css.text, /background\.svg/);
assert.doesNotMatch(css.text, /background\.png/);
const appJs = await request('GET', '/app.js');
assert.match(appJs.text, /https:\/\/www\.youtube\.com\/embed\//);
assert.match(appJs.text, /data-bump="-10"/);
assert.match(appJs.text, /min="1915"/);
assert.doesNotMatch(appJs.text, /playCue|createOscillator/);

const host = (await request('POST', '/api/games', {})).json;
const player = (await request('POST', '/api/join', { code: host.code, name: 'Maya', avatar: '🦊' })).json;
await request('POST', '/api/start', { token: player.token });
await sleep(2000);
let state = await snapshot(player.token);
assert.equal(state.phase, 'round');
assert.ok(state.prompt, 'prompt missing');
assert.ok(state.category, 'category missing');
const roundLeft = state.roundEndsAt - state.serverNow;
assert.ok(roundLeft > 20000 && roundLeft <= 30000, `round clock ${roundLeft}`);
const gameLeft = state.endsAt - state.serverNow;
assert.ok(gameLeft > 4.5 * 60 * 1000 && gameLeft <= 5 * 60 * 1000, `game clock ${gameLeft}`);

assert.ok(state.media?.youtube || state.media?.image, 'media clue missing');
assert.ok(!state.cue, 'generated cue still sent');
if (state.kind === 'year') assert.equal(state.choices.length, 0);
else assert.equal(state.choices.length, 4);
assert.ok(state.categoryLabel);
assert.ok(state.prompt.startsWith(state.categoryLabel));
const categories = [state.category];
for (let i = 0; i < 5; i++) {
  await request('POST', '/api/skip', { token: player.token });
  await sleep(2000);
  state = await snapshot(player.token);
  assert.equal(state.phase, 'round');
  assert.ok(state.media?.youtube || state.media?.image, 'media clue missing');
  assert.ok(!state.cue);
  if (state.kind === 'year') assert.equal(state.choices.length, 0);
  else assert.equal(state.choices.length, 4);
  assert.ok(state.prompt.startsWith(state.categoryLabel));
  categories.push(state.category);
  assert.notEqual(state.category, categories[categories.length - 2]);
}

await request('POST', '/api/end', { token: player.token });

const bank = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'bank.json'), 'utf8'));
const yearHost = (await request('POST', '/api/games', {})).json;
const yearPlayer = (await request('POST', '/api/join', { code: yearHost.code, name: 'Maya', avatar: '🦊' })).json;
await request('POST', '/api/start', { token: yearPlayer.token });
await sleep(2000);
let yearState = await snapshot(yearPlayer.token);
for (let i = 0; i < 36 && yearState.kind !== 'year'; i++) {
  await request('POST', '/api/skip', { token: yearPlayer.token });
  await sleep(2000);
  yearState = await snapshot(yearPlayer.token);
}
assert.equal(yearState.kind, 'year', 'no year question came up');
assert.equal(yearState.askYear, true);
assert.equal(yearState.choices.length, 0);
assert.ok(yearState.media?.youtube || yearState.media?.image, 'year question has no media');
const match = bank.questions.find((question) => question.kind === 'year' && yearState.prompt.endsWith(question.prompt));
assert.ok(match, `year prompt not in the bank: ${yearState.prompt}`);
await request('POST', '/api/answer', { token: yearPlayer.token, year: match.year, lock: true });
yearState = await snapshot(yearPlayer.token);
assert.equal(yearState.phase, 'reveal');
const row = yearState.players.find((item) => item.name === 'Maya');
assert.equal(row.yearGuess, match.year);
assert.ok(row.yearPoints > 0, 'year was not scored');
assert.equal(row.score, row.yearPoints);
assert.equal(yearState.answer.year, match.year);
await request('POST', '/api/end', { token: yearPlayer.token });
console.log('play-check ok', categories.join(' > '), `year ${match.year} scored ${row.yearPoints}`);
