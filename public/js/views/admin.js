import { html, useState, sb, q, t, toast, useRefs, loadRefs, useAsync, Loading, Modal, Field, Select, Icon, Tabs, Empty, fmtDate, fmtDateTime, me, go, cls, logAction, downloadFile, getLang } from '../lib.js';
import { callAccounts } from './auth.js';
import { startImpersonation } from '../lib.js';

export function AdminView({ tab: tab0 }) {
  const [tab, setTab] = useState(tab0 || 'users');
  return html`<div class="page">
    <div class="page-head"><h1>${t('nav_admin')}</h1></div>
    <${Tabs} value=${tab} onChange=${(x) => { setTab(x); history.replaceState(null, '', '#/admin/' + x); }} tabs=${[
      { id: 'users', label: t('users') }, { id: 'seasons', label: t('seasons') }, { id: 'categories', label: t('categories') },
      { id: 'periods', label: t('periods') }, { id: 'settings', label: t('settings') }, { id: 'activity', label: t('activity') }]} />
    ${tab === 'users' ? html`<${Users} />` : null}
    ${tab === 'seasons' ? html`<${Seasons} />` : null}
    ${tab === 'categories' ? html`<${Categories} />` : null}
    ${tab === 'periods' ? html`<${Periods} />` : null}
    ${tab === 'settings' ? html`<${Settings} />` : null}
    ${tab === 'activity' ? html`<${Activity} />` : null}
  </div>`;
}

function genPassword() { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; let r = ''; const a = crypto.getRandomValues(new Uint32Array(10)); for (const x of a) r += c[x % c.length]; return r; }

