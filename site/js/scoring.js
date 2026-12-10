// Pure scoring logic (no DOM, no network) so it can be tested directly.

/** Total points per team from non-deleted results' awards. */
export function totals(teams, results, awards) {
  const live = new Set(results.filter((r) => !r.deleted_at).map((r) => r.id));
  const t = Object.fromEntries(teams.map((x) => [x.id, 0]));
  for (const a of awards) {
    if (live.has(a.result_id) && a.team_id in t) t[a.team_id] += Number(a.points || 0) + Number(a.extras || 0);
  }
  return t;
}

/**
 * A sweep: one team beats the same opponent at SV, JV and Prep in the same round.
 * Returns { teamId: count }.
 */
export function sweeps(teams, results) {
  const groups = new Map();
  for (const r of results) {
    if (r.deleted_at || r.kind !== 'matchup' || r.is_tie) continue;
    if (!['SV', 'JV', 'Prep'].includes(r.level)) continue;
    const key = r.round_id + '|' + [r.winner_team_id, r.loser_team_id].sort().join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const count = Object.fromEntries(teams.map((x) => [x.id, 0]));
  for (const rs of groups.values()) {
    const levels = new Set(rs.map((r) => r.level));
    const winners = new Set(rs.map((r) => r.winner_team_id));
    if (levels.size === 3 && winners.size === 1) {
      const w = rs[0].winner_team_id;
      if (w in count) count[w]++;
    }
  }
  return count;
}

/** Teams ranked by points; ties share a rank and are ordered by name. */
export function ranked(teams, pointsByTeam) {
  const rows = teams.map((team) => ({ team, points: pointsByTeam[team.id] ?? 0 }))
    .sort((a, b) => b.points - a.points || a.team.name.localeCompare(b.team.name));
  let prev = null, rank = 0;
  rows.forEach((r, i) => { if (r.points !== prev) { rank = i + 1; prev = r.points; } r.rank = rank; });
  return rows;
}

/** Readiness checks before a session can go live. Returns a list of problems (empty = ready). */
export function readiness({ teams, events, rules }) {
  const problems = [];
  if (teams.length < 2) problems.push('Add at least two teams.');
  if (!events.some((e) => !e.is_special)) problems.push('Add at least one regular event (SV/JV/Prep/Team).');
  for (const lvl of ['SV', 'JV', 'Prep', 'Team']) {
    if (!rules.some((r) => r.level === lvl && !r.event_type_id)) problems.push(`Set default points for ${lvl}.`);
  }
  return problems;
}
