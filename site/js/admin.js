import * as api from './api.js';
import { h, mount, notice, toast, plank, busy, field, fmtDate } from './ui.js';
import { readiness } from './scoring.js';
import { DEFAULTS_2026, TIME_ZONES } from './config.js';

const app = document.getElementById('app');
const nav = document.getElementById('nav');
let me = null;

// ------------------------------------------------------------------ routing
async function route() {
  try {
    me = await api.myStaff();
  } catch (e) {
    return mount(app, notice('err', e.message), h('button.btn.secondary', { onclick: route }, 'Retry'));
  }
  const user = await api.currentUser();
  document.getElementById('whoami').textContent = me ? `${me.display_name} · ${me.role}` : '';
  nav.classList.toggle('hidden', !me || me.role !== 'admin');
  if (!user) return viewSignIn();
  if (!me) return viewNotStaff(user);
  if (me.role !== 'admin') return viewScorerHome();

  const [, page, id, tab] = (location.hash.replace(/^#\/?/, '').match(/^(\w*)\/?([\w-]*)\/?(\w*)/) || []);
  for (const a of nav.querySelectorAll('[data-nav]')) {
    a.setAttribute('aria-selected', String(a.dataset.nav === (page === 'staff' ? 'staff' : 'sessions')));
  }
  if (page === 'staff') return viewStaff();
  if (page === 's' && id) return viewSession(id, tab || 'details');
  return viewSessions();
}
window.addEventListener('hashchange', route);
document.getElementById('signout').addEventListener('click', async () => { await api.signOut(); location.hash = ''; route(); });

// ------------------------------------------------------------------ sign in
function viewSignIn() {
  const email = h('input', { type: 'email', autocomplete: 'username', required: true });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const err = h('div');
  const btn = h('button.btn', { type: 'submit' }, 'Sign in');
  const form = h('form.panel', {
    style: { maxWidth: '420px', margin: '24px auto' },
    onsubmit: (e) => { e.preventDefault(); busy(btn, async () => { await api.signIn(email.value, pw.value); await route(); }, err); },
  },
    h('h2', 'Staff sign in'),
    field('Email', email), h('div', { style: { height: '12px' } }), field('Password', pw),
    err, h('div.row', { style: { marginTop: '16px' } }, btn),
    h('div.hint', 'Logins are created by a camp admin. Parents don’t need one: the ', h('a', { href: './' }, 'public board'), ' is open to everyone.'));
  mount(app, form);
  email.focus();
}

function viewNotStaff(user) {
  mount(app, h('div.panel', { style: { marginTop: '24px' } },
    h('p', 'You’re signed in as ', h('b', user.email), ', but this login isn’t on the staff list (or has been deactivated).'),
    h('p.sub', 'Ask a camp admin to add you on the Staff page.'),
    h('button.btn.secondary', { onclick: async () => { await api.signOut(); route(); } }, 'Sign out')));
}

function viewScorerHome() {
  mount(app, h('div.panel', { style: { marginTop: '24px' } },
    h('p', 'Welcome, ', h('b', me.display_name), '.'),
    h('p.sub', 'Scoring screens are coming in the next update. For now, admins set up sessions here.'),
    h('div.row', h('a.btn.secondary', { href: './' }, 'View public board'),
      h('button.btn.secondary', { onclick: async () => { await api.signOut(); route(); } }, 'Sign out'))));
}

// ------------------------------------------------------------------ sessions list
const statusChip = (s) => h(`span.chip.${s.status}`, s.status);

async function viewSessions() {
  mount(app, h('div.empty', 'Loading sessions…'));
  let sessions;
  try { sessions = await api.listSessions(); }
  catch (e) { return mount(app, notice('err', e.message), h('button.btn.secondary', { onclick: route }, 'Retry')); }

  const list = h('div.list', sessions.length ? sessions.map((s) => h('a.item', {
    href: `#/s/${s.id}`, style: { color: 'inherit', textDecoration: 'none' },
  },
    h('div.grow', h('div', { style: { fontWeight: 600 } }, s.name),
      h('div.meta', [s.start_date && fmtDate(s.start_date), s.end_date && fmtDate(s.end_date)].filter(Boolean).join(' – ') || 'No dates yet')),
    h('div.row', { style: { gap: '6px' } }, statusChip(s), s.is_public && h('span.chip.public', 'public')),
    h('span', { 'aria-hidden': 'true', style: { color: 'var(--text-dim)' } }, '›'),
  )) : h('div.empty', 'No sessions yet. Create the first one below.'));

  mount(app, h('h2', 'Sessions'), list, h('h2', 'New session'), newSessionForm(sessions));
}

function newSessionForm(sessions) {
  const name = h('input', { type: 'text', placeholder: `The Week ${new Date().getFullYear() + 1}` });
  const start = h('input', { type: 'date' });
  const end = h('input', { type: 'date' });
  const from = h('select',
    h('option', { value: 'defaults' }, 'Camp defaults (2026 events & points)'),
    h('option', { value: 'blank' }, 'Blank'),
    sessions.map((s) => h('option', { value: s.id }, `Copy of ${s.name} (teams, events & points)`)));
  const withTeams = h('input', { type: 'checkbox' });
  const teamsRow = h('label.check', withTeams, 'Also add the 10 teams from 2026 (rename or remove later)');
  from.addEventListener('change', () => teamsRow.classList.toggle('hidden', from.value !== 'defaults'));
  const err = h('div');
  const btn = h('button.btn', { type: 'submit' }, 'Create session');

  return h('form.panel', {
    onsubmit: (e) => {
      e.preventDefault();
      busy(btn, async () => {
        const n = name.value.trim();
        if (!n) throw new Error('Give the session a name.');
        if (start.value && end.value && end.value < start.value) throw new Error('The end date is before the start date.');
        let id;
        if (from.value === 'blank' || from.value === 'defaults') {
          id = (await api.createSession({ name: n, start_date: start.value || null, end_date: end.value || null })).id;
          if (from.value === 'defaults') await applyDefaults(id, withTeams.checked);
        } else {
          id = await api.copySession(from.value, n, start.value, end.value);
        }
        toast('Session created');
        location.hash = `#/s/${id}`;
      }, err);
    },
  },
    h('div.grid', field('Name', name), field('Start date', start), field('End date', end)),
    h('div', { style: { marginTop: '12px' } }, field('Start from', from)), teamsRow, err,
    h('div.row', { style: { marginTop: '12px' } }, btn));
}

async function applyDefaults(sessionId, withTeams) {
  const d = DEFAULTS_2026;
  const events = await api.insertEvents([
    ...d.regular.map((name, i) => ({ session_id: sessionId, name, is_special: false, sort_order: i })),
    ...d.special.map((name, i) => ({ session_id: sessionId, name, is_special: true, sort_order: i })),
  ]);
  const byName = Object.fromEntries(events.map((e) => [e.name, e.id]));
  await api.insertRules([
    ...Object.entries(d.levelPoints).map(([level, points]) => ({ session_id: sessionId, level, event_type_id: null, points })),
    ...Object.entries(d.teamOverrides).map(([n, points]) => ({ session_id: sessionId, level: 'Team', event_type_id: byName[n], points })),
  ]);
  if (withTeams) {
    await api.insertTeams(d.teams.map(([name, short_name, primary_color, secondary_color], i) =>
      ({ session_id: sessionId, name, short_name, primary_color, secondary_color, sort_order: i })));
  }
}

// ------------------------------------------------------------------ one session
const TABS = [['details', 'Details'], ['teams', 'Teams'], ['events', 'Events & points'], ['status', 'Go live']];

async function viewSession(id, tab) {
  mount(app, h('div.empty', 'Loading session…'));
  let data;
  try {
    const [session, teams, events, rules, resultCount] = await Promise.all([
      api.getSession(id), api.listTeams(id), api.listEvents(id), api.listRules(id), api.countResults(id)]);
    data = { session, teams, events, rules, resultCount };
  } catch (e) {
    return mount(app, notice('err', e.message), h('div.row', h('button.btn.secondary', { onclick: route }, 'Retry'),
      h('a.btn.secondary', { href: '#/' }, 'All sessions')));
  }
  const s = data.session;
  const reload = () => viewSession(id, tab);
  const tabs = h('div.tabs', { role: 'tablist' }, TABS.map(([key, label]) =>
    h('a.tab', { href: `#/s/${id}/${key}`, role: 'tab', 'aria-selected': String(key === tab) }, label)));
  const body = { details: tabDetails, teams: tabTeams, events: tabEvents, status: tabStatus }[tab] || tabDetails;

  mount(app,
    h('div', { style: { marginTop: '16px' } }, h('a', { href: '#/' }, '‹ All sessions')),
    h('div.row', { style: { marginTop: '8px', justifyContent: 'space-between' } },
      h('h1', { style: { fontSize: '24px' } }, s.name),
      h('div.row', { style: { gap: '6px' } }, statusChip(s), s.is_public && h('span.chip.public', 'public'))),
    tabs, h('div', { style: { marginTop: '16px' } }, body(data, reload)));
}

// --- details
function tabDetails({ session: s, resultCount }, reload) {
  const name = h('input', { type: 'text', value: s.name });
  const start = h('input', { type: 'date', value: s.start_date || '' });
  const end = h('input', { type: 'date', value: s.end_date || '' });
  const tz = h('select', TIME_ZONES.map(([v, l]) => h('option', { value: v, selected: v === s.time_zone }, `${l} (${v})`)));
  const ta = h('input', { type: 'checkbox', checked: s.show_team_analysis });
  const err = h('div');
  const save = h('button.btn', { type: 'submit' }, 'Save details');
  const form = h('form.panel', {
    onsubmit: (e) => {
      e.preventDefault();
      busy(save, async () => {
        if (!name.value.trim()) throw new Error('The session needs a name.');
        if (start.value && end.value && end.value < start.value) throw new Error('The end date is before the start date.');
        await api.updateSession(s.id, { name: name.value.trim(), start_date: start.value || null, end_date: end.value || null,
          time_zone: tz.value, show_team_analysis: ta.checked });
        toast('Saved'); reload();
      }, err);
    },
  },
    h('div.grid', field('Name', name), field('Start date', start), field('End date', end)),
    h('div', { style: { marginTop: '12px' } }, field('Camp time zone', tz, 'Sets “today” on the scoring form.')),
    h('label.check', { style: { marginTop: '8px' } }, ta, 'Parents can see the Team Analysis tab'),
    err, h('div.row', { style: { marginTop: '12px' } }, save));

  const canDelete = s.status === 'setup' && resultCount === 0;
  const del = h('button.btn.danger', {
    type: 'button',
    disabled: !canDelete,
    onclick: (e) => {
      if (!confirm(`Delete “${s.name}” and its teams and events? This can’t be undone.`)) return;
      busy(e.currentTarget, async () => { await api.deleteSession(s.id); toast('Session deleted'); location.hash = '#/'; });
    },
  }, 'Delete session');
  return [form, h('div.panel', h('div.row', { style: { justifyContent: 'space-between' } },
    h('div.sub', canDelete ? 'Only sessions still in setup, with no results, can be deleted.'
      : 'This session has results or has gone live, so it can’t be deleted. Archive it from the Go live tab instead.'), del))];
}

// --- teams
function tabTeams({ session: s, teams }, reload) {
  const list = h('div.list', teams.length ? teams.map((t, i) => teamRow(t, i, teams, reload))
    : h('div.empty', 'No teams yet.'));
  return [h('h2', `Teams (${teams.length})`), list, h('h2', 'Add a team'), teamForm({ session_id: s.id,
    sort_order: Math.max(-1, ...teams.map((t) => t.sort_order)) + 1 }, reload)];
}

function teamRow(t, i, teams, reload) {
  const move = (dir) => async (e) => {
    const other = teams[i + dir];
    if (!other) return;
    await busy(e.currentTarget, async () => {
      // swap positions; if equal, spread them out
      const a = t.sort_order === other.sort_order ? i : t.sort_order;
      const b = t.sort_order === other.sort_order ? i + dir : other.sort_order;
      await api.updateTeam(t.id, { sort_order: b });
      await api.updateTeam(other.id, { sort_order: a });
      reload();
    });
  };
  const row = h('div.item',
    h('div.grow', plank(t), h('div.meta', { style: { marginTop: '4px' } }, t.short_name || '')),
    h('button.icon-btn', { type: 'button', 'aria-label': `Move ${t.name} up`, disabled: i === 0, onclick: move(-1) }, '↑'),
    h('button.icon-btn', { type: 'button', 'aria-label': `Move ${t.name} down`, disabled: i === teams.length - 1, onclick: move(1) }, '↓'),
    h('button.btn.small.secondary', { type: 'button', onclick: () => row.replaceWith(h('div.item', teamForm(t, reload, true))) }, 'Edit'));
  return row;
}

function teamForm(t, reload, editing = false) {
  const name = h('input', { type: 'text', value: t.name || '', placeholder: 'e.g. Notre Dame' });
  const short = h('input', { type: 'text', value: t.short_name || '', placeholder: 'ND', maxlength: 8 });
  const p = h('input', { type: 'color', value: t.primary_color || '#1F4E8C' });
  const sc = h('input', { type: 'color', value: t.secondary_color || '#FFFFFF' });
  const preview = h('div', { style: { minHeight: '40px', display: 'flex', alignItems: 'center' } });
  const paint = () => preview.replaceChildren(plank({ name: name.value || 'Team name', primary_color: p.value, secondary_color: sc.value }));
  for (const el of [name, p, sc]) el.addEventListener('input', paint);
  paint();
  const err = h('div');
  const save = h('button.btn', { type: 'submit' }, editing ? 'Save team' : 'Add team');
  const actions = h('div.row', { style: { marginTop: '12px' } }, save);
  if (editing) {
    actions.append(h('button.btn.secondary', { type: 'button', onclick: reload }, 'Cancel'),
      h('button.btn.danger', {
        type: 'button',
        onclick: (e) => {
          if (!confirm(`Remove ${t.name}?`)) return;
          busy(e.currentTarget, async () => { await api.deleteTeam(t.id); toast('Team removed'); reload(); }, err);
        },
      }, 'Remove'));
  }
  return h(editing ? 'form' : 'form.panel', {
    style: { width: '100%' },
    onsubmit: (e) => {
      e.preventDefault();
      busy(save, async () => {
        const fields = { name: name.value.trim(), short_name: short.value.trim() || null,
          primary_color: p.value.toUpperCase(), secondary_color: sc.value.toUpperCase() };
        if (!fields.name) throw new Error('Enter a team name.');
        if (editing) await api.updateTeam(t.id, fields);
        else await api.insertTeams([{ ...fields, session_id: t.session_id, sort_order: t.sort_order }]);
        toast(editing ? 'Team saved' : 'Team added'); reload();
      }, err);
    },
  },
    h('div.grid', field('Team name', name), field('Short name', short)),
    h('div.row', { style: { marginTop: '12px', gap: '18px' } },
      field('Badge color', p), field('Text color', sc), preview),
    err, actions);
}

// --- events & points
function tabEvents({ session: s, events, rules }, reload) {
  const ruleFor = (level, ev = null) => rules.find((r) => r.level === level && (r.event_type_id ?? null) === ev);
  const levelInputs = Object.fromEntries(['SV', 'JV', 'Prep', 'Team'].map((lvl) =>
    [lvl, h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: ruleFor(lvl)?.points ?? '' })]));
  const regular = events.filter((e) => !e.is_special);
  const special = events.filter((e) => e.is_special);
  const overrideInputs = Object.fromEntries(regular.map((e) =>
    [e.id, h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: ruleFor('Team', e.id)?.points ?? '',
      placeholder: levelInputs.Team.value || '–', 'aria-label': `Team points for ${e.name}`, style: { maxWidth: '110px' } })]));
  levelInputs.Team.addEventListener('input', () => {
    for (const i of Object.values(overrideInputs)) i.placeholder = levelInputs.Team.value || '–';
  });

  const err = h('div');
  const save = h('button.btn', { type: 'button' }, 'Save points');
  save.addEventListener('click', () => busy(save, async () => {
    const want = [
      ...Object.entries(levelInputs).map(([level, i]) => [level, null, i.value]),
      ...Object.entries(overrideInputs).map(([ev, i]) => ['Team', ev, i.value]),
    ];
    const inserts = [];
    for (const [level, ev, raw] of want) {
      const existing = ruleFor(level, ev);
      const v = raw === '' ? null : Number(raw);
      if (v !== null && (!Number.isFinite(v) || v < 0)) throw new Error('Points must be zero or more.');
      if (v === null && existing) await api.deleteRule(existing.id);
      else if (v !== null && existing && Number(existing.points) !== v) await api.updateRule(existing.id, v);
      else if (v !== null && !existing) inserts.push({ session_id: s.id, level, event_type_id: ev, points: v });
    }
    if (inserts.length) await api.insertRules(inserts);
    toast('Points saved'); reload();
  }, err));

  const eventRow = (e, extra) => h('div.item',
    h('div.grow', e.name), extra,
    h('button.btn.small.danger', {
      type: 'button', 'aria-label': `Remove ${e.name}`,
      onclick: (ev) => {
        if (!confirm(`Remove ${e.name}?`)) return;
        busy(ev.currentTarget, async () => { await api.deleteEvent(e.id); toast('Event removed'); reload(); });
      },
    }, 'Remove'));

  const addForm = (isSpecial) => {
    const name = h('input', { type: 'text', placeholder: isSpecial ? 'e.g. Song' : 'e.g. Basketball', 'aria-label': 'Event name' });
    const e2 = h('div');
    const btn = h('button.btn.secondary', { type: 'submit' }, 'Add');
    return h('form', {
      style: { marginTop: '10px' },
      onsubmit: (ev) => {
        ev.preventDefault();
        busy(btn, async () => {
          if (!name.value.trim()) throw new Error('Enter an event name.');
          const list = isSpecial ? special : regular;
          await api.insertEvents([{ session_id: s.id, name: name.value.trim(), is_special: isSpecial,
            sort_order: Math.max(-1, ...list.map((x) => x.sort_order)) + 1 }]);
          toast('Event added'); reload();
        }, e2);
      },
    }, h('div.row', h('div', { style: { flex: 1, minWidth: '180px' } }, name), btn), e2);
  };

  return [
    h('h2', 'Default points'),
    h('div.panel', h('div.grid', Object.entries(levelInputs).map(([lvl, i]) => field(lvl, i))),
      h('div.hint', 'Points for a win at each level. Special events (Song, Swimming…) are scored per place when you log them.')),
    h('h2', `Regular events (${regular.length})`),
    h('div.sub', { style: { marginBottom: '8px' } }, 'Played at SV, JV, Prep and Team. Fill in “Team pts” only when an event is worth something different at the Team level (e.g. Tug of War 20).'),
    h('div.list', regular.length ? regular.map((e) => eventRow(e, h('label.row', { style: { gap: '6px' } },
      h('span.label', { style: { margin: 0 } }, 'Team pts'), overrideInputs[e.id]))) : h('div.empty', 'No regular events yet.')),
    addForm(false),
    err, h('div.row', { style: { marginTop: '12px' } }, save),
    h('h2', `Special events (${special.length})`),
    h('div.list', special.length ? special.map((e) => eventRow(e)) : h('div.empty', 'No special events yet.')),
    addForm(true),
  ];
}

