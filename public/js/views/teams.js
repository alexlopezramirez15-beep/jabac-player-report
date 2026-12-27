import { html, useState, useEffect, useMemo, sb, q, t, toast, useRefs, useAsync, Loading, Modal, Field, Select, Icon, Tabs, Progress, StatusBadge, PlayerPhoto, Empty, fmtDate, fmtDateTime, fullName, isAdmin, isManager, isCoord, me, go, posLabel, templateForTeam, latestVersion, getVersion, COORD_EMBED, coordNames, teamCoordIds, isTeamCoord, GkBadge, isGK, Radar, Legend, axesFor, teamAverage, ScorePill, daysUntil, cls, logAction, canEditEval, titleCase, downloadFile, store, isCoach, deletePlayerEverywhere } from '../lib.js';
import { loadWorkspace, requestStatus } from './data.js';
import { PlayerForm } from './player.js';
import { JoinTeam } from './coach.js';

export function TeamsView() {
  const refs = useRefs();
  const [season, setSeason] = useState(null);
  const seasonId = season || refs?.currentSeason?.id;
  const [cat, setCat] = useState(null);
  const [ws, reload] = useAsync(() => refs ? loadWorkspace({ seasonId }) : Promise.resolve(null), [refs, seasonId]);
  const [creating, setCreating] = useState(false); const [joining, setJoining] = useState(false);
  if (!refs || ws.loading || !ws.data) return html`<${Loading} />`;
  const teams = ws.data.teams.filter((tm) => !cat || tm.category_id === cat)
    .sort((a, b) => (a.categories?.sort_order ?? 99) - (b.categories?.sort_order ?? 99) || a.name.localeCompare(b.name));
  return html`<div class="page">
    <div class="page-head"><h1>${t('teams')}</h1><div class="btn-row">${!isAdmin() ? html`<button class="btn" onClick=${() => setJoining(true)}>${Icon('key')} ${t('addTeamCode')}</button>` : null}${isManager() ? html`<button class="btn primary" onClick=${() => setCreating(true)}>${Icon('plus')} ${t('newTeam')}</button>` : null}</div></div>
    ${joining ? html`<${JoinTeam} onClose=${() => setJoining(false)} onDone=${() => { setJoining(false); reload(); }} />` : null}
    <div class="filters">
      <${Select} value=${seasonId} onChange=${setSeason} options=${refs.seasons.map((s) => ({ value: s.id, label: s.name }))} />
      <${Select} value=${cat} onChange=${setCat} placeholder=${t('category') + ': ' + t('all')} options=${refs.categories.map((c) => ({ value: c.id, label: c.name }))} />
    </div>
    ${teams.length ? html`<div class="team-grid">${teams.map((tm) => {
      const sts = ws.data.requests.filter((r) => r.team_id === tm.id).map((r) => requestStatus(r, ws.data));
      const tot = sts.reduce((a, s) => a + s.total, 0), dn = sts.reduce((a, s) => a + s.done, 0);
      const n = ws.data.roster.filter((r) => r.team_id === tm.id && r.active).length;
      return html`<a class="team-card" href=${'#/team/' + tm.id}>
        <div class="tc-top"><span class="cat-tag">${tm.categories?.name || '—'}</span><span class="muted">${tm.seasons?.name || ''}</span></div>
        <h3>${tm.name}</h3><p class="muted">${tm.competition || ''}</p>
        <div class="tc-meta"><span>${Icon('users', 15)} ${n}</span><span>${Icon('shield', 15)} ${coordNames(tm)}</span></div>
        <div class="tc-prog"><${Progress} value=${tot ? (dn / tot) * 100 : 0} /><em>${tot ? Math.round((dn / tot) * 100) + '%' : '—'}</em></div>
      </a>`;
    })}</div>` : html`<${Empty} />`}
    ${creating ? html`<${TeamForm} refs=${refs} onClose=${() => setCreating(false)} onSaved=${(id) => { setCreating(false); go('/team/' + id); }} />` : null}
  </div>`;
}