function Users() {
  const [st, reload] = useAsync(() => q(sb.from('profiles').select('*').order('role').order('full_name')), []);
  const [teams] = useAsync(() => q(sb.from('teams').select('id,name,coordinator_id,team_coaches(coach_id),team_coordinators(coordinator_id)')), []);
  const [filter, setFilter] = useState(null);
  const [f, setF] = useState({ full_name: '', email: '', password: genPassword(), role: 'coordinator' });
  const [created, setCreated] = useState(null); const [busy, setBusy] = useState(false); const [resetFor, setResetFor] = useState(null);
  if (st.loading) return html`<${Loading} />`;
  const setRole = async (u, role, active = u.active) => { await q(sb.rpc('admin_set_role', { p_user: u.id, p_role: role, p_active: active })); toast(t('saved')); reload(); };
  const create = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const { data: { session } } = await sb.auth.getSession();
      const d = await callAccounts({ action: 'create_user', ...f, lang: getLang() }, session.access_token);
      if (!d.ok) { toast(d.error === 'invalid_input' ? t('error') + ': email / ' + t('password') : t('error'), 'error'); return; }
      setCreated({ ...f, existed: d.existed }); setF({ full_name: '', email: '', password: genPassword(), role: 'coordinator' }); reload();
    } finally { setBusy(false); }
  };
  const teamsOf = (u) => (teams.data || []).filter((tm) => tm.coordinator_id === u.id || tm.team_coordinators.some((c) => c.coordinator_id === u.id) || tm.team_coaches.some((c) => c.coach_id === u.id)).map((x) => x.name);
  const list = st.data.filter((u) => !filter || u.role === filter);
  const credText = (c) => `JABAC PLAYER REPORT\n${location.origin}\n${t('email')}: ${c.email}\n${t('password')}: ${c.password}`;
  return html`<div class="grid-side">
    <section class="card flush">
      <div class="card-tools"><${Select} value=${filter} onChange=${setFilter} placeholder=${t('role') + ': ' + t('all')} options=${['superadmin', 'coordinator', 'coach', 'pending'].map((r) => ({ value: r, label: t('role_' + r) }))} /></div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>${t('fullName')}</th><th>${t('role')}</th><th title=${t('gkAreaHelp')}>${t('gkArea')}</th><th class="hide-sm">${t('teams')}</th><th></th></tr></thead>
        <tbody>${list.map((u) => html`<tr class=${u.active ? '' : 'dim'}>
          <td><b>${u.full_name || '—'}</b><small class="muted block">${u.email}</small></td>
          <td><select value=${u.role} disabled=${u.id === me().id} onChange=${(e) => setRole(u, e.target.value)}>${['superadmin', 'coordinator', 'coach', 'pending'].map((r) => html`<option value=${r} selected=${u.role === r}>${t('role_' + r)}</option>`)}</select></td>
          <td><label class="check" title=${t('gkAreaHelp')}><input type="checkbox" checked=${!!u.gk_area} disabled=${u.role === 'superadmin'} onChange=${async (e) => { await q(sb.rpc('admin_set_gk_area', { p_user: u.id, p_on: e.target.checked })); toast(t('saved')); reload(); }} /></label></td>
          <td class="hide-sm small">${teamsOf(u).join(', ') || '—'}</td>
          <td class="act">${u.id !== me().id && u.active && ['coordinator', 'coach'].includes(u.role) ? html`<button class="btn sm" title=${t('actAs')} onClick=${() => confirm(t('actAsConfirm').replace('{name}', u.full_name || u.email)) && startImpersonation(u, callAccounts)}>${Icon('eye', 16)} ${t('actAs')}</button>` : null}${u.id !== me().id ? html`<button class="btn sm ghost" title=${t('resetPassword')} onClick=${() => setResetFor(u)}>${Icon('key', 16)}</button><button class="btn sm ghost" onClick=${() => setRole(u, u.role, !u.active)}>${u.active ? t('deactivate') : t('activate')}</button>` : null}</td>
        </tr>`)}</tbody></table></div>
    </section>
    <section class="card">
      <h2>${Icon('plus')} ${t('newCoordinator')}</h2>
      <p class="hint">${t('coordHelp')}</p>
      ${created ? html`<div class="cred-box">
          <p><b>${created.existed ? t('accountExisted') : t('accountCreated')}</b></p>
          <pre>${credText(created)}</pre>
          <div class="btn-row"><button class="btn sm" onClick=${() => { navigator.clipboard?.writeText(credText(created)); toast(t('copied')); }}>${Icon('copy', 16)} ${t('copy')}</button>
          <a class="btn sm" href=${'https://wa.me/?text=' + encodeURIComponent(credText(created))} target="_blank" rel="noopener">${t('shareWhatsapp')}</a>
          <button class="btn sm ghost" onClick=${() => setCreated(null)}>${t('close')}</button></div></div>` : null}
      <form class="form" onSubmit=${create}>
        <${Field} label=${t('fullName')}><input value=${f.full_name} onInput=${(e) => setF({ ...f, full_name: e.target.value })} required /></${Field}>
        <${Field} label=${t('email')}><input type="email" value=${f.email} onInput=${(e) => setF({ ...f, email: e.target.value })} required /></${Field}>
        <${Field} label=${t('tempPassword')}><div class="input-btn"><input value=${f.password} minlength="8" onInput=${(e) => setF({ ...f, password: e.target.value })} required /><button type="button" class="btn sm" onClick=${() => setF({ ...f, password: genPassword() })}>${Icon('refresh', 16)}</button></div></${Field}>
        <${Field} label=${t('role')}><${Select} value=${f.role} onChange=${(v) => setF({ ...f, role: v })} options=${['coordinator', 'superadmin'].map((r) => ({ value: r, label: t('role_' + r) }))} /></${Field}>
        <button class="btn primary block" disabled=${busy}>${busy ? t('saving') : t('createAccount')}</button>
      </form>
    </section>
    ${resetFor ? html`<${ResetPw} user=${resetFor} onClose=${() => setResetFor(null)} />` : null}
  </div>`;
}

