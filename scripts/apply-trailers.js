import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(root, 'data', 'cache');
const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WEB_IMAGE = /\.(jpe?g|png|gif|webp|svg)$/i;

function log(message) { console.log(message); }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function stringsOf(entity, prop) {
  const out = [];
  for (const claim of entity?.claims?.[prop] || []) {
    if (claim.rank === 'deprecated') continue;
    const value = claim.mainsnak?.datavalue?.value;
    if (typeof value === 'string' && value.trim()) out.push(value.trim());
  }
  return out;
}
function commonsUrl(name) {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(String(name).replace(/ /g, '_'))}?width=900`;
}
function filmImages() {
  const images = new Map();
  for (const name of fs.readdirSync(cacheDir).filter((item) => item.startsWith('ent-labels_claims-'))) {
    const data = JSON.parse(fs.readFileSync(path.join(cacheDir, name), 'utf8'));
    for (const [id, entity] of Object.entries(data.entities || {})) {
      const file = stringsOf(entity, 'P18').find((item) => WEB_IMAGE.test(item));
      if (file) images.set(id, file);
    }
  }
  return images;
}

async function searchOne(title) {
  const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} official trailer`)}`, {
    headers: { 'User-Agent': ua, 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(7000),
  });
  const html = await res.text();
  const ids = [];
  for (const match of html.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)) {
    if (!ids.includes(match[1])) ids.push(match[1]);
    if (ids.length >= 3) break;
  }
  return ids;
}

function embedOk(text) {
  const value = String(text || '');
  if (/unavailable|configuration error|Error 153|Private video|Sign in to confirm/i.test(value)) return false;
  return value.replace(/\s+/g, ' ').trim().length > 12;
}

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ]
    : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ]
      : [
          '/usr/bin/google-chrome',
          '/usr/bin/google-chrome-stable',
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
        ];
  const found = candidates.find((candidate) => candidate && fs.existsSync(candidate));
  if (found) return found;
  if (process.platform !== 'win32' && process.platform !== 'darwin') return 'google-chrome';
  throw new Error('Could not find Chrome. Set CHROME_PATH to your Chrome/Chromium binary.');
}

async function verify(ids) {
  const chrome = findChrome();
  const userData = path.join(os.tmpdir(), 'sq-chrome-apply');
  fs.rmSync(userData, { recursive: true, force: true });
  const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--remote-debugging-port=9336', `--user-data-dir=${userData}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    try { await fetch('http://127.0.0.1:9336/json/version'); break; } catch { await sleep(200); }
  }
  const version = await fetch('http://127.0.0.1:9336/json/version').then((res) => res.json());
  const browser = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { browser.addEventListener('open', resolve); browser.addEventListener('error', reject); });
  let seq = 0;
  const pending = new Map();
  browser.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, (msg) => (msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)));
    browser.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const created = await send('Target.createTarget', { url: 'http://127.0.0.1:8780/' });
  await sleep(500);
  const list = await fetch('http://127.0.0.1:9336/json/list').then((res) => res.json());
  const page = list.find((item) => item.id === created.targetId);
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve));
  let n = 0;
  const wait = new Map();
  socket.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && wait.has(msg.id)) { wait.get(msg.id)(msg); wait.delete(msg.id); }
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const idn = ++n;
    wait.set(idn, (msg) => (msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)));
    socket.send(JSON.stringify({ id: idn, method, params }));
  });
  const verdicts = {};
  try {
    for (let i = 0; i < ids.length; i += 6) {
      const slice = ids.slice(i, i + 6);
      const html = slice.map((id) => `<iframe width="480" height="270" referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube.com/embed/${id}?autoplay=0&rel=0"></iframe>`).join('');
      await call('Runtime.evaluate', { expression: `document.body.innerHTML = ${JSON.stringify(html)}` });
      await sleep(4000);
      const targets = await send('Target.getTargets');
      for (const id of slice) {
        const target = (targets.targetInfos || []).find((item) => (item.url || '').includes(id));
        if (!target) { verdicts[id] = false; continue; }
        const session = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
        const text = await send('Runtime.evaluate', { expression: 'document.body.innerText.slice(0, 180)', returnByValue: true }, session.sessionId);
        verdicts[id] = embedOk(text?.result?.value);
      }
      log(`checked ${Math.min(i + 6, ids.length)}/${ids.length}`);
    }
  } finally {
    browser.close();
    proc.kill();
  }
  return verdicts;
}

async function main() {
  const bank = JSON.parse(fs.readFileSync(path.join(root, 'data', 'bank.json'), 'utf8'));
  const filmsFile = JSON.parse(fs.readFileSync(path.join(root, 'data', 'films.json'), 'utf8'));
  const previous = JSON.parse(fs.readFileSync(path.join(root, 'data', 'media.json'), 'utf8'));
  const titles = new Map((filmsFile.films || []).map((film) => [film.id, film]));
  const wanted = [...new Set((bank.questions || []).map((question) => question.filmId).filter(Boolean))];
  const searchCache = readJson(path.join(cacheDir, 'trailer-search.json'), {});
  const missing = wanted.filter((id) => titles.has(id) && !searchCache[id]?.length);
  log(`Need searches for ${missing.length}`);
  let cursor = 0;
  async function worker() {
    while (cursor < missing.length) {
      const id = missing[cursor];
      cursor += 1;
      try {
        const ids = await searchOne(titles.get(id).en);
        if (ids.length) searchCache[id] = ids;
      } catch (err) {
        log(`miss ${titles.get(id).en}: ${err.cause?.code || err.message}`);
      }
      if (cursor % 20 === 0) {
        fs.writeFileSync(path.join(cacheDir, 'trailer-search.json'), JSON.stringify(searchCache));
        log(`searched ${Object.keys(searchCache).length}`);
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  fs.writeFileSync(path.join(cacheDir, 'trailer-search.json'), JSON.stringify(searchCache));
  const candidates = [...new Set(wanted.flatMap((id) => (searchCache[id] || []).slice(0, 2)))];
  log(`Verifying ${candidates.length} trailer ids`);
  const verdicts = candidates.length ? await verify(candidates) : {};
  const posters = filmImages();
  const portraits = readJson(path.join(cacheDir, 'person-p18.json'), {});
  const films = {};
  let trailers = 0;
  let pictures = 0;
  for (const id of wanted) {
    const youtube = (searchCache[id] || []).find((video) => verdicts[video]) || '';
    const film = titles.get(id);
    let imageName = posters.get(id) || '';
    if (!imageName && film) {
      for (const person of (film.cast || []).slice(0, 6)) {
        if (portraits[person.id]) { imageName = portraits[person.id]; break; }
      }
      if (!imageName) {
        for (const director of film.directors || []) if (portraits[director]) { imageName = portraits[director]; break; }
      }
    }
    const prior = previous.films?.[id] || {};
    const image = imageName ? commonsUrl(imageName) : (prior.image || '');
    if (!youtube && !image) continue;
    if (youtube) trailers += 1;
    else pictures += 1;
    films[id] = { youtube, image, audio: '' };
  }
  const playable = (bank.questions || []).filter((question) => films[question.filmId]).length;
  fs.writeFileSync(path.join(root, 'data', 'media.json'), JSON.stringify({
    fetchedAt: new Date().toISOString(),
    counts: { youtube: trailers, picture: pictures, questions: playable },
    films,
  }));
  log(`Wrote ${Object.keys(films).length} clues, ${trailers} trailers, ${pictures} pictures, ${playable} questions`);
}

main().catch((err) => { console.error(err); process.exit(1); });
