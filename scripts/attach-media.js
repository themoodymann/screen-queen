// Pull a real clue for every question film: a YouTube id (Wikidata P1651),
// otherwise a Commons poster (P18) or a lead actor's photo, plus a Commons
// soundtrack (P51) when the film actually has one. Writes data/media.json.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(root, 'data', 'cache');
const UA = 'ScreenQueen/1.0 (local movie quiz; educational; Wikidata CC0)';
const WEB_IMAGE = /\.(jpe?g|png|gif|webp|svg)$/i;
const AUDIO = /\.(ogg|oga|mp3|wav|flac|opus|m4a)$/i;

function log(message) {
  console.log(message);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson(url, options, tries = 6) {
  let last = 'request failed';
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: { 'User-Agent': UA, ...(options?.headers || {}) },
        signal: AbortSignal.timeout(25000),
      });
      if (response.status === 429 || response.status >= 500) {
        last = `HTTP ${response.status}`;
        await sleep(response.status === 429 ? 3000 * (attempt + 1) : 800 * (attempt + 1));
        continue;
      }
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return await response.json();
    } catch (err) {
      last = err?.message || String(err);
      await sleep(600 * (attempt + 1));
    }
  }
  throw new Error(last);
}

function stringsOf(entity, prop) {
  const claims = [...(entity?.claims?.[prop] || [])];
  claims.sort((a, b) => (a.rank === 'preferred' ? 0 : 1) - (b.rank === 'preferred' ? 0 : 1));
  const out = [];
  for (const claim of claims) {
    if (claim.rank === 'deprecated') continue;
    const value = claim.mainsnak?.datavalue?.value;
    const text = typeof value === 'string' ? value.trim() : '';
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

function youtubeId(value) {
  const text = String(value || '').trim();
  const fromUrl = text.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  if (fromUrl) return fromUrl[1];
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) return text;
  return '';
}

function commonsUrl(name, width) {
  const file = String(name).replace(/ /g, '_');
  const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}`;
  return width ? `${url}?width=${width}` : url;
}

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function idsOf(entity, prop, limit) {
  const out = [];
  for (const claim of entity?.claims?.[prop] || []) {
    if (claim.rank === 'deprecated') continue;
    const id = claim.mainsnak?.datavalue?.value?.id;
    if (id && !out.includes(id)) out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

function relatedPeople(ids) {
  const want = new Set(ids);
  const found = new Map();
  if (!want.size) return found;
  const files = fs.readdirSync(cacheDir).filter((name) => name.startsWith('ent-claims_labels-'));
  for (const name of files) {
    const data = JSON.parse(fs.readFileSync(path.join(cacheDir, name), 'utf8'));
    for (const id of want) {
      const entity = data.entities?.[id];
      if (!entity?.claims || found.has(id)) continue;
      found.set(id, {
        cast: idsOf(entity, 'P161', 6).map((person) => ({ id: person })),
        directors: idsOf(entity, 'P57', 2),
      });
    }
  }
  return found;
}

function filmClips() {
  const clips = new Map();
  const files = fs.readdirSync(cacheDir).filter((name) => name.startsWith('ent-labels_claims-'));
  for (const name of files) {
    const data = JSON.parse(fs.readFileSync(path.join(cacheDir, name), 'utf8'));
    for (const [id, entity] of Object.entries(data.entities || {})) {
      if (!entity?.claims || entity.missing != null) continue;
      const youtubes = [];
      for (const value of stringsOf(entity, 'P1651')) {
        const video = youtubeId(value);
        if (video && !youtubes.includes(video)) youtubes.push(video);
      }
      const images = stringsOf(entity, 'P18').filter((file) => WEB_IMAGE.test(file));
      const audios = stringsOf(entity, 'P51').filter((file) => AUDIO.test(file.split('?')[0]));
      clips.set(id, { youtubes, images, audios });
    }
  }
  return clips;
}

async function fetchPersonImages(ids) {
  const file = path.join(cacheDir, 'person-p18.json');
  const saved = readJson(file, {});
  const missing = ids.filter((id) => !Object.prototype.hasOwnProperty.call(saved, id));
  log(`Actor photos: ${ids.length} people, ${missing.length} to fetch`);
  const chunk = 40;
  for (let i = 0; i < missing.length; i += chunk) {
    const slice = missing.slice(i, i + chunk);
    log(`  people ${Math.min(i + chunk, missing.length)}/${missing.length}`);
    const body = new URLSearchParams({
      action: 'wbgetentities',
      ids: slice.join('|'),
      props: 'claims',
      format: 'json',
    });
    try {
      const data = await requestJson('https://www.wikidata.org/w/api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      for (const id of slice) {
        const entity = data.entities?.[id];
        const image = entity ? stringsOf(entity, 'P18').find((name) => WEB_IMAGE.test(name)) || '' : '';
        saved[id] = image;
      }
    } catch (err) {
      log(`  skip ${slice[0]}… (${err.message})`);
      for (const id of slice) if (!Object.prototype.hasOwnProperty.call(saved, id)) saved[id] = '';
    }
    fs.writeFileSync(file, JSON.stringify(saved));
    await sleep(500);
  }
  return saved;
}

async function youtubeLive(ids) {
  const file = path.join(cacheDir, 'youtube-live.json');
  const saved = readJson(file, {});
  const missing = ids.filter((id) => typeof saved[id] !== 'boolean');
  log(`YouTube checks: ${ids.length} ids, ${missing.length} new`);
  let cursor = 0;
  async function worker() {
    while (cursor < missing.length) {
      const id = missing[cursor];
      cursor += 1;
      const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
      try {
        const response = await fetch(url, {
          headers: { 'User-Agent': UA },
          signal: AbortSignal.timeout(12000),
        });
        if (response.status === 404) saved[id] = false;
        else if (response.ok) saved[id] = true;
        else log(`  youtube ${id} HTTP ${response.status}, keeping it`);
      } catch (err) {
        log(`  youtube ${id} unchecked (${err.message}), keeping it`);
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  fs.writeFileSync(file, JSON.stringify(saved));
  return saved;
}

async function fileOk(name, kind) {
  const url = commonsUrl(name, kind === 'image' ? 900 : 0);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': UA },
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
    });
    const type = response.headers.get('content-type') || '';
    await response.body?.cancel().catch(() => {});
    if (!response.ok) return false;
    if (kind === 'image') return /^image\//.test(type);
    if (kind === 'audio') return /^audio\//.test(type) || /ogg|mpeg|wav|flac/.test(type);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const bank = JSON.parse(fs.readFileSync(path.join(root, 'data', 'bank.json'), 'utf8'));
  const filmsFile = JSON.parse(fs.readFileSync(path.join(root, 'data', 'films.json'), 'utf8'));
  const films = new Map((filmsFile.films || []).map((film) => [film.id, film]));
  const questions = bank.questions || [];
  const wanted = [...new Set(questions.map((question) => question.filmId).filter(Boolean))];
  for (const [id, extra] of relatedPeople(wanted.filter((id) => !films.has(id)))) films.set(id, extra);
  const clips = filmClips();
  log(`Question films ${wanted.length}, entity clips ${clips.size}`);

  const people = new Set();
  for (const id of wanted) {
    const clip = clips.get(id);
    if (clip?.youtubes?.length && clip?.images?.length) continue;
    const film = films.get(id);
    if (!film) continue;
    for (const person of (film.cast || []).slice(0, 6)) if (person.id) people.add(person.id);
    for (const director of (film.directors || []).slice(0, 2)) people.add(director);
  }
  const portraits = await fetchPersonImages([...people]);
  const videoIds = [];
  for (const id of wanted) {
    for (const video of (clips.get(id)?.youtubes || []).slice(0, 2)) videoIds.push(video);
  }
  const live = await youtubeLive([...new Set(videoIds)]);

  const media = {};
  const counts = { youtube: 0, poster: 0, actor: 0, audio: 0, none: 0 };
  let index = 0;
  for (const id of wanted) {
    index += 1;
    if (index % 25 === 0) log(`  clues ${index}/${wanted.length}`);
    const clip = clips.get(id) || { youtubes: [], images: [], audios: [] };
    let youtube = '';
    for (const video of clip.youtubes) {
      if (live[video] === false) continue;
      youtube = video;
      break;
    }
    const film = films.get(id);
    const portraitsForFilm = [];
    for (const person of (film?.cast || []).slice(0, 6)) {
      if (portraits[person.id]) portraitsForFilm.push(portraits[person.id]);
    }
    for (const director of (film?.directors || []).slice(0, 2)) {
      if (portraits[director]) portraitsForFilm.push(portraits[director]);
    }
    let imageName = '';
    let source = '';
    if (youtube) source = 'youtube';
    else if (clip.images[0]) {
      imageName = clip.images[0];
      source = 'poster';
    } else if (portraitsForFilm[0]) {
      imageName = portraitsForFilm[0];
      source = 'actor';
    }
    let audio = '';
    const sound = clip.audios.find((name) => AUDIO.test(name.split('?')[0])) || '';
    if (sound && await fileOk(sound, 'audio')) audio = commonsUrl(sound);
    if (!youtube && !imageName) {
      counts.none += 1;
      continue;
    }
    counts[source] += 1;
    if (audio) counts.audio += 1;
    media[id] = {
      youtube,
      image: imageName ? commonsUrl(imageName, 900) : '',
      audio,
    };
  }
  const covered = new Set(Object.keys(media));
  let playable = 0;
  let yearPlayable = 0;
  for (const question of questions) {
    if (!covered.has(question.filmId)) continue;
    playable += 1;
    if (question.kind === 'year') yearPlayable += 1;
  }
  const payload = { fetchedAt: new Date().toISOString(), counts, films: media };
  fs.writeFileSync(path.join(root, 'data', 'media.json'), JSON.stringify(payload));
  log(`Wrote ${Object.keys(media).length} film clues. Questions ${playable}/${questions.length}, year ${yearPlayable}.`);
  log(JSON.stringify(counts));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