export function TeamForm({ refs, team, onClose, onSaved }) {
  const [f, setF] = useState(team ? { ...team } : { season_id: refs.currentSeason?.id, coordinator_id: isCoord() ? me().id : null });
  const [coordIds, setCoordIds] = useState(team ? teamCoordIds(team) : (isCoord() ? [me().id] : []));
  const [coords, setCoords] = useState([]);
  useEffect(() => { if (isManager()) sb.from('profiles').select('id,full_name,email,role').in('role', ['coordinator', 'superadmin']).eq('active', true).order('full_name').then(({ data }) => setCoords(data || [])); }, []);
  const save = async (e) => {
    e.preventDefault();
    const ids = coordIds.length ? coordIds : (isCoord() ? [me().id] : []);
    const primary = isCoord() && !team ? me().id : (ids.includes(f.coordinator_id) ? f.coordinator_id : ids[0] || null);
    const row = { name: f.name, category_id: f.category_id || null, season_id: f.season_id || null, competition: f.competition || null, coordinator_id: primary, template_id: f.template_id || null };
    let id = team?.id;
    if (team) await q(sb.from('teams').update(row).eq('id', team.id));
    else id = (await q(sb.from('teams').insert({ ...row, created_by: me().id }).select('id').single())).id;
    const prev = team ? teamCoordIds(team) : [];
    const add = ids.filter((x) => !prev.includes(x)); const del = prev.filter((x) => !ids.includes(x) && x !== primary);
    if (add.length) await q(sb.from('team_coordinators').upsert(add.map((c) => ({ team_id: id, coordinator_id: c })), { onConflict: 'team_id,coordinator_id' }));
    if (del.length) await q(sb.from('team_coordinators').delete().eq('team_id', id).in('coordinator_id', del));
    toast(t('saved')); onSaved(id);
  };
  return html`<${Modal} title=${team ? t('edit') : t('newTeam')} onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      <${Field} label=${t('name')}><input value=${f.name || ''} onInput=${(e) => setF({ ...f, name: e.target.value })} required placeholder="S10 A" /></${Field}>
      <div class="row2">
        <${Field} label=${t('category')}><${Select} value=${f.category_id} onChange=${(v) => setF({ ...f, category_id: v })} placeholder="—" options=${refs.categories.map((c) => ({ value: c.id, label: c.name }))} /></${Field}>
        <${Field} label=${t('season')}><${Select} value=${f.season_id} onChange=${(v) => setF({ ...f, season_id: v })} options=${refs.seasons.map((c) => ({ value: c.id, label: c.name }))} /></${Field}>
      </div>
      <${Field} label=${t('competition')}><input value=${f.competition || ''} onInput=${(e) => setF({ ...f, competition: e.target.value })} /></${Field}>
      ${coords.length ? html`<div class="field"><span>${t('coordinators')}</span><div class="chips">${coords.map((c) => html`<button type="button" class=${cls('chip', coordIds.includes(c.id) && 'on')} disabled=${isCoord() && c.id === me().id && !isAdmin()} onClick=${() => setCoordIds(coordIds.includes(c.id) ? coordIds.filter((x) => x !== c.id) : [...coordIds, c.id])}>${coordIds.includes(c.id) ? Icon('check', 14) : null}${c.full_name || c.email}${c.role === 'superadmin' ? ' (DE)' : ''}</button>`)}</div></div>` : null}
      <${Field} label=${t('defaultTemplate')} hint=${t('optional')}><${Select} value=${f.template_id} onChange=${(v) => setF({ ...f, template_id: v })} placeholder=${'Auto (' + t('category') + ')'} options=${refs.templates.filter((x) => x.active).map((c) => ({ value: c.id, label: c.name }))} /></${Field}>
      <div class="form-actions"><button type="button" class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary">${t('save')}</button></div>
    </form></${Modal}>`;
}

