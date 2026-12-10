// The only module that talks to Supabase. Every function returns plain data or
// throws an Error whose message is safe to show to staff.
// Tests replace this file with tests/e2e/mock-api.js (same exports).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

if (!window.supabase) throw new Error('The database library did not load. Refresh the page to try again.');
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

function friendly(error) {
  const m = error?.message || String(error);
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Can’t reach the server. Check your connection and try again.';
  if (/Invalid login credentials/i.test(m)) return 'That email and password don’t match a staff login.';
  if (/duplicate key.*teams_session_id_name/i.test(m)) return 'There’s already a team with that name in this session.';
  if (/duplicate key.*event_types_session_id_name/i.test(m)) return 'There’s already an event with that name in this session.';
  if (/violates foreign key constraint.*(results|awards)/i.test(m)) return 'This is used by logged results, so it can’t be removed. Delete those results first.';
  if (/primary_color_check|secondary_color_check/i.test(m)) return 'Colors must be in #RRGGBB form.';
  if (/row-level security|permission denied|42501/i.test(m)) return 'You don’t have permission to do that.';
  return m;
}
async function run(promise) {
  const { data, error } = await promise;
  if (error) throw new Error(friendly(error));
  return data;
}

// ---------- auth
export async function signIn(email, password) {
  await run(sb.auth.signInWithPassword({ email: email.trim(), password }));
}
export async function signOut() { await sb.auth.signOut(); }
export async function currentUser() {
  const { data } = await sb.auth.getSession();
  return data.session?.user ?? null;
}
export function onAuthChange(cb) { sb.auth.onAuthStateChange((_e, s) => cb(s?.user ?? null)); }
/** The signed-in person's staff record, or null if they aren't (active) staff. */
export async function myStaff() {
  const user = await currentUser();
  if (!user) return null;
  const rows = await run(sb.from('staff').select('user_id,display_name,role,active').eq('user_id', user.id));
  const me = rows[0];
  return me && me.active ? { ...me, email: user.email } : null;
}

// ---------- sessions
export const listSessions = () =>
  run(sb.from('sessions').select('*').order('start_date', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false }));
export async function getSession(id) {
  const rows = await run(sb.from('sessions').select('*').eq('id', id));
  if (!rows[0]) throw new Error('That session wasn’t found.');
  return rows[0];
}
export async function createSession(fields) {
  return (await run(sb.from('sessions').insert(fields).select().single()));
}
export const updateSession = (id, patch) => run(sb.from('sessions').update(patch).eq('id', id).select().single());
export const deleteSession = (id) => run(sb.from('sessions').delete().eq('id', id));
export const copySession = (source, name, start, end) =>
  run(sb.rpc('copy_session', { p_source: source, p_name: name, p_start: start || null, p_end: end || null }));

// ---------- teams
export const listTeams = (sid) => run(sb.from('teams').select('*').eq('session_id', sid).order('sort_order').order('name'));
export const insertTeams = (rows) => run(sb.from('teams').insert(rows).select());
export const updateTeam = (id, patch) => run(sb.from('teams').update(patch).eq('id', id).select().single());
export const deleteTeam = (id) => run(sb.from('teams').delete().eq('id', id));

// ---------- events & points
export const listEvents = (sid) => run(sb.from('event_types').select('*').eq('session_id', sid).order('is_special').order('sort_order').order('name'));
export const insertEvents = (rows) => run(sb.from('event_types').insert(rows).select());
export const updateEvent = (id, patch) => run(sb.from('event_types').update(patch).eq('id', id).select().single());
export const deleteEvent = (id) => run(sb.from('event_types').delete().eq('id', id));
export const listRules = (sid) => run(sb.from('point_rules').select('*').eq('session_id', sid));
export const insertRules = (rows) => run(sb.from('point_rules').insert(rows).select());
export const updateRule = (id, points) => run(sb.from('point_rules').update({ points }).eq('id', id).select().single());
export const deleteRule = (id) => run(sb.from('point_rules').delete().eq('id', id));
export async function countResults(sid) {
  const { count, error } = await sb.from('results').select('id', { count: 'exact', head: true }).eq('session_id', sid).is('deleted_at', null);
  if (error) throw new Error(friendly(error));
  return count ?? 0;
}

// ---------- staff (admins)
export const listStaff = () => run(sb.rpc('list_staff'));
export const addStaff = (email, name, role) => run(sb.rpc('add_staff', { p_email: email, p_name: name, p_role: role }));
export const updateStaff = (userId, patch) => run(sb.from('staff').update(patch).eq('user_id', userId).select().single());

// ---------- public board
/** Everything the public board needs for one session (RLS limits parents to public sessions). */
export async function loadBoard(sessionId) {
  const [teams, standings, rounds, results, awards, events] = await Promise.all([
    run(sb.from('teams').select('*').eq('session_id', sessionId).order('sort_order').order('name')),
    run(sb.from('standings').select('*').eq('session_id', sessionId)),
    run(sb.from('rounds').select('*').eq('session_id', sessionId).order('number')),
    run(sb.from('results').select('*').eq('session_id', sessionId).is('deleted_at', null)),
    run(sb.from('awards').select('*').eq('session_id', sessionId)),
    run(sb.from('event_types').select('*').eq('session_id', sessionId)),
  ]);
  return { teams, standings, rounds, results, awards, events };
}
export const listPublicSessions = () =>
  run(sb.from('sessions').select('*').eq('is_public', true).order('start_date', { ascending: false, nullsFirst: false }));
