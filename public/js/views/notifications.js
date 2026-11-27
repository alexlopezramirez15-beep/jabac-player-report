import { html, useState, sb, q, t, toast, useAsync, Loading, Field, Icon, Empty, fmtDateTime, me, setProfile, cls } from '../lib.js';

const ICON = { eval_submitted: 'clipboard', eval_returned: 'back', eval_validated: 'check', request_new: 'file', period_new: 'clock', objective_review: 'target', coach_joined: 'users' };

export function NotificationsView() {
  const [st, reload] = useAsync(() => q(sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(200)), []);
  if (st.loading) return html`<${Loading} />`;
  const open = async (n) => { if (!n.read) await sb.from('notifications').update({ read: true }).eq('id', n.id); dispatchEvent(new Event('jpr:notif')); if (n.link) location.hash = n.link; else reload(); };
  const allRead = async () => { await q(sb.from('notifications').update({ read: true }).eq('read', false)); dispatchEvent(new Event('jpr:notif')); reload(); };
  return html`<div class="page narrow">
    <div class="page-head"><h1>${t('nav_notifications')}</h1>${st.data.some((n) => !n.read) ? html`<button class="btn sm" onClick=${allRead}>${Icon('check', 16)} ${t('markAllRead')}</button>` : null}</div>
    <section class="card flush">${st.data.length ? html`<ul class="list notifs">${st.data.map((n) => html`<li><button class=${cls('row-link notif', !n.read && 'unread')} onClick=${() => open(n)}>
      <span class="n-ic">${Icon(ICON[n.type] || 'bell', 18)}</span><div><b>${n.title}</b><small>${n.body || ''}</small><small class="muted">${fmtDateTime(n.created_at)}</small></div>${Icon('chevron')}</button></li>`)}</ul>` : html`<${Empty} text=${t('noNotifications')} />`}</section>
  </div>`;
}

export function ProfileView() {
  const p = me();
  const [name, setName] = useState(p.full_name || ''); const [pw, setPw] = useState('');
  const save = async (e) => { e.preventDefault(); const d = await q(sb.from('profiles').update({ full_name: name }).eq('id', p.id).select().single()); setProfile(d); toast(t('saved')); };
  const savePw = async (e) => { e.preventDefault(); const { error } = await sb.auth.updateUser({ password: pw }); if (error) toast(error.message, 'error'); else { setPw(''); toast(t('saved')); } };
  return html`<div class="page narrow">
    <div class="page-head"><h1>${t('nav_profile')}</h1></div>
    <section class="card"><form class="form" onSubmit=${save}>
      <p class="muted">${p.email} · ${t('role_' + p.role)}</p>
      <${Field} label=${t('fullName')}><input value=${name} onInput=${(e) => setName(e.target.value)} required /></${Field}>
      <div class="form-actions"><button class="btn primary">${t('save')}</button></div></form></section>
    <section class="card"><form class="form" onSubmit=${savePw}>
      <${Field} label=${t('newPassword')}><input type="password" minlength="8" value=${pw} onInput=${(e) => setPw(e.target.value)} required autocomplete="new-password" /></${Field}>
      <div class="form-actions"><button class="btn">${t('setPassword')}</button></div></form></section>
    <section class="card"><p class="muted small">${t('privacyNote')}</p><p class="muted small">${t('gdprInfo')}</p></section>
  </div>`;
}
