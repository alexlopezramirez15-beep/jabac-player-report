import { html, useState, useEffect, useMemo, sb, q, t, toast, useRefs, useAsync, Loading, Modal, Field, Select, Icon, Tabs, Progress, StatusBadge, PlayerPhoto, Empty, fmtDate, fmtDateTime, fullName, age, isAdmin, isManager, me, go, posLabel, getVersion, Radar, Legend, LineChart, axesFor, ScorePill, cls, logAction, titleCase, downloadFile, strengthsAndImprovements, SERIES_COLORS, teamAverage , GkBadge, isGK, canEditEval, deletePlayerEverywhere } from '../lib.js';
import { POSITIONS } from '../i18n.js';

export function PlayersView() {
  const refs = useRefs();
  const [s, setS] = useState(''); const [cat, setCat] = useState(null); const [pos, setPos] = useState(null); const [showArch, setShowArch] = useState(false);
  const [st, reload] = useAsync(() => q(sb.from('players').select('*, player_teams(active, dorsal, team_id, teams(name, category_id, seasons(name)))').order('last_name').limit(2000)), []);
  const [adding, setAdding] = useState(false);
  const [myTeams] = useAsync(() => q(sb.from('teams').select('id, name, coordinator_id, team_coordinators(coordinator_id), team_coaches(coach_id), categories(sort_order)').order('name')), []);
  const addTeams = (myTeams.data || []).filter((tm) => isAdmin() || tm.coordinator_id === me().id || tm.team_coordinators?.some((c) => c.coordinator_id === me().id) || tm.team_coaches?.some((c) => c.coach_id === me().id));
  if (!refs || st.loading) return html`<${Loading} />`;
  const term = s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const list = (st.data || []).filter((p) => (showArch || !p.archived)
    && (!term || fullName(p).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(term))
    && (!pos || p.main_position === pos)
    && (!cat || p.player_teams.some((x) => x.active && x.teams?.category_id === cat)));
  return html`<div class="page">
    <div class="page-head"><div><h1>${t('players')}</h1><span class="muted">${list.length}</span></div>${addTeams.length ? html`<button class="btn primary" onClick=${() => setAdding(true)}>${Icon('plus')} ${t('addPlayer')}</button>` : null}</div>
    ${adding ? html`<${PlayerForm} refs=${refs} teams=${addTeams} onClose=${() => setAdding(false)} onSaved=${(id) => { setAdding(false); go('/player/' + id); }} />` : null}
    <div class="filters">
      <input type="search" placeholder=${t('search')} value=${s} onInput=${(e) => setS(e.target.value)} class="grow-input" />
      <${Select} value=${cat} onChange=${setCat} placeholder=${t('category') + ': ' + t('all')} options=${refs.categories.map((c) => ({ value: c.id, label: c.name }))} />
      <${Select} value=${pos} onChange=${setPos} placeholder=${t('position') + ': ' + t('all')} options=${Object.keys(POSITIONS).map((k) => ({ value: k, label: posLabel(k) }))} />
      ${isManager() ? html`<label class="check"><input type="checkbox" checked=${showArch} onChange=${(e) => setShowArch(e.target.checked)} /> ${t('archived')}</label>` : null}
    </div>
    ${list.length ? html`<div class="player-grid">${list.slice(0, 400).map((p) => { const cur = p.player_teams.find((x) => x.active); return html`<a class=${cls('player-card', p.archived && 'arch')} href=${'#/player/' + p.id}>
      <${PlayerPhoto} player=${p} size=${52} /><div><b>${fullName(p)} <${GkBadge} player=${p} /></b><small>${cur?.teams?.name || '—'}${cur?.dorsal ? ' · #' + cur.dorsal : ''}</small><small>${posLabel(p.main_position)}${p.birth_date ? ' · ' + age(p.birth_date) + ' ' + t('age') : ''}</small></div></a>`; })}</div>` : html`<${Empty} />`}
  </div>`;
}

