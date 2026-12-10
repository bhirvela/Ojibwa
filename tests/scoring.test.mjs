// node --test tests/
// Replays The Week 2026 archive through the site's scoring code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { totals, sweeps, ranked, readiness } from '../site/js/scoring.js';

const archive = JSON.parse(readFileSync(new URL('../archive/2026/leaderboard-backup.json', import.meta.url)));

// Convert the 2026 single-blob format into the new results/awards shape.
function convert({ teams, events }) {
  const results = [], awards = [];
  for (const e of events) {
    const round_id = `${e.day}#${e.eventNum}`;
    const kind = e.losingTeam ? 'matchup' : 'placement';
    results.push({ id: e.id, round_id, level: e.level, kind, winner_team_id: kind === 'matchup' ? e.winningTeam : null,
      loser_team_id: e.losingTeam, is_tie: false, deleted_at: null });
    awards.push({ result_id: e.id, team_id: e.winningTeam, points: e.points, extras: e.extras });
  }
  return { teams: teams.map((t) => ({ ...t })), results, awards };
}

test('2026 totals match the archived final standings', () => {
  const { teams, results, awards } = convert(archive);
  const rows = ranked(teams, totals(teams, results, awards));
  assert.deepEqual(rows.map((r) => [r.rank, r.team.name, r.points]), [
    [1, 'Notre Dame', 457.5], [2, 'USC', 375], [3, 'Alabama', 354], [3, 'Clemson', 354], [5, 'Army', 337],
    [6, 'Ole Miss', 310], [7, 'Indiana', 309], [8, 'Kansas', 284.5], [9, 'Illinois', 270], [10, 'Iowa', 257],
  ]);
});

test('deleted results do not count', () => {
  const teams = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
  const results = [{ id: 'r1', deleted_at: null }, { id: 'r2', deleted_at: '2027-07-01' }];
  const awards = [{ result_id: 'r1', team_id: 'a', points: 15, extras: 1 }, { result_id: 'r2', team_id: 'a', points: 99 }];
  assert.deepEqual(totals(teams, results, awards), { a: 16, b: 0 });
});

test('sweep = same winner over same opponent at SV, JV and Prep in one round', () => {
  const teams = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const m = (id, round_id, level, w, l, extra = {}) =>
    ({ id, round_id, level, kind: 'matchup', winner_team_id: w, loser_team_id: l, is_tie: false, deleted_at: null, ...extra });
  const results = [
    m(1, 'R1', 'SV', 'a', 'b'), m(2, 'R1', 'JV', 'a', 'b'), m(3, 'R1', 'Prep', 'a', 'b'),   // sweep for a
    m(4, 'R2', 'SV', 'a', 'b'), m(5, 'R2', 'JV', 'b', 'a'), m(6, 'R2', 'Prep', 'a', 'b'),   // split
    m(7, 'R3', 'SV', 'c', 'b'), m(8, 'R3', 'JV', 'c', 'b'),                                 // only 2 levels
    m(9, 'R4', 'SV', 'c', 'a'), m(10, 'R4', 'JV', 'c', 'a'), m(11, 'R4', 'Prep', 'c', 'a', { deleted_at: 'x' }),
  ];
  assert.deepEqual(sweeps(teams, results), { a: 1, b: 0, c: 0 });
});

test('2026 sweeps are counted', () => {
  const { teams, results } = convert(archive);
  const s = sweeps(teams, results);
  // Round 1: Army swept Kansas, Clemson swept USC; round 4: USC swept Army; etc.
  assert.ok(s.team9 >= 1 && s.team2 >= 1 && s.team8 >= 1, JSON.stringify(s));
});

test('go-live checklist', () => {
  assert.equal(readiness({ teams: [], events: [], rules: [] }).length, 6);
  const ok = readiness({
    teams: [{}, {}], events: [{ is_special: false }],
    rules: ['SV', 'JV', 'Prep', 'Team'].map((level) => ({ level, event_type_id: null })),
  });
  assert.deepEqual(ok, []);
});
