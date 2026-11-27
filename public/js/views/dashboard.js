import { html, useState, useMemo, t, useRefs, useAsync, Loading, Progress, Icon, fmtDate, daysUntil, fullName, StatusBadge, Select, me, isManager, isAdmin, isCoach, LineChart, Legend, titleCase, getVersion, posLabel, Empty, cls, SERIES_COLORS } from '../lib.js';
import { POSITIONS } from '../i18n.js';
import { loadWorkspace, requestStatus } from './data.js';

export function Dashboard() {
  const refs = useRefs();
  const [season, setSeason] = useState(null);
  const seasonId = season || refs?.currentSeason?.id;
  const [ws] = useAsync(() => refs ? loadWorkspace({ seasonId }) : Promise.resolve(null), [refs, seasonId]);
  const [f, setF] = useState({});
  if (!refs || ws.loading || !ws.data) return html`<${Loading} />`;
  return html`<${DashboardBody} refs=${refs} ws=${ws.data} seasonId=${seasonId} setSeason=${setSeason} f=${f} setF=${setF} />`;
}

function DashboardBody({ refs, ws, seasonId, setSeason, f, setF }) {
  const p = me();
  // filtres
  const teams = ws.teams.filter((tm) => (!f.category || tm.category_id === f.category) && (!f.team || tm.id === f.team)
    && (!f.coach || tm.team_coaches.some((c) => c.coach_id === f.coach)));
  const teamIds = new Set(teams.map((x) => x.id));
  const posOk = (pid) => { if (!f.position) return true; const pl = ws.players.find((x) => x.id === pid); return pl?.main_position === f.position; };
  const requests = ws.requests.filter((r) => teamIds.has(r.team_id) && (!f.period || r.period_id === f.period));
  const evals = ws.evaluations.filter((e) => teamIds.has(e.team_id) && (!f.period || e.period_id === f.period) && posOk(e.player_id) && (!f.coach || e.author_id === f.coach));
  const players = ws.players.filter((x) => teamIds.has(x.team_id) && x.active && posOk(x.id));
  const statuses = requests.map((r) => ({ req: r, st: requestStatus(r, { ...ws, roster: ws.roster.filter((x) => posOk(x.player_id)) }) }));
  const requested = statuses.reduce((a, s) => a + s.st.total, 0);
  const completed = statuses.reduce((a, s) => a + s.st.done, 0);
  const toValidate = evals.filter((e) => e.status === 'submitted');
  const objReview = ws.objectives.filter((o) => o.needs_review && !['achieved', 'not_achieved'].includes(o.status) && ws.players.some((x) => x.id === o.player_id && teamIds.has(x.team_id)));
  const upcoming = statuses.filter((s) => s.req.due_date && daysUntil(s.req.due_date) >= -14 && s.st.pct < 100).sort((a, b) => a.req.due_date.localeCompare(b.req.due_date)).slice(0, 8);
  const coaches = [...new Map(ws.teams.flatMap((tm) => tm.team_coaches.map((c) => [c.coach_id, c.profiles]))).entries()].filter(([, v]) => v);

  // pendents de l'entrenador
  const myTodo = isCoach() ? statuses.flatMap((s) => s.st.rows.filter((r) => ['none', 'draft', 'returned'].includes(r.status)).map((r) => ({ ...r, req: s.req }))) : [];

  return html`<div class="page">
    <div class="page-head">
      <div><p class="eyebrow">${t('role_' + p.role)}</p><h1>${t('hello')}, ${(p.full_name || '').split(' ')[0] || ''}</h1></div>
      <a class="btn primary" href="#/evaluate">${Icon('plus')} ${t('quickEvaluate')}</a>
    </div>
    <div class="filters">
      <${Select} value=${seasonId} onChange=${setSeason} options=${refs.seasons.map((s) => ({ value: s.id, label: s.name }))} aria-label=${t('season')} />
      <${Select} value=${f.category} onChange=${(v) => setF({ ...f, category: v })} placeholder=${t('category') + ': ' + t('all')} options=${refs.categories.map((c) => ({ value: c.id, label: c.name }))} />
      <${Select} value=${f.team} onChange=${(v) => setF({ ...f, team: v })} placeholder=${t('team') + ': ' + t('all')} options=${ws.teams.map((c) => ({ value: c.id, label: c.name }))} />
      ${isManager() ? html`<${Select} value=${f.coach} onChange=${(v) => setF({ ...f, coach: v })} placeholder=${t('coach') + ': ' + t('all')} options=${coaches.map(([id, pr]) => ({ value: id, label: pr.full_name || pr.email }))} />` : null}
      <${Select} value=${f.position} onChange=${(v) => setF({ ...f, position: v })} placeholder=${t('position') + ': ' + t('all')} options=${Object.keys(POSITIONS).map((k) => ({ value: k, label: posLabel(k) }))} />
      <${Select} value=${f.period} onChange=${(v) => setF({ ...f, period: v })} placeholder=${t('period') + ': ' + t('all')} options=${refs.periods.filter((x) => !x.season_id || x.season_id === seasonId).map((c) => ({ value: c.id, label: c.name }))} />
    </div>

    <div class="kpis">
      <${Kpi} label=${t('kpi_teams')} v=${teams.length} />
      <${Kpi} label=${t('kpi_players')} v=${players.length} />
      <${Kpi} label=${t('kpi_requested')} v=${requested} />
      <${Kpi} label=${t('kpi_completed')} v=${completed} sub=${requested ? Math.round((completed / requested) * 100) + '%' : ''} />
      <${Kpi} label=${t('kpi_pending')} v=${Math.max(0, requested - completed)} warn />
      <${Kpi} label=${t('kpi_toValidate')} v=${toValidate.length} warn=${toValidate.length > 0} />
    </div>

    ${isCoach() ? html`<section class="card">
      <h2>${t('myPending')}</h2>
      ${myTodo.length ? html`<ul class="list">${myTodo.slice(0, 30).map((r) => html`<li>
        <a href=${r.evaluation ? '#/evaluate/' + r.evaluation.id : `#/evaluate?team=${r.req.team_id}&player=${r.player.id}&request=${r.req.id}`} class="row-link">
          <div><b>${fullName(r.player)}</b><small>${ws.teams.find((x) => x.id === r.req.team_id)?.name} · ${r.req.templates?.name} ${r.req.due_date ? '· ' + fmtDate(r.req.due_date) : ''}</small></div>
          <${StatusBadge} status=${r.status} />${Icon('chevron')}</a></li>`)}</ul>` : html`<${Empty} text=${t('allDone')} />`}
    </section>` : null}

    <div class="grid2">
      <section class="card">
        <h2>${t('complianceByTeam')}</h2>
        ${teams.length ? html`<div class="comp-list">${teams.map((tm) => {
          const sts = statuses.filter((s) => s.req.team_id === tm.id); const tot = sts.reduce((a, s) => a + s.st.total, 0); const dn = sts.reduce((a, s) => a + s.st.done, 0);
          const pct = tot ? Math.round((dn / tot) * 100) : null;
          return html`<a class="comp-row" href=${'#/team/' + tm.id}><span><b>${tm.name}</b><small>${tm.categories?.name || ''}</small></span>
            <${Progress} value=${pct || 0} /><em>${pct === null ? '—' : pct + '%'}</em></a>`;
        })}</div>` : html`<${Empty} />`}
      </section>
      <section class="card">
        <h2>${t('upcomingDeadlines')}</h2>
        ${upcoming.length ? html`<ul class="list">${upcoming.map(({ req, st }) => {
          const d = daysUntil(req.due_date);
          return html`<li><a class="row-link" href=${'#/team/' + req.team_id + '?tab=requests'}>
            <div><b>${ws.teams.find((x) => x.id === req.team_id)?.name}</b><small>${req.templates?.name} · ${req.eval_periods?.name || ''}</small></div>
            <span class=${cls('due', d < 0 ? 'late' : d <= 7 && 'soon')}>${fmtDate(req.due_date)}<small>${d < 0 ? t('overdue') : d <= 7 ? t('dueSoon') : ''}</small></span>
            <em class="pct">${st.done}/${st.total}</em></a></li>`;
        })}</ul>` : html`<${Empty} />`}
      </section>
    </div>

    ${isManager() ? html`<div class="grid2">
      <section class="card">
        <h2>${t('pendingValidation')} <em class="count">${toValidate.length}</em></h2>
        ${toValidate.length ? html`<ul class="list">${toValidate.slice(0, 12).map((e) => {
          const pl = ws.players.find((x) => x.id === e.player_id) || ws.roster.find((r) => r.player_id === e.player_id)?.players;
          return html`<li><a class="row-link" href=${'#/evaluation/' + e.id}><div><b>${fullName(pl)}</b><small>${ws.teams.find((x) => x.id === e.team_id)?.name} · ${e.profiles?.full_name || ''}</small></div><${StatusBadge} status=${e.status} />${Icon('chevron')}</a></li>`;
        })}</ul>` : html`<${Empty} />`}
      </section>
      <section class="card">
        <h2>${t('objectivesReview')} <em class="count">${objReview.length}</em></h2>
        ${objReview.length ? html`<ul class="list">${objReview.slice(0, 12).map((o) => html`<li><a class="row-link" href=${'#/player/' + o.player_id}><div><b>${o.title}</b><small>${fullName(o.players)} · ${t('obj_' + o.status)}</small></div><${Progress} value=${o.progress} />${Icon('chevron')}</a></li>`)}</ul>` : html`<${Empty} />`}
      </section>
    </div>` : null}

    <${AreasEvolution} evals=${evals} refs=${refs} />

    ${isAdmin() ? html`<${CoachCompliance} ws=${ws} statuses=${statuses} />` : null}
  </div>`;
}

