import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { summarizeAwards } from './awards.js';
import { CATEGORY_LABELS } from './categories.js';
import { pickQuestion } from './mix.js';
import { scoreRound } from './score.js';
import { normKey, rid, titleKey, titlesMatch } from './text.js';

const ROUND_MS = 45_000;
const ROUND_SEC = 45;
const SETTLE_MS = 5_000;
const YEAR_MIN = 1915;
const YEAR_MAX = 2026;
const AVATARS = ['🦊', '🐻', '🐼', '🦁', '🐯', '🐸', '🦄', '🐧', '🦉', '🐙', '🎸', '🎤', '🎧', '🌟', '🔥', '👑'];
const WINS = [
  { type: 'time', value: 3, name: 'Blitz' },
  { type: 'time', value: 5, name: 'Short' },
  { type: 'time', value: 10, name: 'Compact' },
  { type: 'time', value: 20, name: 'Medium' },
  { type: 'time', value: 60, name: 'Long' },
];
const LIST_COUNTS = [4, 8, 12, 16, 20, 30, 40, 50];
const DEFAULT_LIST = 4;
const CODES = [
  'REEL', 'FILM', 'NOIR', 'TAKE', 'SCENE', 'CREW', 'CAST', 'ROLE', 'STAR', 'LENS',
  'FRAME', 'FOCUS', 'DOLLY', 'CRANE', 'BOOM', 'GRIP', 'GAFFER', 'STUNT', 'EXTRA', 'CAMEO',
  'PROPS', 'WARD', 'SCORE', 'TITLE', 'FADE', 'IRIS', 'WIPE', 'CUT', 'MONTAGE', 'SEQUEL',
  'PREQUEL', 'REMAKE', 'INDIE', 'EPIC', 'CULT', 'FLOP', 'OSCAR', 'PALME', 'REEL2', 'MATINEE',
  'MARQUEE', 'BALCONY', 'CREDITS', 'TRAILER', 'WESTERN', 'MUSICAL', 'CAPER', 'HEIST', 'CHASE', 'VILLA',
];
const TEST_CAST = [
  { name: 'Maya', avatar: '🦊', artistHit: 0.55, yearSlack: 7, delayMs: 12000 },
  { name: 'Leo', avatar: '🦁', artistHit: 0.6, yearSlack: 5, delayMs: 10000 },
  { name: 'Sam', avatar: '🐧', artistHit: 0.3, yearSlack: 12, delayMs: 15000 },
];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const games = new Map();
const byToken = new Map();
let listener = () => {};
let origins = () => [];
let bank = null;
let titleIndex = new Set();
let searchNames = [];
let clips = null;

function corpus() {
  if (bank) return bank;
  const file = path.join(root, 'data', 'bank.json');
  if (!fs.existsSync(file)) {
    throw new Error('The film bank is missing. From the screen-queen folder run: node scripts/build-bank.js');
  }
  bank = JSON.parse(fs.readFileSync(file, 'utf8'));
  titleIndex = new Set();
  const seen = new Set();
  searchNames = [];
  for (const film of bank.films || []) {
    for (const alias of film.aliases || []) {
      const text = String(alias.text || '').trim();
      const full = normKey(text);
      const bare = titleKey(text, alias.lang || 'en');
      if (full) titleIndex.add(full);
      if (bare) titleIndex.add(bare);
      const key = text.toLowerCase();
      if (text && !seen.has(key)) {
        seen.add(key);
        searchNames.push(text);
      }
    }
  }
  return bank;
}

let posterFiles = null;
let rejectedFilms = null;