function ResetPw({ user, onClose }) {
  const [pw, setPw] = useState(genPassword()); const [done, setDone] = useState(false);
  const save = async () => { const { data: { session } } = await sb.auth.getSession(); const d = await callAccounts({ action: 'reset_password', user_id: user.id, password: pw }, session.access_token); if (d.ok) setDone(true); else toast(t('error'), 'error'); };
  return html`<${Modal} title=${t('resetPassword') + ' · ' + (user.full_name || user.email)} onClose=${onClose} footer=${done ? html`<button class="btn primary" onClick=${onClose}>${t('close')}</button>` : html`<button class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary" onClick=${save}>${t('save')}</button>`}>
    ${done ? html`<div class="cred-box"><pre>${user.email}\n${pw}</pre><button class="btn sm" onClick=${() => { navigator.clipboard?.writeText(`${user.email}\n${pw}`); toast(t('copied')); }}>${Icon('copy', 16)} ${t('copy')}</button></div>`
      : html`<${Field} label=${t('resetPassword')}><div class="input-btn"><input value=${pw} minlength="8" onInput=${(e) => setPw(e.target.value)} /><button type="button" class="btn sm" onClick=${() => setPw(genPassword())}>${Icon('refresh', 16)}</button></div></${Field}>`}
  </${Modal}>`;
}

function Seasons() {
  const refs = useRefs(); const [ed, setEd] = useState(null);
  if (!refs) return html`<${Loading} />`;
  const save = async (s) => { const row = { name: s.name, start_date: s.start_date || null, end_date: s.end_date || null }; if (s.id) await q(sb.from('seasons').update(row).eq('id', s.id)); else await q(sb.from('seasons').insert(row)); setEd(null); await loadRefs(true); go('/admin/seasons'); dispatchEvent(new Event('hashchange')); };
  const setCurrent = async (s) => { await q(sb.from('seasons').update({ is_current: false }).neq('id', s.id)); await q(sb.from('seasons').update({ is_current: true }).eq('id', s.id)); await loadRefs(true); dispatchEvent(new Event('hashchange')); };
  return html`<section class="card flush"><div class="card-tools"><button class="btn primary sm" onClick=${() => setEd({})}>${Icon('plus')} ${t('add')}</button></div>
    <table class="table"><thead><tr><th>${t('name')}</th><th>${t('startDate')}</th><th>${t('endDate')}</th><th></th></tr></thead>
    <tbody>${refs.seasons.map((s) => html`<tr><td><b>${s.name}</b> ${s.is_current ? html`<span class="badge st-validated">${t('isCurrent')}</span>` : null}</td><td>${fmtDate(s.start_date)}</td><td>${fmtDate(s.end_date)}</td>
      <td class="act">${!s.is_current ? html`<button class="btn sm ghost" onClick=${() => setCurrent(s)}>${t('setCurrent')}</button>` : null}<button class="btn sm ghost" onClick=${() => setEd(s)}>${Icon('edit', 16)}</button></td></tr>`)}</tbody></table>
    ${ed ? html`<${SimpleForm} title=${t('season')} value=${ed} fields=${[['name', t('name'), 'text', true], ['start_date', t('startDate'), 'date'], ['end_date', t('endDate'), 'date']]} onClose=${() => setEd(null)} onSave=${save} />` : null}
  </section>`;
}

function Categories() {
  const refs = useRefs(); const [ed, setEd] = useState(null);
  if (!refs) return html`<${Loading} />`;
  const save = async (c) => { const row = { name: c.name, sort_order: +c.sort_order || 0, birth_year_from: c.birth_year_from ? +c.birth_year_from : null, birth_year_to: c.birth_year_to ? +c.birth_year_to : null }; if (c.id) await q(sb.from('categories').update(row).eq('id', c.id)); else await q(sb.from('categories').insert(row)); setEd(null); await loadRefs(true); dispatchEvent(new Event('hashchange')); };
  const del = async (c) => { if (!confirm(t('confirmDelete'))) return; await q(sb.from('categories').delete().eq('id', c.id)); await loadRefs(true); dispatchEvent(new Event('hashchange')); };
  return html`<section class="card flush"><div class="card-tools"><button class="btn primary sm" onClick=${() => setEd({ sort_order: refs.categories.length })}>${Icon('plus')} ${t('add')}</button></div>
    <table class="table"><thead><tr><th>#</th><th>${t('name')}</th><th>${t('templates')}</th><th></th></tr></thead>
    <tbody>${refs.categories.map((c) => html`<tr><td class="num">${c.sort_order}</td><td><b>${c.name}</b></td><td>${refs.templates.filter((x) => x.category_ids?.includes(c.id)).map((x) => x.name).join(', ') || '—'}</td>
      <td class="act"><button class="btn sm ghost" onClick=${() => setEd(c)}>${Icon('edit', 16)}</button><button class="btn sm ghost" onClick=${() => del(c)}>${Icon('trash', 16)}</button></td></tr>`)}</tbody></table>
    ${ed ? html`<${SimpleForm} title=${t('category')} value=${ed} fields=${[['name', t('name'), 'text', true], ['sort_order', '#', 'number'], ['birth_year_from', 'Any naixement des de', 'number'], ['birth_year_to', 'fins a', 'number']]} onClose=${() => setEd(null)} onSave=${save} />` : null}
  </section>`;
}

function Periods() {
  const refs = useRefs(); const [ed, setEd] = useState(null);
  if (!refs) return html`<${Loading} />`;
  const save = async (p) => { const row = { name: p.name, kind: p.kind || 'extra', season_id: p.season_id || refs.currentSeason?.id, sort_order: +p.sort_order || 0, start_date: p.start_date || null, end_date: p.end_date || null }; if (p.id) await q(sb.from('eval_periods').update(row).eq('id', p.id)); else await q(sb.from('eval_periods').insert(row)); setEd(null); await loadRefs(true); dispatchEvent(new Event('hashchange')); };
  const del = async (p) => { if (!confirm(t('confirmDelete'))) return; await q(sb.from('eval_periods').delete().eq('id', p.id)); await loadRefs(true); dispatchEvent(new Event('hashchange')); };
  return html`<section class="card flush"><div class="card-tools"><button class="btn primary sm" onClick=${() => setEd({ kind: 'extra', sort_order: refs.periods.length, season_id: refs.currentSeason?.id })}>${Icon('plus')} ${t('add')}</button></div>
    <table class="table"><thead><tr><th>${t('name')}</th><th>${t('type')}</th><th>${t('season')}</th><th class="hide-sm">${t('startDate')}</th><th class="hide-sm">${t('endDate')}</th><th></th></tr></thead>
    <tbody>${refs.periods.map((p) => html`<tr><td><b>${p.name}</b></td><td>${t('kind_' + p.kind)}</td><td>${refs.seasons.find((s) => s.id === p.season_id)?.name || '—'}</td><td class="hide-sm">${fmtDate(p.start_date)}</td><td class="hide-sm">${fmtDate(p.end_date)}</td>
      <td class="act"><button class="btn sm ghost" onClick=${() => setEd(p)}>${Icon('edit', 16)}</button><button class="btn sm ghost" onClick=${() => del(p)}>${Icon('trash', 16)}</button></td></tr>`)}</tbody></table>
    ${ed ? html`<${SimpleForm} title=${t('period')} value=${ed} fields=${[['name', t('name'), 'text', true], ['kind', t('type'), ['initial', 'first', 'second', 'final', 'extra'].map((k) => ({ value: k, label: t('kind_' + k) }))], ['season_id', t('season'), refs.seasons.map((s) => ({ value: s.id, label: s.name }))], ['sort_order', '#', 'number'], ['start_date', t('startDate'), 'date'], ['end_date', t('endDate'), 'date']]} onClose=${() => setEd(null)} onSave=${save} />` : null}
  </section>`;
}

function SimpleForm({ title, value, fields, onClose, onSave }) {
  const [f, setF] = useState({ ...value });
  return html`<${Modal} title=${title} onClose=${onClose}><form class="form" onSubmit=${(e) => { e.preventDefault(); onSave(f); }}>
    ${fields.map(([k, label, type, req]) => html`<${Field} label=${label}>${Array.isArray(type) ? html`<${Select} value=${f[k]} onChange=${(v) => setF({ ...f, [k]: v })} options=${type} />` : html`<input type=${type} value=${f[k] ?? ''} required=${!!req} onInput=${(e) => setF({ ...f, [k]: e.target.value })} />`}</${Field}>`)}
    <div class="form-actions"><button type="button" class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary">${t('save')}</button></div></form></${Modal}>`;
}