export function PlayerForm({ refs, player, teamId: teamId0, teams, onClose, onSaved }) {
  const [teamId, setTeamId] = useState(teamId0 || (teams?.length === 1 ? teams[0].id : null));
  const [f, setF] = useState(player ? { ...player } : { secondary_positions: [], joined_season_id: refs.currentSeason?.id, player_type: 'player' });
  const [dorsal, setDorsal] = useState(''); const [file, setFile] = useState(null); const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    if (!player && teams && !teamId) { toast(t('selectTeam'), 'error'); return; }
    setBusy(true);
    try {
      const row = { player_type: f.player_type === 'goalkeeper' ? 'goalkeeper' : 'player', first_name: f.first_name.trim(), last_name: (f.last_name || '').trim(), birth_date: f.birth_date || null, main_position: f.main_position || null, secondary_positions: f.secondary_positions || [], dominant_foot: f.dominant_foot || null, joined_season_id: f.joined_season_id || null };
      let id = player?.id;
      if (id) await q(sb.from('players').update(row).eq('id', id));
      else { id = (await q(sb.from('players').insert({ ...row, created_by: me().id }).select('id').single())).id; if (teamId) await q(sb.from('player_teams').insert({ player_id: id, team_id: teamId, dorsal: dorsal === '' ? null : +dorsal })); }
      if (file) {
        const img = await resizeImage(file, 600);
        const path = `${id}/${Date.now()}.jpg`;
        const { error } = await sb.storage.from('player-photos').upload(path, img, { contentType: 'image/jpeg', upsert: true });
        if (error) toast(error.message, 'error'); else { if (player?.photo_path) await sb.storage.from('player-photos').remove([player.photo_path]); await q(sb.from('players').update({ photo_path: path }).eq('id', id)); }
      }
      toast(t('saved')); onSaved(id);
    } catch (err) { console.error(err); toast((err && err.message) || t('error'), 'error'); } finally { setBusy(false); }
  };
  const toggleSec = (k) => { const s = new Set(f.secondary_positions || []); s.has(k) ? s.delete(k) : s.add(k); setF({ ...f, secondary_positions: [...s] }); };
  return html`<${Modal} title=${player ? t('edit') : t('addPlayer')} onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      <div class="row2"><${Field} label=${t('firstName')}><input value=${f.first_name || ''} onInput=${(e) => setF({ ...f, first_name: e.target.value })} required /></${Field}>
        <${Field} label=${t('lastName')}><input value=${f.last_name || ''} onInput=${(e) => setF({ ...f, last_name: e.target.value })} /></${Field}></div>
      ${!player && teams ? html`<${Field} label=${t('team') + ' *'}><${Select} value=${teamId} onChange=${setTeamId} placeholder="—" options=${teams.map((x) => ({ value: x.id, label: x.name }))} required /></${Field}>` : null}
      <div>
        ${!player && teamId ? html`<${Field} label=${t('dorsal')}><input type="number" min="0" max="99" value=${dorsal} onInput=${(e) => setDorsal(e.target.value)} /></${Field}>` : html`<${Field} label=${t('joinedSeason')}><${Select} value=${f.joined_season_id} onChange=${(v) => setF({ ...f, joined_season_id: v })} placeholder="—" options=${refs.seasons.map((s) => ({ value: s.id, label: s.name }))} /></${Field}>`}</div>
      <div class="field"><span>${t('playerType')} *</span><div class="seg">${['player', 'goalkeeper'].map((k) => html`<button type="button" class=${cls('seg-btn', (f.player_type || 'player') === k && 'on')} onClick=${() => setF({ ...f, player_type: k, main_position: k === 'goalkeeper' ? 'GK' : (f.main_position === 'GK' ? null : f.main_position) })}>${t('type_' + k)}</button>`)}</div></div>
      <div class="row2"><${Field} label=${t('mainPosition')}><${Select} value=${f.main_position} onChange=${(v) => setF({ ...f, main_position: v })} placeholder="—" options=${Object.keys(POSITIONS).map((k) => ({ value: k, label: posLabel(k) }))} /></${Field}>
        <${Field} label=${t('foot')}><${Select} value=${f.dominant_foot} onChange=${(v) => setF({ ...f, dominant_foot: v })} placeholder="—" options=${['right', 'left', 'both'].map((k) => ({ value: k, label: t('foot_' + k) }))} /></${Field}></div>
      <div class="field"><span>${t('secondaryPositions')}</span><div class="chips">${Object.keys(POSITIONS).filter((k) => k !== f.main_position).map((k) => html`<button type="button" class=${cls('chip', f.secondary_positions?.includes(k) && 'on')} onClick=${() => toggleSec(k)}>${posLabel(k)}</button>`)}</div></div>
      <${Field} label=${t('photo')} hint="JPG / PNG · privada"><input type="file" accept="image/*" onChange=${(e) => setFile(e.target.files[0])} /></${Field}>
      <div class="form-actions"><button type="button" class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary" disabled=${busy}>${busy ? t('saving') : t('save')}</button></div>
    </form></${Modal}>`;
}
async function resizeImage(file, max) {
  const bmp = await createImageBitmap(file); const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
}