function Kpi({ label, v, sub, warn }) {
  return html`<div class=${cls('kpi', warn && v > 0 && 'warn')}><span>${label}</span><b>${v}</b>${sub ? html`<small>${sub}</small>` : null}</div>`;
}

function AreasEvolution({ evals, refs }) {
  const [versions] = useAsync(async () => {
    const ids = [...new Set(evals.map((e) => e.template_version_id))];
    const vs = await Promise.all(ids.map(getVersion)); return Object.fromEntries(vs.map((v) => [v.id, v]));
  }, [evals.map((e) => e.template_version_id).join()]);
  const data = useMemo(() => {
    if (!versions.data) return null;
    const periods = refs.periods.filter((p) => evals.some((e) => e.period_id === p.id));
    const blockNames = new Map();
    const valid = evals.filter((e) => ['submitted', 'validated'].includes(e.status));
    for (const e of valid) for (const b of versions.data[e.template_version_id]?.structure?.blocks || []) blockNames.set(titleCase(b.name), true);
    const series = [...blockNames.keys()].map((name, i) => ({
      name, color: SERIES_COLORS[i % SERIES_COLORS.length],
      values: periods.map((p) => {
        const vals = []; for (const e of valid.filter((x) => x.period_id === p.id)) {
          const b = versions.data[e.template_version_id]?.structure?.blocks.find((x) => titleCase(x.name) === name);
          const v = b && e.scores?.[b.id]; if (v !== null && v !== undefined) vals.push(v);
        }
        return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      }),
    }));
    return { labels: periods.map((p) => p.name), series };
  }, [versions.data, evals]);
  return html`<section class="card"><h2>${t('areasEvolution')}</h2>
    ${!data ? html`<${Loading} />` : data.labels.length ? html`<${Legend} series=${data.series} /><${LineChart} labels=${data.labels} series=${data.series} />` : html`<${Empty} text=${t('noEvaluations')} />`}
  </section>`;
}