export function TeamView({ id, tab: tab0 }) {
  const refs = useRefs();
  const [tab, setTab] = useState(tab0 || 'roster');
  const [st, reload] = useAsync(async () => {
    const team = await q(sb.from('teams').select('*, categories(name), seasons(name), coordinator:profiles!teams_coordinator_id_fkey(id,full_name,email), ' + COORD_EMBED + ', team_coaches(coach_id, created_at, profiles(id,full_name,email))').eq('id', id).single());
    const [roster, requests, evaluations] = await Promise.all([
      q(sb.from('player_teams').select('*, players(*)').eq('team_id', id).order('dorsal', { nullsFirst: false })),
      q(sb.from('report_requests').select('*, templates(name), eval_periods(name)').eq('team_id', id).order('created_at', { ascending: false })),
      q(sb.from('evaluations').select('id, request_id, player_id, team_id, template_version_id, period_id, author_id, author_role, status, scores, overall, completion, eval_date, profiles:profiles!evaluations_author_id_fkey(full_name)').eq('team_id', id).order('eval_date')),
    ]);
    return { team, roster, requests, evaluations };
  }, [id]);
  const [editing, setEditing] = useState(false);
  if (!refs || st.loading && !st.data) return html`<${Loading} />`;
  if (!st.data) return html`<${Empty} />`;
  const { team, roster, requests, evaluations } = st.data;
  const ws = { roster, requests, evaluations };
  const sts = requests.map((r) => requestStatus(r, ws));
  const tot = sts.reduce((a, s) => a + s.total, 0), dn = sts.reduce((a, s) => a + s.done, 0);
  const manage = isAdmin() || isTeamCoord(team);
  const active = roster.filter((r) => r.active && r.players && !r.players.archived);
  const tpl = templateForTeam(team, refs);
  return html`<div class="page">
    <a class="crumb" href="#/teams">${Icon('back', 16)} ${t('teams')}</a>
    <div class="team-head">
      <div><span class="cat-tag">${team.categories?.name || '—'}</span><h1>${team.name}</h1>
        <p class="muted">${[team.seasons?.name, team.competition, (t('coordinators') + ': ' + coordNames(team))].filter(Boolean).join(' · ')}</p>
        <p class="muted">${t('defaultTemplate')}: <b>${tpl?.name || '—'}</b></p></div>
      <div class="team-head-r">
        <div class="big-pct"><b>${tot ? Math.round((dn / tot) * 100) : 0}%</b><span>${t('compliance')}</span></div>
        <div class="btn-row">
          <a class="btn primary" href=${'#/evaluate?team=' + id}>${Icon('clipboard')} ${t('nav_evaluate')}</a>
          ${manage ? html`<button class="btn" onClick=${() => setEditing(true)}>${Icon('edit')} ${t('edit')}</button>` : null}
        </div>
      </div>
    </div>
    ${manage ? html`<${TeamCodeCard} team=${team} />` : null}
    <${Tabs} value=${tab} onChange=${setTab} tabs=${[
      { id: 'roster', label: t('roster'), count: active.length },
      { id: 'requests', label: t('requests'), count: requests.length },
      { id: 'stats', label: t('teamStats') },
      { id: 'staff', label: t('coaches'), count: team.team_coaches.length },
    ]} />
    ${tab === 'roster' ? html`<${Roster} team=${team} roster=${roster} evaluations=${evaluations} manage=${manage} refs=${refs} reload=${reload} />` : null}
    ${tab === 'requests' ? html`<${Requests} team=${team} requests=${requests} sts=${sts} manage=${manage} refs=${refs} reload=${reload} />` : null}
    ${tab === 'stats' ? html`<${TeamStats} team=${team} roster=${active} evaluations=${evaluations} refs=${refs} />` : null}
    ${tab === 'staff' ? html`<${Staff} team=${team} manage=${manage} reload=${reload} />` : null}
    ${editing ? html`<${TeamForm} refs=${refs} team=${team} onClose=${() => setEditing(false)} onSaved=${() => { setEditing(false); reload(); }} />` : null}
  </div>`;
}