// --- status / go live
function tabStatus({ session: s, teams, events, rules, resultCount }, reload) {
  const problems = readiness({ teams, events, rules });
  const set = (patch, msg) => (e) => busy(e.currentTarget, async () => { await api.updateSession(s.id, patch); toast(msg); reload(); });
  const publicUrl = new URL(`./?s=${s.id}`, location.href).href;

  const actions = {
    setup: [h('button.btn', { type: 'button', disabled: problems.length > 0, onclick: set({ status: 'live' }, 'Session is live: staff can score') }, 'Go live')],
    live: [h('button.btn', { type: 'button', onclick: (e) => confirm('Mark final? Staff won’t be able to log or change results.') && set({ status: 'final' }, 'Marked final')(e) }, 'Mark final'),
      h('button.btn.secondary', { type: 'button', onclick: set({ status: 'setup' }, 'Scoring paused') }, 'Pause scoring (back to setup)')],
    final: [h('button.btn.secondary', { type: 'button', onclick: set({ status: 'live' }, 'Reopened for scoring') }, 'Reopen scoring'),
      h('button.btn.secondary', { type: 'button', onclick: set({ status: 'archived' }, 'Archived') }, 'Archive')],
    archived: [h('button.btn.secondary', { type: 'button', onclick: set({ status: 'final' }, 'Restored') }, 'Restore')],
  }[s.status];

  const explain = {
    setup: 'Staff can’t log results yet. When everything below is ready, go live.',
    live: 'Staff can log results now.',
    final: 'Results are locked. Standings are final.',
    archived: 'Kept for history. Staff can’t log results.',
  }[s.status];

  const pub = h('input', { type: 'checkbox', checked: s.is_public });
  pub.addEventListener('change', (e) => busy(null, async () => {
    await api.updateSession(s.id, { is_public: pub.checked });
    toast(pub.checked ? 'Parents can now see this session' : 'Hidden from parents'); reload();
  }));

  return [
    h('h2', 'Status'),
    h('div.panel', h('div.row', statusChip(s), h('span.sub', explain)),
      h('div.hint', `${teams.length} teams · ${events.length} events · ${resultCount} results logged`),
      s.status === 'setup' && (problems.length
        ? h('ul', { style: { margin: '12px 0 0', paddingLeft: '20px', color: '#F7A1A1' } }, problems.map((p) => h('li', p)))
        : notice('ok', 'Ready to go live.')),
      h('div.row', { style: { marginTop: '14px' } }, actions)),
    h('h2', 'Parents'),
    h('div.panel', h('label.check', pub, 'Parents can see this session (no login needed)'),
      h('div.hint', 'Share this link: ', h('a', { href: publicUrl, target: '_blank', rel: 'noopener' }, publicUrl)),
      h('div.hint', 'The main board link (without “?s=…”) always shows the newest public session.')),
  ];
}

