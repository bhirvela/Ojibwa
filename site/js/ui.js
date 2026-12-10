// Tiny DOM helpers. Text always goes in via textContent, never innerHTML,
// so names typed by staff can't inject markup.

/** h('div.panel#id', {onclick, ...attrs}, child, child...) */
export function h(tag, attrs, ...children) {
  const [, name = 'div', rest = ''] = tag.match(/^([a-z0-9]*)(.*)$/i);
  const el = document.createElement(name || 'div');
  for (const m of rest.matchAll(/([.#])([\w-]+)/g)) {
    if (m[1] === '.') el.classList.add(m[2]); else el.id = m[2];
  }
  // the second argument is attributes only if it's a plain object; anything else
  // (including 0 or an empty string) is a child
  if (attrs !== undefined && attrs !== null &&
      (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs); attrs = null;
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function mount(target, ...nodes) { target.replaceChildren(...nodes.flat().filter(Boolean)); }

export function notice(kind, text) { return h(`div.notice.${kind}`, { role: kind === 'err' ? 'alert' : 'status' }, text); }

let toastTimer;
export function toast(text, kind = 'ok') {
  document.querySelector('.toast')?.remove();
  const el = h(`div.notice.${kind}.toast`, { role: 'status' }, text);
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), kind === 'err' ? 6000 : 2500);
}

/** Team name on a wood plank in the team's colors. */
export function plank(team, { big = false, sweeps = 0 } = {}) {
  const el = h(`span.plank${big ? '.big' : ''}`, {
    style: { backgroundColor: team.primary_color, color: team.secondary_color, webkitTextStroke: `1px ${team.secondary_color}` },
  }, team.name);
  if (sweeps > 0) {
    el.append(h('span.sweeps', { 'aria-label': `${sweeps} sweep${sweeps > 1 ? 's' : ''}`, role: 'img' },
      Array.from({ length: sweeps }, () => h('span.sweep'))));
  }
  return el;
}

/** Run an async action from a button: disables it, shows errors in `errBox` (or a toast). */
export async function busy(button, fn, errBox) {
  const label = button?.textContent;
  if (button) { button.disabled = true; button.textContent = 'Saving…'; }
  errBox?.replaceChildren();
  try { return await fn(); }
  catch (e) {
    if (errBox) errBox.replaceChildren(notice('err', e.message)); else toast(e.message, 'err');
    return undefined;
  } finally {
    if (button) { button.disabled = false; button.textContent = label; }
  }
}

export function field(label, input, hint) {
  const id = input.id || (input.id = 'f' + Math.random().toString(36).slice(2, 8));
  return h('div.field', h('label', { for: id }, label), input, hint && h('div.hint', hint));
}

/** Today's date (YYYY-MM-DD) in the camp's time zone, not the device's. */
export function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