function CoachCompliance({ ws, statuses }) {
  const rows = new Map();
  for (const tm of ws.teams) for (const c of tm.team_coaches) {
    const sts = statuses.filter((s) => s.req.team_id === tm.id);
    const tot = sts.reduce((a, s) => a + s.st.total, 0);
    const done = ws.evaluations.filter((e) => e.author_id === c.coach_id && e.team_id === tm.id && e.request_id && ['submitted', 'validated'].includes(e.status)).length;
    const r = rows.get(c.coach_id) || { name: c.profiles?.full_name || c.profiles?.email, teams: [], tot: 0, done: 0 };
    r.teams.push(tm.name); r.tot += tot; r.done += done; rows.set(c.coach_id, r);
  }
  const list = [...rows.values()].sort((a, b) => (a.tot ? a.done / a.tot : 1) - (b.tot ? b.done / b.tot : 1));
  return html`<section class="card"><h2>${t('coachCompliance')}</h2>
    ${list.length ? html`<div class="comp-list">${list.map((r) => { const pct = r.tot ? Math.min(100, Math.round((r.done / r.tot) * 100)) : null; return html`<div class="comp-row"><span><b>${r.name}</b><small>${r.teams.join(', ')}</small></span><${Progress} value=${pct || 0} /><em>${pct === null ? '—' : pct + '%'}</em></div>`; })}</div>` : html`<${Empty} text=${t('noCoaches')} />`}
  </section>`;
}
