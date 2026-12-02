import { html, useState, useMemo, sb, q, t, toast, useRefs, useAsync, Loading, Modal, Field, Select, Icon, StatusBadge, PlayerPhoto, Empty, fmtDate, fmtDateTime, fullName, isManager, isAdmin, isCoach, me, go, posLabel, getVersion, Radar, Legend, axesFor, ScorePill, cls, titleCase, answerLabel, indicatorApplies, normalize, teamAverage, fmtScore, scoreColor } from '../lib.js';

export function EvaluationView({ id }) {
  const refs = useRefs();
  const [st, reload] = useAsync(async () => {
    const ev = await q(sb.from('evaluations').select('*, players(*), teams(id, name, category_id, coordinator_id, team_coordinators(coordinator_id)), eval_periods(name), author:profiles!evaluations_author_id_fkey(full_name), validator:profiles!evaluations_validated_by_fkey(full_name)').eq('id', id).single());
    const ver = await getVersion(ev.template_version_id);
    const others = await q(sb.from('evaluations').select('id, scores, overall, eval_date, author_role, status, period_id, eval_periods(name), author:profiles!evaluations_author_id_fkey(full_name)').eq('player_id', ev.player_id).eq('template_version_id', ev.template_version_id).neq('id', id).order('eval_date'));
    let team = [];
    if (ev.team_id) team = await q(sb.from('evaluations').select('player_id, scores, eval_date').eq('team_id', ev.team_id).eq('template_version_id', ev.template_version_id).eq('author_role', 'coach').in('status', ['submitted', 'validated']).order('eval_date'));
    return { ev, ver, others, team };
  }, [id]);
  const [cmp, setCmp] = useState({ prev: true, team: true, coord: true });
  const [ret, setRet] = useState(false); const [comment, setComment] = useState(null);
  if (!refs || st.loading && !st.data) return html`<${Loading} />`;
  if (!st.data) return html`<${Empty} />`;
  const { ev, ver, others, team } = st.data;
  const player = ev.players; const axes = axesFor(ver.structure);
  const valid = others.filter((o) => ['submitted', 'validated'].includes(o.status));
  const prev = valid.filter((o) => o.author_role === ev.author_role && o.eval_date <= ev.eval_date).slice(-1)[0];
  const counterpart = valid.filter((o) => (ev.author_role === 'coach') !== (o.author_role === 'coach')).slice(-1)[0];
  const teamLatest = Object.values(team.reduce((m, e) => { m[e.player_id] = e; return m; }, {}));
  const series = [
    { name: t('current') + ' · ' + (ev.author?.full_name || ''), values: ev.scores },
    cmp.prev && prev && { name: t('prevEval') + ' · ' + fmtDate(prev.eval_date), values: prev.scores, dash: '5 4', color: '#9aa0a8' },
    cmp.team && teamLatest.length > 1 && { name: t('teamAverage'), values: teamAverage(teamLatest, axes.map((a) => a.id)), color: '#2f6fb3', dash: '2 3' },
    cmp.coord && counterpart && { name: t('role_' + counterpart.author_role) + ' · ' + (counterpart.author?.full_name || ''), values: counterpart.scores, color: '#c8102e' },
  ].filter(Boolean);
  const canManage = isAdmin() || (me().role === 'coordinator' && [ev.teams?.coordinator_id, ...(ev.teams?.team_coordinators || []).map((c) => c.coordinator_id)].includes(me().id));
  const canEdit = (['draft', 'returned'].includes(ev.status) && ev.author_id === me().id) || (canManage && ev.status !== 'validated');
  const setStatus = async (status, extra = {}) => { await q(sb.from('evaluations').update({ status, ...extra }).eq('id', id)); toast(t('saved')); dispatchEvent(new Event('jpr:notif')); reload(); };
  const saveComment = async () => { await q(sb.from('evaluations').update({ coordinator_comment: comment }).eq('id', id)); setComment(null); reload(); };
  const del = async () => { if (!confirm(t('confirmDelete'))) return; await q(sb.from('evaluations').delete().eq('id', id)); go(ev.team_id ? '/team/' + ev.team_id : '/'); };

  return html`<div class="page">
    <a class="crumb" href=${'#/player/' + player.id}>${Icon('back', 16)} ${fullName(player)}</a>
    <div class="eval-view-head">
      <${PlayerPhoto} player=${player} size=${72} />
      <div class="grow"><h1>${fullName(player)}</h1>
        <p class="muted">${ver.templates?.name} v${ver.version} · ${ev.eval_periods?.name || ''} · ${fmtDate(ev.eval_date)} · ${ev.teams?.name || ''}</p>
        <p>${t('evaluatedBy')}: <b>${ev.author?.full_name || '—'}</b> (${t('role_' + ev.author_role)}) · <${StatusBadge} status=${ev.status} />
          ${ev.validated_at ? html` · ${t('validatedBy')} <b>${ev.validator?.full_name || ''}</b> ${fmtDateTime(ev.validated_at)}` : null}</p></div>
      <div class="score-big"><span>${t('overall')}</span><b style=${`color:${scoreColor(ev.overall)}`}>${fmtScore(ev.overall)}</b><small>/ 10</small></div>
    </div>
    <div class="action-bar">
      <a class="btn" href=${'#/print/' + id + '?mode=family'} target="_blank">${Icon('file')} ${t('pdfFamily')}</a>
      ${!isCoach() ? html`<a class="btn" href=${'#/print/' + id + '?mode=internal'} target="_blank">${Icon('lock')} ${t('pdfInternal')}</a>` : null}
      ${canEdit ? html`<a class="btn" href=${'#/evaluate/' + id}>${Icon('edit')} ${t('edit')}</a>` : null}
      ${canManage && ev.status === 'submitted' ? html`<button class="btn primary" onClick=${() => setStatus('validated')}>${Icon('check')} ${t('validate')}</button><button class="btn" onClick=${() => setRet(true)}>${Icon('back')} ${t('returnEval')}</button>` : null}
      ${canManage && ev.status === 'validated' ? html`<button class="btn ghost" onClick=${() => setStatus('submitted')}>${t('st_submitted')}</button>` : null}
      ${canManage && ev.author_role === 'coach' ? html`<a class="btn ghost" href=${`#/evaluate?team=${ev.team_id || ''}&player=${player.id}&template=${ver.template_id}&period=${ev.period_id || ''}`}>${Icon('plus')} ${t('coordinatorEval')}</a>` : null}
      ${(ev.status === 'draft' && ev.author_id === me().id) || isAdmin() ? html`<button class="btn ghost danger" onClick=${del}>${Icon('trash', 16)}</button>` : null}
    </div>
    ${ev.status === 'returned' && ev.return_reason ? html`<div class="alert">${Icon('note')} <b>${t('returnReason')}:</b> ${ev.return_reason}</div>` : null}
    <div class="grid2">
      <section class="card">
        <div class="card-head"><h2>${t('evalSummary')}</h2></div>
        <div class="chips">
          ${prev ? html`<label class="check"><input type="checkbox" checked=${cmp.prev} onChange=${(e) => setCmp({ ...cmp, prev: e.target.checked })} /> ${t('prevEval')}</label>` : null}
          ${teamLatest.length > 1 ? html`<label class="check"><input type="checkbox" checked=${cmp.team} onChange=${(e) => setCmp({ ...cmp, team: e.target.checked })} /> ${t('teamAverage')}</label>` : null}
          ${counterpart ? html`<label class="check"><input type="checkbox" checked=${cmp.coord} onChange=${(e) => setCmp({ ...cmp, coord: e.target.checked })} /> ${t('coachVsCoord')}</label>` : null}
        </div>
        <${Legend} series=${series} /><${Radar} axes=${axes} series=${series} />
        <ul class="block-scores">${ver.structure.blocks.map((b) => html`<li><span>${titleCase(b.name)}</span><${ScorePill} v=${ev.scores?.[b.id]} /></li>`)}</ul>
      </section>
      <div class="stack">
        ${ev.ai_summary ? html`<section class="card ai-view"><h2>${Icon('sparkle')} ${t('aiValTitle')}</h2><p class="pre">${ev.ai_summary}</p></section>` : null}
        <section class="card texts-view">
          ${[['strengths', t('strengths')], ['improvements', t('improvements')], ['observations', t('observations')], ['final_assessment', t('finalAssessment')]].map(([k, l]) => ev[k] ? html`<div><h3>${l}</h3><p class="pre">${ev[k]}</p></div>` : null)}
          ${ev.internal_notes && !isCoach() ? html`<div class="internal"><h3>${Icon('lock', 14)} ${t('internalNotes')}</h3><p class="pre">${ev.internal_notes}</p></div>` : null}
        </section>
        <section class="card">
          <div class="card-head"><h2>${t('coordinatorComment')}</h2>${canManage && comment === null ? html`<button class="btn sm ghost" onClick=${() => setComment(ev.coordinator_comment || '')}>${Icon('edit', 16)}</button>` : null}</div>
          ${comment !== null ? html`<textarea rows="3" value=${comment} onInput=${(e) => setComment(e.target.value)}></textarea><div class="btn-row"><button class="btn sm" onClick=${() => setComment(null)}>${t('cancel')}</button><button class="btn sm primary" onClick=${saveComment}>${t('save')}</button></div>`
            : ev.coordinator_comment ? html`<p class="pre">${ev.coordinator_comment}</p>` : html`<p class="muted">—</p>`}
        </section>
      </div>
    </div>
    <section class="card"><h2>${t('detailed')}</h2>
      ${ver.structure.blocks.map((b) => html`<div class="detail-block"><h3>${titleCase(b.name)} <${ScorePill} v=${ev.scores?.[b.id]} /></h3>
        <table class="table compact detail"><tbody>${b.indicators.filter((i) => indicatorApplies(i, player, ev.teams?.category_id)).map((ind) => { const v = ev.answers?.[ind.id]; const pv = prev?.answers?.[ind.id]; return html`<tr>
          <td class="w-name"><b>${titleCase(ind.name)}</b></td>
          <td>${ind.type === 'rubric' && v !== undefined ? html`<${LevelDots} ind=${ind} v=${v} />` : null}<span class=${v === undefined ? 'muted' : ''}>${answerLabel(ind, v)}</span></td>
        </tr>`; })}</tbody></table></div>`)}
    </section>
    ${ret ? html`<${ReturnModal} onClose=${() => setRet(false)} onSave=${(reason) => { setRet(false); setStatus('returned', { return_reason: reason }); }} />` : null}
  </div>`;
}