export function PlayerView({ id }) {
  const refs = useRefs();
  const [st, reload] = useAsync(async () => {
    const player = await q(sb.from('players').select('*, player_teams(*, teams(id, name, category_id, categories(name), seasons(name)))').eq('id', id).single());
    const [evaluations, objectives, notes] = await Promise.all([
      q(sb.from('evaluations').select('*, profiles:profiles!evaluations_author_id_fkey(full_name), teams(name), eval_periods(name, sort_order)').eq('player_id', id).order('eval_date')),
      q(sb.from('objectives').select('*').eq('player_id', id).order('created_at', { ascending: false })),
      q(sb.from('player_notes').select('*, profiles:profiles!player_notes_author_id_fkey(full_name)').eq('player_id', id).order('created_at', { ascending: false })),
    ]);
    return { player, evaluations, objectives, notes };
  }, [id]);
  const [tab, setTab] = useState('overview'); const [editing, setEditing] = useState(false);
  if (!refs || st.loading && !st.data) return html`<${Loading} />`;
  if (!st.data) return html`<${Empty} />`;
  const { player, evaluations, objectives, notes } = st.data;
  const cur = player.player_teams.find((x) => x.active);
  const manage = isManager();
  const canEditPlayer = manage || player.created_by === me().id;
  const done = evaluations.filter((e) => ['submitted', 'validated'].includes(e.status));
  const archive = async () => { await q(sb.from('players').update({ archived: !player.archived, archived_at: player.archived ? null : new Date().toISOString() }).eq('id', id)); reload(); };
  const gdprExport = async () => { const d = await q(sb.rpc('gdpr_export_player', { p_player: id })); downloadFile(`rgpd_${fullName(player).replace(/\s+/g, '_')}.json`, JSON.stringify(d, null, 2), 'application/json'); };
  const gdprDelete = async () => { if (await deletePlayerEverywhere(player)) go(cur ? '/team/' + cur.team_id : '/players'); };
  return html`<div class="page">
    <a class="crumb" href=${cur ? '#/team/' + cur.team_id : '#/players'}>${Icon('back', 16)} ${cur?.teams?.name || t('players')}</a>
    <div class="player-head">
      <${PlayerPhoto} player=${player} size=${108} />
      <div class="ph-main">
        ${cur ? html`<span class="cat-tag">${cur.teams?.categories?.name || ''} · ${cur.teams?.name}</span>` : null}
        <h1>${player.first_name} <span>${player.last_name}</span> <${GkBadge} player=${player} /></h1>
        <div class="ph-facts">
          ${cur?.dorsal ? html`<div><span>${t('dorsal')}</span><b>${cur.dorsal}</b></div>` : null}
          <div><span>${t('mainPosition')}</span><b>${posLabel(player.main_position)}</b></div>
          ${player.secondary_positions?.length ? html`<div><span>${t('secondaryPositions')}</span><b>${player.secondary_positions.map(posLabel).join(', ')}</b></div>` : null}
          <div><span>${t('foot')}</span><b>${player.dominant_foot ? t('foot_' + player.dominant_foot) : '—'}</b></div>
          <div><span>${t('birthDate')}</span><b>${fmtDate(player.birth_date)}${player.birth_date ? ` (${age(player.birth_date)})` : ''}</b></div>
          <div><span>${t('joinedSeason')}</span><b>${refs.seasons.find((s) => s.id === player.joined_season_id)?.name || '—'}</b></div>
        </div>
      </div>
      <div class="ph-actions">
        ${(() => { const last = evaluations.filter((e) => ['submitted', 'validated'].includes(e.status)).slice(-1)[0]; return last ? html`${canEditEval(last) ? html`<a class="btn" href=${'#/evaluate/' + last.id}>${Icon('edit')} ${t('editReport')}</a>` : null}<a class="btn" href=${'#/print/' + last.id + '?mode=family&auto=1'}>${Icon('download')} ${t('downloadReport')}</a>` : null; })()}
        <a class="btn primary" href=${`#/evaluate?player=${id}${cur ? '&team=' + cur.team_id : ''}`}>${Icon('clipboard')} ${t('nav_evaluate')}</a>
        ${canEditPlayer ? html`<button class="btn" onClick=${() => setEditing(true)}>${Icon('edit')} ${t('edit')}</button><button class="btn danger" onClick=${gdprDelete}>${Icon('trash')} ${t('deletePlayer')}</button>` : null}
        ${player.archived ? html`<span class="badge st-returned">${t('archived')}</span>` : null}
      </div>
    </div>
    <${Tabs} value=${tab} onChange=${setTab} tabs=${[{ id: 'overview', label: t('evolution') }, { id: 'evals', label: t('evalHistory'), count: evaluations.length }, { id: 'objectives', label: t('objectives'), count: objectives.length }, { id: 'notes', label: t('staffNotes'), count: notes.length }, { id: 'history', label: t('teamHistory') }]} />
    ${tab === 'overview' ? html`<${Overview} player=${player} evals=${done} refs=${refs} />` : null}
    ${tab === 'evals' ? html`<section class="card flush">${evaluations.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th>${t('date')}</th><th>${t('period')}</th><th class="hide-sm">${t('team')}</th><th>${t('author')}</th><th>${t('overall')}</th><th>${t('status')}</th><th></th></tr></thead>
      <tbody>${[...evaluations].reverse().map((e) => html`<tr><td>${fmtDate(e.eval_date)}</td><td>${e.eval_periods?.name || '—'}</td><td class="hide-sm">${e.teams?.name || '—'}</td><td>${e.profiles?.full_name || '—'}<small class="muted"> · ${t('role_' + e.author_role)}</small></td><td><${ScorePill} v=${e.overall} /></td><td><${StatusBadge} status=${e.status} /></td>
        <td class="act">${canEditEval(e) ? html`<a class="btn sm ghost" href=${'#/evaluate/' + e.id} title=${t('editReport')}>${Icon('edit', 16)}</a>` : null}<a class="btn sm ghost" href=${'#/evaluation/' + e.id}>${Icon('eye', 16)}</a></td></tr>`)}</tbody></table></div>` : html`<${Empty} text=${t('noEvaluations')} />`}</section>` : null}
    ${tab === 'objectives' ? html`<${Objectives} player=${player} objectives=${objectives} evaluations=${done} reload=${reload} />` : null}
    ${tab === 'notes' ? html`<${Notes} player=${player} notes=${notes} reload=${reload} />` : null}
    ${tab === 'history' ? html`<section class="card"><ul class="timeline">${[...player.player_teams].sort((a, b) => b.joined_at.localeCompare(a.joined_at)).map((pt) => html`<li class=${pt.active ? 'on' : ''}><b>${pt.teams?.name}</b> <span class="muted">${pt.teams?.seasons?.name || ''} · ${pt.teams?.categories?.name || ''}</span><small>${fmtDate(pt.joined_at)} → ${pt.left_at ? fmtDate(pt.left_at) : t('current')}${pt.dorsal ? ' · #' + pt.dorsal : ''}</small></li>`)}</ul>
      ${manage ? html`<div class="danger-zone"><button class="btn sm" onClick=${archive}>${Icon('archive', 16)} ${player.archived ? t('unarchive') : t('archive')}</button>
        ${isAdmin() ? html`<button class="btn sm" onClick=${gdprExport}>${Icon('download', 16)} ${t('gdprExport')}</button>` : null}${canEditPlayer ? html`<button class="btn sm danger" onClick=${gdprDelete}>${Icon('trash', 16)} ${t('deletePlayer')}</button>` : null}</div>` : null}
    </section>` : null}
    ${editing ? html`<${PlayerForm} refs=${refs} player=${player} onClose=${() => setEditing(false)} onSaved=${() => { setEditing(false); reload(); }} />` : null}
  </div>`;
}

