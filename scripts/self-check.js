import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pickQuestion } from '../lib/mix.js';
import { scoreRound } from '../lib/score.js';
import { titlesMatch } from '../lib/text.js';

const godfather = [{ text: 'The Godfather', lang: 'en' }, { text: 'Der Pate', lang: 'de' }];
assert.equal(titlesMatch('The Godfather', godfather), true);
assert.equal(titlesMatch('Godfather', godfather), true);
assert.equal(titlesMatch('the godfather', godfather), true);
assert.equal(titlesMatch('Der Pate', godfather), true);
assert.equal(titlesMatch('Pate', godfather), true);
assert.equal(titlesMatch('Hard', [{ text: 'Die Hard', lang: 'en' }]), false);
assert.equal(titlesMatch('Die Hard', [{ text: 'Die Hard', lang: 'en' }]), true);
assert.equal(titlesMatch('Pate', [{ text: 'Der Pate', lang: 'en' }]), false);

function player(id, artist, artistSecondsLeft, year = null, yearSecondsLeft = null) {
  return {
    id,
    name: id,
    answer: artist || year != null ? { artist, artistSecondsLeft, year, yearSecondsLeft } : null,
  };
}

const correct = { year: 1972, display: 'The Godfather' };
const right = (guess) => titlesMatch(guess, godfather);
const both = scoreRound([
  player('a', 'Godfather', 30, 1972, 30),
  player('b', 'Nope', 10, 1970, 10),
], correct, 30, right);
assert.equal(both[0].artistPoints, 120);
assert.equal(both[0].yearPoints, 120);
assert.equal(both[0].gained, 240);
assert.equal(both[1].gained, 0);

const fullClock = scoreRound([
  player('a', 'Godfather', 45, 1972, 45),
], correct, 45, right);
assert.equal(fullClock[0].artistPoints, 150);
assert.equal(fullClock[0].yearPoints, 150);
assert.equal(fullClock[0].soloYear, true);

const closest = scoreRound([
  player('a', 'Nope', 10, 1980, 10),
  player('b', 'Nope', 10, 1971, 10),
], correct, 30, right);
assert.equal(closest[1].yearPoints, 40);
assert.equal(closest[0].yearPoints, 0);

const shared = scoreRound([
  player('a', 'The Godfather', 0),
  player('b', 'Godfather', 0),
], { year: null }, 30, right);
assert.equal(shared[0].artistPoints, 30);
assert.equal(shared[1].artistPoints, 30);
assert.equal(shared[0].soloArtist, false);

const questions = [
  { id: '1', category: 'cast', filmId: 'a' },
  { id: '2', category: 'cast', filmId: 'b' },
  { id: '3', category: 'director', filmId: 'c' },
  { id: '4', category: 'emoji', filmId: 'd' },
];
const blocked = pickQuestion([
  { id: 'a', category: 'cast', filmId: 'Q1', filmIds: ['Q1'] },
  { id: 'b', category: 'director', filmId: 'Q2', filmIds: ['Q2'] },
], { used: new Set(), usedFilms: new Set(['Q1']), lastCategory: '', lastFilm: '', categoryCounts: {} }, () => 0);
assert.equal(blocked.filmId, 'Q2');

const state = { used: new Set(), lastCategory: '', lastFilm: '', categoryCounts: {} };
let previous = '';
for (let i = 0; i < 12; i++) {
  const picked = pickQuestion(questions, state, () => 0);
  if (previous) assert.notEqual(picked.category, previous);
  previous = picked.category;
  state.used.add(picked.id);
  state.lastCategory = picked.category;
  state.lastFilm = picked.filmId;
  state.categoryCounts[picked.category] = (state.categoryCounts[picked.category] || 0) + 1;
}

const game = await import('../lib/game.js');
const host = game.createGame();
const maya = game.joinGame(host.code, 'Maya', '🦊');
await game.startRound(maya.token);
game.arm(host.token);
let view = game.viewForToken(maya.token);
for (let i = 0; i < 2; i++) {
  assert.equal(view.phase, 'round');
  assert.equal(view.kind, 'film');
  assert.equal(view.step, 0);
  assert.equal(view.prompt, '');
  assert.doesNotMatch(view.factPrompt || '', /guess the movie|guess the year/i);
  assert.match(view.factPrompt, /directed|leads|composed|studio|country|language|based on|kind of film/i);
  assert.equal(view.askYear, true);
  assert.equal(view.choices.length, 4);
  assert.equal(view.factChoices.length, 4);
  assert.equal(new Set(view.choices.map((choice) => choice.id)).size, 4);
  assert.equal(new Set(view.factChoices.map((choice) => choice.id)).size, 4);
  assert.equal(view.roundSec, 45);
  assert.equal(view.media, null);
  const screen = game.viewForToken(host.token);
  assert.ok(screen.media?.youtube || screen.media?.image, 'media clue missing');
  await game.skip(maya.token);
  game.arm(host.token);
  view = game.viewForToken(maya.token);
}
game.endGame(maya.token);
game.endGame(maya.token);

