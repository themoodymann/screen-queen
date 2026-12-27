function awardWho(players) {
  const names = players.map((player) => `${player.avatar || '🎤'} ${player.name}`);
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function awardLeaders(players, valueOf, higher, qualify) {
  let best = null;
  const winners = [];
  for (const player of players) {
    if (qualify && !qualify(player)) continue;
    const value = valueOf(player);
    if (!Number.isFinite(value)) continue;
    if (best == null || (higher ? value > best : value < best)) {
      best = value;
      winners.length = 0;
      winners.push(player);
    } else if (value === best) winners.push(player);
  }
  return { value: best, players: winners };
}

function rememberWinners(crowned, players) {
  for (const player of players) crowned.add(player.id);
}

function runnersUp(players, leaders, valueOf, higher, qualify) {
  if (!leaders.length) return [];
  const rest = players.filter((player) => !leaders.includes(player));
  return awardLeaders(rest, valueOf, higher, qualify).players;
}

function noteRunners(seconds, players, leaders, valueOf, higher, qualify) {
  for (const player of runnersUp(players, leaders, valueOf, higher, qualify)) {
    seconds.set(player.id, (seconds.get(player.id) || 0) + 1);
  }
}

export function summarizeAwards(players) {
  const cast = players.filter((player) => player.stats);
  const statsOf = (player) => player.stats;
  const avg = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const awards = [];
  const crowned = new Set();
  const seconds = new Map();
  const timeValue = (player) => avg(statsOf(player).times);
  const timeQualify = (player) => statsOf(player).times.length;
  const speedy = awardLeaders(cast, timeValue, true, timeQualify);
  if (speedy.players.length) {
    awards.push({ title: 'Fastest', who: awardWho(speedy.players), detail: `${speedy.value.toFixed(1)}s left` });
    rememberWinners(crowned, speedy.players);
    noteRunners(seconds, cast, speedy.players, timeValue, true, timeQualify);
  }
  const slow = awardLeaders(cast, timeValue, false, timeQualify);
  if (slow.players.length && slow.value !== speedy.value) {
    awards.push({ title: 'Slowest', who: awardWho(slow.players), detail: `${slow.value.toFixed(1)}s left` });
    rememberWinners(crowned, slow.players);
    noteRunners(seconds, cast, slow.players, timeValue, false, timeQualify);
  }
  const artistValue = (player) => statsOf(player).artistHits;
  const artistQualify = (player) => statsOf(player).artistHits > 0;
  const artists = awardLeaders(cast, artistValue, true, artistQualify);
  if (artists.players.length) {
    awards.push({ title: 'Films', who: awardWho(artists.players), detail: `${artists.value} right` });
    rememberWinners(crowned, artists.players);
    noteRunners(seconds, cast, artists.players, artistValue, true, artistQualify);
  }
  const yearValue = (player) => avg(statsOf(player).yearDiffs);
  const yearQualify = (player) => statsOf(player).yearDiffs.length;
  const year = awardLeaders(cast, yearValue, false, yearQualify);
  if (year.players.length) {
    awards.push({ title: 'Years', who: awardWho(year.players), detail: `${year.value.toFixed(1)} years off` });
    rememberWinners(crowned, year.players);
    noteRunners(seconds, cast, year.players, yearValue, false, yearQualify);
  }
  const exactValue = (player) => statsOf(player).exactYears;
  const exactQualify = (player) => statsOf(player).exactYears > 0;
  const exact = awardLeaders(cast, exactValue, true, exactQualify);
  if (exact.players.length) {
    awards.push({ title: 'Exact years', who: awardWho(exact.players), detail: `${exact.value} exact` });
    rememberWinners(crowned, exact.players);
    noteRunners(seconds, cast, exact.players, exactValue, true, exactQualify);
  }
  const lazyValue = (player) => statsOf(player).lazy;
  const lazyQualify = (player) => statsOf(player).lazy > 0;
  const lazy = awardLeaders(cast, lazyValue, true, lazyQualify);
  if (lazy.players.length) {
    awards.push({ title: 'Skipped the year', who: awardWho(lazy.players), detail: `${lazy.value} times` });
    rememberWinners(crowned, lazy.players);
    noteRunners(seconds, cast, lazy.players, lazyValue, true, lazyQualify);
  }
  const offValue = (player) => statsOf(player).maxYearDiff;
  const offQualify = (player) => statsOf(player).maxYearDiff > 0;
  const wayOff = awardLeaders(cast, offValue, true, offQualify);
  if (wayOff.players.length) {
    awards.push({ title: 'Way off', who: awardWho(wayOff.players), detail: `${wayOff.value} years` });
    rememberWinners(crowned, wayOff.players);
    noteRunners(seconds, cast, wayOff.players, offValue, true, offQualify);
  }
  const wonderValue = (player) => statsOf(player).bestRound || 0;
  const wonderQualify = (player) => wonderValue(player) > 0;
  const wonder = awardLeaders(cast, wonderValue, true, wonderQualify);
  if (wonder.players.length) {
    awards.push({
      title: 'One-film wonder',
      who: awardWho(wonder.players),
      detail: wonder.value === 1 ? '1 point' : `${wonder.value} points`,
    });
    rememberWinners(crowned, wonder.players);
    noteRunners(seconds, cast, wonder.players, wonderValue, true, wonderQualify);
  }
  const closeValue = (player) => statsOf(player).closeYears || 0;
  const closeQualify = (player) => closeValue(player) > 0;
  const close = awardLeaders(cast, closeValue, true, closeQualify);
  if (close.players.length) {
    awards.push({
      title: 'So close',
      who: awardWho(close.players),
      detail: close.value === 1 ? '1 year off by one' : `${close.value} years off by one`,
    });
    rememberWinners(crowned, close.players);
    noteRunners(seconds, cast, close.players, closeValue, true, closeQualify);
  }
  const wrongValue = (player) => statsOf(player).wrongNameYears || 0;
  const wrongQualify = (player) => wrongValue(player) > 0;
  const wrong = awardLeaders(cast, wrongValue, true, wrongQualify);
  if (wrong.players.length) {
    awards.push({
      title: 'Wrong title, right year',
      who: awardWho(wrong.players),
      detail: wrong.value === 1 ? '1 time' : `${wrong.value} times`,
    });
    rememberWinners(crowned, wrong.players);
    noteRunners(seconds, cast, wrong.players, wrongValue, true, wrongQualify);
  }
  const doubleValue = (player) => statsOf(player).doubles || 0;
  const doubleQualify = (player) => doubleValue(player) > 0;
  const doubles = awardLeaders(cast, doubleValue, true, doubleQualify);
  if (doubles.players.length) {
    awards.push({
      title: 'Double trouble',
      who: awardWho(doubles.players),
      detail: doubles.value === 1 ? '1 bonus' : `${doubles.value} bonuses`,
    });
    rememberWinners(crowned, doubles.players);
    noteRunners(seconds, cast, doubles.players, doubleValue, true, doubleQualify);
  }
  const aloneValue = (player) => statsOf(player).soloRounds || 0;
  const aloneQualify = (player) => aloneValue(player) > 0;
  const alone = awardLeaders(cast, aloneValue, true, aloneQualify);
  if (alone.players.length) {
    awards.push({
      title: 'Only one in the room',
      who: awardWho(alone.players),
      detail: alone.value === 1 ? '1 round' : `${alone.value} rounds`,
    });
    rememberWinners(crowned, alone.players);
    noteRunners(seconds, cast, alone.players, aloneValue, true, aloneQualify);
  }
  const earlyValue = (player) => statsOf(player).yearsEarly || 0;
  const earlyQualify = (player) => earlyValue(player) > 0;
  const early = awardLeaders(cast, earlyValue, true, earlyQualify);
  if (early.players.length) {
    awards.push({
      title: 'Lives in the past',
      who: awardWho(early.players),
      detail: early.value === 1 ? '1 year early' : `${early.value} years early`,
    });
    rememberWinners(crowned, early.players);
    noteRunners(seconds, cast, early.players, earlyValue, true, earlyQualify);
  }
  const lateValue = (player) => statsOf(player).yearsLate || 0;
  const lateQualify = (player) => lateValue(player) > 0;
  const late = awardLeaders(cast, lateValue, true, lateQualify);
  if (late.players.length) {
    awards.push({
      title: 'Lives in the future',
      who: awardWho(late.players),
      detail: late.value === 1 ? '1 year late' : `${late.value} years late`,
    });
    rememberWinners(crowned, late.players);
    noteRunners(seconds, cast, late.players, lateValue, true, lateQualify);
  }
  const decades = [];
  for (let start = 1920; start <= 2020; start += 10) {
    const key = `${start}s`;
    const decadeValue = (player) => statsOf(player).decades[key] || 0;
    const decadeQualify = (player) => decadeValue(player) > 0;
    const leaders = awardLeaders(cast, decadeValue, true, decadeQualify);
    if (!leaders.players.length) continue;
    decades.push({ decade: key, who: awardWho(leaders.players), points: leaders.value });
    rememberWinners(crowned, leaders.players);
    noteRunners(seconds, cast, leaders.players, decadeValue, true, decadeQualify);
  }
  const unlucky = awardLeaders(
    cast,
    (player) => seconds.get(player.id) || 0,
    true,
    (player) => (seconds.get(player.id) || 0) > 0,
  );
  if (unlucky.players.length) {
    awards.push({
      title: 'Unlucky Second Best Year',
      who: awardWho(unlucky.players),
      detail: unlucky.value === 1 ? '1 second place' : `${unlucky.value} second places`,
    });
    rememberWinners(crowned, unlucky.players);
  }
  const missed = players.filter((player) => !crowned.has(player.id));
  if (awards.length + decades.length && missed.length) {
    awards.push({ title: 'Won No Category', who: awardWho(missed) });
  }
  return { awards, decades };
}
