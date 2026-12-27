import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(root, 'data', 'cache');
const UA = 'ScreenQueen/1.0 (local movie quiz; educational; Wikidata CC0)';
const AWARDS = ['Q102427', 'Q179808', 'Q154590', 'Q209459'];
const SKIP_CLAIMS = new Set([
  'Q2', 'Q5', 'Q6256', 'Q3624078', 'Q515', 'Q1549591',
]);

fs.mkdirSync(cacheDir, { recursive: true });

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson(url, options, tries = 8) {
  let last = 'request failed';
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: { 'User-Agent': UA, ...(options?.headers || {}) },
        signal: AbortSignal.timeout(90000),
      });
      if (response.status === 429 || response.status >= 500) {
        last = `HTTP ${response.status}`;
        const wait = response.status === 429 ? 4000 * (attempt + 1) : 1200 * (attempt + 1);
        await sleep(wait);
        continue;
      }
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return await response.json();
    } catch (err) {
      last = err?.message || String(err);
      await sleep(800 * (attempt + 1));
    }
  }
  throw new Error(last);
}

async function sparql(name, query) {
  const file = path.join(cacheDir, `${name}.json`);
  if (fs.existsSync(file) && !process.argv.includes('--refresh')) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  console.log(`Query ${name}…`);
  const data = await requestJson('https://query.wikidata.org/sparql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/sparql-query; charset=utf-8',
      Accept: 'application/sparql-results+json',
    },
    body: query,
  });
  const rows = data.results.bindings.map((row) => {
    const out = {};
    for (const [key, value] of Object.entries(row)) out[key] = value.value;
    return out;
  });
  fs.writeFileSync(file, JSON.stringify(rows));
  console.log(`  ${name}: ${rows.length}`);
  await sleep(400);
  return rows;
}

function qid(value) {
  const match = String(value || '').match(/Q\d+$/);
  return match ? match[0] : '';
}

async function fetchBand(name, query) {
  const rows = await sparql(name, query);
  const found = new Map();
  for (const row of rows) {
    const id = qid(row.film);
    const links = Number(row.links);
    if (!id || !Number.isFinite(links)) continue;
    const prev = found.get(id);
    if (!prev || links > prev) found.set(id, links);
  }
  return found;
}

