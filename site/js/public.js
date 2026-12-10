import * as api from './api.js';
import { h, mount, notice, plank, fmtDate } from './ui.js';
import { totals, sweeps, ranked } from './scoring.js';

const board = document.getElementById('board');
const REFRESH_MS = 20000;
let session = null;
let lastGood = null;
let timer = null;

async function pickSession() {
  const wanted = new URLSearchParams(location.search).get('s');
  const sessions = await api.listPublicSessions();
  if (wanted) return sessions.find((s) => s.id === wanted) || null;
  return sessions.find((s) => s.status === 'live') || sessions.find((s) => s.status === 'final') || sessions[0] || null;
}

function render(data, stale) {
  const pts = totals(data.teams, data.results, data.awards);
  const sw = sweeps(data.teams, data.results);
  const rows = ranked(data.teams, pts);
  const list = h('div.list.standings', rows.length ? rows.map((r) =>
    h(`div.item${r.rank === 1 && r.points > 0 ? '.first' : ''}`,
      h('div.rank', r.rank),
      h('div.grow', plank(r.team, { big: true, sweeps: sw[r.team.id] })),
      h('div.points', fmtPts(r.points), h('small', 'pts')),
    )) : h('div.empty', 'Teams will appear here once camp sets them up.'));
  mount(board,
    stale && notice('err', 'Can’t reach the server right now. Showing the last standings we had; retrying automatically.'),
    h('h2', 'Standings'), list,
    h('div.updated', `Updated ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`));
}
const fmtPts = (n) => (Number.isInteger(n) ? n : n.toFixed(1));

async function refresh() {
  try {
    if (!session) {
      session = await pickSession();
      if (!session) {
        return mount(board, h('div.empty', 'Standings will appear here when the next session starts.'));
      }
      document.getElementById('session-name').textContent = session.name;
      document.title = `${session.name} · Camp Ojibwa`;
      document.getElementById('session-dates').textContent =
        [session.start_date && fmtDate(session.start_date), session.end_date && fmtDate(session.end_date)].filter(Boolean).join(' – ');
    }
    lastGood = await api.loadBoard(session.id);
    render(lastGood, false);
  } catch (e) {
    if (lastGood) render(lastGood, true);
    else mount(board, notice('err', e.message), h('button.btn.secondary', { onclick: refresh }, 'Try again'));
  }
}

function schedule() {
  clearInterval(timer);
  if (document.visibilityState === 'visible') timer = setInterval(refresh, REFRESH_MS);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); schedule(); });
refresh();
schedule();
