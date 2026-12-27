import { PlayerForm } from './player.js';
import { Modal, Field } from '../lib.js';
import { html, useState, useEffect, sb, q, t, toast, useRefs, useAsync, Loading, Icon, StatusBadge, PlayerPhoto, Empty, fullName, posLabel, fmtDate, daysUntil, me, go, cls, templateForTeam, templateForPlayer, GkBadge, isGK, latestVersion, ScorePill, COORD_EMBED, canEditEval } from '../lib.js';

// Període "actual" d'una temporada: el que inclou avui, si no el darrer començat, si no el primer
export function currentPeriod(refs, seasonId) {
  const ps = refs.periods.filter((p) => !p.season_id || p.season_id === seasonId).sort((a, b) => a.sort_order - b.sort_order);
  const today = new Date().toISOString().slice(0, 10);
  return ps.find((p) => p.start_date && p.end_date && p.start_date <= today && today <= p.end_date)
    || [...ps].reverse().find((p) => p.start_date && p.start_date <= today) || ps[0] || null;
}

// Context d'avaluació d'un equip: sol·licitud oberta més recent o plantilla per categoria + període actual
export function teamContext(team, requests, refs, periodId) {
  const reqs = requests.filter((r) => r.team_id === team.id).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  if (periodId) {
    const r = reqs.find((x) => x.period_id === periodId);
    if (r) return { request: r, templateId: r.template_id, periodId: r.period_id };
    return { request: null, templateId: templateForTeam(team, refs)?.id, periodId };
  }
  if (reqs[0]) return { request: reqs[0], templateId: reqs[0].template_id, periodId: reqs[0].period_id };
  return { request: null, templateId: templateForTeam(team, refs)?.id, periodId: currentPeriod(refs, team.season_id)?.id || null };
}

// Crea (o reprèn) l'informe d'un jugador i obre el formulari
export async function startEvaluation({ refs, teamId, playerId, ctx, team, player }) {
  const tp = player ? templateForPlayer(team, player, refs, ctx.templateId) : refs.templates.find((x) => x.id === ctx.templateId);
  const ver = latestVersion(tp);
  if (!ver) { toast(t('template') + ' —', 'error'); return; }
  let ex = sb.from('evaluations').select('id,status').eq('player_id', playerId).eq('author_id', me().id).in('status', ['draft', 'returned']);
  ex = ctx.request ? ex.eq('request_id', ctx.request.id) : ex.eq('template_version_id', ver.id);
  if (!ctx.request && ctx.periodId) ex = ex.eq('period_id', ctx.periodId);
  const { data: existing } = await ex.limit(1);
  if (existing?.length) { go('/evaluate/' + existing[0].id); return; }
  const row = await q(sb.from('evaluations').insert({ player_id: playerId, team_id: teamId, template_version_id: ver.id, request_id: ctx.request?.id || null, period_id: ctx.periodId || null, eval_date: new Date().toISOString().slice(0, 10), status: 'draft', author_id: me().id }).select('id').single());
  go('/evaluate/' + row.id);
}