function Settings() {
  const [st, reload] = useAsync(() => q(sb.from('app_settings').select('*').eq('id', 1).single()), []);
  const [yrs, setYrs] = useState(null);
  if (st.loading) return html`<${Loading} />`;
  const save = async () => { await q(sb.from('app_settings').update({ retention_years: +yrs }).eq('id', 1)); toast(t('saved')); reload(); };
  const purge = async () => { if (!confirm(t('purge') + '?\n' + t('confirmDelete'))) return; const n = await q(sb.rpc('gdpr_purge_archived')); toast(`${n} ${t('purged')}`); };
  return html`<div class="grid2">
    <section class="card"><h2>${Icon('shield')} RGPD</h2><p>${t('gdprInfo')}</p>
      <${Field} label=${t('retention')}><input type="number" min="1" max="20" value=${yrs ?? st.data.retention_years} onInput=${(e) => setYrs(e.target.value)} /></${Field}>
      <div class="btn-row"><button class="btn primary" disabled=${yrs === null} onClick=${save}>${t('save')}</button><button class="btn danger" onClick=${purge}>${Icon('trash', 16)} ${t('purge')}</button></div></section>
    <section class="card"><h2>${Icon('sparkle')} ${t('aiAssist')}</h2><p class="muted">${t('aiNote')}</p><p class="hint">${t('aiKeyHelp')}</p></section>
  </div>`;
}