// ------------------------------------------------------------------ staff
async function viewStaff() {
  mount(app, h('div.empty', 'Loading staff…'));
  let staff;
  try { staff = await api.listStaff(); }
  catch (e) { return mount(app, notice('err', e.message), h('button.btn.secondary', { onclick: route }, 'Retry')); }

  const row = (p) => {
    const isMe = p.user_id === me.user_id;
    const role = h('select', { 'aria-label': `Role for ${p.display_name}`, style: { width: 'auto' }, disabled: !p.active },
      h('option', { value: 'scorer', selected: p.role === 'scorer' }, 'Scorer'),
      h('option', { value: 'admin', selected: p.role === 'admin' }, 'Admin'));
    role.addEventListener('change', () => busy(null, async () => {
      try { await api.updateStaff(p.user_id, { role: role.value }); toast('Role updated'); }
      finally { viewStaff(); }
    }));
    return h('div.item', { style: { opacity: p.active ? 1 : 0.55 } },
      h('div.grow', h('div', { style: { fontWeight: 600 } }, p.display_name, isMe && h('span.chip', { style: { marginLeft: '8px' } }, 'you')),
        h('div.meta', p.email, !p.active && ' · deactivated')),
      role,
      h('button.btn.small.secondary', {
        type: 'button',
        onclick: (e) => busy(e.currentTarget, async () => {
          try { await api.updateStaff(p.user_id, { active: !p.active }); toast(p.active ? 'Deactivated' : 'Reactivated'); }
          finally { viewStaff(); }
        }),
      }, p.active ? 'Deactivate' : 'Reactivate'));
  };

  const email = h('input', { type: 'email', placeholder: 'counselor@example.com' });
  const name = h('input', { type: 'text', placeholder: 'Name shown on entries' });
  const role = h('select', h('option', { value: 'scorer' }, 'Scorer'), h('option', { value: 'admin' }, 'Admin'));
  const err = h('div');
  const btn = h('button.btn', { type: 'submit' }, 'Add to staff');

  mount(app,
    h('h2', `Staff (${staff.filter((p) => p.active).length} active)`),
    h('div.list', staff.map(row)),
    h('h2', 'Add staff'),
    h('div.panel',
      h('ol', { style: { margin: '0 0 14px', paddingLeft: '20px', color: 'var(--text-dim)', fontSize: '13.5px' } },
        h('li', 'In Supabase, go to Authentication → Users → Add user → Create new user. Enter their email and a password, and tick Auto Confirm User.'),
        h('li', 'Add them here with the same email.'),
        h('li', 'Give them the email and password privately (not in a group chat).')),
      h('form', {
        onsubmit: (e) => {
          e.preventDefault();
          busy(btn, async () => {
            if (!email.value.trim() || !name.value.trim()) throw new Error('Enter their email and name.');
            await api.addStaff(email.value, name.value, role.value);
            toast('Added to staff'); viewStaff();
          }, err);
        },
      }, h('div.grid', field('Login email', email), field('Display name', name), field('Role', role)), err,
        h('div.row', { style: { marginTop: '12px' } }, btn))));
}

// ------------------------------------------------------------------ start
api.onAuthChange(() => {});
route();
