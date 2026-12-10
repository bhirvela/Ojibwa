// In-browser stand-in for site/js/api.js, used only by the end-to-end tests.
// Same exports; data lives in sessionStorage so it survives page reloads.
// The real permission rules are tested against Postgres in supabase/tests/.
const KEY = 'ojibwa-mock-db';
const uid = () => crypto.randomUUID();
const seed = () => ({
  users: [{ id: 'u-admin', email: 'admin@camp.test', password: 'pw' },
          { id: 'u-new', email: 'counselor@camp.test', password: 'pw' }],
  staff: [{ user_id: 'u-admin', display_name: 'Test Admin', role: 'admin', active: true }],
  sessions: [], teams: [], event_types: [], point_rules: [], results: [], awards: [], rounds: [],
  signedIn: null,
});
const load = () => JSON.parse(sessionStorage.getItem(KEY) || 'null') || seed();
let db = load();
const save = () => sessionStorage.setItem(KEY, JSON.stringify(db));
const tick = () => new Promise((r) => setTimeout(r, 30));
const fail = (m) => { throw new Error(m); };
const me = () => db.users.find((u) => u.id === db.signedIn) || null;
const isAdmin = () => db.staff.some((s) => s.user_id === db.signedIn && s.active && s.role === 'admin');
const needAdmin = () => { if (!isAdmin()) fail('You don’t have permission to do that.'); };
const unique = (table, row, msg) => {
  if (db[table].some((r) => r.id !== row.id && r.session_id === row.session_id && r.name === row.name)) fail(msg);
};

export async function signIn(email, password) {
  await tick();
  const u = db.users.find((x) => x.email === email.trim().toLowerCase() && x.password === password);
  if (!u) fail('That email and password don’t match a staff login.');
  db.signedIn = u.id; save();
}
export async function signOut() { db.signedIn = null; save(); }
export async function currentUser() { return me() && { id: me().id, email: me().email }; }
export function onAuthChange() {}
export async function myStaff() {
  await tick();
  const s = db.staff.find((x) => x.user_id === db.signedIn);
  return s && s.active ? { ...s, email: me().email } : null;
}

export async function listSessions() { await tick(); return [...db.sessions].reverse(); }
export async function getSession(id) { await tick(); return db.sessions.find((s) => s.id === id) || fail('That session wasn’t found.'); }
export async function createSession(f) {
  needAdmin();
  const s = { id: uid(), status: 'setup', is_public: false, time_zone: 'America/Chicago', show_team_analysis: true,
    start_date: null, end_date: null, created_at: new Date().toISOString(), ...f };
  db.sessions.push(s); save(); return s;
}
export async function updateSession(id, patch) {
  needAdmin(); const s = db.sessions.find((x) => x.id === id); Object.assign(s, patch); save(); return s;
}
export async function deleteSession(id) {
  needAdmin();
  for (const t of ['teams', 'event_types', 'point_rules']) db[t] = db[t].filter((r) => r.session_id !== id);
  db.sessions = db.sessions.filter((s) => s.id !== id); save();
}
export async function copySession(source, name, start, end) {
  needAdmin();
  const src = db.sessions.find((s) => s.id === source);
  const s = await createSession({ name, start_date: start || null, end_date: end || null, time_zone: src.time_zone,
    show_team_analysis: src.show_team_analysis });
  for (const t of db.teams.filter((x) => x.session_id === source)) db.teams.push({ ...t, id: uid(), session_id: s.id });
  const map = {};
  for (const e of db.event_types.filter((x) => x.session_id === source)) {
    map[e.id] = uid(); db.event_types.push({ ...e, id: map[e.id], session_id: s.id });
  }
  for (const r of db.point_rules.filter((x) => x.session_id === source)) {
    db.point_rules.push({ ...r, id: uid(), session_id: s.id, event_type_id: r.event_type_id ? map[r.event_type_id] : null });
  }
  save(); return s.id;
}

const sorted = (rows) => [...rows].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
export async function listTeams(sid) { await tick(); return sorted(db.teams.filter((t) => t.session_id === sid)); }
export async function insertTeams(rows) {
  needAdmin();
  const out = rows.map((r) => ({ id: uid(), short_name: null, ...r }));
  for (const r of out) { unique('teams', r, 'There’s already a team with that name in this session.'); db.teams.push(r); }
  save(); return out;
}
export async function updateTeam(id, patch) {
  needAdmin(); const t = db.teams.find((x) => x.id === id);
  unique('teams', { ...t, ...patch }, 'There’s already a team with that name in this session.');
  Object.assign(t, patch); save(); return t;
}
export async function deleteTeam(id) { needAdmin(); db.teams = db.teams.filter((t) => t.id !== id); save(); }

export async function listEvents(sid) {
  await tick();
  return sorted(db.event_types.filter((e) => e.session_id === sid)).sort((a, b) => a.is_special - b.is_special);
}
export async function insertEvents(rows) {
  needAdmin();
  const out = rows.map((r) => ({ id: uid(), ...r }));
  for (const r of out) { unique('event_types', r, 'There’s already an event with that name in this session.'); db.event_types.push(r); }
  save(); return out;
}
export async function updateEvent(id, patch) { needAdmin(); Object.assign(db.event_types.find((e) => e.id === id), patch); save(); }
export async function deleteEvent(id) {
  needAdmin();
  db.point_rules = db.point_rules.filter((r) => r.event_type_id !== id);
  db.event_types = db.event_types.filter((e) => e.id !== id); save();
}
export async function listRules(sid) { await tick(); return db.point_rules.filter((r) => r.session_id === sid); }
export async function insertRules(rows) {
  needAdmin(); const out = rows.map((r) => ({ id: uid(), ...r })); db.point_rules.push(...out); save(); return out;
}
export async function updateRule(id, points) { needAdmin(); db.point_rules.find((r) => r.id === id).points = points; save(); }
export async function deleteRule(id) { needAdmin(); db.point_rules = db.point_rules.filter((r) => r.id !== id); save(); }
export async function countResults(sid) { return db.results.filter((r) => r.session_id === sid && !r.deleted_at).length; }

export async function listStaff() {
  needAdmin(); await tick();
  return db.staff.map((s) => ({ ...s, email: db.users.find((u) => u.id === s.user_id).email }));
}
export async function addStaff(email, name, role) {
  needAdmin();
  const u = db.users.find((x) => x.email === email.trim().toLowerCase());
  if (!u) fail(`No login exists for ${email.trim()} yet. Create it first in Supabase: Authentication > Users > Add user.`);
  const s = db.staff.find((x) => x.user_id === u.id);
  if (s) Object.assign(s, { display_name: name.trim(), role, active: true });
  else db.staff.push({ user_id: u.id, display_name: name.trim(), role, active: true });
  save(); return u.id;
}
export async function updateStaff(userId, patch) {
  needAdmin();
  const s = db.staff.find((x) => x.user_id === userId);
  const next = db.staff.map((x) => (x === s ? { ...x, ...patch } : x));
  if (!next.some((x) => x.role === 'admin' && x.active)) fail('There must always be at least one active admin');
  Object.assign(s, patch); save(); return s;
}

export async function loadBoard(sid) {
  await tick();
  const f = (t) => db[t].filter((r) => r.session_id === sid);
  return { teams: sorted(f('teams')), standings: [], rounds: f('rounds'), results: f('results'), awards: f('awards'), events: f('event_types') };
}
export async function listPublicSessions() { await tick(); return db.sessions.filter((s) => s.is_public); }
