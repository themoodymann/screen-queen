import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SKIPPED_ALWAYS } from '../lib/categories.js';
import { normKey, titleKey, titlesMatch } from '../lib/text.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AWARD_NAME = {
  Q102427: 'Best Picture',
  Q179808: "Palme d'Or",
  Q154590: 'Golden Bear',
  Q209459: 'Golden Lion',
};
const GENERIC_ROLE = /^(man|woman|boy|girl|narrator|himself|herself|themselves|doctor|cop|waiter|waitress|mother|father|son|daughter|friend|soldier|wife|husband|king|queen|extra|guest|reporter|detective|police officer|unnamed character|minor role)$/i;
const COMMON_WORD = new Set(['love', 'man', 'men', 'girl', 'night', 'day', 'last', 'big', 'red', 'blue', 'black', 'white', 'american', 'life', 'death', 'house', 'world', 'time', 'story', 'little', 'young', 'good', 'great', 'dark', 'lost', 'secret', 'star', 'war', 'city', 'street', 'woman', 'women', 'dead', 'wild', 'high', 'long', 'hard', 'true', 'real']);
const NOT_A_PLACE = /^(earth|world|universe|europe|asia|africa|america|north america|south america|oceania|middle east|space|sea|ocean)$/i;
const FILM_KIND = new Set(['Q11424', 'Q29168811', 'Q506240', 'Q24869', 'Q226730']);
const CITY_KIND = new Set(['Q515', 'Q1549591', 'Q3957', 'Q5119', 'Q200250', 'Q1637706', 'Q208511', 'Q7930989', 'Q51929311', 'Q5153359', 'Q15634694']);

const EMOJI = {
  titanic: '🚢🧊💔',
  jaws: '🦈🚤🌊',
  godfather: '🍊🤵🐴',
  'godfather part ii': '👶🤵🍋',
  'star wars': '🌌⚔️🤖',
  'star wars episode iv a new hope': '🌌⚔️🤖',
  matrix: '💊🕶️💻',
  'jurassic park': '🦕🌴🚧',
  'spirited away': '🐉🏯👻',
  parasite: '🏠🌧️🪜',
  inception: '🌀💤🏙️',
  'lion king': '🦁👑🌅',
  'forrest gump': '🏃🍫🪶',
  'pulp fiction': '💼🍔💃',
  'schindlers list': '📋🕯️🔴',
  casablanca: '✈️🎹💌',
  psycho: '🚿🏨🔪',
  shining: '🏨🪓❄️',
  'back to the future': '🚗⚡🕰️',
  alien: '🚀🥚👽',
  aliens: '🚀🔫👽',
  'wizard of oz': '👠🌪️🌈',
  'gone with the wind': '🔥👗🌳',
  'silence of the lambs': '🦋🍽️🔦',
  'fight club': '🧼👊',
  goodfellas: '🍝🔫🤝',
  'raiders of the lost ark': '🤠🐍📦',
  'dark knight': '🃏🦇🌃',
  avatar: '🌿🔵🌌',
  'toy story': '🤠🚀🧸',
  'wall e': '🤖🌱📦',
  coco: '🎸💀🌼',
  'black panther': '🐾👑🌍',
  'get out': '☕😮🏡',
  moonlight: '🌙🌊💙',
  'life of pi': '🐅🛶🌊',
  'slumdog millionaire': '💰📺🇮🇳',
  'seven samurai': '⚔️🌾7️⃣',
  metropolis: '🤖🏙️⚙️',
  'citizen kane': '🌹📰🛷',
  'apocalypse now': '🚁🔥🌊',
  'taxi driver': '🚕🌧️🔫',
  rocky: '🥊🏛️🏃',
  'la la land': '🎹🌆💜',
  whiplash: '🥁🩸',
  interstellar: '🚀⏳🌾',
  arrival: '👽⭕🕒',
  dune: '🏜️🪱✨',
  oppenheimer: '💣🔬🔥',
  barbie: '💗🎀👠',
  'everything everywhere all at once': '🥯👁️🌀',
  'lord of the rings': '💍🌋🧙',
  'lord of the rings the fellowship of the ring': '💍🌋🧙',
  'die hard': '🏢🎄💣',
  'terminator 2 judgment day': '🤖👍🔥',
  'blade runner': '🌧️🦄🏙️',
  gladiator: '🏛️⚔️🦁',
  'home alone': '🏠🎄😜',
  'groundhog day': '⏰🦫🔁',
  'princess bride': '❤️🗡️🏰',
  'dr strangelove': '💣🫡✈️',
  'clockwork orange': '🥛👁️🎩',
  'e t the extra terrestrial': '🚲🌕👽',
  'finding nemo': '🐠🌊🔎',
  frozen: '❄️👭⛄',
  up: '🎈🏠🐕',
  ghostbusters: '👻🚫🚗',
  'nightmare before christmas': '🎃🎄💀',
  joker: '🃏💄🪜',
  'iron man': '🤖❤️🔧',
  'avengers endgame': '🧤⏳🦸',
  'black swan': '🩰🦢🪞',
  'social network': '💻👥⚖️',
  'wolf of wall street': '📈💊🛥️',
  'django unchained': '🤠⛓️💥',
  'inglourious basterds': '🎬🔥🥛',
  'reservoir dogs': '🕶️💼🩸',
  'big lebowski': '🎳🥤🥛',
  fargo: '❄️🪓💰',
  'no country for old men': '🐄💨🔫',
  'there will be blood': '🛢️🎳⛪',
  'little miss sunshine': '🚐💛👧',
  'mean girls': '💗📓🏫',
  clueless: '🛍️💛📱',
  'legally blonde': '👛⚖️💗',
  'devil wears prada': '👠👗📓',
  'harry potter and the philosophers stone': '⚡🧙🏰',
  'harry potter and the sorcerers stone': '⚡🧙🏰',
  'howls moving castle': '🏰🔥🐦',
  'my neighbor totoro': '🌳🚌😺',
  'princess mononoke': '🐺🌲🏹',
  'grave of the fireflies': '🍬🪰😢',
  akira: '🏍️🔴🏙️',
  'your name': '☄️🔁🪐',
  oldboy: '🐙🔨📦',
  'memories of murder': '🌧️🔍🌾',
  'pans labyrinth': '🧚🌀🪨',
  amour: '🎹👴💔',
  'lives of others': '🎧🏢🇩🇪',
  'goodbye lenin': '🚩🛏️📺',
  'run lola run': '🏃‍♀️🔴☎️',
  downfall: '🏚️🎤🔥',
  'das boot': '🚢🌊😰',
  'wings of desire': '😇🎧🧱',
  'cinema paradiso': '🎞️❤️🏛️',
  'life is beautiful': '🎭👦🏆',
  'la dolce vita': '⛲🌃📷',
  rashomon: '🌧️🌲⚔️',
  'tokyo story': '🍵🚆👴',
  'in the mood for love': '🍜🌧️👗',
  'chungking express': '🍍⏰🚓',
  'crouching tiger hidden dragon': '🐅⚔️🎋',
  'farewell my concubine': '🎭👑🎻',
  trainspotting: '💉🏃🍺',
  'shaun of the dead': '🧟🏏🍺',
  'hot fuzz': '🚓🍦🏘️',
  'eternal sunshine of the spotless mind': '🧠💔❄️',
  her: '💌🤖🎧',
  'lost in translation': '🗼🏨🌃',
  'before sunrise': '🚂🌅💬',
  boyhood: '👦📆🚗',
  'grand budapest hotel': '🏨🎂💗',
  'moonrise kingdom': '🌙🏕️✉️',
  amelie: '💚📸🥐',
  intouchables: '😄🦽🎹',
  'anatomy of a fall': '⚖️🏔️🐕',
  'zone of interest': '🏡🌹🧱',
  'all quiet on the western front': '🪖🌧️💥',
  'portrait of a lady on fire': '🔥🎨👗',
  'call me by your name': '🍑☀️🚲',
  pianist: '🎹🏚️❄️',
  'requiem for a dream': '💊📉📺',
  memento: '📝🔁🩹',
  prestige: '🎩🐦⚡',
  'shutter island': '🏝️🧠🔍',
  departed: '🐀👮🕵️',
  'good will hunting': '🧮💙🏫',
  'shawshank redemption': '🧱🌧️🔨',
  'green mile': '🐭⚡💚',
  'cast away': '🏐🏝️✈️',
  'saving private ryan': '🎖️🏖️🪖',
  'jurassic world': '🦕🎢🌴',
  'close encounters of the third kind': '👽🥔🎵',
  'sound of music': '🎶⛰️👧',
  'mary poppins': '☂️🎤🪁',
  'singin in the rain': '☔💃🎬',
  'some like it hot': '👗🎷🚔',
  'sunset boulevard': '🎬⭐🏊',
  'all about eve': '🎭🏆🪞',
  apartment: '🏢❤️🍝',
  'its a wonderful life': '🔔👼🌉',
  vertigo: '🌀🌉👱',
  'rear window': '🪟🔍📷',
  'north by northwest': '🌽✈️🏃',
  rebecca: '🏠🌊👗',
  'maltese falcon': '🦅🗿🕵️',
  'african queen': '🚤🌊💑',
  'third man': '🎡🌃🎻',
  'touch of evil': '🚗💣🌃',
  chinatown: '💧🔍🍊',
  'rosemarys baby': '👶😈🏘️',
  exorcist: '✝️😱🛏️',
  halloween: '🎃🔪🏘️',
  'thing': '❄️👽🔥',
  'ex machina': '🤖🧪🏠',
  gravity: '🧑‍🚀🛰️🌑',
  'martian': '🥔🔴🚀',
  'blade runner 2049': '🌧️🐴🟠',
  'mad max fury road': '🚛🔥🏜️',
  'terminator': '🤖🔫🕶️',
  'lion king': '🦁👑🌅',
  'finding dory': '🐠🔵🌊',
  ratatouille: '🐀👨‍🍳🇫🇷',
  incredibles: '🦸‍♂️👨‍👩‍👧‍👦💥',
  'monsters inc': '🚪👶😱',
  shrek: '🧅🤴💚',
  'how to train your dragon': '🐉👦🔥',
  'spider man into the spider verse': '🕷️🎨🌐',
  'dark knight rises': '🦇🏙️🔥',
  'batman begins': '🦇🏙️🧗',
  logan: '🦾👴🌵',
  skyfall: '🇬🇧🔫🚂',
  goldfinger: '🥇🚗⛳',
  'casino royale': '🃏🩸🧳',
  'pretty woman': '👗🏨💎',
  'when harry met sally': '🍽️❤️🗣️',
  'groundhog day': '⏰🦫🔁',
  beetlejuice: '🖤👻🏠',
  'edward scissorhands': '✂️🌹❄️',
  'big fish': '🐟👢✨',
  amelie: '💚📸',
  'intouchables': '🚗😄🎹',
  'lives of others': '🎧🏢',
};

