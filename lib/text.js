import crypto from 'crypto';

export function normKey(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ARTICLES = {
  en: ['a', 'an', 'the'],
  de: ['der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einer', 'eines'],
  fr: ['le', 'la', 'les', 'un', 'une', 'l'],
  es: ['el', 'los', 'las', 'un', 'una'],
  it: ['il', 'lo', 'la', 'i', 'gli', 'un', 'una'],
  pt: ['o', 'os', 'a', 'as', 'um', 'uma'],
  nl: ['de', 'het', 'een'],
};

const ENGLISH_ARTICLES = new Set(ARTICLES.en);

export function aliasLang(lang) {
  const code = String(lang || 'en').slice(0, 2).toLowerCase();
  return ARTICLES[code] ? code : 'en';
}

function allowedArticles(lang) {
  const set = new Set(ENGLISH_ARTICLES);
  const extra = ARTICLES[aliasLang(lang)] || [];
  for (const word of extra) set.add(word);
  return set;
}

// "The Godfather" and "Godfather" match. "Die Hard" does not match "Hard":
// "die" is only an article on a German title.
function articleVariant(longer, shorter, lang) {
  if (!longer.endsWith(` ${shorter}`)) return false;
  const rest = longer.slice(0, longer.length - shorter.length).trim();
  if (!rest || longer !== `${rest} ${shorter}`) return false;
  const words = rest.split(' ');
  return words.length === 1 && allowedArticles(lang).has(words[0]);
}

export function titlesMatch(guess, aliases) {
  const left = normKey(guess);
  if (!left) return false;
  for (const alias of aliases || []) {
    const text = typeof alias === 'string' ? alias : alias?.text;
    const lang = typeof alias === 'string' ? 'en' : alias?.lang;
    const right = normKey(text);
    if (!right) continue;
    if (left === right) return true;
    if (articleVariant(left, right, lang) || articleVariant(right, left, lang)) return true;
  }
  return false;
}

export function titleKey(value, lang = 'en') {
  const full = normKey(value);
  if (!full) return '';
  const parts = full.split(' ');
  if (parts.length > 1 && allowedArticles(lang).has(parts[0])) return parts.slice(1).join(' ');
  return full;
}

export function rid(length = 8) {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}