export function LevelDots({ ind, v }) {
  const levels = ind.levels || []; return html`<span class="lvdots">${levels.map((l) => html`<i class=${+l.value <= +v ? 'on' : ''} style=${+l.value <= +v ? `background:${scoreColor(normalize(ind, v))}` : ''}></i>`)}</span>`;
}

function ReturnModal({ onClose, onSave }) {
  const [r, setR] = useState('');
  return html`<${Modal} title=${t('returnEval')} onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary" disabled=${!r.trim()} onClick=${() => onSave(r.trim())}>${t('returnEval')}</button>`}>
    <${Field} label=${t('returnReason')}><textarea rows="4" value=${r} onInput=${(e) => setR(e.target.value)} autofocus></textarea></${Field}></${Modal}>`;
}

export function ReportsView({ q: qs }) {
  const refs = useRefs();
  const [f, setF] = useState({ status: qs.status || null, team: null, period: null, author: null });
  const [st] = useAsync(() => q(sb.from('evaluations').select('id, status, overall, completion, eval_date, author_role, team_id, period_id, template_version_id, players(id, first_name, last_name, photo_path, main_position), teams(name), eval_periods(name), author:profiles!evaluations_author_id_fkey(id, full_name), template_versions(version, templates(name))').order('eval_date', { ascending: false }).limit(1000)), []);
  if (!refs || st.loading) return html`<${Loading} />`;
  const all = st.data || [];
  const teams = [...new Map(all.filter((e) => e.team_id).map((e) => [e.team_id, e.teams?.name])).entries()];
  const authors = [...new Map(all.filter((e) => e.author).map((e) => [e.author.id, e.author.full_name])).entries()];
  const list = all.filter((e) => (!f.status || e.status === f.status) && (!f.team || e.team_id === f.team) && (!f.period || e.period_id === f.period) && (!f.author || e.author?.id === f.author));
  return html`<div class="page">
    <div class="page-head"><h1>${t('nav_reports')}</h1><a class="btn primary" href="#/evaluate">${Icon('plus')} ${t('newEvaluation')}</a></div>
    <div class="filters">
      <${Select} value=${f.status} onChange=${(v) => setF({ ...f, status: v })} placeholder=${t('status') + ': ' + t('all')} options=${['draft', 'submitted', 'returned', 'validated'].map((s) => ({ value: s, label: t('st_' + s) }))} />
      <${Select} value=${f.team} onChange=${(v) => setF({ ...f, team: v })} placeholder=${t('team') + ': ' + t('all')} options=${teams.map(([v, l]) => ({ value: v, label: l }))} />
      <${Select} value=${f.period} onChange=${(v) => setF({ ...f, period: v })} placeholder=${t('period') + ': ' + t('all')} options=${refs.periods.map((p) => ({ value: p.id, label: p.name }))} />
      ${!isCoach() ? html`<${Select} value=${f.author} onChange=${(v) => setF({ ...f, author: v })} placeholder=${t('author') + ': ' + t('all')} options=${authors.map(([v, l]) => ({ value: v, label: l }))} />` : null}
    </div>
    <section class="card flush">${list.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th></th><th>${t('player')}</th><th class="hide-sm">${t('team')}</th><th class="hide-sm">${t('template')}</th><th>${t('period')}</th><th class="hide-sm">${t('author')}</th><th>${t('overall')}</th><th>${t('status')}</th><th></th></tr></thead>
      <tbody>${list.slice(0, 500).map((e) => html`<tr>
        <td class="w-av"><${PlayerPhoto} player=${e.players} size=${32} /></td>
        <td><a href=${'#/evaluation/' + e.id}><b>${fullName(e.players)}</b></a><small class="muted block">${fmtDate(e.eval_date)}</small></td>
        <td class="hide-sm">${e.teams?.name || '—'}</td><td class="hide-sm">${e.template_versions?.templates?.name}</td><td>${e.eval_periods?.name || '—'}</td>
        <td class="hide-sm">${e.author?.full_name || '—'}</td><td>${e.status === 'draft' ? html`<span class="muted">${e.completion}%</span>` : html`<${ScorePill} v=${e.overall} />`}</td><td><${StatusBadge} status=${e.status} /></td>
        <td class="act"><a class="btn sm ghost" href=${'#/print/' + e.id + '?mode=family'} target="_blank" title="PDF">${Icon('file', 16)}</a></td></tr>`)}</tbody></table></div>` : html`<${Empty} />`}</section>
  </div>`;
}