function shuffle(list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function hid(category, key) {
  const hash = crypto.createHash('sha1').update(`${category}\n${key}`).digest('hex').slice(0, 12);
  return `${category}:${hash}`;
}

function good(value) {
  const text = String(value || '').trim();
  return text.length >= 2 && text.length <= 80 && !/^Q\d+$/.test(text);
}

function goodRole(value) {
  const text = String(value || '').trim();
  if (!good(text) || text.length < 4) return false;
  if (GENERIC_ROLE.test(text)) return false;
  if (/^character\b/i.test(text)) return false;
  return true;
}

function nameOf(names, id) {
  return names[id]?.en || '';
}

function kindBlob(names, id) {
  const entry = names[id];
  if (!entry) return '';
  return (entry.p31 || []).map((kind) => nameOf(names, kind)).join(' ').toLowerCase();
}

function isFilmKind(names, id) {
  const kinds = names[id]?.p31 || [];
  if (kinds.some((kind) => FILM_KIND.has(kind))) return true;
  return /\b(film|movie)\b/.test(kindBlob(names, id));
}

function isHuman(names, id) {
  return (names[id]?.p31 || []).includes('Q5') || /\bhuman\b/.test(kindBlob(names, id));
}

function isCity(names, id) {
  const label = nameOf(names, id);
  if (!good(label) || NOT_A_PLACE.test(label)) return false;
  if ((names[id]?.p31 || []).some((kind) => CITY_KIND.has(kind))) return true;
  return /\b(city|town|capital|borough)\b/.test(kindBlob(names, id));
}

const NOVEL_KIND = new Set(['Q8261', 'Q1667921']);
const COMIC_KIND = new Set(['Q1004', 'Q8274', 'Q14406742']);
const PLAY_KIND = new Set(['Q25379', 'Q116476516']);
const BOOK_KIND = new Set(['Q571', 'Q7725634', 'Q47461344', 'Q277759', 'Q106974458', 'Q1279564', 'Q49084']);

function basedKind(names, id) {
  if (isHuman(names, id)) return 'real person';
  if (isFilmKind(names, id)) return 'film';
  const kinds = new Set(names[id]?.p31 || []);
  if ([...kinds].some((kind) => NOVEL_KIND.has(kind))) return 'novel';
  if ([...kinds].some((kind) => COMIC_KIND.has(kind))) return 'comic';
  if ([...kinds].some((kind) => PLAY_KIND.has(kind))) return 'play';
  if ([...kinds].some((kind) => BOOK_KIND.has(kind))) return 'book';
  const blob = kindBlob(names, id);
  if (/comic|manga|graphic novel|bande dessin/.test(blob)) return 'comic';
  if (/\bplay\b|stage play|dramatic work/.test(blob)) return 'play';
  if (/novel|novella/.test(blob)) return 'novel';
  if (/\bbook\b|literary work|memoir|biography|written work/.test(blob)) return 'book';
  return '';
}

function unqualified(film) {
  return String(film?.en || '').replace(/ \(\d{4}\)$/, '');
}

function acceptsNatural(accept, film) {
  const bare = normKey(unqualified(film));
  if (!bare) return false;
  return (accept || []).some((alias) => {
    const text = typeof alias === 'string' ? alias : alias?.text;
    const lang = typeof alias === 'string' ? 'en' : alias?.lang;
    return normKey(text) === bare || titleKey(text, lang) === bare;
  });
}

function leaks(prompt, accept) {
  const hay = ` ${normKey(prompt)} `;
  for (const alias of accept || []) {
    const full = normKey(alias.text);
    const bare = titleKey(alias.text, alias.lang);
    if (full.length >= 4 && hay.includes(` ${full} `)) return true;
    if (bare && bare !== full && bare.length >= 4 && hay.includes(` ${bare} `)) return true;
  }
  return false;
}

function themeLine(film, theme, { german = true } = {}) {
  if (theme) return `Theme: ${theme}. `;
  if (film?.swiss) return 'Theme: Swiss cinema. ';
  if (german && film?.german) return 'Theme: German-language films. ';
  return '';
}

function choiceLabel(film, peers, mode) {
  const clash = peers.filter((other) => other.en === film.en).length > 1;
  if (!clash) return film.en;
  if (mode === 'year') return `${film.en} (${film.year})`;
  if (mode === 'director' && film.directorNames?.[0]) return `${film.en} (${film.directorNames[0]})`;
  return null;
}

function makeChoice(category, prompt, correct, decoyFilms, { year = correct?.year, spoil = 'skip', theme = '', autoTheme = false, leakAliases = null } = {}) {
  if (!correct?.id || decoyFilms?.length !== 3) return null;
  const group = [correct, ...decoyFilms];
  const labels = group.map((film) => choiceLabel(film, group, spoil));
  if (labels.some((label) => !label)) return null;
  if (new Set(labels).size !== labels.length) return null;
  if (labels.some((label) => /\((?:19|20)\d{2}\)/.test(label))) return null;
  const hard = decoyFilms[2];
  let prefix = '';
  if (theme && !/^the \d{3,4}s$/.test(theme)) prefix = `Theme: ${theme}. `;
  else if (autoTheme && correct.swiss && hard?.swiss) prefix = 'Theme: Swiss cinema. ';
  else if (autoTheme && correct.german && hard?.german) prefix = 'Theme: German-language films. ';
  const text = `${prefix}${prompt}`;
  if (leaks(text, leakAliases || correct.aliases)) return null;
  return {
    id: hid(category, `${correct.id}|${text}|${decoyFilms.map((film) => film.id).join('|')}`),
    category,
    prompt: text,
    kind: 'choice',
    askYear: false,
    year: null,
    revealYear: year ?? correct.year ?? null,
    filmId: correct.id,
    filmIds: [correct.id],
    display: labels[0],
    fame: correct.sitelinks || 0,
    choices: group.map((film, index) => ({ id: film.id, label: labels[index] })),
    correct: correct.id,
    cue: cueFor(correct, false),
  };
}

function cueFor(film, yearAnswer) {
  prepareFilm(film);
  const genre = film.genreNames?.[0] || '';
  const mood = genre.toLowerCase();
  let fact = 'A feature film.';
  if (yearAnswer) fact = film.animated ? 'It is animated.' : 'It is a live-action feature.';
  else if (film.animated) fact = 'It is animated.';
  else if (film.runtime >= 150) fact = 'It runs long, past two and a half hours.';
  else if (film.runtime && film.runtime <= 95) fact = 'It is a short feature, under an hour and a half.';
  else if (genre) fact = `Told as a ${mood} story.`;
  const hue = yearAnswer ? 32 : ((genre.length * 47) + ((film._shape || 3) * 13)) % 360;
  return { hue, mood: mood || 'drama', fact };
}

function makeYear(category, film, prompt) {
  if (!Number.isInteger(film?.year) || !prompt || String(prompt).includes(String(film.year))) return null;
  if (leaks(prompt, film.aliases)) return null;
  return {
    id: hid(category, `${film.id}|${prompt}`),
    category,
    prompt,
    kind: 'year',
    askYear: true,
    year: film.year,
    revealYear: film.year,
    filmId: film.id,
    filmIds: [film.id],
    display: String(film.year),
    fame: film.sitelinks || 0,
    choices: [],
    correct: String(film.year),
    cue: cueFor(film, true),
  };
}

function pickRanked(pool, film, ok) {
  let best = null;
  let fame = -1;
  for (const other of pool) {
    if (!other || other.id === film.id || !other.en || other.en === film.en || !ok(other)) continue;
    const score = other.sitelinks || 0;
    if (score > fame || (score === fame && best && String(other.id) < String(best.id))) {
      best = other;
      fame = score;
    }
  }
  return best;
}

function makePuzzle(category, film, prompt, fits) {
  const hard = pickRanked(bankFilms, film, (other) => fits(other) && sameKind(film, other) && !conflicts(other, answerKeys(film.aliases)));
  if (!hard) return null;
  const easy = pickRanked(bankFilms, film, (other) => other.id !== hard.id && !fits(other) && yearGap(film, other) >= 25 && !sameKind(film, other));
  const medium = pickRanked(bankFilms, film, (other) => other.id !== hard.id && other.id !== easy?.id && !fits(other) && yearGap(film, other) >= 8 && yearGap(film, other) <= 20);
  if (!easy || !medium) return null;
  return makeChoice(category, prompt, film, [easy, medium, hard], { spoil: 'skip', autoTheme: false });
}

const SHAPED = new Set(['vowels', 'hangman', 'anagram', 'one-word', 'number-title', 'first-word']);

function makeTitle(category, film, prompt, { theme = '', german = true, accept = null } = {}) {
  const answers = accept || film.aliases;
  if (!answers?.length || !acceptsNatural(answers, film)) return null;
  const wrong = closest(bankFilms, film, 3, (other) => !conflicts(other, answerKeys(answers)), SHAPED.has(category));
  if (!wrong) return null;
  return makeChoice(category, prompt, film, wrong, {
    spoil: 'skip',
    theme,
    autoTheme: !theme && german,
    year: film.year,
    leakAliases: answers,
  });
}

function makeOrder(category, prompt, ordered, theme) {
  const labels = ordered.map((film) => choiceLabel(film, ordered, 'skip'));
  if (labels.some((label) => !label)) return null;
  if (new Set(labels).size !== labels.length || ordered.length !== 3) return null;
  const named = ordered.map((film, index) => ({ ...film, en: labels[index] }));
  const swap = (i, j) => {
    const copy = named.slice();
    [copy[i], copy[j]] = [copy[j], copy[i]];
    return copy;
  };
  const adjacent = [[0, 1], [1, 2]].map(([i, j]) => ({
    list: swap(i, j),
    gap: Math.abs((named[i].year || 0) - (named[j].year || 0)),
  })).sort((a, b) => a.gap - b.gap || a.list.map((film) => film.id).join('>').localeCompare(b.list.map((film) => film.id).join('>')));
  const easy = [...named].reverse();
  const medium = adjacent[1].list;
  const hard = adjacent[0].list;
  const correctKey = named.map((film) => film.id).join('>');
  const choices = [named, easy, medium, hard].map((list) => ({
    id: list.map((film) => film.id).join('>'),
    label: list.map((film) => film.en).join(' → '),
  }));
  if (new Set(choices.map((choice) => choice.id)).size !== 4) return null;
  if (new Set(choices.map((choice) => choice.label)).size !== 4) return null;
  if (choices.some((choice) => /\((?:19|20)\d{2}\)/.test(choice.label))) return null;
  const text = `${theme ? `Theme: ${theme}. ` : ''}${prompt}`;
  return {
    id: hid(category, `${correctKey}|${text}`),
    category,
    prompt: text,
    kind: 'choice',
    askYear: false,
    year: null,
    revealYear: ordered[ordered.length - 1].year,
    filmId: ordered[0].id,
    filmIds: ordered.map((film) => film.id),
    display: choices[0].label,
    fame: Math.max(...ordered.map((film) => film.sitelinks || 0)),
    choices,
    correct: correctKey,
    cue: cueFor(ordered[0], false),
  };
}

let bankFilms = [];

function titleShape(film) {
  return normKey(unqualified(film)).replace(/ /g, '');
}

function answerKeys(answers) {
  const keys = new Set();
  for (const alias of answers || []) {
    const text = typeof alias === 'string' ? alias : alias?.text;
    const lang = typeof alias === 'string' ? 'en' : alias?.lang;
    const full = normKey(text);
    if (full) keys.add(full);
    const bare = titleKey(text, lang);
    if (bare) keys.add(bare);
  }
  return keys;
}

function prepareFilm(film) {
  if (!film || film._ready) return film;
  film._ready = true;
  film._genres = new Set((film.genreNames || []).map((label) => String(label).toLowerCase()));
  film._shape = titleShape(film).length;
  film._keys = answerKeys(film.aliases);
  const en = normKey(film.en);
  if (en) film._keys.add(en);
  const bare = titleKey(film.en, 'en');
  if (bare) film._keys.add(bare);
  return film;
}

function yearGap(film, other) {
  if (!film?.year || !other?.year) return 40;
  return Math.abs(film.year - other.year);
}

function sharesGenre(film, other) {
  const genres = film._genres;
  if (!genres || !other._genres) return false;
  for (const label of genres) if (other._genres.has(label)) return true;
  return false;
}

function sharesCredit(film, other) {
  return (film.directors || []).some((id) => (other.directors || []).includes(id))
    || (film.series || []).some((id) => (other.series || []).includes(id));
}

function closeness(film, other) {
  let score = 0;
  const gap = yearGap(film, other);
  if (gap <= 4) score += 8;
  else if (gap <= 10) score += 5;
  else if (gap <= 18) score += 2;
  else if (gap >= 35) score -= 6;
  else if (gap >= 25) score -= 3;
  if (sharesGenre(film, other)) score += 4;
  if (sharesCredit(film, other)) score += 5;
  if (Boolean(film.animated) === Boolean(other.animated)) score += 1;
  const shapeGap = Math.abs((other._shape || 0) - (film._shape || 0));
  if (shapeGap <= 2) score += 2;
  else if (shapeGap >= 8) score -= 3;
  return score;
}

function conflicts(other, answersOrKeys) {
  if (!other?.en) return true;
  const keys = answersOrKeys instanceof Set ? answersOrKeys : answerKeys(answersOrKeys);
  for (const key of other._keys || []) if (keys.has(key)) return true;
  return false;
}

function sameKind(film, other, shape = false) {
  const close = yearGap(film, other) <= 10 || sharesGenre(film, other) || sharesCredit(film, other);
  if (!shape) return close;
  return close && Math.abs((other._shape || 0) - (film._shape || 0)) <= 2;
}

function tieredThree(film, pool, ok, shape = false) {
  const usable = [];
  let hard = null;
  let hardScore = -Infinity;
  for (const other of pool) {
    if (!other || other.id === film.id || !other.en || other.en === film.en || !ok(other)) continue;
    const score = closeness(film, other);
    other._near = score;
    usable.push(other);
    if (sameKind(film, other, shape) && score > hardScore) {
      hard = other;
      hardScore = score;
    }
  }
  if (usable.length < 3) return null;
  if (!hard) {
    for (const other of usable) {
      if (other._near > hardScore) {
        hard = other;
        hardScore = other._near;
      }
    }
  }
  let easy = null;
  let easyScore = Infinity;
  let easyFame = -1;
  let fallback = null;
  let fallbackScore = Infinity;
  let fallbackFame = -1;
  for (const other of usable) {
    if (other.id === hard.id) continue;
    const score = other._near;
    const fame = other.sitelinks || 0;
    if (score < fallbackScore || (score === fallbackScore && fame > fallbackFame)) {
      fallback = other;
      fallbackScore = score;
      fallbackFame = fame;
    }
    if (score <= hardScore - 4 && !sameKind(film, other, shape) && (!easy || fame > easyFame || (fame === easyFame && score < easyScore))) {
      easy = other;
      easyScore = score;
      easyFame = fame;
    }
  }
  if (!easy) {
    easy = fallback;
    easyScore = fallbackScore;
  }
  const mid = (hardScore + easyScore) / 2;
  let medium = null;
  let mediumDist = Infinity;
  for (const other of usable) {
    if (!easy || other.id === hard.id || other.id === easy.id) continue;
    const dist = Math.abs(other._near - mid);
    if (dist < mediumDist) {
      medium = other;
      mediumDist = dist;
    }
  }
  if (!easy || !medium) return null;
  return [easy, medium, hard];
}

function closest(pool, film, count, ok, shape = false) {
  prepareFilm(film);
  if (count === 1) {
    let best = null;
    let bestScore = -Infinity;
    for (const other of pool) {
      if (!other || other.id === film.id || !other.en || other.en === film.en || !ok(other)) continue;
      const score = closeness(film, other);
      if (score > bestScore || (score === bestScore && (other.sitelinks || 0) > (best?.sitelinks || 0))) {
        best = other;
        bestScore = score;
      }
    }
    return best ? [best] : null;
  }
  if (count !== 3) return null;
  return tieredThree(film, pool, ok, shape);
}

function takeTop(questions, max, filmsById) {
  const sorted = questions.slice().sort((a, b) => b.fame - a.fame || a.id.localeCompare(b.id));
  const chosen = sorted.slice(0, max);
  const ensure = (pred, count) => {
    if (chosen.some((question) => pred(filmsById.get(question.filmId)))) return;
    const extras = sorted.filter((question) => pred(filmsById.get(question.filmId)) && !chosen.includes(question));
    for (let i = 0; i < count && i < extras.length && chosen.length; i++) {
      chosen[chosen.length - 1 - i] = extras[i];
    }
  };
  ensure((film) => film?.swiss, 2);
  ensure((film) => film?.german, 2);
  const seen = new Set();
  return chosen.filter((question) => {
    if (!question || seen.has(question.id)) return false;
    seen.add(question.id);
    return true;
  });
}

function decade(film) {
  return Math.floor(film.year / 10) * 10;
}

function distinctThree(list) {
  const picked = [];
  const years = new Set();
  const titles = new Set();
  for (const film of list) {
    if (years.has(film.year) || titles.has(film.en)) continue;
    years.add(film.year);
    titles.add(film.en);
    picked.push(film);
    if (picked.length === 3) return picked;
  }
  return null;
}

function build(raw) {
  const names = raw.names || {};
  let films = raw.films.map((film) => {
    const aliases = [{ text: film.en, lang: 'en' }];
    if (film.de) aliases.push({ text: film.de, lang: 'de' });
    for (const item of film.originals || []) {
      if (item?.text) aliases.push({ text: item.text, lang: item.lang || 'en' });
    }
    const cast = (film.cast || []).map((person) => ({
      id: person.id,
      name: nameOf(names, person.id),
      characters: (person.characters || []).map((role) => nameOf(names, role)).filter(goodRole),
    })).filter((person) => good(person.name));
    const genreNames = (film.genres || []).map((id) => nameOf(names, id)).filter(good);
    return {
      ...film,
      aliases,
      directorNames: (film.directors || []).map((id) => nameOf(names, id)).filter(good),
      cast,
      genreNames,
      countryNames: (film.countries || []).map((id) => nameOf(names, id)).filter(good),
      languageNames: (film.languages || []).map((id) => nameOf(names, id)).filter(good),
      composerNames: (film.composers || []).map((id) => nameOf(names, id)).filter(good),
      studioNames: (film.studios || []).map((id) => nameOf(names, id)).filter(good),
      seriesNames: (film.series || []).map((id) => nameOf(names, id)).filter(good),
      locationNames: (film.locations || []).filter((id) => isCity(names, id)).map((id) => nameOf(names, id)).filter((label) => good(label) && !NOT_A_PLACE.test(label)),
      swiss: (film.countries || []).includes('Q39'),
      german: (film.languages || []).includes('Q188'),
      hollywood: (film.countries || []).includes('Q30'),
      english: (film.languages || []).includes('Q1860'),
      animated: (film.p31 || []).includes('Q29168811') || genreNames.some((label) => /animat|anime|cartoon/i.test(label)),
      comedy: genreNames.some((label) => /comedy/i.test(label)) && !genreNames.some((label) => /thriller/i.test(label)),
      thriller: genreNames.some((label) => /thriller/i.test(label)) && !genreNames.some((label) => /comedy/i.test(label)),
      inSeries: (film.series || []).length > 0,
    };
  }).filter((film) => film.en && film.year >= 1915 && film.year <= 2026);

  const keyOwners = new Map();
  for (const film of films) {
    const keys = new Set();
    for (const alias of film.aliases) {
      const full = normKey(alias.text);
      const bare = titleKey(alias.text, alias.lang);
      if (full) keys.add(`f:${full}`);
      if (bare) keys.add(`b:${bare}`);
    }
    for (const key of keys) {
      if (!keyOwners.has(key)) keyOwners.set(key, new Set());
      keyOwners.get(key).add(film.id);
    }
  }
  const shared = new Set();
  for (const [key, owners] of keyOwners) {
    if (owners.size > 1) shared.add(key);
  }
  for (const film of films) {
    const next = [];
    for (const alias of film.aliases) {
      const full = normKey(alias.text);
      const bare = titleKey(alias.text, alias.lang);
      if ((full && shared.has(`f:${full}`)) || (bare && shared.has(`b:${bare}`))) continue;
      next.push(alias);
    }
    const qualified = `${film.en.replace(/ \(\d{4}\)$/, '')} (${film.year})`;
    if (!next.some((alias) => normKey(alias.text) === normKey(film.en))) {
      film.en = qualified;
      next.push({ text: qualified, lang: 'en' });
    }
    film.aliases = next;
  }

  const byId = new Map(films.map((film) => [film.id, film]));
  const famous = films.slice().sort((a, b) => b.sitelinks - a.sitelinks || a.en.localeCompare(b.en));
  bankFilms = films;
  for (const film of films) prepareFilm(film);
  const out = [];

  const cast = [];
  for (const film of famous) {
    if (film.cast.length < 3 || !film.directorNames.length) continue;
    const actors = film.cast.slice(0, 3).map((person) => person.name);
    if (actors.some((name) => titlesMatch(name, film.aliases))) continue;
    if (film.directorNames.some((name) => titlesMatch(name, film.aliases))) continue;
    const theme = '';
    const question = makeTitle('cast', film, `Name the film. Three actors: ${actors[0]}, ${actors[1]} and ${actors[2]}.`, {
      askYear: false,
      theme,
      hints: [
        { label: 'Director', text: film.directorNames.join(' & ') },
        { label: 'Year', text: String(film.year) },
      ],
    });
    if (question) cast.push(question);
  }
  out.push(...takeTop(cast, 70, byId));

  const directorQs = [];
  for (const film of famous) {
    const directorId = film.directors?.[0];
    const director = film.directorNames[0];
    if (!directorId || !director) continue;
    const wrong = closest(films, film, 3, (other) => !(other.directors || []).includes(directorId));
    if (!wrong) continue;
    const theme = film.directorNames.length === 1 ? 'one director' : '';
    const question = makeChoice('director', `Which film did ${director} direct?`, film, wrong, { spoil: 'year', theme, askYear: true });
    if (question) directorQs.push(question);
  }
  out.push(...takeTop(directorQs, 40, byId));

  const composerQs = [];
  for (const film of famous) {
    const composerId = film.composers?.[0];
    const composer = film.composerNames[0];
    if (!composerId || !composer) continue;
    const wrong = closest(films, film, 3, (other) => !(other.composers || []).includes(composerId));
    if (!wrong) continue;
    const question = makeChoice('composer', `Which film did ${composer} score?`, film, wrong, { spoil: 'year' });
    if (question) composerQs.push(question);
  }
  out.push(...takeTop(composerQs, 32, byId));

  const characterQs = [];
  for (const film of famous) {
    const roles = [];
    for (const person of film.cast) {
      for (const role of person.characters) {
        if (role.split(/\s+/).length < 2) continue;
        if (titlesMatch(role, film.aliases)) continue;
        roles.push(role);
      }
    }
    if (roles.length < 2) continue;
    const theme = '';
    const question = makeTitle('characters', film, `Name the film. Characters: ${roles[0]} and ${roles[1]}.`, { theme });
    if (question) characterQs.push(question);
  }
  out.push(...takeTop(characterQs, 40, byId));

  const countryQs = [];
  for (const film of famous) {
    const countryId = film.countries?.[0];
    const country = film.countryNames[0];
    if (!countryId || !country) continue;
    const director = film.directorNames?.[0];
    const lead = film.cast?.[0]?.name;
    if (!director || !lead || titlesMatch(lead, film.aliases) || titlesMatch(director, film.aliases)) continue;
    const question = makeYear('country-year', film, `A ${country} film. Directed by ${director}. ${lead} is one of the leads. What year was it released?`);
    if (question) countryQs.push(question);
  }
  out.push(...takeTop(countryQs, 36, byId));

  const releaseYear = [];
  for (const film of famous) {
    const director = film.directorNames?.[0];
    const lead = film.cast?.[1]?.name || film.cast?.[0]?.name;
    if (!director || !lead || titlesMatch(lead, film.aliases) || titlesMatch(director, film.aliases)) continue;
    const question = makeYear('release-year', film, `Directed by ${director}. ${lead} is one of the leads. What year was it released?`);
    if (question) releaseYear.push(question);
  }
  out.push(...takeTop(releaseYear, 40, byId));

  const languageQs = [];
  for (const film of famous) {
    const languageId = film.languages?.[0];
    const language = film.languageNames[0];
    if (!languageId || !language) continue;
    const wrong = closest(films, film, 3, (other) => (other.languages || []).length && !(other.languages || []).includes(languageId));
    if (!wrong) continue;
    const question = makeChoice('language', `Which film was originally in ${language}?`, film, wrong, { spoil: 'skip' });
    if (question) languageQs.push(question);
  }
  out.push(...takeTop(languageQs, 28, byId));

  const based = [];
  for (const film of famous) {
    for (const workId of film.basedOn || []) {
      const kind = basedKind(names, workId);
      if (!['novel', 'comic', 'play', 'real person', 'book'].includes(kind)) continue;
      const title = nameOf(names, workId);
      if (!good(title) || title.length < 3) continue;
      if (titlesMatch(title, film.aliases)) continue;
      const users = films.filter((other) => (other.basedOn || []).includes(workId));
      if (users.length !== 1) continue;
      const phrase = kind === 'real person' ? 'real person' : kind;
      const question = makeTitle('based-on', film, `Based on the ${phrase} ${title}. Name the film.`);
      if (question) based.push(question);
      break;
    }
  }
  out.push(...takeTop(based, 36, byId));

  const studioQs = [];
  for (const film of famous) {
    const studioId = film.studios?.[0];
    const studio = film.studioNames[0];
    if (!studioId || !studio || studio.length < 4) continue;
    if (/production company|film studio/i.test(studio)) continue;
    const wrong = closest(films, film, 3, (other) => !(other.studios || []).includes(studioId));
    if (!wrong) continue;
    const question = makeChoice('studio', `Which film was produced by ${studio}?`, film, wrong, { spoil: 'skip' });
    if (question) studioQs.push(question);
  }
  out.push(...takeTop(studioQs, 24, byId));

  const bothQs = [];
  for (const film of famous) {
    const person = film.cast.slice(0, 3).find((member) => (film.directors || []).includes(member.id));
    if (!person) continue;
    const wrong = closest(films, film, 3, (other) => !((other.directors || []).includes(person.id) && (other.cast || []).some((member) => member.id === person.id)));
    if (!wrong) continue;
    const question = makeChoice('actor-director', `In which film did ${person.name} star and direct?`, film, wrong, { spoil: 'year', theme: 'one actor' });
    if (question) bothQs.push(question);
  }
  out.push(...takeTop(bothQs, 24, byId));

  const twoRoles = [];
  for (const film of famous) {
    const person = film.cast.find((member) => member.characters.length >= 2);
    if (!person) continue;
    const sharedRoles = new Set();
    for (const other of film.cast) {
      if (other.id === person.id) continue;
      for (const role of other.characters) sharedRoles.add(normKey(role));
    }
    const roles = [];
    const seenRoles = new Set();
    for (const role of person.characters) {
      const key = normKey(role);
      if (!key || seenRoles.has(key) || sharedRoles.has(key)) continue;
      seenRoles.add(key);
      roles.push(role);
    }
    if (roles.length < 2) continue;
    const [first, second] = roles;
    if (titlesMatch(first, film.aliases) || titlesMatch(second, film.aliases)) continue;
    const question = makeTitle('two-roles', film, `${person.name} plays ${first} and ${second}. Name the film.`, { theme: 'one actor' });
    if (question) twoRoles.push(question);
  }
  out.push(...takeTop(twoRoles, 24, byId));

  const cityQs = [];
  for (const film of famous) {
    const place = film.locationNames.find((label) => !normKey(film.en).includes(normKey(label)));
    if (!place) continue;
    const placeId = (film.locations || []).find((id) => nameOf(names, id) === place);
    if (!placeId) continue;
    const wrong = closest(films, film, 3, (other) => !(other.locations || []).includes(placeId));
    if (!wrong) continue;
    const question = makeChoice('city', `Which film is set in ${place}?`, film, wrong, { spoil: 'skip' });
    if (question) cityQs.push(question);
  }
  out.push(...takeTop(cityQs, 24, byId));

  const germanQs = [];
  for (const film of famous) {
    if (!film.de) continue;
    const germanAlias = { text: film.de, lang: 'de' };
    if (titlesMatch(film.de, film.aliases.filter((alias) => alias.lang !== 'de'))) continue;
    const accept = film.aliases.filter((alias) => alias.lang !== 'de' && !titlesMatch(alias.text, [germanAlias]));
    if (!accept.length) continue;
    const question = makeTitle('de-title', film, `The German title is “${film.de}”. Name the original or English title.`, {
      german: false,
      accept,
      askYear: true,
    });
    if (question) germanQs.push(question);
  }
  out.push(...takeTop(germanQs, 30, byId));

  const originalQs = [];
  for (const film of famous) {
    const original = (film.originals || []).find((item) => item?.text && item.lang && item.lang !== 'en' && item.lang !== 'de' && !titlesMatch(item.text, film.aliases.filter((alias) => alias.lang === 'en' || alias.lang === 'de')));
    if (!original) continue;
    const accept = film.aliases.filter((alias) => (alias.lang === 'en' || alias.lang === 'de') && !titlesMatch(alias.text, [original]));
    if (!accept.length) continue;
    const question = makeTitle('orig-title', film, `The original title is “${original.text}”. Name the English or German title.`, {
      german: false,
      accept,
    });
    if (question) originalQs.push(question);
  }
  out.push(...takeTop(originalQs, 30, byId));

  const winners = new Map();
  for (const film of films) {
    for (const award of film.awards || []) {
      if (!award.won || !award.year || !AWARD_NAME[award.id]) continue;
      const key = `${award.id}:${award.year}`;
      if (!winners.has(key)) winners.set(key, []);
      winners.get(key).push(film);
    }
  }
  const awardName = [];
  for (const [key, group] of winners) {
    if (group.length !== 1) continue;
    const [awardId, yearText] = key.split(':');
    const film = group[0];
    const question = makeTitle('award-name', film, `${AWARD_NAME[awardId]}, ${yearText}. Name the winning film.`, { askYear: false, german: true });
    if (question) awardName.push(question);
  }
  out.push(...takeTop(awardName, 80, byId));

  const wonByAward = new Map();
  const nominatedOnly = new Map();
  for (const film of films) {
    const won = new Set();
    const nominated = new Set();
    for (const award of film.awards || []) {
      if (!AWARD_NAME[award.id]) continue;
      if (award.won) won.add(award.id);
      else nominated.add(award.id);
    }
    for (const awardId of won) {
      if (!wonByAward.has(awardId)) wonByAward.set(awardId, []);
      wonByAward.get(awardId).push(film);
    }
    for (const awardId of nominated) {
      if (won.has(awardId)) continue;
      if (!nominatedOnly.has(awardId)) nominatedOnly.set(awardId, []);
      nominatedOnly.get(awardId).push(film);
    }
  }
  const awardResult = [];
  for (const [awardId, nominees] of nominatedOnly) {
    const winners = wonByAward.get(awardId) || [];
    for (const film of nominees) {
      const wrong = closest(winners, film, 3, () => true);
      if (!wrong) continue;
      const question = makeChoice(
        'award-result',
        `Which of these was nominated for the ${AWARD_NAME[awardId]} but did not win it?`,
        film,
        wrong,
        { spoil: 'year' },
      );
      if (question) awardResult.push(question);
    }
  }
  out.push(...takeTop(awardResult, 40, byId));

  const older = [];
  for (const film of famous.slice(0, 400)) {
    const hard = pickRanked(films, film, (item) => item.year >= film.year + 2 && item.year <= film.year + 6 && sharesGenre(film, item));
    const medium = pickRanked(films, film, (item) => hard && item.id !== hard.id && item.year >= film.year + 12 && item.year <= film.year + 20);
    const easy = pickRanked(films, film, (item) => hard && medium && item.id !== hard.id && item.id !== medium.id && item.year >= film.year + 28 && !sharesGenre(film, item));
    if (!hard || !medium || !easy) continue;
    const question = makeChoice('older', 'Which film is older?', film, [easy, medium, hard], { spoil: 'skip' });
    if (question) older.push(question);
  }
  out.push(...takeTop(older, 28, byId));

  const longer = [];
  for (const film of famous) {
    if (!film.runtime || film.runtime < 100 || film.runtime > 240) continue;
    const hard = pickRanked(films, film, (item) => item.runtime && film.runtime - item.runtime >= 12 && film.runtime - item.runtime <= 22 && yearGap(film, item) <= 10);
    const medium = pickRanked(films, film, (item) => hard && item.id !== hard.id && item.runtime && film.runtime - item.runtime >= 30 && film.runtime - item.runtime <= 45);
    const easy = pickRanked(films, film, (item) => hard && medium && item.id !== hard.id && item.id !== medium.id && item.runtime && film.runtime - item.runtime >= 55 && yearGap(film, item) >= 25);
    if (!hard || !medium || !easy) continue;
    const question = makeChoice('runtime', 'Which film is longer?', film, [easy, medium, hard], { spoil: 'skip' });
    if (question) longer.push(question);
  }
  out.push(...takeTop(longer, 24, byId));

  const remakes = [];
  for (const film of famous) {
    for (const sourceId of film.basedOn || []) {
      if (basedKind(names, sourceId) !== 'film' && !isFilmKind(names, sourceId)) continue;
      const known = byId.get(sourceId);
      const title = known?.en || nameOf(names, sourceId);
      if (!good(title)) continue;
      const original = known || {
        id: sourceId,
        en: title,
        year: names[sourceId]?.year || null,
        sitelinks: film.sitelinks,
        aliases: [{ text: title, lang: 'en' }],
        directorNames: (names[sourceId]?.directors || []).map((id) => nameOf(names, id)).filter(good),
        directors: names[sourceId]?.directors || [],
      };
      if (titlesMatch(original.en, film.aliases) || titlesMatch(film.en, original.aliases || [])) continue;
      const decoys = closest(films, original.year ? original : film, 3, (item) => item.id !== film.id && item.id !== sourceId);
      if (!decoys) continue;
      const question = makeChoice('remake', `Which film is the original that “${film.en}” is based on?`, original, decoys, {
        year: original.year,
        spoil: 'skip',
        theme: 'sequels',
        leakAliases: original.aliases,
      });
      if (question) remakes.push(question);
      break;
    }
  }
  out.push(...takeTop(remakes, 20, byId));

  const byDirector = new Map();
  const bySeries = new Map();
  for (const film of films) {
    for (const id of film.directors || []) {
      if (!byDirector.has(id)) byDirector.set(id, []);
      byDirector.get(id).push(film);
    }
    for (const id of film.series || []) {
      if (!bySeries.has(id)) bySeries.set(id, []);
      bySeries.get(id).push(film);
    }
  }
  const directorOrder = [];
  for (const [id, list] of byDirector) {
    const director = nameOf(names, id);
    if (!good(director)) continue;
    const three = distinctThree(list.slice().sort((a, b) => b.sitelinks - a.sitelinks));
    if (!three) continue;
    const ordered = three.slice().sort((a, b) => a.year - b.year);
    const question = makeOrder('director-order', `Put these ${director} films in order, earliest first.`, ordered, 'one director');
    if (question) directorOrder.push(question);
  }
  out.push(...takeTop(directorOrder, 24, byId));

  const franchise = [];
  for (const [id, list] of bySeries) {
    const three = distinctThree(list.slice().sort((a, b) => b.sitelinks - a.sitelinks));
    if (!three) continue;
    const ordered = three.slice().sort((a, b) => a.year - b.year);
    const question = makeOrder('franchise-order', 'Put this series in order, earliest first.', ordered, 'sequels');
    if (question && !leaks(question.prompt, ordered.flatMap((film) => film.aliases))) franchise.push(question);
  }
  out.push(...takeTop(franchise, 20, byId));

  function saveSet(prompt, rights, wrongs, max) {
    const made = [];
    const used = new Set();
    for (const film of rights.slice().sort((a, b) => b.sitelinks - a.sitelinks)) {
      if (made.length >= max) break;
      const bad = closest(wrongs, film, 3, (other) => !used.has(other.id));
      if (!bad || used.has(film.id)) continue;
      const question = makeChoice('save-one', prompt, film, bad, { spoil: 'skip', autoTheme: false, askYear: true });
      if (!question) continue;
      made.push(question);
      used.add(film.id);
      for (const item of bad) used.add(item.id);
    }
    return made;
  }
  const oldFilms = films.filter((film) => film.year <= 1975);
  const newFilms = films.filter((film) => film.year >= 2005);
  const hollywood = films.filter((film) => film.hollywood);
  const world = films.filter((film) => !film.hollywood && (film.countries || []).length);
  const animated = films.filter((film) => film.animated);
  const live = films.filter((film) => !film.animated && film.genreNames.length);
  const serial = films.filter((film) => film.inSeries);
  const alone = films.filter((film) => !film.inSeries && !(film.follows || []).length && !(film.followedBy || []).length);
  const english = films.filter((film) => film.english);
  const otherLanguage = films.filter((film) => (film.languages || []).length && !film.english);
  const comedies = films.filter((film) => film.comedy);
  const thrillers = films.filter((film) => film.thriller);
  out.push(...saveSet('Save the old film.', oldFilms, newFilms, 4));
  out.push(...saveSet('Save the new film.', newFilms, oldFilms, 4));
  out.push(...saveSet('Save the Hollywood film.', hollywood, world, 4));
  out.push(...saveSet('Save the film from outside Hollywood.', world, hollywood, 4));
  out.push(...saveSet('Save the animated film.', animated, live, 4));
  out.push(...saveSet('Save the live-action film.', live, animated, 4));
  out.push(...saveSet('Save the film that is part of a series.', serial, alone, 4));
  out.push(...saveSet('Save the standalone film.', alone, serial, 4));
  out.push(...saveSet('Save the English-language film.', english, otherLanguage, 4));
  out.push(...saveSet('Save the film in another language.', otherLanguage, english, 4));
  out.push(...saveSet('Save the comedy.', comedies, thrillers, 4));
  out.push(...saveSet('Save the thriller.', thrillers, comedies, 4));

  const odd = [];
  for (const [directorId, list] of byDirector) {
    const ranked = list.slice().sort((a, b) => b.sitelinks - a.sitelinks);
    const anchor = ranked[0];
    if (!anchor) continue;
    const three = ranked.filter((film) => Math.abs(decade(film) - decade(anchor)) <= 10).slice(0, 3);
    if (three.length < 3) continue;
    const oddFilm = closest(films, anchor, 1, (film) => !(film.directors || []).includes(directorId) && film.animated === anchor.animated && Math.abs(film.year - anchor.year) <= 15)?.[0];
    if (!oddFilm || three.some((film) => film.id === oddFilm.id)) continue;
    const question = makeChoice('odd-one', 'Odd one out. Three films share a director.', oddFilm, three, { spoil: 'skip' });
    if (question) odd.push(question);
  }
  const genres = new Map();
  for (const film of films) {
    for (const label of film.genreNames) {
      if (!/western|horror|musical|science fiction|fantasy|war film|documentary|animation/i.test(label)) continue;
      if (!genres.has(label)) genres.set(label, []);
      genres.get(label).push(film);
    }
  }
  for (const [label, list] of genres) {
    const ranked = list.slice().sort((a, b) => b.sitelinks - a.sitelinks);
    const three = ranked.slice(0, 3);
    if (three.length < 3) continue;
    const oddFilm = closest(films, three[0], 1, (film) => !film.genreNames.some((item) => item.toLowerCase() === label.toLowerCase()) && Math.abs(decade(film) - decade(three[0])) <= 10)?.[0];
    if (!oddFilm) continue;
    const question = makeChoice('odd-one', `Odd one out. Three films share a genre.`, oddFilm, three, { spoil: 'skip', theme: label });
    if (question) odd.push(question);
  }
  for (const [seriesId, list] of bySeries) {
    const three = distinctThree(list.slice().sort((a, b) => b.sitelinks - a.sitelinks));
    if (!three) continue;
    const seriesName = nameOf(names, seriesId);
    const oddFilm = closest(films, three[0], 1, (film) => !(film.series || []).includes(seriesId) && seriesName && !normKey(film.en).includes(normKey(seriesName)))?.[0];
    if (!oddFilm) continue;
    const question = makeChoice('odd-one', 'Odd one out. Three films belong to the same series.', oddFilm, three, { spoil: 'skip', theme: 'sequels' });
    if (question) odd.push(question);
  }
  out.push(...takeTop(odd, 30, byId));

  const pairMap = new Map();
  for (const film of films) {
    const leads = (film.cast || []).slice(0, 4);
    for (let i = 0; i < leads.length; i++) {
      for (let j = i + 1; j < leads.length; j++) {
        const key = [leads[i].id, leads[j].id].sort().join('|');
        if (!pairMap.has(key)) pairMap.set(key, []);
        pairMap.get(key).push(film);
      }
    }
  }
  const sharedCast = [];
  for (const [key, group] of pairMap) {
    if (group.length !== 1) continue;
    const film = group[0];
    const [left, right] = key.split('|');
    const nameA = nameOf(names, left);
    const nameB = nameOf(names, right);
    if (!good(nameA) || !good(nameB)) continue;
    const wrong = closest(films, film, 3, (other) => {
      const ids = new Set((other.cast || []).map((person) => person.id));
      return !(ids.has(left) && ids.has(right));
    });
    if (!wrong) continue;
    const question = makeChoice('shared-cast', `Which film are ${nameA} and ${nameB} both in?`, film, wrong, { spoil: 'skip', theme: 'one actor' });
    if (question) sharedCast.push(question);
  }
  out.push(...takeTop(sharedCast, 28, byId));

  const emojiHits = [];
  for (const [name, emoji] of Object.entries(EMOJI)) {
    if (/\p{L}{3,}/u.test(emoji)) continue;
    const matched = films.filter((film) => film.aliases.some((alias) => {
      const full = normKey(alias.text);
      const bare = titleKey(alias.text, alias.lang);
      return full === name || bare === name || (name.length >= 12 && (full.startsWith(`${name} `) || bare.startsWith(`${name} `)));
    }));
    if (matched.length === 1) emojiHits.push({ name, emoji, film: matched[0] });
  }
  const emojiByFilm = new Map();
  for (const hit of emojiHits.sort((a, b) => b.name.length - a.name.length)) {
    if (!emojiByFilm.has(hit.film.id)) emojiByFilm.set(hit.film.id, hit);
  }
  const emojiCount = new Map();
  for (const hit of emojiByFilm.values()) emojiCount.set(hit.emoji, (emojiCount.get(hit.emoji) || 0) + 1);
  const emojiQs = [];
  for (const hit of emojiByFilm.values()) {
    if (emojiCount.get(hit.emoji) !== 1) continue;
    const question = makeTitle('emoji', hit.film, `Emoji plot: ${hit.emoji}. Name the film.`, { theme: '' });
    if (question) emojiQs.push(question);
  }
  out.push(...takeTop(emojiQs, 60, byId));

  function puzzlePool(category, make, max) {
    const made = [];
    const seen = new Map();
    for (const film of famous) {
      const built = make(film);
      if (!built) continue;
      const owners = seen.get(built.signature) || [];
      owners.push(built.question);
      seen.set(built.signature, owners);
    }
    for (const group of seen.values()) {
      if (group.length === 1) made.push(group[0]);
    }
    out.push(...takeTop(made, max, byId));
    return made.length;
  }

  function consonantsOf(title) {
    return [...title].map((ch) => ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')).filter((ch) => /[b-df-hj-np-tv-z]/i.test(ch)).join('').toLowerCase();
  }
  function initialsOf(title) {
    return title.split(/\s+/).map((word) => (word.match(/[A-Za-z0-9]/) || [''])[0]).join('').toUpperCase();
  }
  function letterBag(title) {
    return [...title].filter((ch) => /[A-Za-z0-9]/.test(ch)).map((ch) => ch.toLowerCase()).sort().join('');
  }
  function notDirector(film, other) {
    const id = film.directors?.[0];
    return !id || !(other.directors || []).includes(id);
  }

  puzzlePool('vowels', (film) => {
    const head = consonantsOf(film.en).slice(0, 3);
    const director = film.directorNames?.[0];
    if (head.length < 3 || !director) return null;
    const question = makePuzzle('vowels', film, `The consonants start with “${head}”. Directed by ${director}.`, (other) => consonantsOf(other.en).startsWith(head) && notDirector(film, other));
    if (!question) return null;
    return { signature: `${head}|${film.directors[0]}|${film.id}`, question };
  }, 36);

  puzzlePool('hangman', (film) => {
    const mark = initialsOf(film.en);
    const director = film.directorNames?.[0];
    if (mark.length < 2 || !director) return null;
    const shown = mark.split('').join('.');
    const question = makePuzzle('hangman', film, `Initials ${shown}. Directed by ${director}.`, (other) => initialsOf(other.en) === mark && notDirector(film, other));
    if (!question) return null;
    return { signature: `${mark}|${film.directors[0]}|${film.id}`, question };
  }, 30);

  puzzlePool('anagram', (film) => {
    const signature = letterBag(film.en);
    const director = film.directorNames?.[0];
    if (!director || signature.length < 6 || signature.length > 22) return null;
    const question = makePuzzle('anagram', film, `Same letters, different order. Directed by ${director}.`, (other) => letterBag(other.en) === signature && notDirector(film, other));
    if (!question) return null;
    return { signature: `${signature}|${film.id}`, question };
  }, 28);

  const oneWordSeen = new Map();
  for (const film of famous) {
    const bare = titleKey(film.en, 'en');
    const director = film.directorNames?.[0];
    const lead = film.cast?.[0]?.name;
    if (!bare || bare.includes(' ') || bare.length < 4 || !director || !lead || titlesMatch(lead, film.aliases)) continue;
    const question = makePuzzle('one-word', film, `One-word title. Directed by ${director}. ${lead} is one of the leads.`, (other) => {
      const otherBare = titleKey(other.en, 'en');
      return otherBare && !otherBare.includes(' ') && otherBare.length >= 4 && notDirector(film, other);
    });
    if (!question) continue;
    const signature = `${film.directors[0]}|${bare}`;
    if (!oneWordSeen.has(signature)) oneWordSeen.set(signature, []);
    oneWordSeen.get(signature).push(question);
  }
  out.push(...takeTop([...oneWordSeen.values()].filter((group) => group.length === 1).map((group) => group[0]), 24, byId));

  const numberSeen = new Map();
  for (const film of famous) {
    const match = film.en.match(/\b(\d{1,4})\b/);
    const director = film.directorNames?.[0];
    if (!match || !director) continue;
    const question = makePuzzle('number-title', film, `The title contains the number ${match[1]}. Directed by ${director}.`, (other) => new RegExp(`\\b${match[1]}\\b`).test(other.en) && notDirector(film, other));
    if (!question) continue;
    const signature = `${match[1]}|${film.directors[0]}|${film.id}`;
    if (!numberSeen.has(signature)) numberSeen.set(signature, []);
    numberSeen.get(signature).push(question);
  }
  out.push(...takeTop([...numberSeen.values()].filter((group) => group.length === 1).map((group) => group[0]), 20, byId));

  const firstSeen = new Map();
  for (const film of famous) {
    const stripped = film.en.replace(/^(?:a|an|the)\s+/i, '');
    const words = stripped.split(/\s+/);
    const director = film.directorNames?.[0];
    if (words.length < 2 || !director) continue;
    const first = words[0].replace(/[^A-Za-z0-9]/g, '');
    if (first.length < 5 || COMMON_WORD.has(first.toLowerCase())) continue;
    const question = makePuzzle('first-word', film, `The title starts with “${first}”. Directed by ${director}.`, (other) => {
      const otherStripped = other.en.replace(/^(?:a|an|the)\s+/i, '');
      const otherFirst = (otherStripped.split(/\s+/)[0] || '').replace(/[^A-Za-z0-9]/g, '');
      return otherFirst.toLowerCase() === first.toLowerCase() && notDirector(film, other);
    });
    if (!question) continue;
    const signature = `${first.toLowerCase()}|${film.directors[0]}|${film.id}`;
    if (!firstSeen.has(signature)) firstSeen.set(signature, []);
    firstSeen.get(signature).push(question);
  }
  out.push(...takeTop([...firstSeen.values()].filter((group) => group.length === 1).map((group) => group[0]), 24, byId));

  const questions = [];
  const seen = new Set();
  for (const question of out) {
    if (!question || seen.has(question.id)) continue;
    if (!question.cue?.fact) continue;
    if (question.kind === 'year') {
      if (!Number.isInteger(question.year)) continue;
    } else if (question.kind !== 'choice' || !Array.isArray(question.choices) || question.choices.length !== 4) continue;
    else {
      const ids = question.choices.map((choice) => choice.id);
      if (new Set(ids).size !== 4 || !ids.includes(question.correct)) continue;
      if (question.choices.some((choice) => !choice.label)) continue;
    }
    delete question.fame;
    seen.add(question.id);
    questions.push(question);
  }

  const counts = {};
  for (const question of questions) counts[question.category] = (counts[question.category] || 0) + 1;
  const skipped = SKIPPED_ALWAYS.slice();
  const emptyReasons = {
    cast: 'Not enough films had three named leads who are not the title.',
    director: 'Director credits were not specific enough to build a fair four-film choice.',
    composer: 'Composer credits were too thin for a fair choice.',
    characters: 'Too few films had two distinctive character names.',
    'country-year': 'Not enough films had a country, a director, and a lead without giving the year away.',
    'release-year': 'Not enough films had a director and a lead for a year question.',
    language: 'Original-language credits were too thin for a fair choice.',
    'based-on': 'Named novels, comics, plays, books, and real people were not tied to a single film.',
    studio: 'Studio credits were not specific enough.',
    'actor-director': 'Too few people were both star and director on a well-known film.',
    'two-roles': 'Wikidata rarely records two character roles for one actor, so a fair question could not be built.',
    city: 'Narrative locations were not clearly cities, or the city was already in the title.',
    'de-title': 'German labels matched the English or original title.',
    'orig-title': 'Original titles matched the English and German labels.',
    'award-name': 'Award years were missing or tied, so naming the winner would not be fair.',
    'award-result': 'A nominee could not be paired with three winners of the same prize from a nearby era.',
    older: 'Not enough films had a clear age gap.',
    runtime: 'Runtimes were missing or too close to compare fairly.',
    remake: 'Film-to-film “based on” links were missing.',
    'director-order': 'Too few directors had three films with different years.',
    'franchise-order': 'Too few series had three films with different years.',
    'save-one': 'A save-one split did not have one clear match and three contrasts.',
    'odd-one': 'Groups of three-against-one were not clean in the data.',
    'shared-cast': 'Actor pairs shared more than one film, or none.',
    emoji: 'Emoji plots were not unique to one film in the bank.',
    vowels: 'No second film shared the opening consonants, so the clue would have had only one match.',
    hangman: 'No second film shared those initials, so the clue would have named the answer.',
    anagram: 'No other film uses the same letters, so an anagram would have had only one match.',
    'one-word': 'No second one-word title sat close enough to hide the answer.',
    'number-title': 'No second title contained that number, so the clue would have had only one match.',
    'first-word': 'No second title started with that word, so the clue would have had only one match.',
  };
  for (const [category, reason] of Object.entries(emptyReasons)) {
    if (!counts[category]) skipped.push({ category, reason });
  }

  const byFilm = new Map(films.map((film) => [film.id, film]));
  let spreadChecked = 0;
  let spreadOk = 0;
  for (const question of questions) {
    if (String(question.correct).includes('>')) continue;
    const correct = byFilm.get(question.correct);
    const easy = byFilm.get(question.choices[1]?.id);
    const hard = byFilm.get(question.choices[3]?.id);
    if (!correct || !easy || !hard) continue;
    spreadChecked += 1;
    const hardClose = sameKind(correct, hard);
    const easyCloser = closeness(correct, easy) >= closeness(correct, hard);
    if (hardClose && !easyCloser) spreadOk += 1;
  }

  return {
    films: films.map((film) => ({
      id: film.id,
      en: film.en,
      year: film.year,
      sitelinks: film.sitelinks,
      aliases: film.aliases,
    })),
    questions,
    counts,
    skipped,
    spread: { spreadOk, spreadChecked },
  };
}

const source = JSON.parse(fs.readFileSync(path.join(root, 'data', 'films.json'), 'utf8'));
const bank = build(source);
bank.generatedAt = new Date().toISOString();
bank.filmsInBank = bank.films.length;
const dest = path.join(root, 'data', 'bank.json');
console.log(`Films ${bank.films.length}`);
console.log(`Questions ${bank.questions.length}`);
for (const [category, count] of Object.entries(bank.counts).sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(`  ${category}: ${count}`);
}
console.log(`Distractor spread ${bank.spread.spreadOk}/${bank.spread.spreadChecked}`);
delete bank.spread;
fs.writeFileSync(dest, JSON.stringify(bank));
console.log('Skipped:');
for (const item of bank.skipped) console.log(`  ${item.category}: ${item.reason}`);