export function CoachHome({ gkOnly = false }) {
  const refs = useRefs();
  const [st, reload] = useAsync(async () => {
    const teams = await q(sb.from('teams').select('*, categories(name, sort_order), seasons(name), coordinator:profiles!teams_coordinator_id_fkey(full_name), ' + COORD_EMBED).order('name'));
    const ids = teams.map((x) => x.id);
    if (!ids.length) return { teams, roster: [], requests: [], evals: [] };
    const [roster, requests, evals] = await Promise.all([
      q(sb.from('player_teams').select('*, players(*)').in('team_id', ids).eq('active', true).order('dorsal', { nullsFirst: false })),
      q(sb.from('report_requests').select('*, templates(name), eval_periods(name)').in('team_id', ids)),
      q(sb.from('evaluations').select('id, player_id, team_id, request_id, period_id, template_version_id, status, overall, completion, author_id, author_role').in('team_id', ids)),
    ]);
    return { teams, roster: roster.filter((r) => r.players && !r.players.archived && (!gkOnly || isGK(r.players))), requests, evals };
  }, [gkOnly]);
  const [period, setPeriod] = useState({});
  const [busy, setBusy] = useState(null);
  const [addFor, setAddFor] = useState(null); const [codeOpen, setCodeOpen] = useState(false);
  if (!refs || st.loading && !st.data) return html`<${Loading} />`;
  const modals = html`${addFor ? html`<${PlayerForm} refs=${refs} teamId=${addFor} onClose=${() => setAddFor(null)} onSaved=${() => { setAddFor(null); reload(); }} />` : null}
    ${codeOpen ? html`<${JoinTeam} onClose=${() => setCodeOpen(false)} onDone=${() => { setCodeOpen(false); reload(); }} />` : null}`;
  const joinBtn = !gkOnly ? html`<button class="btn" onClick=${() => setCodeOpen(true)}>${Icon('key')} ${t('addTeamCode')}</button>` : null;
  const { teams, roster, requests, evals } = st.data;
  const p = me();
  const shown = gkOnly ? teams.filter((tm) => roster.some((r) => r.team_id === tm.id)).sort((a, b) => (a.categories?.sort_order ?? 99) - (b.categories?.sort_order ?? 99)) : teams;
  if (!shown.length) return html`<div class="page narrow"><div class="page-head"><h1>${gkOnly ? t('goalkeepers') : t('hello') + ', ' + (p.full_name || '').split(' ')[0]}</h1></div>
    <section class="card"><${Empty} text=${gkOnly ? t('noGoalkeepers') : t('noTeamYet')}>${joinBtn}</${Empty}></section>${modals}</div>`;

  return html`<div class="page">
    <div class="page-head"><div><p class="eyebrow">${gkOnly ? t('gkArea') : t('role_coach')}</p><h1>${gkOnly ? t('goalkeepers') : t('hello') + ', ' + (p.full_name || '').split(' ')[0]}</h1></div>${joinBtn}</div>
    ${modals}
    ${shown.map((team) => {
      const ctx = teamContext(team, requests, refs, period[team.id]);
      const tp = refs.templates.find((x) => x.id === ctx.templateId);
      const players = roster.filter((r) => r.team_id === team.id);
      const vidsFor = (pl) => new Set((templateForPlayer(team, pl, refs, ctx.templateId)?.template_versions || []).map((v) => v.id));
      const evalOf = (pid) => {
        const vids = vidsFor(players.find((r) => r.player_id === pid)?.players);
        const list = evals.filter((e) => e.player_id === pid && (gkOnly || e.author_role === 'coach') && (ctx.request && !gkOnly ? e.request_id === ctx.request.id : vids.has(e.template_version_id) && e.period_id === ctx.periodId));
        return list.find((e) => e.author_id === me().id && ['draft', 'returned'].includes(e.status)) || list.find((e) => e.status === 'validated') || list.find((e) => e.status === 'submitted') || list[0] || null;
      };
      const done = players.filter((r) => ['submitted', 'validated'].includes(evalOf(r.player_id)?.status)).length;
      const d = ctx.request?.due_date ? daysUntil(ctx.request.due_date) : null;
      const periods = refs.periods.filter((x) => !x.season_id || x.season_id === team.season_id);
      return html`<section class="coach-team">
        <header class="ct-head">
          <div><span class="cat-tag">${team.categories?.name || ''}</span><h2>${team.name}</h2>
            <p>${tp?.name || '—'}${ctx.request?.due_date ? html` · <span class=${cls('due-inline', d < 0 ? 'late' : d <= 7 && 'soon')}>${t('dueDate')}: ${fmtDate(ctx.request.due_date)}</span>` : null}</p></div>
          <div class="ct-r"><div class="big-pct"><b>${done}/${players.length}</b><span>${t('kpi_completed')}</span></div></div>
        </header>
        <div class="period-chips" role="radiogroup" aria-label=${t('period')}>
          ${!gkOnly ? html`<button class="btn sm primary add-player" onClick=${() => setAddFor(team.id)}>${Icon('plus', 16)} ${t('addPlayer')}</button>` : null}
          ${periods.map((x) => html`<button role="radio" aria-checked=${x.id === ctx.periodId} class=${cls('chip', x.id === ctx.periodId && 'on')} onClick=${() => setPeriod({ ...period, [team.id]: x.id })}>${x.name}</button>`)}
        </div>
        ${players.length ? html`<ul class="coach-roster">${players.map((r) => {
          const e = evalOf(r.player_id); const s = e?.status || 'none';
          const mine = e && e.author_id === me().id;
          const action = !e ? 'add' : (['draft', 'returned'].includes(s) && mine) ? 'continue' : 'view';
          return html`<li class=${cls('cr-row', 'ps-' + s)}>
            <a class="cr-player" href=${'#/player/' + r.player_id}><${PlayerPhoto} player=${r.players} size=${46} />
              <span><b>${r.dorsal != null ? html`<em>${r.dorsal}</em>` : null}${fullName(r.players)} <${GkBadge} player=${r.players} /></b><small>${posLabel(r.players.main_position)}</small></span></a>
            <div class="cr-state">${s === 'draft' && e ? html`<small class="muted">${e.completion}%</small>` : null}${['submitted', 'validated'].includes(s) ? html`<${ScorePill} v=${e.overall} />` : null}<${StatusBadge} status=${s} /></div>
            ${action === 'add' ? html`<button class="btn primary" disabled=${busy === r.player_id || !ctx.templateId} onClick=${async () => { setBusy(r.player_id); try { await startEvaluation({ refs, teamId: team.id, playerId: r.player_id, ctx: gkOnly ? { ...ctx, request: null } : ctx, team, player: r.players }); } finally { setBusy(null); } }}>${Icon('plus')} ${t('addReport')}</button>`
              : action === 'continue' ? html`<a class="btn" href=${'#/evaluate/' + e.id}>${Icon('edit')} ${t('continueReport')}</a>`
              : html`<a class="btn ghost" href=${'#/evaluation/' + e.id}>${Icon('eye')} ${t('viewReport')}</a>`}
            <div class="cr-icons">${e && action === 'view' && canEditEval(e) ? html`<a class="btn icon-only" href=${'#/evaluate/' + e.id} title=${t('editReport')} aria-label=${t('editReport')}>${Icon('edit')}</a>` : null}${e && ['submitted', 'validated'].includes(s) ? html`<a class="btn icon-only" href=${'#/print/' + e.id + '?mode=family&auto=1'} title=${t('downloadReport')} aria-label=${t('downloadReport')}>${Icon('download')}</a>` : null}</div>
          </li>`;
        })}</ul>` : html`<${Empty} text=${t('noPlayersYet')} />`}
      </section>`;
    })}
  </div>`;
}

export function JoinTeam({ onClose, onDone }) {
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const go_ = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const { data, error } = await sb.rpc('redeem_code', { p_code: code.trim() });
    setBusy(false);
    if (error || !data?.ok) setErr(t('codeInvalid')); else { toast(t('teamAdded')); onDone(); }
  };
  return html`<${Modal} title=${t('addTeamCode')} onClose=${onClose}><form class="form" onSubmit=${go_}>
    <p class="muted">${t('addTeamCodeHelp')}</p>
    <${Field} label=${t('accessCode')}><input class="code-input" value=${code} onInput=${(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ''))} maxlength="12" autofocus required /></${Field}>
    ${err ? html`<p class="form-msg">${err}</p>` : null}
    <div class="form-actions"><button type="button" class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary" disabled=${busy}>${t('add')}</button></div>
  </form></${Modal}>`;
}