const trioHost = game.createGame();
const trioPlayer = game.joinGame(trioHost.code, 'Nia', '🐯');
await game.startRound(trioPlayer.token);
game.arm(trioHost.token);
let trio = game.viewForToken(trioPlayer.token);
assert.equal(trio.kind, 'film');
assert.equal(trio.step, 0);
assert.equal(trio.prompt, '');
assert.match(trio.factPrompt, /directed|leads|composed|studio|country|language|based on|kind of film/i);
assert.equal(trio.askYear, true);
assert.equal(trio.choices.length, 4);
assert.equal(trio.factChoices.length, 4);
game.answer(trioPlayer.token, { artist: trio.choices[0].id, lock: true });
trio = game.viewForToken(trioPlayer.token);
assert.equal(trio.phase, 'round', 'a title alone must not finish the film');
game.answer(trioPlayer.token, {
  artist: trio.choices[0].id,
  year: 1987,
  fact: trio.factChoices[0].id,
  lock: true,
});
trio = game.viewForToken(trioPlayer.token);
assert.equal(trio.phase, 'round', 'a full answer stays open so it can be changed');
await new Promise((resolve) => setTimeout(resolve, 5200));
trio = game.viewForToken(trioPlayer.token);
assert.equal(trio.phase, 'reveal');
const nia = trio.players.find((player) => player.name === 'Nia');
assert.equal(nia.yearGuess, 1987);
assert.ok(nia.yearPoints > 0, 'typed year was not scored');
game.endGame(trioPlayer.token);

process.env.SQ_ONLY_KIND = 'year';
const bank = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'bank.json'), 'utf8'));
const hostYear = game.createGame();
const yearPlayer = game.joinGame(hostYear.code, 'Maya', '🦊');
await game.startRound(yearPlayer.token);
game.arm(hostYear.token);
let yearView = game.viewForToken(yearPlayer.token);
assert.equal(yearView.kind, 'year');
assert.equal(yearView.askYear, true);
assert.equal(yearView.choices.length, 0);
assert.equal(yearView.media, null);
assert.equal(yearView.roundSec, 45);
const yearHost = game.viewForToken(hostYear.token);
assert.ok(yearHost.media?.youtube || yearHost.media?.image, 'year question has no media');
const yearText = yearView.prompt.startsWith(`${yearView.categoryLabel}. `)
  ? yearView.prompt.slice(yearView.categoryLabel.length + 2)
  : yearView.prompt;
const yearHits = bank.questions.filter((question) => question.kind === 'year' && question.prompt === yearText);
assert.equal(yearHits.length, 1);
const match = yearHits[0];
assert.ok(match, 'year question not in the bank');
game.answer(yearPlayer.token, { year: match.year, lock: true });
yearView = game.viewForToken(yearPlayer.token);
assert.equal(yearView.phase, 'reveal');
const row = yearView.players.find((player) => player.name === 'Maya');
assert.equal(row.yearGuess, match.year);
assert.ok(row.yearPoints > 0, 'year was not scored');
assert.equal(row.score, row.yearPoints);
assert.equal(yearView.answer.year, match.year);
game.endGame(yearPlayer.token);

const screenHost = game.createGame();
const screenPlayer = game.joinGame(screenHost.code, 'Ada', '👑');
await game.startRound(screenPlayer.token);
game.arm(screenHost.token);
let screenView = game.viewForToken(screenHost.token);
assert.equal(screenView.kind, 'year');
assert.equal(screenView.askYear, true);
const screenText = screenView.prompt.startsWith(`${screenView.categoryLabel}. `)
  ? screenView.prompt.slice(screenView.categoryLabel.length + 2)
  : screenView.prompt;
const screenHits = bank.questions.filter((question) => question.kind === 'year' && question.prompt === screenText);
assert.equal(screenHits.length, 1);
const screenMatch = screenHits[0];
assert.ok(screenMatch, 'host year question not in the bank');
game.answer(screenHost.token, { year: 1800, lock: true });
screenView = game.viewForToken(screenPlayer.token);
assert.equal(screenView.phase, 'round', 'a year outside 1915–2026 must not lock');
game.answer(screenHost.token, { year: screenMatch.year, lock: true });
screenView = game.viewForToken(screenPlayer.token);
assert.equal(screenView.phase, 'reveal');
const screenRow = screenView.players.find((player) => player.name === 'Ada');
assert.equal(screenRow.yearGuess, screenMatch.year);
assert.ok(screenRow.yearPoints > 0, 'host year was not scored');
assert.equal(screenRow.soloYear, true);
game.endGame(screenPlayer.token);
delete process.env.SQ_ONLY_KIND;
game.endGame(yearPlayer.token);
game.endGame(yearPlayer.token);

console.log('self-check ok');