function Roster({ team, roster, evaluations, manage, refs, reload }) {
  const [adding, setAdding] = useState(false); const [importing, setImporting] = useState(false); const [moving, setMoving] = useState(null);
  const active = roster.filter((r) => r.active && r.players && !r.players.archived);
  const last = (pid) => evaluations.filter((e) => e.player_id === pid && ['submitted', 'validated'].includes(e.status)).slice(-1)[0];
  const remove = async (r) => { if (await deletePlayerEverywhere(r.players)) reload(); };
  return html`<section class="card flush">
    ${manage || isCoach() || team.team_coaches?.some((c) => c.coach_id === me().id) ? html`<div class="card-tools"><button class="btn primary sm" onClick=${() => setAdding(true)}>${Icon('plus')} ${t('addPlayer')}</button><button class="btn sm" onClick=${() => setImporting(true)}>${Icon('upload')} ${t('importPlayers')}</button></div>` : null}
    ${active.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th></th><th>#</th><th>${t('player')}</th><th class="hide-sm">${t('position')}</th><th class="hide-sm">${t('birthDate')}</th><th>${t('overall')}</th><th></th></tr></thead>
      <tbody>${active.map((r) => { const e = last(r.player_id); return html`<tr>
        <td class="w-av"><${PlayerPhoto} player=${r.players} size=${36} /></td>
        <td class="num">${r.dorsal ?? ''}</td>
        <td><a href=${'#/player/' + r.player_id}><b>${fullName(r.players)}</b></a> <${GkBadge} player=${r.players} /></td>
        <td class="hide-sm">${posLabel(r.players.main_position)}</td>
        <td class="hide-sm">${fmtDate(r.players.birth_date)}</td>
        <td>${e ? html`<${ScorePill} v=${e.overall} />` : html`<span class="muted">—</span>`}</td>
        <td class="act">${e && canEditEval(e) ? html`<a class="btn sm ghost" href=${'#/evaluate/' + e.id} title=${t('editReport')}>${Icon('edit', 16)}</a>` : null}${e ? html`<a class="btn sm ghost" href=${'#/print/' + e.id + '?mode=family&auto=1'} title=${t('downloadReport')}>${Icon('download', 16)}</a>` : null}<a class="btn sm ghost" href=${`#/evaluate?team=${team.id}&player=${r.player_id}`} title=${t('nav_evaluate')}>${Icon('clipboard', 16)}</a>
          ${manage ? html`<button class="btn sm ghost" title=${t('moveTeam')} onClick=${() => setMoving(r)}>${Icon('arrowRight', 16)}</button><button class="btn sm ghost danger" title=${t('deletePlayer')} onClick=${() => remove(r)}>${Icon('trash', 16)}</button>` : null}</td>
      </tr>`; })}</tbody></table></div>` : html`<${Empty} />`}
    ${adding ? html`<${PlayerForm} refs=${refs} teamId=${team.id} onClose=${() => setAdding(false)} onSaved=${() => { setAdding(false); reload(); }} />` : null}
    ${importing ? html`<${ImportPlayers} team=${team} refs=${refs} onClose=${() => setImporting(false)} onDone=${() => { setImporting(false); reload(); }} />` : null}
    ${moving ? html`<${MovePlayer} row=${moving} team=${team} onClose=${() => setMoving(null)} onDone=${() => { setMoving(null); reload(); }} />` : null}
  </section>`;
}

function MovePlayer({ row, team, onClose, onDone }) {
  const [teams, setTeams] = useState([]); const [to, setTo] = useState(null); const [dorsal, setDorsal] = useState(row.dorsal ?? '');
  useEffect(() => { sb.from('teams').select('id,name,seasons(name)').neq('id', team.id).order('name').then(({ data }) => setTeams(data || [])); }, []);
  const save = async () => {
    if (!to) return;
    await q(sb.from('player_teams').upsert({ player_id: row.player_id, team_id: to, dorsal: dorsal === '' ? null : +dorsal, active: true, left_at: null }, { onConflict: 'player_id,team_id' }));
    await q(sb.from('player_teams').update({ active: false, left_at: new Date().toISOString().slice(0, 10) }).eq('id', row.id));
    toast(t('saved')); onDone();
  };
  return html`<${Modal} title=${t('moveTeam') + ' · ' + fullName(row.players)} onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary" onClick=${save} disabled=${!to}>${t('save')}</button>`}>
    <${Field} label=${t('team')}><${Select} value=${to} onChange=${setTo} placeholder="—" options=${teams.map((x) => ({ value: x.id, label: x.name + ' · ' + (x.seasons?.name || '') }))} /></${Field}>
    <${Field} label=${t('dorsal')}><input type="number" value=${dorsal} onInput=${(e) => setDorsal(e.target.value)} /></${Field}>
    <p class="muted">${t('teamHistory')}: ${team.name} → …</p>
  </${Modal}>`;
}

// ---------- Importació massiva ----------
function parseCSV(text) {
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', qd = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (qd) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') qd = false; else cur += c; }
    else if (c === '"') qd = true; else if (c === sep) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim()));
}
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const COLS = { player_type: ['tipus', 'tipo', 'type', 'porter', 'portero'], first_name: ['nom', 'nombre', 'name', 'firstname'], last_name: ['cognoms', 'apellidos', 'cognom', 'apellido', 'lastname', 'surname'], birth_date: ['datanaixement', 'fechanacimiento', 'naixement', 'nacimiento', 'birthdate', 'data', 'fecha'], dorsal: ['dorsal', 'numero', 'num'], main_position: ['posicio', 'posicion', 'position', 'pos'], dominant_foot: ['peu', 'pie', 'cama', 'pierna', 'foot'] };
function toDate(v) {
  if (!v) return null; if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 86400e3)); return d.toISOString().slice(0, 10); }
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}
function toFoot(v) { const s = norm(v); if (!s) return null; if (/^(d|r|dre|der|right)/.test(s)) return 'right'; if (/^(e|l|iz|left)/.test(s)) return 'left'; if (/^(a|amb|both)/.test(s)) return 'both'; return null; }
function toPos(v) {
  const s = norm(v); if (!s) return null; const map = { GK: ['porter', 'portero', 'gk', 'por'], CB: ['central', 'cb', 'dfc'], FB: ['lateral', 'fb', 'li', 'ld', 'lat'], DM: ['pivot', 'mcd', 'dm', 'migcentredefensiu', 'mediocentrodefensivo'], CM: ['interior', 'mc', 'cm', 'migcentre', 'mediocentro'], AM: ['mitjapunta', 'mediapunta', 'mp', 'am'], W: ['extrem', 'extremo', 'w', 'ed', 'ei'], ST: ['davanter', 'delantero', 'dc', 'st', 'punta'] };
  for (const [k, arr] of Object.entries(map)) if (arr.some((a) => s === a || s.startsWith(a))) return k; return null;
}
function ImportPlayers({ team, refs, onClose, onDone }) {
  const [rows, setRows] = useState(null); const [busy, setBusy] = useState(false);
  const onFile = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    let table;
    if (/\.xlsx?$/i.test(file.name)) {
      const XLSX = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      table = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true });
    } else table = parseCSV(await file.text());
    const head = (table[0] || []).map(norm);
    const idx = Object.fromEntries(Object.entries(COLS).map(([k, al]) => [k, head.findIndex((h) => al.includes(h))]));
    const out = table.slice(1).map((r) => ({
      first_name: String(r[idx.first_name] ?? '').trim(), last_name: String(r[idx.last_name] ?? '').trim(),
      birth_date: toDate(r[idx.birth_date]), dorsal: r[idx.dorsal] !== undefined && r[idx.dorsal] !== '' ? parseInt(r[idx.dorsal]) || null : null,
      main_position: toPos(r[idx.main_position]), dominant_foot: toFoot(r[idx.dominant_foot]),
      player_type: /^(porter|portero|gk|goal|si|sí|1|x)/.test(norm(r[idx.player_type])) || toPos(r[idx.main_position]) === 'GK' ? 'goalkeeper' : 'player',
    })).filter((r) => r.first_name);
    setRows(out);
  };
  const doImport = async () => {
    setBusy(true);
    try {
      const ins = await q(sb.from('players').insert(rows.map(({ dorsal, ...p }) => ({ ...p, created_by: me().id, joined_season_id: team.season_id }))).select('id'));
      await q(sb.from('player_teams').insert(ins.map((p, i) => ({ player_id: p.id, team_id: team.id, dorsal: rows[i].dorsal }))));
      logAction('import_players', 'team', team.id, { count: ins.length });
      toast(`${ins.length} ${t('imported')}`); onDone();
    } finally { setBusy(false); }
  };
  return html`<${Modal} title=${t('importPlayers')} onClose=${onClose} wide footer=${rows ? html`<button class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary" disabled=${busy || !rows.length} onClick=${doImport}>${t('confirmImport')} (${rows.length})</button>` : null}>
    <p class="muted">${t('importHelp')}</p>
    <div class="btn-row"><label class="btn">${Icon('upload')} Excel / CSV<input type="file" accept=".csv,.xlsx,.xls" hidden onChange=${onFile} /></label>
      <button class="btn ghost" onClick=${() => downloadFile('plantilla_jugadors.csv', '﻿nom;cognoms;dorsal;tipus;posicio;peu\nMarc;Puig Soler;7;jugador;Extrem;dreta\nPau;Vidal Roca;1;porter;Porter;dreta\n', 'text/csv')}>${Icon('download')} ${t('downloadTemplateCsv')}</button></div>
    ${rows ? html`<p><b>${rows.length}</b> ${t('rowsFound')}</p><div class="table-wrap"><table class="table compact"><thead><tr><th>${t('firstName')}</th><th>${t('lastName')}</th><th>${t('birthDate')}</th><th>#</th><th>${t('playerType')}</th><th>${t('position')}</th><th>${t('foot')}</th></tr></thead>
      <tbody>${rows.slice(0, 60).map((r) => html`<tr><td>${r.first_name}</td><td>${r.last_name}</td><td>${fmtDate(r.birth_date)}</td><td>${r.dorsal ?? ''}</td><td>${t('type_' + r.player_type)}</td><td>${posLabel(r.main_position)}</td><td>${r.dominant_foot ? t('foot_' + r.dominant_foot) : '—'}</td></tr>`)}</tbody></table></div>` : null}
  </${Modal}>`;
}

// ---------- Sol·licituds ----------
function Requests({ team, requests, sts, manage, refs, reload }) {
  const [creating, setCreating] = useState(false); const [open, setOpen] = useState(requests[0]?.id);
  const del = async (r) => { if (!confirm(t('confirmDelete'))) return; await q(sb.from('report_requests').delete().eq('id', r.id)); reload(); };
  return html`<section class="card flush">
    ${manage ? html`<div class="card-tools"><button class="btn primary sm" onClick=${() => setCreating(true)}>${Icon('plus')} ${t('newRequest')}</button></div>` : null}
    ${requests.length ? requests.map((r, i) => { const st = sts[i]; const d = daysUntil(r.due_date); const isOpen = open === r.id; return html`<div class="req">
      <button class="req-head" onClick=${() => setOpen(isOpen ? null : r.id)} aria-expanded=${isOpen}>
        <div><b>${r.templates?.name}</b><small>${r.eval_periods?.name || ''} ${r.note ? '· ' + r.note : ''}</small></div>
        <span class=${cls('due', d !== null && d < 0 && st.pct < 100 ? 'late' : d !== null && d <= 7 && 'soon')}>${r.due_date ? fmtDate(r.due_date) : '—'}</span>
        <div class="req-prog"><${Progress} value=${st.pct} /><em>${st.done}/${st.total}</em></div>${Icon(isOpen ? 'up' : 'down')}
      </button>
      ${isOpen ? html`<div class="req-body"><ul class="list">${st.rows.map((row) => html`<li class="row-link">
          <${PlayerPhoto} player=${row.player} size=${30} /><div><b>${fullName(row.player)}</b>${row.evaluation ? html`<small>${row.evaluation.profiles?.full_name || ''}</small>` : null}</div>
          <${StatusBadge} status=${row.status} />
          ${row.evaluation ? html`<a class="btn sm ghost" href=${['draft', 'returned'].includes(row.status) && row.evaluation.author_id === me().id ? '#/evaluate/' + row.evaluation.id : '#/evaluation/' + row.evaluation.id}>${t('open')}</a>`
            : html`<a class="btn sm" href=${`#/evaluate?team=${team.id}&player=${row.player.id}&request=${r.id}`}>${t('nav_evaluate')}</a>`}
        </li>`)}</ul>
        <div class="btn-row"><a class="btn sm" href=${`#/print/team/${team.id}?request=${r.id}`} target="_blank">${Icon('file')} ${t('teamReport')}</a>${manage ? html`<button class="btn sm ghost danger" onClick=${() => del(r)}>${Icon('trash', 16)} ${t('delete')}</button>` : null}</div></div>` : null}
    </div>`; }) : html`<${Empty} />`}
    ${creating ? html`<${RequestForm} team=${team} refs=${refs} onClose=${() => setCreating(false)} onSaved=${() => { setCreating(false); reload(); }} />` : null}
  </section>`;
}
function RequestForm({ team, refs, onClose, onSaved }) {
  const def = templateForTeam(team, refs);
  const [f, setF] = useState({ template_id: def?.id, period_id: refs.periods.find((p) => p.season_id === team.season_id)?.id, due_date: '' });
  const save = async (e) => { e.preventDefault(); await q(sb.from('report_requests').insert({ team_id: team.id, template_id: f.template_id, period_id: f.period_id || null, due_date: f.due_date || null, note: f.note || null, created_by: me().id })); toast(t('saved')); onSaved(); };
  return html`<${Modal} title=${t('newRequest')} onClose=${onClose}><form class="form" onSubmit=${save}>
    <${Field} label=${t('template')}><${Select} value=${f.template_id} onChange=${(v) => setF({ ...f, template_id: v })} options=${refs.templates.filter((x) => x.active).map((x) => ({ value: x.id, label: x.name }))} required /></${Field}>
    <${Field} label=${t('period')}><${Select} value=${f.period_id} onChange=${(v) => setF({ ...f, period_id: v })} placeholder="—" options=${refs.periods.filter((p) => !p.season_id || p.season_id === team.season_id).map((x) => ({ value: x.id, label: x.name }))} /></${Field}>
    <${Field} label=${t('dueDate')}><input type="date" value=${f.due_date} onInput=${(e) => setF({ ...f, due_date: e.target.value })} required /></${Field}>
    <${Field} label=${t('note')} hint=${t('optional')}><input value=${f.note || ''} onInput=${(e) => setF({ ...f, note: e.target.value })} /></${Field}>
    <div class="form-actions"><button type="button" class="btn" onClick=${onClose}>${t('cancel')}</button><button class="btn primary">${t('create')}</button></div></form></${Modal}>`;
}

// ---------- Cos tècnic i codi ----------
function Staff({ team, manage, reload }) {
  const [codes, reloadCodes] = useAsync(() => manage ? q(sb.from('access_codes').select('*').eq('team_id', team.id).order('created_at', { ascending: false })) : Promise.resolve([]), [team.id]);
  const [days, setDays] = useState(60);
  const cur = codes.data?.find((c) => !c.revoked);
  const expired = cur?.expires_at && new Date(cur.expires_at) < new Date();
  const renew = async () => { await q(sb.rpc('create_access_code', { p_kind: 'coach', p_team: team.id, p_days: +days })); toast(t('saved')); reloadCodes(); };
  const revoke = async () => { await q(sb.from('access_codes').update({ revoked: true }).eq('id', cur.id)); logAction('revoke_code', 'team', team.id); reloadCodes(); };
  const unlink = async (c) => { if (!confirm(t('removeCoach') + '?')) return; await q(sb.from('team_coaches').delete().eq('team_id', team.id).eq('coach_id', c.coach_id)); logAction('unlink_coach', 'team', team.id, { coach: c.coach_id }); reload(); };
  return html`<div class="grid2">
    <section class="card"><h2>${t('coaches')}</h2>
      ${team.team_coaches.length ? html`<ul class="list">${team.team_coaches.map((c) => html`<li class="row-link"><div class="avatar sm"><span>${(c.profiles?.full_name || '?')[0]}</span></div><div><b>${c.profiles?.full_name || '—'}</b><small>${c.profiles?.email || ''} · ${fmtDate(c.created_at)}</small></div>${manage ? html`<button class="btn sm ghost" onClick=${() => unlink(c)}>${t('removeCoach')}</button>` : null}</li>`)}</ul>` : html`<${Empty} text=${t('noCoaches')} />`}
    </section>
    ${manage ? html`<section class="card"><h2>${Icon('key')} ${t('teamCode')}</h2>
      ${codes.loading ? html`<${Loading} />` : cur ? html`<div class=${cls('code-box', expired && 'dead')}>
        <code>${cur.code}</code>
        <button class="btn sm" onClick=${() => { navigator.clipboard?.writeText(cur.code); toast(t('copied')); }}>${Icon('copy', 16)} ${t('copy')}</button></div>
        <p class="muted">${expired ? t('expired') : cur.expires_at ? t('expires') + ': ' + fmtDateTime(cur.expires_at) : t('noExpiry')} · ${t('uses')}: ${cur.uses}</p>` : html`<p class="muted">${t('revoked')}</p>`}
      <p class="hint">${t('codeHelp')}</p>
      <div class="btn-row"><select value=${days} onChange=${(e) => setDays(e.target.value)} aria-label=${t('expires')}>${[7, 30, 60, 120, 365, 0].map((d) => html`<option value=${d}>${d ? d + ' ' + t('days') : t('noExpiry')}</option>`)}</select>
        <button class="btn primary sm" onClick=${renew}>${Icon('refresh', 16)} ${t('renewCode')}</button>${cur ? html`<button class="btn sm ghost danger" onClick=${revoke}>${t('revokeCode')}</button>` : null}</div>
    </section>` : null}
  </div>`;
}

// ---------- Estadístiques col·lectives ----------
function TeamStats({ team, roster, evaluations, refs }) {
  const valid = evaluations.filter((e) => ['submitted', 'validated'].includes(e.status) && e.author_role === 'coach');
  const versions = [...new Set(valid.map((e) => e.template_version_id))];
  const [vid, setVid] = useState(versions[versions.length - 1]);
  const [period, setPeriod] = useState(null);
  const [ver] = useAsync(() => vid ? getVersion(vid) : Promise.resolve(null), [vid]);
  if (!versions.length) return html`<section class="card"><${Empty} text=${t('noEvaluations')} /></section>`;
  const sel = valid.filter((e) => e.template_version_id === vid && (!period || e.period_id === period));
  const latest = Object.values(sel.reduce((m, e) => { m[e.player_id] = e; return m; }, {}));
  const axes = axesFor(ver.data?.structure);
  const avg = teamAverage(latest, axes.map((a) => a.id));
  const periodsUsed = refs.periods.filter((p) => valid.some((e) => e.period_id === p.id));
  const byPeriod = periodsUsed.map((p, i) => ({ name: p.name, values: teamAverage(Object.values(valid.filter((e) => e.template_version_id === vid && e.period_id === p.id).reduce((m, e) => { m[e.player_id] = e; return m; }, {})), axes.map((a) => a.id)), dash: i < periodsUsed.length - 1 ? '4 3' : '' }));
  return html`<div class="grid2">
    <section class="card">
      <div class="card-head"><h2>${t('teamAverage')}</h2>
        <div class="btn-row">${versions.length > 1 ? html`<select onChange=${(e) => setVid(e.target.value)}>${versions.map((v) => html`<option value=${v} selected=${v === vid}>${v.slice(0, 6)}</option>`)}</select>` : null}
        <${Select} value=${period} onChange=${setPeriod} placeholder=${t('period') + ': ' + t('all')} options=${periodsUsed.map((p) => ({ value: p.id, label: p.name }))} /></div></div>
      ${ver.data ? html`<${Radar} axes=${axes} series=${[{ name: t('teamAverage'), values: avg }]} />` : html`<${Loading} />`}
      ${byPeriod.length > 1 ? html`<h3>${t('periodsCompare')}</h3><${Legend} series=${byPeriod} /><${Radar} axes=${axes} series=${[...byPeriod].reverse()} showValues=${false} />` : null}
      <a class="btn" href=${`#/print/team/${team.id}?version=${vid}${period ? '&period=' + period : ''}`} target="_blank">${Icon('file')} ${t('teamReport')}</a>
    </section>
    <section class="card flush"><div class="table-wrap"><table class="table compact">
      <thead><tr><th>${t('player')}</th>${axes.map((a) => html`<th class="num">${a.label}</th>`)}<th class="num">${t('overall')}</th></tr></thead>
      <tbody>${latest.sort((a, b) => (b.overall || 0) - (a.overall || 0)).map((e) => { const pl = roster.find((r) => r.player_id === e.player_id)?.players; return html`<tr>
        <td><a href=${'#/player/' + e.player_id}>${fullName(pl)}</a></td>${axes.map((a) => html`<td class="num"><${ScorePill} v=${e.scores?.[a.id]} /></td>`)}<td class="num"><b><${ScorePill} v=${e.overall} /></b></td></tr>`; })}
        <tr class="avg-row"><td><b>${t('teamAverage')}</b></td>${axes.map((a) => html`<td class="num"><b>${avg[a.id] === null ? '—' : avg[a.id].toFixed(1)}</b></td>`)}<td></td></tr>
      </tbody></table></div></section>
  </div>`;
}

function TeamCodeCard({ team }) {
  const [codes, reload] = useAsync(() => q(sb.from('access_codes').select('*').eq('team_id', team.id).eq('kind', 'coach').eq('revoked', false).order('created_at', { ascending: false }).limit(1)), [team.id]);
  const cur = codes.data?.[0];
  if (codes.loading) return null;
  const expired = cur?.expires_at && new Date(cur.expires_at) < new Date();
  const renew = async () => { await q(sb.rpc('create_access_code', { p_kind: 'coach', p_team: team.id, p_days: 120 })); reload(); };
  if (!cur || expired) return html`<section class="code-card"><div><b>${t('teamCode')}</b><p>${expired ? t('expired') : t('revoked')}</p></div><button class="btn" onClick=${renew}>${Icon('refresh', 16)} ${t('renewCode')}</button></section>`;
  const msg = t('shareCodeText').replace('{team}', team.name).replace('{url}', location.origin).replace('{code}', cur.code);
  return html`<section class="code-card">
    <div class="cc-l"><span>${t('shareCode')}</span><code>${cur.code}</code><small>${cur.expires_at ? t('expires') + ': ' + fmtDate(cur.expires_at) : t('noExpiry')} · ${t('uses')}: ${cur.uses}</small></div>
    <div class="btn-row">
      <button class="btn" onClick=${() => { navigator.clipboard?.writeText(cur.code); toast(t('copied')); }}>${Icon('copy', 16)} ${t('copy')}</button>
      <a class="btn primary" href=${'https://wa.me/?text=' + encodeURIComponent(msg)} target="_blank" rel="noopener">${t('shareWhatsapp')}</a>
    </div>
  </section>`;
}