function yearFromTime(value) {
  if (!value) return null;
  const precision = Number(value.precision);
  if (Number.isFinite(precision) && precision < 9) return null;
  const match = String(value.time || '').match(/([+-]\d{4,})/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  if (year < 1910 || year > 2026) return null;
  return year;
}

function filmYear(entity) {
  const years = [];
  for (const claim of entity.claims?.P577 || []) {
    if (claim.rank === 'deprecated') continue;
    const year = yearFromTime(claim.mainsnak?.datavalue?.value);
    if (year) years.push(year);
  }
  if (!years.length) return null;
  years.sort((a, b) => a - b);
  const mid = years[Math.floor((years.length - 1) / 2)];
  const cluster = years.filter((year) => Math.abs(year - mid) <= 5);
  const pool = cluster.length ? cluster : [mid];
  return pool[Math.floor((pool.length - 1) / 2)];
}

function runtimeMinutes(entity) {
  const claim = (entity.claims?.P2047 || []).find((item) => item.rank !== 'deprecated' && item.mainsnak?.datavalue);
  if (!claim) return null;
  const amount = Number(claim.mainsnak.datavalue.value.amount);
  const unit = String(claim.mainsnak.datavalue.value.unit || '');
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (unit.endsWith('Q7727')) return Math.round(amount);
  if (unit.endsWith('Q11574')) return Math.round(amount / 60);
  if (unit.endsWith('Q25235')) return Math.round(amount * 60);
  return null;
}

function statementIds(entity, prop) {
  const out = [];
  const claims = [...(entity.claims?.[prop] || [])];
  claims.sort((a, b) => (a.rank === 'preferred' ? 0 : 1) - (b.rank === 'preferred' ? 0 : 1));
  for (const claim of claims) {
    if (claim.rank === 'deprecated') continue;
    const id = claim.mainsnak?.datavalue?.value?.id;
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function castOf(entity) {
  const claims = [...(entity.claims?.P161 || [])];
  claims.sort((a, b) => (a.rank === 'preferred' ? 0 : 1) - (b.rank === 'preferred' ? 0 : 1));
  const map = new Map();
  for (const claim of claims) {
    if (claim.rank === 'deprecated') continue;
    const id = claim.mainsnak?.datavalue?.value?.id;
    if (!id) continue;
    if (!map.has(id)) map.set(id, []);
    for (const qualifier of claim.qualifiers?.P453 || []) {
      const role = qualifier.datavalue?.value?.id;
      if (role && !map.get(id).includes(role)) map.get(id).push(role);
    }
  }
  return [...map.entries()].slice(0, 8).map(([id, characters]) => ({ id, characters }));
}

function awardRows(entity, prop, won) {
  const rows = [];
  for (const claim of entity.claims?.[prop] || []) {
    if (claim.rank === 'deprecated') continue;
    const id = claim.mainsnak?.datavalue?.value?.id;
    if (!AWARDS.includes(id)) continue;
    let year = null;
    for (const qualifier of claim.qualifiers?.P585 || []) {
      year = yearFromTime(qualifier.datavalue?.value);
      if (year) break;
    }
    rows.push({ id, year, won });
  }
  return rows;
}

function originalsOf(entity) {
  const out = [];
  for (const claim of entity.claims?.P1476 || []) {
    if (claim.rank === 'deprecated') continue;
    const value = claim.mainsnak?.datavalue?.value;
    const text = String(value?.text || '').trim();
    if (!text) continue;
    out.push({ text, lang: String(value.language || 'und').slice(0, 2).toLowerCase() });
  }
  return out;
}

async function fetchEntitySlice(slice, props, index) {
  const key = `${props}-${slice[0]}-${slice.length}-${index}`;
  const file = path.join(cacheDir, `ent-${key.replace(/[^\w.-]+/g, '_')}.json`);
  if (fs.existsSync(file) && !process.argv.includes('--refresh')) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  const body = new URLSearchParams({
    action: 'wbgetentities',
    ids: slice.join('|'),
    props,
    languages: 'en|de',
    format: 'json',
  });
  try {
    const data = await requestJson('https://www.wikidata.org/w/api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    fs.writeFileSync(file, JSON.stringify(data));
    await sleep(450);
    return data;
  } catch (err) {
    if (/429/.test(String(err.message)) && slice.length > 1) {
      console.log(`\nPause after ${err.message}`);
      await sleep(8000);
      return fetchEntitySlice(slice, props, index);
    }
    if (slice.length === 1) {
      console.log(`\nSkip ${slice[0]} (${err.message})`);
      return { entities: {} };
    }
    console.log(`\nSplit ${slice.length} after ${err.message}`);
    const mid = Math.ceil(slice.length / 2);
    const left = await fetchEntitySlice(slice.slice(0, mid), props, index);
    const right = await fetchEntitySlice(slice.slice(mid), props, index + mid);
    return { entities: { ...(left.entities || {}), ...(right.entities || {}) } };
  }
}

async function fetchEntities(ids, props) {
  const unique = [...new Set(ids)].filter(Boolean);
  const found = new Map();
  const chunk = 40;
  for (let i = 0; i < unique.length; i += chunk) {
    const slice = unique.slice(i, i + chunk);
    process.stdout.write(`\rEntities ${props} ${Math.min(i + chunk, unique.length)}/${unique.length}   `);
    const data = await fetchEntitySlice(slice, props, i);
    for (const [id, entity] of Object.entries(data.entities || {})) {
      if (entity?.missing == null) found.set(id, entity);
    }
  }
  process.stdout.write('\n');
  return found;
}

function labelOf(entity, lang) {
  return String(entity?.labels?.[lang]?.value || '').trim();
}

async function main() {
  const bands = [
    ['links-100', 100, 1000],
    ['links-80', 80, 100],
    ['links-65', 65, 80],
    ['links-50', 50, 65],
  ];
  const links = new Map();
  const reasons = new Map();
  const mark = (id, sitelinks, reason) => {
    if (!id) return;
    links.set(id, Math.max(links.get(id) || 0, sitelinks || 0));
    if (!reasons.has(id)) reasons.set(id, new Set());
    reasons.get(id).add(reason);
  };

  for (const [name, low, high] of bands) {
    const found = await fetchBand(name, `
SELECT ?film ?links WHERE {
  ?film wdt:P31 wd:Q11424 ; wikibase:sitelinks ?links .
  FILTER(?links >= ${low} && ?links < ${high})
}`);
    for (const [id, count] of found) mark(id, count, 'known');
  }

  const animated = await fetchBand('animated', `
SELECT ?film ?links WHERE {
  ?film wdt:P31 wd:Q29168811 ; wikibase:sitelinks ?links .
  FILTER(?links >= 30)
}`);
  for (const [id, count] of animated) mark(id, count, 'animated');

  const swiss = await fetchBand('swiss', `
SELECT ?film ?links WHERE {
  ?film wdt:P31 wd:Q11424 ; wdt:P495 wd:Q39 ; wikibase:sitelinks ?links .
  FILTER(?links >= 8)
}`);
  for (const [id, count] of swiss) mark(id, count, 'swiss');

  const german = await fetchBand('german', `
SELECT ?film ?links WHERE {
  ?film wdt:P31 wd:Q11424 ; wdt:P364 wd:Q188 ; wikibase:sitelinks ?links .
  FILTER(?links >= 20)
}`);
  for (const [id, count] of german) mark(id, count, 'german');

  const awardRowsRaw = [];
  for (const award of AWARDS) {
    const wins = await sparql(`award-win-${award}`, `
SELECT DISTINCT ?film WHERE {
  ?film wdt:P31 wd:Q11424 ; wdt:P166 wd:${award} .
}`);
    for (const row of wins) awardRowsRaw.push({ ...row, award: `http://www.wikidata.org/entity/${award}`, kind: 'win' });
    const noms = await sparql(`award-nom-${award}`, `
SELECT DISTINCT ?film WHERE {
  ?film wdt:P31 wd:Q11424 ; wdt:P1411 wd:${award} .
}`);
    for (const row of noms) awardRowsRaw.push({ ...row, award: `http://www.wikidata.org/entity/${award}`, kind: 'nom' });
  }
  const awardIds = new Set();
  const awardKind = new Map();
  for (const row of awardRowsRaw) {
    const id = qid(row.film);
    if (!id) continue;
    awardIds.add(id);
    if (row.kind === 'win') awardKind.set(id, 'win');
    else if (!awardKind.has(id)) awardKind.set(id, 'nom');
  }
  console.log(`Award films: ${awardIds.size}`);

  const missingLinks = [...awardIds].filter((id) => !links.has(id));
  for (let i = 0; i < missingLinks.length; i += 80) {
    const slice = missingLinks.slice(i, i + 80);
    const values = slice.map((id) => `wd:${id}`).join(' ');
    const found = await fetchBand(`award-links-${i}`, `
SELECT ?film ?links WHERE {
  VALUES ?film { ${values} }
  ?film wikibase:sitelinks ?links .
}`);
    for (const [id, count] of found) links.set(id, Math.max(links.get(id) || 0, count));
  }

  for (const id of awardIds) {
    const kind = awardKind.get(id);
    const count = links.get(id) || 0;
    if (kind === 'win' || count >= 35) mark(id, count, kind === 'win' ? 'award-win' : 'award-nom');
  }

  const ids = [...reasons.keys()];
  console.log(`Fetching ${ids.length} films`);
  const entities = await fetchEntities(ids, 'labels|claims');

  const films = [];
  const related = new Set();
  for (const id of ids) {
    const entity = entities.get(id);
    if (!entity) continue;
    const en = labelOf(entity, 'en');
    if (!en) continue;
    const year = filmYear(entity);
    if (!year) continue;
    const film = {
      id,
      en,
      de: labelOf(entity, 'de'),
      originals: originalsOf(entity),
      year,
      runtime: runtimeMinutes(entity),
      sitelinks: links.get(id) || 0,
      reasons: [...(reasons.get(id) || [])],
      p31: statementIds(entity, 'P31'),
      directors: statementIds(entity, 'P57').slice(0, 4),
      cast: castOf(entity),
      genres: statementIds(entity, 'P136').slice(0, 6),
      countries: statementIds(entity, 'P495').slice(0, 4),
      languages: statementIds(entity, 'P364').slice(0, 3),
      composers: statementIds(entity, 'P86').slice(0, 3),
      studios: statementIds(entity, 'P272').slice(0, 3),
      basedOn: statementIds(entity, 'P144').slice(0, 3),
      locations: statementIds(entity, 'P840').slice(0, 4),
      series: statementIds(entity, 'P179').slice(0, 2),
      follows: statementIds(entity, 'P155').slice(0, 2),
      followedBy: statementIds(entity, 'P156').slice(0, 2),
      awards: [],
    };
    const wins = awardRows(entity, 'P166', true);
    const noms = awardRows(entity, 'P1411', false);
    const merged = new Map();
    for (const row of noms) merged.set(`${row.id}:${row.year || 'x'}`, row);
    for (const row of wins) merged.set(`${row.id}:${row.year || 'x'}`, row);
    film.awards = [...merged.values()];
    films.push(film);
    for (const list of [film.directors, film.genres, film.countries, film.languages, film.composers, film.studios, film.series, film.p31]) {
      for (const item of list) related.add(item);
    }
    for (const person of film.cast) {
      related.add(person.id);
      for (const role of person.characters) related.add(role);
    }
    for (const item of film.basedOn) related.add(item);
    for (const item of film.locations) related.add(item);
  }

  console.log(`Labeled films: ${films.length}. Names for ${related.size} linked items.`);
  const nameEntities = await fetchEntities([...related], 'labels');
  for (const film of films) {
    for (const id of [...film.countries, ...film.languages, ...film.genres]) SKIP_CLAIMS.add(id);
  }
  const claimIds = new Set();
  for (const film of films) {
    for (const id of film.basedOn) if (!SKIP_CLAIMS.has(id)) claimIds.add(id);
    for (const id of film.locations) if (!SKIP_CLAIMS.has(id)) claimIds.add(id);
  }
  const claimTargets = [...claimIds];
  console.log(`Classifying ${claimTargets.length} works and places`);
  const claimEntities = await fetchEntities(claimTargets, 'claims|labels');

  const names = {};
  const addName = (id, entity, withClaims) => {
    if (!entity) return;
    const entry = names[id] || { en: '', de: '', p31: [], directors: [] };
    entry.en = entry.en || labelOf(entity, 'en');
    entry.de = entry.de || labelOf(entity, 'de');
    if (withClaims) {
      entry.p31 = statementIds(entity, 'P31').slice(0, 8);
      entry.directors = statementIds(entity, 'P57').slice(0, 3);
      const year = filmYear(entity);
      if (year) entry.year = year;
    }
    names[id] = entry;
  };
  for (const [id, entity] of nameEntities) addName(id, entity, false);
  for (const [id, entity] of claimEntities) addName(id, entity, true);

  const payload = { fetchedAt: new Date().toISOString(), films, names };
  const dest = path.join(root, 'data', 'films.json');
  fs.writeFileSync(dest, JSON.stringify(payload));
  console.log(`Wrote ${films.length} films to ${dest}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