function Overview({ player, evals, refs }) {
  const versions = [...new Set(evals.map((e) => e.template_version_id))];
  const lastE = evals[evals.length - 1];
  const [vs] = useAsync(async () => Object.fromEntries((await Promise.all(versions.map(getVersion))).map((v) => [v.id, v])), [versions.join()]);
  const [teamAvg] = useAsync(async () => {
    if (!lastE?.team_id) return null;
    const rows = await q(sb.from('evaluations').select('player_id, scores, eval_date').eq('team_id', lastE.team_id).eq('template_version_id', lastE.template_version_id).in('status', ['submitted', 'validated']).eq('author_role', 'coach').order('eval_date'));
    const latest = Object.values(rows.reduce((m, e) => { m[e.player_id] = e; return m; }, {}));
    return latest;
  }, [lastE?.id]);
  if (!evals.length) return html`<section class="card"><${Empty} text=${t('noEvaluations')} /></section>`;
  if (!vs.data) return html`<${Loading} />`;
  const v = vs.data[lastE.template_version_id]; const axes = axesFor(v.structure);
  const sameTpl = evals.filter((e) => e.template_version_id === lastE.template_version_id);
  const coachE = sameTpl.filter((e) => e.author_role === 'coach');
  const lastCoach = coachE[coachE.length - 1]; const prevCoach = coachE[coachE.length - 2];
  const lastCoord = sameTpl.filter((e) => e.author_role !== 'coach').slice(-1)[0];
  const series = [
    lastCoach && { name: t('latestRadar') + ' · ' + fmtDate(lastCoach.eval_date), values: lastCoach.scores },
    prevCoach && { name: t('prevEval') + ' · ' + fmtDate(prevCoach.eval_date), values: prevCoach.scores, dash: '5 4', color: '#9aa0a8' },
    teamAvg.data?.length > 1 && { name: t('teamAverage'), values: teamAverage(teamAvg.data, axes.map((a) => a.id)), color: '#2f6fb3', dash: '2 3' },
    lastCoord && { name: t('role_coordinator'), values: lastCoord.scores, color: '#c8102e' },
  ].filter(Boolean);
  // evolució: per nom de bloc (compatible entre versions)
  const names = [...new Set(evals.flatMap((e) => vs.data[e.template_version_id]?.structure.blocks.map((b) => titleCase(b.name)) || []))];
  const lineSeries = [{ name: t('overall'), values: evals.map((e) => e.overall), color: 'var(--ink)' }, ...names.map((n, i) => ({ name: n, color: SERIES_COLORS[(i + 1) % SERIES_COLORS.length], dash: '4 3', values: evals.map((e) => { const b = vs.data[e.template_version_id]?.structure.blocks.find((x) => titleCase(x.name) === n); return b ? e.scores?.[b.id] ?? null : null; }) }))];
  const si = strengthsAndImprovements(v.structure, (lastCoach || lastE).answers, player);
  return html`<div class="grid2">
    <section class="card"><h2>${t('latestRadar')}</h2><${Legend} series=${series} /><${Radar} axes=${axes} series=${series} />
      <div class="score-big"><span>${t('overall')}</span><b>${(lastCoach || lastE).overall?.toFixed(1) ?? '—'}</b><small>/ 10</small></div></section>
    <div class="stack">
      <section class="card"><h2>${t('evolution')}</h2><${Legend} series=${lineSeries} /><${LineChart} labels=${evals.map((e) => e.eval_periods?.name || fmtDate(e.eval_date))} series=${lineSeries} /></section>
      <section class="card two-lists">
        <div><h3 class="pos">${t('strengths')}</h3><ul>${si.top.map((x) => html`<li><b>${titleCase(x.ind.name)}</b> <${ScorePill} v=${x.v} /></li>`)}</ul></div>
        <div><h3 class="neg">${t('improvements')}</h3><ul>${si.low.map((x) => html`<li><b>${titleCase(x.ind.name)}</b> <${ScorePill} v=${x.v} /></li>`)}</ul></div>
      </section>
    </div>
  </div>`;
}

