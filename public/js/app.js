import { html, render, useState, useEffect, sb, store, setProfile, me, isAdmin, isManager, isCoach, parseHash, go, Icon, t, cls, Loading, q, getLang, impersonator, stopImpersonation, isGkArea } from './lib.js';
import { setLang } from './i18n.js';
import { AuthView, PendingView, ResetPasswordView } from './views/auth.js';
import { Dashboard } from './views/dashboard.js';
import { CoachHome } from './views/coach.js';
import { TeamsView, TeamView } from './views/teams.js';
import { PlayersView, PlayerView } from './views/player.js';
import { EvaluateView } from './views/evaluate.js';
import { EvaluationView, ReportsView } from './views/evaluation.js';
import { ReportPrint, TeamReportPrint } from './views/report.js';
import { TemplatesView, TemplateEditor } from './views/templates.js';
import { CompareView } from './views/compare.js';
import { AdminView } from './views/admin.js';
import { NotificationsView, ProfileView } from './views/notifications.js';

function useHash() {
  const [h, setH] = useState(parseHash());
  useEffect(() => { const f = () => { setH(parseHash()); window.scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return h;
}

function Shell({ children, route }) {
  const p = me();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [, force] = useState(0);
  useEffect(() => {
    const load = async () => { const { count } = await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('read', false); setUnread(count || 0); };
    load(); const iv = setInterval(load, 60000); addEventListener('jpr:notif', load);
    return () => { clearInterval(iv); removeEventListener('jpr:notif', load); };
  }, []);
  useEffect(() => setOpen(false), [route.path]);
  const nav = (isCoach() ? [
    { to: '/', icon: 'shield', label: t('myTeam') },
    ...(isGkArea() ? [{ to: '/goalkeepers', icon: 'target', label: t('goalkeepers') }] : []),
    { to: '/reports', icon: 'file', label: t('nav_reports') },
    { to: '/notifications', icon: 'bell', label: t('nav_notifications') },
  ] : [
    { to: '/', icon: 'home', label: t('nav_dashboard'), show: true },
    { to: '/teams', icon: 'shield', label: t('nav_teams'), show: true },
    { to: '/players', icon: 'users', label: t('nav_players'), show: true },
    { to: '/goalkeepers', icon: 'target', label: t('goalkeepers'), show: isGkArea() || isAdmin() },
    { to: '/reports', icon: 'file', label: t('nav_reports'), show: true },
    { to: '/compare', icon: 'radar', label: t('nav_compare'), show: isManager() },
    { to: '/templates', icon: 'layers', label: t('nav_templates'), show: isAdmin() },
    { to: '/admin', icon: 'settings', label: t('nav_admin'), show: isAdmin() },
  ].filter((n) => n.show));
  const active = (to) => to === '/' ? route.path === '/' : route.path.startsWith(to);
  const switchLang = async (l) => { setLang(l); force((x) => x + 1); if (p) await sb.from('profiles').update({ lang: l }).eq('id', p.id); dispatchEvent(new Event('hashchange')); };
  const imp = impersonator();
  return html`<div class=${cls('shell', imp && 'impersonating')}>
    ${imp ? html`<div class="imp-bar" role="status">${Icon('eye', 16)}<span>${t('actingAs')} <b>${imp.target}</b> (${t('role_' + imp.role)})</span><button class="btn sm" onClick=${stopImpersonation}>${t('backToMine')}</button></div>` : null}
    <aside class=${cls('side', open && 'open')}>
      <a class="brand" href="#/"><img src="assets/escut.png" alt="Escut UFB Jabac i Terrassa" /><div><b>JABAC</b><span>PLAYER REPORT</span></div></a>
      <nav>${nav.map((n) => html`<a href=${'#' + n.to} class=${cls(active(n.to) && 'on', n.cta && 'cta')}>${Icon(n.icon)}<span>${n.label}</span></a>`)}</nav>
      <div class="side-foot">
        <div class="lang-sw"><button class=${getLang() === 'ca' ? 'on' : ''} onClick=${() => switchLang('ca')}>CA</button><button class=${getLang() === 'es' ? 'on' : ''} onClick=${() => switchLang('es')}>ES</button></div>
        <a href="#/profile" class="me"><b>${p.full_name || p.email}</b><span>${t('role_' + p.role)}</span></a>
        <button class="link" onClick=${async () => { await sb.auth.signOut(); location.hash = '#/'; location.reload(); }}>${t('logout')}</button>
      </div>
    </aside>
    ${open ? html`<div class="scrim" onClick=${() => setOpen(false)}></div>` : null}
    <div class="main">
      <header class="topbar">
        <button class="icon-btn mob" onClick=${() => setOpen(!open)} aria-label="Menu">${Icon('menu', 22)}</button>
        <a class="top-brand mob" href="#/"><img src="assets/escut.png" alt="" /><b>JABAC</b> PLAYER REPORT</a>
        <div class="grow"></div>
        <a href="#/notifications" class="icon-btn bell" aria-label=${t('nav_notifications')}>${Icon('bell', 20)}${unread ? html`<em>${unread > 99 ? '99+' : unread}</em>` : null}</a>
      </header>
      <main class="content">${children}</main>
      <nav class="bottom-nav mob">${nav.slice(0, 5).map((n) => html`<a href=${'#' + n.to} class=${cls(active(n.to) && 'on', n.cta && 'cta')}>${Icon(n.icon, 20)}<span>${n.label}</span></a>`)}</nav>
    </div>
  </div>`;
}

function Router({ route }) {
  const [a, b, c] = route.parts;
  const guard = (cond, el) => cond ? el : html`<div class="card"><p>No autoritzat / No autorizado.</p></div>`;
  switch (a) {
    case undefined: return isCoach() ? html`<${CoachHome} />` : html`<${Dashboard} />`;
    case 'teams': return html`<${TeamsView} />`;
    case 'team': return html`<${TeamView} id=${b} tab=${route.q.tab} />`;
    case 'players': return html`<${PlayersView} />`;
    case 'goalkeepers': return html`<${CoachHome} gkOnly=${true} key="gk" />`;
    case 'player': return html`<${PlayerView} id=${b} />`;
    case 'evaluate': return html`<${EvaluateView} id=${b} q=${route.q} key=${route.path + JSON.stringify(route.q)} />`;
    case 'evaluation': return html`<${EvaluationView} id=${b} key=${b} />`;
    case 'reports': return html`<${ReportsView} q=${route.q} />`;
    case 'compare': return guard(isManager(), html`<${CompareView} q=${route.q} />`);
    case 'templates': return guard(isAdmin(), b ? html`<${TemplateEditor} id=${b} />` : html`<${TemplatesView} />`);
    case 'admin': return guard(isAdmin(), html`<${AdminView} tab=${b} />`);
    case 'notifications': return html`<${NotificationsView} />`;
    case 'profile': return html`<${ProfileView} />`;
    default: return html`<div class="card"><p>404</p></div>`;
  }
}

function App() {
  const route = useHash();
  const [state, setState] = useState('loading');
  const [, force] = useState(0);
  const loadProfile = async (session) => {
    if (!session) { setProfile(null); setState('anon'); return; }
    store.session = session;
    let { data: p } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (!p) { await new Promise((r) => setTimeout(r, 800)); ({ data: p } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle()); }
    if (!p) { setState('anon'); return; }
    // canjear un código guardado durante el registro
    const pendingCode = localStorage.getItem('jpr_pending_code');
    if (pendingCode) {
      localStorage.removeItem('jpr_pending_code');
      const { data: r } = await sb.rpc('redeem_code', { p_code: pendingCode });
      if (r?.ok) ({ data: p } = await sb.from('profiles').select('*').eq('id', session.user.id).single());
    }
    if (p.lang && p.lang !== getLang()) setLang(p.lang);
    setProfile(p);
    if (!sessionStorage.getItem('jpr_logged')) { sessionStorage.setItem('jpr_logged', '1'); sb.rpc('log_login'); }
    setState(p.active === false ? 'inactive' : p.role === 'pending' ? 'pending' : 'in');
  };
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => loadProfile(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((ev, session) => {
      if (ev === 'PASSWORD_RECOVERY') { setState('recovery'); return; }
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') loadProfile(session);
    });
    store.listeners.add(() => force((x) => x + 1));
    return () => sub.subscription.unsubscribe();
  }, []);
  // vistes d'impressió sense marc
  if (state === 'in' && route.parts[0] === 'print') {
    return route.parts[1] === 'team' ? html`<${TeamReportPrint} id=${route.parts[2]} q=${route.q} />` : html`<${ReportPrint} id=${route.parts[1]} mode=${route.q.mode || 'family'} />`;
  }
  if (state === 'loading') return html`<div class="splash"><img src="assets/escut.png" alt="" /><${Loading} /></div>`;
  if (state === 'recovery') return html`<${ResetPasswordView} onDone=${() => loadProfile(store.session)} />`;
  if (state === 'anon') return html`<${AuthView} />`;
  if (state === 'pending') return html`<${PendingView} onDone=${async () => { const { data } = await sb.auth.getSession(); loadProfile(data.session); }} />`;
  if (state === 'inactive') return html`<div class="splash"><img src="assets/escut.png" alt="" /><p>Compte desactivat / Cuenta desactivada.</p><button class="btn" onClick=${() => sb.auth.signOut()}>${t('logout')}</button></div>`;
  return html`<${Shell} route=${route}><${Router} route=${route} /></${Shell}>`;
}

document.documentElement.lang = getLang();
render(html`<${App} />`, document.getElementById('app'));