function Activity() {
  const [st] = useAsync(async () => {
    const logs = await q(sb.from('activity_log').select('*').order('created_at', { ascending: false }).limit(300));
    const ids = [...new Set(logs.map((l) => l.user_id).filter(Boolean))];
    const users = ids.length ? await q(sb.from('profiles').select('id,full_name,email').in('id', ids)) : [];
    return logs.map((l) => ({ ...l, user: users.find((u) => u.id === l.user_id) }));
  }, []);
  if (st.loading) return html`<${Loading} />`;
  return html`<section class="card flush">
    <div class="card-tools"><button class="btn sm" onClick=${() => downloadFile('registre_activitat.csv', '﻿data;usuari;accio;entitat;id\n' + st.data.map((l) => [l.created_at, l.user?.email || '', l.action, l.entity || '', l.entity_id || ''].join(';')).join('\n'), 'text/csv')}>${Icon('download', 16)} CSV</button></div>
    <div class="table-wrap"><table class="table compact"><thead><tr><th>${t('date')}</th><th>${t('author')}</th><th>${t('actions')}</th><th class="hide-sm">Entitat</th></tr></thead>
    <tbody>${st.data.map((l) => html`<tr><td class="nowrap">${fmtDateTime(l.created_at)}</td><td>${l.user?.full_name || l.user?.email || '—'}</td><td><code>${l.action}</code></td><td class="hide-sm small">${l.entity || ''} ${l.entity_id ? html`<span class="muted">${String(l.entity_id).slice(0, 8)}</span>` : null}</td></tr>`)}</tbody></table></div>
  </section>`;
}