export function Objectives({ player, objectives, evaluations, reload }) {
  const [editing, setEditing] = useState(null);
  const save = async (o) => {
    const row = { title: o.title, description: o.description || null, status: o.status || 'pending', progress: +o.progress || 0, due_date: o.due_date || null, review_note: o.review_note || null, evaluation_id: o.evaluation_id || null };
    if (o.id) await q(sb.from('objectives').update({ ...row, needs_review: isManager() ? false : true }).eq('id', o.id));
    else await q(sb.from('objectives').insert({ ...row, player_id: player.id, created_by: me().id, needs_review: !isManager() }));
    setEditing(null); reload();
  };
  const del = async (o) => { if (confirm(t('confirmDelete'))) { await q(sb.from('objectives').delete().eq('id', o.id)); reload(); } };
  const reviewed = async (o) => { await q(sb.from('objectives').update({ needs_review: false }).eq('id', o.id)); reload(); };
  return html`<section class="card">
    <div class="card-head"><h2>${t('objectives')}</h2><button class="btn primary sm" onClick=${() => setEditing({ status: 'pending', progress: 0 })}>${Icon('plus')} ${t('newObjective')}</button></div>
    ${objectives.length ? html`<div class="obj-list">${objectives.map((o) => html`<div class=${cls('obj', 'obj-' + o.status)}>
      <div class="obj-main"><b>${o.title}</b>${o.description ? html`<p>${o.description}</p>` : null}
        <small>${t('obj_' + o.status)}${o.due_date ? ' · ' + t('dueDate') + ': ' + fmtDate(o.due_date) : ''}${o.review_note ? ' · ' + o.review_note : ''}</small></div>
      <div class="obj-prog"><${Progress} value=${o.progress} /><em>${o.progress}%</em></div>
      <div class="obj-act">${o.needs_review && isManager() ? html`<button class="btn sm" onClick=${() => reviewed(o)}>${Icon('check', 16)} ${t('markReviewed')}</button>` : o.needs_review ? html`<span class="badge st-submitted">${t('objectivesReview')}</span>` : null}
        <button class="btn sm ghost" onClick=${() => setEditing(o)}>${Icon('edit', 16)}</button><button class="btn sm ghost" onClick=${() => del(o)}>${Icon('trash', 16)}</button></div>
    </div>`)}</div>` : html`<${Empty} />`}
    ${editing ? html`<${ObjectiveForm} o=${editing} onClose=${() => setEditing(null)} onSave=${save} />` : null}
  </section>`;
}
export function ObjectiveForm({ o, onClose, onSave }) {
  const [f, setF] = useState({ ...o });
  return html`<${Modal} title=${o.id ? t('edit') : t('newObjective')} onClose=${onClose}><form class="form" onSubmit=${(e) => { e.preventDefault(); onSave(f); }}>
    <${Field} label=${t('name')}><input value=${f.title || ''} onInput=${(e) => setF({ ...f, title: e.target.value })} required /></${Field}>
    <${Field} label=${t('description')}><textarea rows="3" value=${f.description || ''} onInput=${(e) => setF({ ...f, description: e.target.value })}></textarea></${Field}>
    <div class="row2"><${Field} label=${t('status')}><${Select} value=${f.status} onChange=${(v) => setF({ ...f, status: v })} options=${['pending', 'in_progress', 'partial', 'achieved', 'not_achieved'].map((s) => ({ value: s, label: t('obj_' + s) }))} /></${Field}>
      <${Field} label=${t('dueDate')}><input type="date" value=${f.due_date || ''} onInput=${(e) => setF({ ...f, due_date: e.target.value })} /></${Field}></div>
    <${Field} label=${t('progress') + ': ' + (f.progress || 0) + '%'}><input type="range" min="0" max="100" step="5" value=${f.progress || 0} onInput=${(e) => setF({ ...f, progress: +e.target.value })} /></${Field}>
    <${Field} label=${t('compliance') + ' / ' + t('note')} hint=${t('optional')}><input value=${f.review_note || ''} onInput=${(e) => setF({ ...f, review_note: e.target.value })} /></${Field}>
    <div class="form-actions"><button type="button" class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary">${t('save')}</button></div></form></${Modal}>`;
}

