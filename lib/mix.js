function weightedPick(items, weightOf, random) {
  let total = 0;
  const weights = items.map((item) => {
    const weight = Math.max(0, weightOf(item));
    total += weight;
    return weight;
  });
  if (total <= 0) return items[Math.floor(random() * items.length)];
  let roll = random() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}

function filmIdsOf(question) {
  const ids = [];
  if (question.filmId) ids.push(question.filmId);
  for (const id of question.filmIds || []) if (id && !ids.includes(id)) ids.push(id);
  return ids;
}

// Never stay on the category that just played, and do not use a film again as the correct answer.
export function pickQuestion(questions, state, random = Math.random) {
  const usedFilms = state.usedFilms || new Set();
  const fresh = (question) => filmIdsOf(question).every((id) => !usedFilms.has(id));
  let pool = questions.filter((question) => !state.used.has(question.id) && fresh(question));
  if (!pool.length) {
    state.used = new Set();
    pool = questions.filter(fresh);
  }
  if (!pool.length) return null;
  const otherCategory = pool.filter((question) => question.category !== state.lastCategory);
  const varied = otherCategory.filter((question) => question.filmId !== state.lastFilm);
  const bag = varied.length ? varied : (otherCategory.length ? otherCategory : pool);
  const counts = state.categoryCounts || state.counts || {};
  return weightedPick(bag, (question) => 1 / (1 + (counts[question.category] || 0)), random);
}
