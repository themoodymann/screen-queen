// Same scoring as Track Attack. A right answer is worth 30 plus the seconds
// still on the round clock. The only player to get it earns double. The closest
// year earns the year half, and an exact year that only one player hit is doubled.
export function scoreRound(players, correct, roundSec, isRight) {
  const cap = (value) => Math.min(roundSec, Math.max(0, Math.ceil(Number(value) || 0)));
  const rows = players.map((player) => {
    const answer = player.answer;
    const artistT = answer?.artist ? cap(answer.artistSecondsLeft ?? answer.secondsLeft) : null;
    const yearT = answer?.year != null ? cap(answer.yearSecondsLeft ?? answer.secondsLeft) : null;
    const present = [artistT, yearT].filter((value) => value != null);
    return {
      id: player.id,
      name: player.name,
      artist: answer?.artist || null,
      year: Number.isInteger(answer?.year) ? answer.year : null,
      t: present.length ? Math.min(...present) : 0,
      artistT,
      yearT,
    };
  });

  const artistHits = rows.filter((row) => isRight(row.artist));
  let minDiff = null;
  let exactYears = 0;
  if (correct.year != null) {
    for (const row of rows) {
      if (row.year == null) continue;
      const diff = Math.abs(row.year - correct.year);
      if (diff === 0) exactYears += 1;
      if (minDiff == null || diff < minDiff) minDiff = diff;
    }
  }

  for (const row of rows) {
    const artistPace = row.artistT == null ? 0 : 30 + row.artistT;
    const yearPace = row.yearT == null ? 0 : 30 + row.yearT;
    let artistPoints = 0;
    let yearPoints = 0;
    row.soloArtist = false;
    row.soloYear = false;
    if (isRight(row.artist)) {
      row.soloArtist = artistHits.length === 1;
      artistPoints = row.soloArtist ? artistPace * 2 : artistPace;
    }
    if (row.year != null && correct.year != null && minDiff != null) {
      const diff = Math.abs(row.year - correct.year);
      row.yearDiff = diff;
      if (diff === minDiff) {
        row.soloYear = diff === 0 && exactYears === 1;
        yearPoints = row.soloYear ? yearPace * 2 : yearPace;
      }
    } else {
      row.yearDiff = null;
    }
    row.artistPoints = artistPoints;
    row.yearPoints = yearPoints;
    row.gained = artistPoints + yearPoints;
  }
  return rows;
}