function Notes({ player, notes, reload }) {
  const [txt, setTxt] = useState(''); const [conf, setConf] = useState(false);
  const add = async (e) => { e.preventDefault(); if (!txt.trim()) return; await q(sb.from('player_notes').insert({ player_id: player.id, author_id: me().id, note: txt.trim(), confidential: conf })); setTxt(''); setConf(false); reload(); };
  const del = async (n) => { if (confirm(t('confirmDelete'))) { await q(sb.from('player_notes').delete().eq('id', n.id)); reload(); } };
  return html`<section class="card">
    <form class="note-form" onSubmit=${add}><textarea rows="2" placeholder=${t('addNote')} value=${txt} onInput=${(e) => setTxt(e.target.value)}></textarea>
      <div class="btn-row">${isManager() ? html`<label class="check"><input type="checkbox" checked=${conf} onChange=${(e) => setConf(e.target.checked)} /> ${Icon('lock', 14)} ${t('confidential')}</label>` : null}<button class="btn primary sm">${t('add')}</button></div></form>
    ${notes.length ? html`<ul class="notes">${notes.map((n) => html`<li class=${n.confidential ? 'conf' : ''}><p>${n.note}</p><small>${n.profiles?.full_name || '—'} · ${fmtDateTime(n.created_at)} ${n.confidential ? html`· ${Icon('lock', 12)}` : null}</small>${n.author_id === me().id || isAdmin() ? html`<button class="icon-btn" onClick=${() => del(n)} aria-label=${t('delete')}>${Icon('trash', 14)}</button>` : null}</li>`)}</ul>` : html`<${Empty} />`}
  </section>`;
}