function posterFileUrl(name) {
  const file = String(name || '').trim();
  if (!/\.(jpe?g|png|gif|webp|svg)$/i.test(file)) return '';
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, '_'))}?width=900`;
}

function ownPosters() {
  if (posterFiles) return posterFiles;
  posterFiles = new Map();
  const file = path.join(root, 'data', 'posters.json');
  if (!fs.existsSync(file)) return posterFiles;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [id, name] of Object.entries(data)) {
    const url = posterFileUrl(typeof name === 'string' ? name : '');
    if (url) posterFiles.set(id, url);
  }
  return posterFiles;
}

function rejectedYoutube() {
  if (rejectedFilms) return rejectedFilms;
  rejectedFilms = new Map();
  const file = path.join(root, 'data', 'reject-youtube.json');
  if (!fs.existsSync(file)) return rejectedFilms;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [id, youtube] of Object.entries(data.films || {})) {
    if (typeof youtube === 'string' && /^[A-Za-z0-9_-]{11}$/.test(youtube)) rejectedFilms.set(id, youtube);
  }
  return rejectedFilms;
}

let clipTitles = null;
let unplayable = null;
const TRAILER = /trailer|teaser|\bclips?\b|excerpt|preview|bande[- ]annonce|tr[aá]iler|трейлер|预告|예고|予告|filmausschnitt/i;

function clipTitleIndex() {
  if (clipTitles) return clipTitles;
  clipTitles = new Map();
  const bundled = path.join(root, 'data', 'oembed-titles.json');
  const cached = path.join(root, 'data', 'cache', 'oembed-titles.json');
  const file = fs.existsSync(bundled) ? bundled : cached;
  if (!fs.existsSync(file)) return clipTitles;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [id, info] of Object.entries(data)) {
    if (info && typeof info.title === 'string') clipTitles.set(id, info);
  }
  return clipTitles;
}

function playingClip(youtube) {
  const info = clipTitleIndex().get(youtube);
  if (!info || info.dead || !info.title) return false;
  return TRAILER.test(info.title);
}

function unplayableFilms() {
  if (unplayable) return unplayable;
  unplayable = new Set();
  const file = path.join(root, 'data', 'unplayable.json');
  if (!fs.existsSync(file)) return unplayable;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const id of data.ids || []) if (id) unplayable.add(id);
  return unplayable;
}

function noteUnplayable(filmId) {
  const set = unplayableFilms();
  if (!filmId || set.has(filmId)) return;
  set.add(filmId);
  fs.writeFileSync(path.join(root, 'data', 'unplayable.json'), JSON.stringify({ ids: [...set] }));
}

function mediaIndex() {
  if (clips) return clips;
  clips = new Map();
  const file = path.join(root, 'data', 'media.json');
  if (!fs.existsSync(file)) return clips;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rejected = rejectedYoutube();
  for (const [id, clip] of Object.entries(data.films || {})) {
    const stored = /^[A-Za-z0-9_-]{11}$/.test(clip?.youtube || '') ? clip.youtube : '';
    if (!stored || rejected.get(id) === stored || !playingClip(stored)) continue;
    clips.set(id, { youtube: stored, image: '', audio: '' });
  }
  return clips;
}

function clipFor(filmId) {
  if (unplayableFilms().has(filmId)) return null;
  const clip = mediaIndex().get(filmId);
  if (!clip?.youtube) return null;
  return clip;
}

export function onChange(fn) {
  listener = fn;
}

export function setOrigins(fn) {
  origins = fn;
}

export function activeCodes() {
  return [...games.keys()];
}

function emit(game) {
  listener(game);
}

function cleanName(value) {
  const name = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  if (!name) throw new Error('Enter a name.');
  return name;
}

function freshCode() {
  const free = CODES.filter((code) => !games.has(code));
  const pool = free.length ? free : CODES;
  const code = pool[Math.floor(Math.random() * pool.length)];
  if (!games.has(code)) return code;
  return `${code}${Math.floor(Math.random() * 9) + 2}`;
}

function blankGame(code, hostToken) {
  return {
    code,
    hostToken,
    phase: 'lobby',
    status: '',
    win: { type: 'time', value: 5, name: 'Short' },
    typeTitles: false,
    listCount: DEFAULT_LIST,
    players: [],
    sessions: [{ token: hostToken, role: 'host', playerId: null }],
    used: new Set(),
    usedFilms: new Set(),
    categoryCounts: {},
    lastCategory: '',
    lastFilm: '',
    round: 0,
    film: 0,
    filmQueue: [],
    current: null,
    results: null,
    winners: null,
    finale: false,
    endsAt: null,
    controllerId: null,
    roundTimer: null,
    readyTimer: null,
    clockTimer: null,
    armTimer: null,
    finaleTimer: null,
    dummyTimers: [],
    createdAt: Date.now(),
  };
}

function faceFor(avatar) {
  return AVATARS.includes(avatar) ? avatar : AVATARS[0];
}

function freeAvatar(game, requested) {
  const taken = new Set(game.players.map((player) => player.avatar));
  const wanted = faceFor(requested);
  if (!taken.has(wanted)) return wanted;
  return AVATARS.find((face) => !taken.has(face)) || wanted;
}

function sessionGame(token) {
  const session = byToken.get(token);
  if (!session) return null;
  const game = games.get(session.code);
  if (!game) return null;
  return { game, session };
}

function requireGame(token) {
  const found = sessionGame(token);
  if (!found) throw new Error('That game is no longer open. Start again from the home screen.');
  return found;
}

function requireHost(token) {
  const found = requireGame(token);
  if (found.session.role !== 'host') throw new Error('Only the screen can do that.');
  return found.game;
}

function assertRunner(token, claim = false) {
  const { game, session } = requireGame(token);
  if (session.role !== 'player') throw new Error('Use a phone for that.');
  const player = game.players.find((item) => item.id === session.playerId);
  if (!player) throw new Error('Join from a phone first.');
  if (game.controllerId && game.controllerId !== player.id) {
    const runner = game.players.find((item) => item.id === game.controllerId);
    throw new Error(`${runner ? runner.name : 'The phone that started'} runs the game.`);
  }
  if (claim) game.controllerId = player.id;
  return game;
}

function playerFromToken(game, token) {
  const session = game.sessions.find((item) => item.token === token);
  if (!session || session.role !== 'player') return null;
  return game.players.find((player) => player.id === session.playerId) || null;
}

function screenSeat(game) {
  let seat = game.players.find((player) => player.screen);
  if (seat) return seat;
  seat = {
    id: rid(8),
    name: 'Screen',
    avatar: '👑',
    score: 0,
    answer: null,
    last: null,
    ready: false,
    hintLevel: 0,
    misses: [],
    screen: true,
  };
  game.players.push(seat);
  return seat;
}

function screenAnswerPlayer(game) {
  const humans = game.players.filter((player) => !player.dummy && !player.screen);
  if (humans.length === 1) return humans[0];
  return screenSeat(game);
}

function countsTowardReady(player) {
  return !(player.screen && !player.answer);
}

function removePlayer(game, playerId) {
  game.players = game.players.filter((item) => item.id !== playerId);
  if (game.controllerId === playerId) game.controllerId = null;
  game.sessions = game.sessions.filter((session) => {
    if (session.playerId !== playerId) return true;
    byToken.delete(session.token);
    return false;
  });
  emit(game);
}

function clearRoundTimer(game) {
  if (game.roundTimer) clearTimeout(game.roundTimer);
  if (game.readyTimer) clearTimeout(game.readyTimer);
  if (game.armTimer) clearTimeout(game.armTimer);
  game.roundTimer = null;
  game.readyTimer = null;
  game.armTimer = null;
  for (const timer of game.dummyTimers || []) clearTimeout(timer);
  game.dummyTimers = [];
}

function clearFinaleTimer(game) {
  if (!game.finaleTimer) return;
  clearTimeout(game.finaleTimer);
  game.finaleTimer = null;
}

function shuffle(list, random = Math.random) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isCorrect(question, guess) {
  if (!question || guess == null || guess === '') return false;
  if (question.kind === 'title') return titlesMatch(guess, question.accept || []);
  return String(guess) === String(question.correct);
}

function knownTitle(text) {
  const full = normKey(text);
  if (!full) return false;
  if (titleIndex.has(full)) return true;
  const bare = titleKey(text, 'en');
  return Boolean(bare && bare !== full && titleIndex.has(bare));
}

function titleOptions(question, films, total, random) {
  const wanted = Math.max(4, Math.min(50, Number(total) || DEFAULT_LIST));
  const correct = question.display;
  const decoys = [];
  for (const film of shuffle(films, random)) {
    if (decoys.length >= wanted - 1) break;
    if (!film?.en || film.id === question.filmId || film.en === correct) continue;
    decoys.push(film.en);
  }
  return shuffle([correct, ...decoys], random);
}

function acceptedGuess(game, raw) {
  const text = String(raw || '').trim();
  const question = game.current;
  if (!text || !question) return null;
  if (question.kind === 'choice' || question.kind === 'film') {
    return question.choices.some((choice) => choice.id === text) ? text : null;
  }
  if (question.kind === 'order') {
    const ids = new Set(question.items.map((item) => item.id));
    const parts = text.split('>');
    if (parts.length !== question.items.length || new Set(parts).size !== parts.length) return null;
    if (parts.some((id) => !ids.has(id))) return null;
    return parts.join('>');
  }
  if (isCorrect(question, text) || (question.options || []).includes(text)) return text;
  if (game.typeTitles && knownTitle(text)) return text;
  return null;
}

function factLabel(question, fact) {
  if (!fact || !question) return '';
  return question.factChoices?.find((choice) => choice.id === fact)?.label || String(fact);
}

function labelFor(question, guess) {
  if (!guess || !question) return '';
  if (question.kind === 'choice' || question.kind === 'film') {
    return question.choices.find((choice) => choice.id === guess)?.label || String(guess);
  }
  if (question.kind === 'order') {
    return String(guess).split('>').map((id) => question.items.find((item) => item.id === id)?.label || id).join(' → ');
  }
  return String(guess);
}

function emptyStats() {
  return {
    times: [],
    yearDiffs: [],
    exactYears: 0,
    artistHits: 0,
    lazy: 0,
    maxYearDiff: 0,
    decades: {},
    bestRound: 0,
    closeYears: 0,
    wrongNameYears: 0,
    doubles: 0,
    soloRounds: 0,
    yearsEarly: 0,
    yearsLate: 0,
  };
}

function recordRoundStats(game, rows) {
  const year = game.current?.year;
  const revealYear = game.current?.revealYear ?? year;
  const decade = Number.isInteger(revealYear) ? `${Math.floor(revealYear / 10) * 10}s` : null;
  const scorers = rows.filter((row) => row.gained > 0);
  const onlyId = scorers.length === 1 ? scorers[0].id : null;
  for (const row of rows) {
    const player = game.players.find((item) => item.id === row.id);
    if (!player) continue;
    if (!player.stats) player.stats = emptyStats();
    if (row.artist || row.year != null) player.stats.times.push(row.t);
    if (row.yearDiff != null) {
      player.stats.yearDiffs.push(row.yearDiff);
      if (row.yearDiff > player.stats.maxYearDiff) player.stats.maxYearDiff = row.yearDiff;
      if (row.yearDiff === 0) player.stats.exactYears += 1;
      if (row.yearDiff === 1) player.stats.closeYears += 1;
    }
    const right = isCorrect(game.current, row.artist);
    if (right) player.stats.artistHits += 1;
    if (row.artist && !right && row.yearDiff != null && row.yearDiff <= 1) player.stats.wrongNameYears += 1;
    if (game.current?.askYear && row.artist && row.year == null) player.stats.lazy += 1;
    if (row.gained > player.stats.bestRound) player.stats.bestRound = row.gained;
    if (row.soloArtist) player.stats.doubles += 1;
    if (row.soloYear) player.stats.doubles += 1;
    if (row.id === onlyId) player.stats.soloRounds += 1;
    if (row.year != null && year != null) {
      const signed = row.year - year;
      if (signed < 0) player.stats.yearsEarly += -signed;
      if (signed > 0) player.stats.yearsLate += signed;
    }
    if (decade && row.gained > 0) player.stats.decades[decade] = (player.stats.decades[decade] || 0) + row.gained;
  }
}

function timeUp(game) {
  return Boolean(game.endsAt && Date.now() >= game.endsAt);
}

function leaders(game) {
  const ranked = game.players.slice().sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  if (!ranked.length) return [];
  const top = ranked[0].score;
  return ranked.filter((player) => player.score === top).map((player) => player.name);
}

function applyScores(game) {
  if (!game.current) return;
  const rows = scoreRound(game.players, game.current, ROUND_SEC, (guess) => isCorrect(game.current, guess));
  if (game.current.factCorrect) {
    const cap = (value) => Math.min(ROUND_SEC, Math.max(0, Math.ceil(Number(value) || 0)));
    for (const row of rows) {
      const player = game.players.find((item) => item.id === row.id);
      row.fact = player?.answer?.fact || null;
      row.factT = row.fact ? cap(player.answer.factSecondsLeft ?? player.answer.secondsLeft) : null;
    }
    const hits = rows.filter((row) => row.fact === String(game.current.factCorrect));
    for (const row of rows) {
      row.soloFact = false;
      row.factPoints = 0;
      if (row.fact === String(game.current.factCorrect) && row.factT != null) {
        const pace = 30 + row.factT;
        row.soloFact = hits.length === 1;
        row.factPoints = row.soloFact ? pace * 2 : pace;
        row.gained += row.factPoints;
      }
    }
  }
  recordRoundStats(game, rows);
  for (const row of rows) {
    const player = game.players.find((item) => item.id === row.id);
    if (!player) continue;
    player.score += row.gained;
    player.last = row;
    player.answer = null;
  }
  game.results = rows;
}

function holdReveal(game) {
  if (game.finaleTimer || game.phase !== 'reveal') return;
  game.finale = true;
  game.finaleTimer = setTimeout(() => {
    game.finaleTimer = null;
    if (game.phase !== 'reveal') return;
    openCelebration(game);
  }, 9000);
}

function openCelebration(game) {
  clearFinaleTimer(game);
  clearRoundTimer(game);
  game.winners = leaders(game);
  game.phase = 'celebrate';
  game.status = '';
  game.finaleTimer = setTimeout(() => {
    game.finaleTimer = null;
    if (game.phase !== 'celebrate') return;
    game.phase = 'over';
    emit(game);
  }, 8000);
  emit(game);
}

function finishRound(game) {
  if (game.phase !== 'round' || !game.current) return;
  clearRoundTimer(game);
  applyScores(game);
  const label = CATEGORY_LABELS[game.current.category] || game.current.category;
  console.log(`Round ${game.round}: ${label} — ${game.current.display}`);
  game.phase = 'reveal';
  if (game.finale || timeUp(game)) holdReveal(game);
  emit(game);
}

function answerReady(question, answer) {
  if (question?.kind === 'film') return Boolean(answer?.artist) && answer?.year != null && Boolean(answer?.fact);
  if (question?.kind === 'year') return answer?.year != null;
  if (!answer?.artist) return false;
  if (question?.askYear && answer.year == null) return false;
  return true;
}

function settleReady(question, answer, now = Date.now()) {
  if (!answerReady(question, answer)) return false;
  if (question?.kind === 'year') {
    const yearAt = Number(answer.yearChangedAt) || 0;
    return yearAt > 0 && now - yearAt >= SETTLE_MS;
  }
  if (question?.kind === 'film') {
    const artistAt = Number(answer.artistChangedAt) || 0;
    const yearAt = Number(answer.yearChangedAt) || 0;
    const factAt = Number(answer.factChangedAt) || 0;
    return artistAt > 0 && yearAt > 0 && factAt > 0
      && now - artistAt >= SETTLE_MS
      && now - yearAt >= SETTLE_MS
      && now - factAt >= SETTLE_MS;
  }
  const artistAt = Number(answer.artistChangedAt) || 0;
  if (!artistAt || now - artistAt < SETTLE_MS) return false;
  if (!question?.askYear) return true;
  const yearAt = Number(answer.yearChangedAt) || 0;
  return yearAt > 0 && now - yearAt >= SETTLE_MS;
}

function rememberAnswer(player, picked, guessedYear, secondsLeft, lock, question, guessedFact = null) {
  const prev = player.answer;
  const artistSame = Boolean(picked && prev && prev.artist === picked);
  const yearSame = guessedYear != null && Boolean(prev && prev.year === guessedYear);
  const factSame = Boolean(guessedFact && prev && prev.fact === guessedFact);
  if (!picked && guessedYear == null && !guessedFact) {
    player.answer = null;
    player.ready = false;
    return;
  }
  const artistSecondsLeft = picked ? (artistSame ? prev.artistSecondsLeft : secondsLeft) : null;
  const yearSecondsLeft = guessedYear != null ? (yearSame ? prev.yearSecondsLeft : secondsLeft) : null;
  const factSecondsLeft = guessedFact ? (factSame ? prev.factSecondsLeft : secondsLeft) : null;
  const times = [artistSecondsLeft, yearSecondsLeft, factSecondsLeft].filter((value) => value != null);
  const next = {
    artist: picked,
    year: guessedYear,
    fact: guessedFact,
    artistSecondsLeft,
    yearSecondsLeft,
    factSecondsLeft,
    artistChangedAt: picked ? (artistSame ? prev.artistChangedAt : Date.now()) : null,
    yearChangedAt: guessedYear != null ? (yearSame ? prev.yearChangedAt : Date.now()) : null,
    factChangedAt: guessedFact ? (factSame ? prev.factChangedAt : Date.now()) : null,
    secondsLeft: times.length ? Math.min(...times) : secondsLeft,
  };
  const complete = answerReady(question, next);
  next.locked = Boolean((lock && complete) || (artistSame && yearSame && factSame && prev?.locked && complete));
  player.answer = next;
  player.ready = settleReady(question, player.answer);
}

function everyoneReady(game) {
  const who = game.players.filter(countsTowardReady);
  return who.length > 0 && who.every((player) => player.ready);
}

function scheduleReadyMark(game) {
  if (game.readyTimer) clearTimeout(game.readyTimer);
  game.readyTimer = null;
  if (game.phase !== 'round') return;
  const now = Date.now();
  let wait = null;
  for (const player of game.players) {
    if (player.ready || !answerReady(game.current, player.answer)) continue;
    const dueParts = game.current?.kind === 'year'
      ? [player.answer.yearChangedAt || 0]
      : [player.answer.artistChangedAt || 0];
    if (game.current?.kind === 'film') dueParts.push(player.answer.factChangedAt || 0);
    if (game.current?.kind !== 'year' && game.current?.askYear) dueParts.push(player.answer.yearChangedAt || 0);
    const due = Math.max(...dueParts) + SETTLE_MS;
    const remaining = due - now;
    if (wait == null || remaining < wait) wait = remaining;
  }
  if (wait == null) return;
  game.readyTimer = setTimeout(() => {
    game.readyTimer = null;
    if (game.phase !== 'round') return;
    let changed = false;
    for (const player of game.players) {
      if (player.ready || !settleReady(game.current, player.answer)) continue;
      player.ready = true;
      changed = true;
    }
    if (everyoneReady(game)) {
      finishRound(game);
      return;
    }
    if (changed) emit(game);
    scheduleReadyMark(game);
  }, Math.max(0, wait));
}

function wrongOrder(question, random) {
  const ids = question.items.map((item) => item.id);
  for (let attempt = 0; attempt < 6; attempt++) {
    const joined = shuffle(ids, random).join('>');
    if (joined !== question.correct) return joined;
  }
  return ids.slice().reverse().join('>');
}

export function planDummyGuess(profile, current, random = Math.random) {
  const correct = current.kind === 'title' ? current.display : current.correct;
  let artist = null;
  if (current.kind === 'year') artist = null;
  else if (random() < profile.artistHit) artist = correct;
  else if (current.kind === 'order') artist = wrongOrder(current, random);
  else if (current.kind === 'choice') {
    const wrong = (current.choices || []).map((choice) => choice.id).filter((id) => id !== correct);
    if (wrong.length) artist = wrong[Math.floor(random() * wrong.length)];
  } else {
    const wrong = (current.options || []).filter((name) => name !== correct);
    if (wrong.length) artist = wrong[Math.floor(random() * wrong.length)];
  }
  let year = null;
  if (current.askYear && current.year) {
    const slip = Math.floor(random() * random() * (profile.yearSlack + 1));
    const sign = random() < 0.5 ? -1 : 1;
    year = Math.min(YEAR_MAX, Math.max(YEAR_MIN, current.year + (slip ? sign * slip : 0)));
  }
  let fact = null;
  if (current.kind === 'film' && current.factCorrect) {
    if (random() < profile.artistHit) fact = current.factCorrect;
    else {
      const wrong = (current.factChoices || []).map((choice) => choice.id).filter((id) => id !== current.factCorrect);
      if (wrong.length) fact = wrong[Math.floor(random() * wrong.length)];
    }
  }
  if (current.kind === 'film' && !artist) {
    const wrong = (current.choices || []).map((choice) => choice.id).filter((id) => id !== current.correct);
    if (wrong.length) artist = wrong[Math.floor(random() * wrong.length)];
    else artist = current.correct;
  }
  return { artist, year, fact };
}

function scheduleDummies(game) {
  if (game.phase !== 'round' || !game.current) return;
  const round = game.round;
  for (const player of game.players) {
    if (!player.dummy) continue;
    game.dummyTimers.push(setTimeout(() => dummyGuess(game, player.id, round), player.dummy.delayMs));
  }
}

function dummyGuess(game, playerId, round) {
  if (game.phase !== 'round' || game.round !== round || !game.current) return;
  const player = game.players.find((item) => item.id === playerId);
  if (!player?.dummy || player.answer?.locked) return;
  const left = (game.roundEndsAt - Date.now()) / 1000;
  if (left <= 0) return;
  const guess = planDummyGuess(player.dummy, game.current);
  if (!guess.artist && guess.year == null) return;
  rememberAnswer(player, guess.artist, guess.year, Math.max(0, left), true, game.current, guess.fact || null);
  player.ready = false;
  scheduleReadyMark(game);
  emit(game);
}

function beginRound(game) {
  if (game.phase !== 'arming' || !game.current) return;
  if (game.armTimer) clearTimeout(game.armTimer);
  game.armTimer = null;
  game.phase = 'round';
  game.roundEndsAt = Date.now() + ROUND_MS;
  if (!game.endsAt) {
    const minutes = Number(game.win.value) || 5;
    game.endsAt = Date.now() + minutes * 60 * 1000;
    if (game.clockTimer) clearTimeout(game.clockTimer);
    game.clockTimer = setTimeout(() => {
      game.clockTimer = null;
      if (!timeUp(game) || game.phase === 'over' || game.phase === 'celebrate' || game.phase === 'closed') return;
      game.finale = true;
      if (game.phase === 'reveal') holdReveal(game);
      emit(game);
    }, Math.max(0, game.endsAt - Date.now()));
  }
  game.roundTimer = setTimeout(() => finishRound(game), ROUND_MS);
  scheduleDummies(game);
  emit(game);
}

export function createGame(options = {}) {
  if (!options?.fresh) {
    for (const existing of games.values()) {
      if (existing.phase === 'closed') continue;
      if (options?.auto || (existing.phase === 'lobby' && !existing.players.length)) {
        return { code: existing.code, token: existing.hostToken };
      }
    }
  }
  corpus();
  const code = freshCode();
  const hostToken = rid(24);
  const game = blankGame(code, hostToken);
  games.set(code, game);
  byToken.set(hostToken, { code, role: 'host', playerId: null });
  console.log(`Game ${code} opened.`);
  emit(game);
  return { code, token: hostToken };
}

export function joinGame(code, name, avatar) {
  const game = games.get(String(code || '').trim().toUpperCase());
  if (!game || game.phase === 'closed') throw new Error('No game with that code. Check the screen and try again.');
  if (game.players.length >= 12) throw new Error('This game already has 12 players.');
  const playerName = cleanName(name);
  if (game.players.some((player) => player.name.toLowerCase() === playerName.toLowerCase())) {
    throw new Error('Someone already has that name.');
  }
  const player = {
    id: rid(8),
    name: playerName,
    avatar: freeAvatar(game, avatar),
    score: 0,
    answer: null,
    last: null,
    ready: false,
    hintLevel: 0,
    misses: [],
  };
  const token = rid(24);
  game.players.push(player);
  game.sessions.push({ token, role: 'player', playerId: player.id });
  byToken.set(token, { code: game.code, role: 'player', playerId: player.id });
  emit(game);
  return { token, code: game.code };
}

export function setWin(token, type, value) {
  const game = assertRunner(token);
  const win = WINS.find((item) => item.type === type && item.value === Number(value));
  if (!win) throw new Error('Pick one of the winning lines.');
  game.win = { type: win.type, value: win.value, name: win.name };
  emit(game);
}

export function setAnswerStyle(token, style) {
  const game = assertRunner(token);
  if (game.phase !== 'lobby') throw new Error('Choose how to answer before the game starts.');
  game.typeTitles = style === 'type';
  emit(game);
}

export function setListSize(token, count) {
  const game = assertRunner(token);
  if (game.phase !== 'lobby') throw new Error('Choose the list size before the game starts.');
  const size = Number(count);
  if (!LIST_COUNTS.includes(size)) throw new Error('Pick one of the list sizes.');
  game.listCount = size;
  emit(game);
}

export function addTestPlayers(token) {
  const game = assertRunner(token);
  if (game.phase !== 'lobby') throw new Error('Test players can join from the lobby.');
  let added = 0;
  for (const cast of TEST_CAST) {
    if (game.players.some((player) => player.name.toLowerCase() === cast.name.toLowerCase())) continue;
    if (game.players.length >= 12) break;
    game.players.push({
      id: rid(8),
      name: cast.name,
      avatar: freeAvatar(game, cast.avatar),
      score: 0,
      answer: null,
      last: null,
      ready: false,
      hintLevel: 0,
      misses: [],
      dummy: { artistHit: cast.artistHit, yearSlack: cast.yearSlack, delayMs: cast.delayMs },
    });
    added += 1;
  }
  if (!added) throw new Error('Maya, Leo, and Sam are already in this game.');
  emit(game);
  return { added };
}

export function setAvatar(token, avatar) {
  const { game, session } = requireGame(token);
  if (session.role !== 'player') throw new Error('Join from a phone to pick an avatar.');
  if (game.phase !== 'lobby') throw new Error('Avatars are chosen before the game starts.');
  const player = game.players.find((item) => item.id === session.playerId);
  if (!player) throw new Error('Join the game again.');
  if (!AVATARS.includes(avatar)) throw new Error('Pick one of the faces.');
  if (game.players.some((item) => item.id !== player.id && item.avatar === avatar)) {
    throw new Error('Someone already has that look.');
  }
  player.avatar = avatar;
  emit(game);
}

export function kick(token, playerId) {
  const game = assertRunner(token);
  if (game.phase !== 'lobby') throw new Error('Players can leave between games.');
  removePlayer(game, playerId);
}

export function leave(token) {
  const found = sessionGame(token);
  if (!found || found.session.role !== 'player') return;
  removePlayer(found.game, found.session.playerId);
}

let filmBookCache = null;

function filmBook() {
  if (filmBookCache) return filmBookCache;
  const file = path.join(root, 'data', 'films.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  filmBookCache = {
    films: new Map((data.films || []).map((film) => [film.id, film])),
    names: data.names || {},
  };
  return filmBookCache;
}

function personName(id) {
  return String(filmBook().names[id]?.en || '').trim();
}

function dressQuestion(picked) {
  const label = CATEGORY_LABELS[picked.category] || picked.category;
  const prompt = label && !String(picked.prompt || '').startsWith(label)
    ? `${label}. ${picked.prompt}`
    : picked.prompt;
  const clip = clipFor(picked.filmId);
  if (!clip) return null;
  const media = { youtube: clip.youtube, image: clip.image };
  const soundtrack = clip.audio;
  if (picked.kind === 'year' && Number.isInteger(picked.year)) {
    return { ...picked, choices: [], prompt, media, audio: soundtrack, kind: 'year', askYear: true, options: [] };
  }
  const choices = shuffle((picked.choices || []).map(({ id, label: choiceLabel }) => ({ id: String(id), label: String(choiceLabel) })));
  const ids = new Set(choices.map((choice) => choice.id));
  if (choices.length !== 4 || ids.size !== 4 || !ids.has(String(picked.correct))) return null;
  return { ...picked, choices, prompt, media, audio: soundtrack, kind: 'choice', askYear: false, options: [] };
}

function bareTitle(label) {
  return String(label || '').replace(/ \((?:19|20)\d{2}\)$/, '').trim();
}

function distinctiveGenreIds(details) {
  const genres = details?.genres || [];
  const specific = genres.filter((id) => {
    const label = genreLabel(id).toLowerCase();
    return label && !GENERIC_GENRES.has(label);
  });
  return specific.length ? specific : genres;
}

function titleCandidates(film) {
  const details = filmBook().films.get(film.id) || {};
  const genres = new Set(distinctiveGenreIds(details));
  const series = new Set(details.series || []);
  const correct = bareTitle(film.en).toLowerCase();
  const rows = [];
  for (const other of corpus().films || []) {
    if (!other || other.id === film.id || !Number.isInteger(other.year) || !Number.isInteger(film.year)) continue;
    const label = bareTitle(other.en);
    if (!label || label.toLowerCase() === correct) continue;
    const meta = filmBook().films.get(other.id) || {};
    const sameSeries = (meta.series || []).some((id) => series.has(id));
    const sameGenre = (meta.genres || []).some((id) => genres.has(id));
    const gap = Math.abs(other.year - film.year);
    if (!sameSeries && !sameGenre && gap > 15) continue;
    rows.push({ id: other.id, label, gap, sameSeries, sameGenre });
  }
  return rows;
}

function drawTitle(rows, pred, used) {
  const pool = rows.filter((row) => pred(row) && !used.ids.has(row.id) && !used.labels.has(row.label.toLowerCase()));
  const fresh = pool.filter((row) => !used.recent.has(row.id));
  const source = fresh.length ? fresh : pool;
  if (!source.length) return null;
  return source[Math.floor(Math.random() * source.length)];
}

function freshTitles(game, film, total = DEFAULT_LIST) {
  const wanted = Math.max(4, Math.min(50, Number(total) || DEFAULT_LIST));
  const rows = titleCandidates(film);
  const used = {
    ids: new Set([film.id]),
    labels: new Set([bareTitle(film.en).toLowerCase()]),
    recent: new Set(game?.recentDecoys || []),
  };
  const take = (preds) => {
    for (const pred of preds) {
      const found = drawTitle(rows, pred, used);
      if (!found) continue;
      used.ids.add(found.id);
      used.labels.add(found.label.toLowerCase());
      return found;
    }
    return null;
  };
  const hard = take([
    (row) => row.sameSeries,
    (row) => row.sameGenre && row.gap <= 6,
    (row) => row.sameGenre && row.gap <= 12,
  ]);
  const medium = take([
    (row) => row.sameGenre && row.gap > 6 && row.gap <= 15,
    (row) => row.sameGenre && row.gap <= 15,
    (row) => row.gap <= 10 && !row.sameSeries,
  ]);
  const obvious = take([
    (row) => !row.sameSeries && !row.sameGenre && row.gap <= 12,
    (row) => !row.sameSeries && row.gap <= 15,
    (row) => row.gap <= 15,
  ]);
  if (!hard || !medium || !obvious) return null;
  const decoys = [obvious, medium, hard];
  const need = wanted - 1;
  if (decoys.length < need) {
    const rest = shuffle(rows.filter((row) => !used.ids.has(row.id) && !used.labels.has(row.label.toLowerCase())));
    for (const row of rest) {
      if (decoys.length >= need) break;
      const key = row.label.toLowerCase();
      if (used.ids.has(row.id) || used.labels.has(key)) continue;
      used.ids.add(row.id);
      used.labels.add(key);
      decoys.push(row);
    }
  }
  if (decoys.length < need) {
    for (const other of shuffle(corpus().films || [])) {
      if (decoys.length >= need) break;
      if (!other || used.ids.has(other.id)) continue;
      const label = bareTitle(other.en);
      const key = label.toLowerCase();
      if (!label || used.labels.has(key)) continue;
      used.ids.add(other.id);
      used.labels.add(key);
      decoys.push({ id: other.id, label });
    }
  }
  return decoys;
}

function titleStep(game, film) {
  const wanted = Math.max(4, Math.min(50, Number(game?.listCount) || DEFAULT_LIST));
  const decoys = freshTitles(game, film, wanted);
  if (!decoys || decoys.length < 3) return null;
  game.recentDecoys = [...(game.recentDecoys || []), ...decoys.slice(0, 3).map((row) => row.id)].slice(-48);
  const choices = [
    { id: film.id, label: bareTitle(film.en) },
    ...decoys.map((row) => ({ id: row.id, label: row.label })),
  ];
  if (choices.length < 4 || new Set(choices.map((choice) => choice.label)).size !== choices.length) return null;
  if (!choices.some((choice) => choice.id === film.id)) return null;
  return {
    id: `round-title:${film.id}`,
    category: 'guess-title',
    prompt: 'Guess the movie.',
    kind: 'choice',
    askYear: false,
    year: null,
    revealYear: null,
    filmId: film.id,
    filmIds: [film.id],
    display: bareTitle(film.en),
    choices,
    correct: film.id,
    filmStep: 1,
  };
}

const GENERIC_GENRES = new Set([
  'drama', 'comedy', 'romance', 'action', 'thriller', 'adventure', 'film', 'black-and-white',
]);

function genreLabel(id) {
  return personName(id).replace(/ film$/i, '').trim();
}

function spreadLabeled(film, correctName, banned, listOf, labelOf, total = DEFAULT_LIST) {
  const wanted = Math.max(4, Math.min(50, Number(total) || DEFAULT_LIST));
  const placed = new Set([correctName.toLowerCase()]);
  const rows = [];
  for (const other of filmBook().films.values()) {
    if (other.id === film.id) continue;
    let chosen = '';
    let label = '';
    for (const id of listOf(other) || []) {
      if (!id || banned.has(id)) continue;
      const name = labelOf(id);
      if (!name || placed.has(name.toLowerCase())) continue;
      chosen = id;
      label = name;
      break;
    }
    if (!chosen) continue;
    const key = label.toLowerCase();
    placed.add(key);
    rows.push({ id: chosen, label, year: other.year, fame: other.sitelinks || 0, key });
  }
  const picked = new Set();
  const take = (pred) => {
    const hits = rows.filter((row) => !picked.has(row.key) && pred(row));
    hits.sort((a, b) => b.fame - a.fame || a.label.localeCompare(b.label));
    const found = hits[0];
    if (found) picked.add(found.key);
    return found || null;
  };
  const year = film.year;
  const obvious = take((row) => Number.isInteger(row.year) && Math.abs(row.year - year) <= 8)
    || take((row) => Number.isInteger(row.year) && Math.abs(row.year - year) <= 15);
  const medium = take((row) => Number.isInteger(row.year) && Math.abs(row.year - year) >= 8 && Math.abs(row.year - year) <= 20)
    || take((row) => true);
  const hard = take((row) => Number.isInteger(row.year) && Math.abs(row.year - year) >= 25)
    || take((row) => true);
  if (!obvious || !medium || !hard) return null;
  const decoys = [obvious, medium, hard];
  const need = wanted - 1;
  if (decoys.length < need) {
    const rest = rows.filter((row) => !picked.has(row.key));
    rest.sort((a, b) => b.fame - a.fame || a.label.localeCompare(b.label));
    const pool = shuffle(rest.slice(0, Math.max(need * 4, 40)));
    const usedIds = new Set(decoys.map((item) => item.id));
    for (const row of [...pool, ...rest]) {
      if (decoys.length >= need) break;
      if (picked.has(row.key) || usedIds.has(row.id)) continue;
      picked.add(row.key);
      usedIds.add(row.id);
      decoys.push(row);
    }
  }
  if (new Set(decoys.map((item) => item.id)).size !== decoys.length) return null;
  if (new Set([...decoys.map((item) => item.label), correctName]).size !== decoys.length + 1) return null;
  return decoys;
}

function titlesCollide(film, label) {
  const left = bareTitle(film.en).toLowerCase();
  const right = String(label || '').toLowerCase().trim();
  if (!left || !right) return true;
  if (left === right) return true;
  if (left.length > 4 && right.includes(left)) return true;
  if (right.length > 4 && left.includes(right)) return true;
  return false;
}

function factChoice(film, category, prompt, correctId, bannedIds, listOf, labelOf = personName, total = DEFAULT_LIST) {
  const label = correctId ? labelOf(correctId) : '';
  if (!correctId || !label) return null;
  if (category === 'based-on' && titlesCollide(film, label)) return null;
  const decoys = spreadLabeled(film, label, new Set([correctId, ...(bannedIds || [])]), listOf, labelOf, total);
  if (!decoys) return null;
  return factQuestion(film, category, prompt, label, correctId, decoys);
}

function distinctiveGenre(details) {
  const genres = details?.genres || [];
  return genres.find((id) => {
    const label = genreLabel(id).toLowerCase();
    return label && !GENERIC_GENRES.has(label);
  }) || genres[0] || '';
}

function factOptions(film, total = DEFAULT_LIST) {
  const details = filmBook().films.get(film.id);
  if (!details) return [];
  const castIds = (details.cast || []).map((member) => member.id);
  const genreId = distinctiveGenre(details);
  const built = [
    factChoice(film, 'director', 'Who directed this film?', details.directors?.[0], details.directors, (other) => other.directors, personName, total),
    factChoice(film, 'lead', 'Who is one of the leads?', castIds[0], castIds, (other) => (other.cast || []).map((member) => member.id), personName, total),
    factChoice(film, 'composer', 'Who composed the score?', details.composers?.[0], details.composers, (other) => other.composers, personName, total),
    factChoice(film, 'studio', 'Which studio released this film?', details.studios?.[0], details.studios, (other) => other.studios, personName, total),
    factChoice(film, 'country', 'Which country is it from?', details.countries?.[0], details.countries, (other) => other.countries, personName, total),
    factChoice(film, 'language', 'What language is it mainly in?', details.languages?.[0], details.languages, (other) => other.languages, personName, total),
    factChoice(film, 'based-on', 'What is this film based on?', details.basedOn?.[0], details.basedOn, (other) => other.basedOn, personName, total),
    factChoice(film, 'genre', 'What kind of film is this?', genreId, details.genres, (other) => other.genres, genreLabel, total),
  ];
  return built.filter(Boolean);
}

function obviousFact(fact) {
  const label = String(fact?.display || '').trim().toLowerCase();
  if (fact?.category === 'language' && label === 'english') return true;
  if (fact?.category === 'country' && (label === 'united states' || label === 'united states of america' || label === 'usa')) return true;
  if (fact?.category === 'genre' && GENERIC_GENRES.has(label)) return true;
  return false;
}

function pickFact(game, film) {
  const total = Math.max(4, Math.min(50, Number(game?.listCount) || DEFAULT_LIST));
  const options = factOptions(film, total).filter((item) => !obviousFact(item));
  if (!options.length) return null;
  const recent = game.recentFacts || [];
  const fresh = options.filter((item) => !recent.includes(item.category));
  const pool = fresh.length ? fresh : options;
  return pool[Math.floor(Math.random() * pool.length)];
}

function noteFact(game, fact) {
  if (!fact?.category) return;
  game.recentFacts = [...(game.recentFacts || []), fact.category].slice(-5);
}

function yearStep(film) {
  if (!Number.isInteger(film?.year)) return null;
  return {
    id: `round-year:${film.id}`,
    category: 'release-year',
    prompt: 'What year was this film released?',
    kind: 'year',
    askYear: true,
    year: film.year,
    revealYear: film.year,
    filmId: film.id,
    filmIds: [film.id],
    display: bareTitle(film.en),
    choices: [],
    correct: String(film.year),
    filmStep: 2,
  };
}

function factQuestion(film, category, prompt, label, correctId, decoys) {
  const choices = [{ id: correctId, label }, ...decoys.map((item) => ({ id: item.id, label: item.label }))];
  if (choices.length < 4) return null;
  if (new Set(choices.map((choice) => choice.id)).size !== choices.length) return null;
  if (new Set(choices.map((choice) => choice.label)).size !== choices.length) return null;
  return {
    id: `round-fact:${film.id}`,
    category,
    prompt,
    kind: 'choice',
    askYear: false,
    year: null,
    revealYear: null,
    filmId: film.id,
    filmIds: [film.id],
    display: label,
    choices,
    correct: correctId,
    filmStep: 3,
  };
}

function nextFilmTriple(game, allowReset = true) {
  const data = corpus();
  const used = game.usedFilms || new Set();
  const films = shuffle((data.films || []).filter((film) => !used.has(film.id) && clipFor(film.id)));
  for (const film of films) {
    const title = titleStep(game, film);
    const year = yearStep(film);
    const fact = pickFact(game, film);
    if (!title || !year || !fact) continue;
    return [title, year, fact];
  }
  if (allowReset && used.size) {
    game.usedFilms = new Set();
    return nextFilmTriple(game, false);
  }
  return null;
}

function orderChoices(list) {
  const clean = (list || []).map(({ id, label }) => ({ id: String(id), label: String(label) }));
  if (clean.length > 4) {
    return clean.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }));
  }
  return shuffle(clean);
}

function dressFilm(title, year, fact) {
  const clip = clipFor(title.filmId);
  if (!clip || !Number.isInteger(year?.year)) return null;
  const titles = orderChoices(title.choices);
  const facts = orderChoices(fact.choices);
  if (titles.length < 4 || new Set(titles.map((choice) => choice.id)).size !== titles.length) return null;
  if (facts.length < 4 || new Set(facts.map((choice) => choice.id)).size !== facts.length) return null;
  if (!titles.some((choice) => choice.id === String(title.correct))) return null;
  if (!facts.some((choice) => choice.id === String(fact.correct))) return null;
  return {
    id: `film:${title.filmId}`,
    category: 'film',
    prompt: '',
    kind: 'film',
    askYear: true,
    year: year.year,
    revealYear: year.year,
    filmId: title.filmId,
    filmIds: [title.filmId],
    display: title.display,
    choices: titles,
    correct: String(title.correct),
    factPrompt: fact.prompt,
    factChoices: facts,
    factCorrect: String(fact.correct),
    factDisplay: fact.display,
    filmStep: 1,
    media: { youtube: clip.youtube, image: clip.image },
    audio: clip.audio,
    options: [],
  };
}

function takeFilmStep(game) {
  game.filmQueue = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    const triple = nextFilmTriple(game);
    if (!triple) return null;
    const question = dressFilm(triple[0], triple[1], triple[2]);
    const filmId = triple[0]?.filmId;
    if (!question) {
      if (filmId) game.usedFilms.add(filmId);
      continue;
    }
    game.used.add(question.id);
    game.usedFilms.add(question.filmId);
    noteFact(game, triple[2]);
    return question;
  }
  return null;
}

export async function startRound(token) {
  const game = assertRunner(token, true);
  if (game.busy) return;
  if (!game.players.some((player) => !player.dummy)) throw new Error('Wait for at least one player.');
  if (!['lobby', 'reveal', 'error'].includes(game.phase)) throw new Error('Finish the current turn first.');
  const wantKind = process.env.SQ_ONLY_KIND || '';
  const questions = (corpus().questions || []).filter((item) => clipFor(item.filmId) && (!wantKind || item.kind === wantKind));
  if (!questions.length) throw new Error('The question bank is empty.');
  game.busy = true;
  try {
    clearRoundTimer(game);
    game.phase = 'loading';
    game.status = 'Picking a question…';
    game.current = null;
    game.results = null;
    emit(game);
    let question = null;
    if (!wantKind) {
      question = takeFilmStep(game);
    } else {
      for (let attempt = 0; attempt < 12; attempt++) {
        const picked = pickQuestion(questions, game);
        if (!picked) break;
        game.used.add(picked.id);
        const dressed = dressQuestion(picked);
        if (!dressed) continue;
        question = dressed;
        break;
      }
    }
    if (!question) {
      game.phase = 'error';
      game.status = 'No question is ready.';
      emit(game);
      return;
    }
    game.categoryCounts[question.category] = (game.categoryCounts[question.category] || 0) + 1;
    game.lastCategory = question.category;
    game.lastFilm = question.filmId || '';
    game.usedFilms = game.usedFilms || new Set();
    const filmIds = [question.filmId, ...(question.filmIds || [])].filter(Boolean);
    for (const id of filmIds) game.usedFilms.add(id);
    game.current = question;
    game.round += 1;
    if (question.filmStep === 1) game.film = (game.film || 0) + 1;
    for (const player of game.players) {
      player.answer = null;
      player.ready = false;
      player.hintLevel = 0;
      player.misses = [];
      player.last = null;
    }
    game.phase = 'arming';
    game.status = '';
    emit(game);
    game.armTimer = setTimeout(() => beginRound(game), 1500);
  } finally {
    game.busy = false;
  }
}

export function arm(token, round) {
  const game = requireHost(token);
  if (round && Number(round) !== game.round) return;
  beginRound(game);
}

export function answer(token, body) {
  const { game, session } = requireGame(token);
  if (game.phase !== 'round' || !game.current) return;
  const player = session.role === 'host' ? screenAnswerPlayer(game) : playerFromToken(game, token);
  if (!player || player.dummy) return;
  if (session.role === 'host' && game.current.kind !== 'year' && !game.current.askYear) return;
  const left = (game.roundEndsAt - Date.now()) / 1000;
  if (left <= -2) return;
  const question = game.current;
  let picked = acceptedGuess(game, body.answer ?? body.artist ?? body.choice ?? body.order);
  if (session.role === 'host') {
    picked = question.kind === 'year' ? null : (player.answer?.artist || null);
  } else if (question.hints && picked && !isCorrect(question, picked)) {
    const key = normKey(picked);
    player.misses = player.misses || [];
    if (key && !player.misses.includes(key)) {
      player.misses.push(key);
      player.hintLevel = Math.min(question.hints.length, player.misses.length);
    }
    if ((player.hintLevel || 0) < question.hints.length) picked = null;
  }
  const numeric = Number(body.year);
  const guessedYear = question.askYear && Number.isInteger(numeric) && numeric >= YEAR_MIN && numeric <= YEAR_MAX ? numeric : null;
  const rawFact = String(body.fact || '').trim();
  const guessedFact = question.factChoices?.some((choice) => choice.id === rawFact) ? rawFact : null;
  const secondsLeft = Math.max(0, left);
  if (body.preview || question.kind === 'film') {
    rememberAnswer(player, picked, guessedYear, secondsLeft, false, question, guessedFact);
    scheduleReadyMark(game);
    if (everyoneReady(game)) finishRound(game);
    else if (game.phase === 'round') emit(game);
    return;
  }
  rememberAnswer(player, picked, guessedYear, secondsLeft, Boolean(body.lock), question, guessedFact);
  scheduleReadyMark(game);
  const people = game.players.filter((item) => !item.dummy && countsTowardReady(item));
  const locked = people.length > 0 && people.every((item) => item.answer?.locked);
  if (everyoneReady(game) || (body.lock && locked)) finishRound(game);
  else emit(game);
}

function controllerToken(game) {
  const session = game.sessions.find((item) => item.role === 'player' && item.playerId === game.controllerId)
    || game.sessions.find((item) => item.role === 'player');
  return session?.token || '';
}

export async function skip(token) {
  const game = assertRunner(token);
  if (!['arming', 'round'].includes(game.phase)) return;
  clearRoundTimer(game);
  if (game.round > 0) game.round -= 1;
  game.phase = 'lobby';
  await startRound(token);
}

export async function replaceFailedClip(token, clue) {
  const { game, session } = requireGame(token);
  if (session.role !== 'host' && session.role !== 'player') throw new Error('Use the screen for that.');
  if (session.role === 'player') assertRunner(token);
  if (!['arming', 'round'].includes(game.phase) || !game.current) return;
  if (clue && game.current.id !== clue) return;
  noteUnplayable(game.current.filmId);
  const runner = controllerToken(game);
  if (!runner) return;
  clearRoundTimer(game);
  if (game.round > 0) game.round -= 1;
  game.phase = 'lobby';
  await startRound(runner);
}

export async function nextRound(token) {
  const game = assertRunner(token);
  if (game.phase === 'loading' || game.phase === 'arming' || game.phase === 'round') return;
  if (game.phase !== 'reveal' && game.phase !== 'error') throw new Error('The turn is still going.');
  if (game.finale || timeUp(game)) {
    openCelebration(game);
    return;
  }
  await startRound(token);
}

export function playAgain(token) {
  const game = assertRunner(token);
  clearRoundTimer(game);
  if (game.clockTimer) clearTimeout(game.clockTimer);
  game.clockTimer = null;
  clearFinaleTimer(game);
  for (const player of game.players) {
    player.score = 0;
    player.answer = null;
    player.last = null;
    player.stats = null;
    player.ready = false;
    player.hintLevel = 0;
    player.misses = [];
  }
  game.used = new Set();
  game.usedFilms = new Set();
  game.filmQueue = [];
  game.film = 0;
  game.categoryCounts = {};
  game.lastCategory = '';
  game.lastFilm = '';
  game.round = 0;
  game.current = null;
  game.results = null;
  game.winners = null;
  game.endsAt = null;
  game.finale = false;
  game.phase = 'lobby';
  game.status = '';
  emit(game);
}

export function endGame(token) {
  const game = assertRunner(token);
  if (game.phase === 'over') {
    closeGame(token);
    return;
  }
  if (game.phase === 'celebrate') return;
  clearRoundTimer(game);
  if (game.clockTimer) {
    clearTimeout(game.clockTimer);
    game.clockTimer = null;
  }
  game.finale = true;
  if ((game.phase === 'round' || game.phase === 'arming') && game.current) {
    if (game.phase === 'round') applyScores(game);
    game.phase = 'reveal';
    holdReveal(game);
    emit(game);
    return;
  }
  openCelebration(game);
}

export function closeGame(token) {
  const game = assertRunner(token);
  clearRoundTimer(game);
  if (game.clockTimer) clearTimeout(game.clockTimer);
  game.clockTimer = null;
  clearFinaleTimer(game);
  game.phase = 'closed';
  emit(game);
  games.delete(game.code);
  for (const session of game.sessions) byToken.delete(session.token);
  console.log(`Game ${game.code} closed.`);
}

function offerPoints(secondsLeft) {
  const seconds = Math.max(0, Math.min(ROUND_SEC, Math.ceil(Number(secondsLeft) || 0)));
  return 30 + seconds;
}

export function view(game, token) {
  const session = game.sessions.find((item) => item.token === token);
  if (!session || game.phase === 'closed') return { phase: 'closed', code: game.code };
  const data = corpus();
  const reveal = game.phase === 'reveal' || game.phase === 'over';
  const youPlayer = session.role === 'host'
    ? null
    : game.players.find((player) => player.id === session.playerId) || null;
  const question = game.current;
  const showPlay = question && (game.phase === 'round' || (session.role === 'host' && game.phase === 'arming'));
  const options = !showPlay || question?.kind !== 'title'
    ? []
    : (session.role === 'player' && game.typeTitles)
      ? []
      : (game.typeTitles
        ? (question.options || []).filter((name) => name !== question.display).slice(0, 18)
        : (session.role === 'host' ? (question.options || []).slice(0, 18) : (question.options || [])));
  return {
    code: game.code,
    phase: game.phase,
    status: game.status,
    serverNow: Date.now(),
    round: game.round,
    clue: question?.id && ['arming', 'round', 'reveal', 'over'].includes(game.phase) ? question.id : '',
    film: game.film || 0,
    step: question?.kind === 'film' ? 0 : ((showPlay || reveal) ? (question?.filmStep || 0) : 0),
    steps: 3,
    roundEndsAt: game.phase === 'round' ? game.roundEndsAt : null,
    roundSec: ROUND_SEC,
    endsAt: game.endsAt || null,
    finale: Boolean(game.finale),
    win: game.win,
    typeTitles: Boolean(game.typeTitles),
    listCount: game.listCount || DEFAULT_LIST,
    listCounts: LIST_COUNTS,
    wins: WINS,
    questionCount: (data.questions || []).length,
    categoryCount: new Set((data.questions || []).map((item) => item.category)).size,
    controller: game.players.find((player) => player.id === game.controllerId)?.name || '',
    links: origins().map((origin) => `${origin}/?join=${game.code}`),
    kind: showPlay || reveal ? question?.kind || '' : '',
    prompt: showPlay && question?.kind !== 'film' ? question?.prompt || '' : '',
    factPrompt: showPlay && question?.kind === 'film' ? question.factPrompt || '' : '',
    category: showPlay || reveal ? question?.category || '' : '',
    categoryLabel: (showPlay || reveal) && question?.kind !== 'film' ? (CATEGORY_LABELS[question?.category] || '') : '',
    askYear: Boolean(showPlay && question?.askYear),
    media: showPlay && session.role === 'host' && (question?.media?.youtube || question?.media?.image)
      ? { youtube: question.media.youtube || '', image: question.media.image || '' }
      : null,
    audio: showPlay && session.role === 'host' && question?.audio ? { url: question.audio, seek: false } : null,
    choices: showPlay && (question?.kind === 'choice' || question?.kind === 'film') ? question.choices.map(({ id, label }) => ({ id, label })) : [],
    factChoices: showPlay && question?.kind === 'film' ? question.factChoices.map(({ id, label }) => ({ id, label })) : [],
    items: showPlay && question?.kind === 'order' ? question.items.map(({ id, label }) => ({ id, label })) : [],
    players: [...game.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).map((player) => {
      const row = {
        id: player.id,
        name: player.name,
        avatar: player.avatar || '🎬',
        score: player.score,
        test: Boolean(player.dummy),
        guessed: Boolean(player.answer && (player.answer.artist || player.answer.year != null)),
        locked: Boolean(player.answer?.locked),
        ready: Boolean(player.ready),
      };
      if (session.role === 'host' && (game.phase === 'round' || game.phase === 'arming')) {
        const answer = player.answer;
        const complete = question?.kind === 'film'
          ? answerReady(question, answer)
          : Boolean(answer?.locked);
        if (complete && player.ready) row.status = 'ready';
        else if (complete) row.status = 'submitted';
        else row.status = 'choosing';
      }
      if (session.role === 'host' && game.phase === 'round' && player.answer && (player.answer.artist || player.answer.year != null)) {
        const guess = {};
        if (player.answer.artist) {
          guess.artistOffer = offerPoints(player.answer.artistSecondsLeft);
          guess.artistChangedAt = player.answer.artistChangedAt || 0;
        }
        if (player.answer.year != null) {
          guess.yearOffer = offerPoints(player.answer.yearSecondsLeft);
          guess.yearChangedAt = player.answer.yearChangedAt || 0;
        }
        row.guess = guess;
      }
      if (reveal && player.last) {
        row.gained = player.last.gained;
        row.artistGuess = labelFor(question, player.last.artist);
        row.yearGuess = player.last.year;
        row.artistPoints = player.last.artistPoints;
        row.yearPoints = player.last.yearPoints;
        row.yearDiff = player.last.yearDiff;
        row.soloArtist = Boolean(player.last.soloArtist);
        row.soloYear = Boolean(player.last.soloYear);
        row.factGuess = factLabel(question, player.last.fact);
        row.factPoints = player.last.factPoints || 0;
        row.soloFact = Boolean(player.last.soloFact);
      }
      return row;
    }),
    you: {
      role: session.role,
      playerId: youPlayer?.id || null,
      name: youPlayer?.name || 'Host',
      avatar: youPlayer?.avatar || '',
      running: session.role === 'player' && (!game.controllerId || game.controllerId === youPlayer?.id),
      hintLevel: youPlayer?.hintLevel || 0,
      hints: session.role === 'player'
        ? (question?.hints || []).slice(0, youPlayer?.hintLevel || 0).map((hint) => (
          hint && typeof hint === 'object' ? `${hint.label}: ${hint.text}` : String(hint || '')
        ))
        : [],
      answer: youPlayer?.answer ? {
        artist: youPlayer.answer.artist,
        label: labelFor(question, youPlayer.answer.artist),
        year: youPlayer.answer.year,
        locked: Boolean(youPlayer.answer.locked),
        artistSecondsLeft: youPlayer.answer.artistSecondsLeft,
        yearSecondsLeft: youPlayer.answer.yearSecondsLeft,
        artistChangedAt: youPlayer.answer.artistChangedAt || 0,
        yearChangedAt: youPlayer.answer.yearChangedAt || 0,
        fact: youPlayer.answer.fact || null,
      } : null,
    },
    options,
    yearKnown: Boolean(game.phase === 'round' && question?.askYear && question.year != null),
    answer: reveal && question ? {
      title: question.display,
      artist: question.kind === 'film' ? '' : (CATEGORY_LABELS[question.category] || question.category),
      year: question.revealYear ?? question.year ?? null,
      fact: question.kind === 'film' ? (question.factDisplay || '') : '',
      prompt: question.kind === 'film' ? (question.factPrompt || '') : question.prompt,
    } : null,
    winners: game.phase === 'celebrate' || game.phase === 'over' ? game.winners : null,
    stats: game.phase === 'over' ? summarizeAwards(game.players) : null,
  };
}

export function titleList(token) {
  const found = sessionGame(token);
  if (!found) return [];
  const { game, session } = found;
  if (session.role !== 'player' || !game.typeTitles) return [];
  corpus();
  return searchNames;
}

export function viewForToken(token) {
  const found = sessionGame(token);
  if (!found) return null;
  return view(found.game, token);
}

export function questionBankSummary() {
  const data = corpus();
  return {
    films: data.films?.length || 0,
    questions: data.questions?.length || 0,
    counts: data.counts || {},
    skipped: data.skipped || [],
  };
}
