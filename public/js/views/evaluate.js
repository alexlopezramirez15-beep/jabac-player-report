import { html, useState, useEffect, useMemo, useRef, useCallback, sb, q, t, toast, useRefs, useAsync, Loading, Modal, Field, Select, Icon, Progress, StatusBadge, PlayerPhoto, Empty, fmtDate, fullName, isManager, isCoach, me, go, posLabel, templateForTeam, templateForPlayer, GkBadge, latestVersion, getVersion, Radar, Legend, axesFor, computeScores, indicatorApplies, normalize, ScorePill, cls, debounce, canEditEval, titleCase, strengthsAndImprovements, scoreColor, fmtScore } from '../lib.js';
import { SUPABASE_URL } from '../config.js';
import { ObjectiveForm } from './player.js';

export function EvaluateView({ id, q: qs }) {
  if (id) return html`<${EvalForm} id=${id} />`;
  return html`<${EvalSetup} qs=${qs} />`;
}

// ---------- Pas 1-3: equip, jugador, tipus d'informe ----------
function EvalSetup({ qs }) {
  const refs = useRefs();
  const [teamId, setTeamId] = useState(qs.team || null);
  const [playerId, setPlayerId] = useState(qs.player || null);
  const [st] = useAsync(async () => {
    const teams = await q(sb.from('teams').select('*, categories(name, sort_order)').order('name'));
    return teams;
  }, []);
  const [rosterSt] = useAsync(async () => {
    if (!teamId) return null;
    const [roster, requests, evals] = await Promise.all([
      q(sb.from('player_teams').select('*, players(*)').eq('team_id', teamId).eq('active', true).order('dorsal', { nullsFirst: false })),
      q(sb.from('report_requests').select('*, templates(name), eval_periods(name)').eq('team_id', teamId).order('due_date', { ascending: false })),
      q(sb.from('evaluations').select('id, player_id, request_id, status, author_id, template_version_id, period_id').eq('team_id', teamId)),
    ]);
    return { roster: roster.filter((r) => !r.players?.archived), requests, evals };
  }, [teamId]);
  const [cfg, setCfg] = useState({ request: qs.request || null, template: qs.template || null, period: qs.period || null, date: new Date().toISOString().slice(0, 10) });
  const [busy, setBusy] = useState(false);

  // si el jugador ve sense equip, cercar el seu equip actiu
  useEffect(() => { if (playerId && !teamId) sb.from('player_teams').select('team_id').eq('player_id', playerId).eq('active', true).limit(1).then(({ data }) => data?.[0] && setTeamId(data[0].team_id)); }, []);
  const team = st.data?.find((x) => x.id === teamId);
  useEffect(() => {
    if (!refs || !team || !rosterSt.data) return;
    const open = rosterSt.data.requests.find((r) => r.id === cfg.request) || (!cfg.template && rosterSt.data.requests[0]);
    if (open && !cfg.template) setCfg((c) => ({ ...c, request: open.id, template: open.template_id, period: open.period_id }));
    else if (!cfg.template) { const tp = templateForTeam(team, refs); setCfg((c) => ({ ...c, template: tp?.id, period: c.period || refs.periods.find((p) => p.season_id === team.season_id)?.id })); }
  }, [refs, team?.id, rosterSt.data]);

  if (!refs || st.loading) return html`<${Loading} />`;
  const teams = st.data.sort((a, b) => (a.categories?.sort_order ?? 99) - (b.categories?.sort_order ?? 99));
  const req = rosterSt.data?.requests.find((r) => r.id === cfg.request);
  const statusOf = (pid) => {
    const evs = (rosterSt.data?.evals || []).filter((e) => e.player_id === pid && (cfg.request ? e.request_id === cfg.request : e.period_id === cfg.period));
    const mine = evs.find((e) => e.author_id === me().id);
    return (mine || evs[0])?.status || 'none';
  };

  const start = async () => {
    setBusy(true);
    try {
      const pl = rosterSt.data?.roster.find((r) => r.player_id === playerId)?.players;
      const tp = templateForPlayer(team, pl, refs, cfg.template); const ver = latestVersion(tp);
      if (!ver) { toast(t('template') + ' —', 'error'); return; }
      // reprendre esborrany existent
      let ex = sb.from('evaluations').select('id,status').eq('player_id', playerId).eq('author_id', me().id).in('status', ['draft', 'returned']);
      ex = cfg.request ? ex.eq('request_id', cfg.request) : ex.eq('template_version_id', ver.id);
      const { data: existing } = await ex.limit(1);
      if (existing?.length) { go('/evaluate/' + existing[0].id); return; }
      const row = await q(sb.from('evaluations').insert({ player_id: playerId, team_id: teamId, template_version_id: ver.id, request_id: cfg.request || null, period_id: cfg.period || null, eval_date: cfg.date, status: 'draft', author_id: me().id }).select('id').single());
      go('/evaluate/' + row.id);
    } finally { setBusy(false); }
  };

  return html`<div class="page narrow">
    <div class="page-head"><h1>${t('newEvaluation')}</h1></div>
    <ol class="steps">
      <li class=${cls(teamId && 'done')}><span>1</span>${t('selectTeam')}</li>
      <li class=${cls(playerId && 'done')}><span>2</span>${t('selectPlayer')}</li>
      <li class=${cls(cfg.template && playerId && 'done')}><span>3</span>${t('selectTemplate')}</li>
    </ol>
    <section class="card">
      <h2>1 · ${t('selectTeam')}</h2>
      <div class="pick-grid">${teams.map((tm) => html`<button class=${cls('pick', tm.id === teamId && 'on')} onClick=${() => { setTeamId(tm.id); setPlayerId(null); setCfg({ ...cfg, request: null, template: null }); }}><small>${tm.categories?.name || ''}</small><b>${tm.name}</b></button>`)}</div>
      ${!teams.length ? html`<${Empty} />` : null}
    </section>
    ${teamId ? html`<section class="card">
      <h2>2 · ${t('selectTemplate')}</h2>
      ${rosterSt.data?.requests.length ? html`<div class="pick-grid">${rosterSt.data.requests.map((r) => html`<button class=${cls('pick', r.id === cfg.request && 'on')} onClick=${() => setCfg({ ...cfg, request: r.id, template: r.template_id, period: r.period_id })}><small>${r.eval_periods?.name || ''}${r.due_date ? ' · ' + fmtDate(r.due_date) : ''}</small><b>${r.templates?.name}</b></button>`)}
        <button class=${cls('pick ghost', !cfg.request && 'on')} onClick=${() => setCfg({ ...cfg, request: null })}><small>${t('optional')}</small><b>${t('kind_extra')}</b></button></div>` : null}
      ${!cfg.request ? html`<div class="row2">
        <${Field} label=${t('template')}><${Select} value=${cfg.template} onChange=${(v) => setCfg({ ...cfg, template: v })} options=${refs.templates.filter((x) => x.active).map((x) => ({ value: x.id, label: x.name }))} /></${Field}>
        <${Field} label=${t('period')}><${Select} value=${cfg.period} onChange=${(v) => setCfg({ ...cfg, period: v })} placeholder="—" options=${refs.periods.filter((p) => !team || !p.season_id || p.season_id === team.season_id).map((x) => ({ value: x.id, label: x.name }))} /></${Field}>
      </div>` : null}
      <${Field} label=${t('date')}><input type="date" value=${cfg.date} onInput=${(e) => setCfg({ ...cfg, date: e.target.value })} /></${Field}>
    </section>
    <section class="card">
      <h2>3 · ${t('selectPlayer')}</h2>
      ${rosterSt.loading ? html`<${Loading} />` : rosterSt.data?.roster.length ? html`<div class="pick-players">${rosterSt.data.roster.map((r) => { const s = statusOf(r.player_id); return html`<button class=${cls('pick-player', r.player_id === playerId && 'on', 'ps-' + s)} onClick=${() => setPlayerId(r.player_id)}>
        <${PlayerPhoto} player=${r.players} size=${40} /><span><b>${r.dorsal ? r.dorsal + '. ' : ''}${fullName(r.players)} <${GkBadge} player=${r.players} /></b><small>${posLabel(r.players.main_position)}</small></span><${StatusBadge} status=${s} /></button>`; })}</div>` : html`<${Empty} />`}
    </section>` : null}
    <div class="sticky-cta"><button class="btn primary big" disabled=${!teamId || !playerId || !cfg.template || busy} onClick=${start}>${t('start')} ${Icon('arrowRight')}</button></div>
  </div>`;
}

// ---------- Formulari d'avaluació ----------
function EvalForm({ id }) {
  const refs = useRefs();
  const [st] = useAsync(async () => {
    const ev = await q(sb.from('evaluations').select('*, players(*), teams(id, name, category_id, season_id), eval_periods(name), report_requests(due_date)').eq('id', id).single());
    const ver = await getVersion(ev.template_version_id);
    const prev = await q(sb.from('evaluations').select('scores, eval_date, overall').eq('player_id', ev.player_id).eq('template_version_id', ev.template_version_id).in('status', ['submitted', 'validated']).neq('id', id).lt('eval_date', ev.eval_date || '2999-01-01').order('eval_date', { ascending: false }).limit(1));
    return { ev, ver, prev: prev[0] || null };
  }, [id]);
  if (!refs || st.loading) return html`<${Loading} />`;
  if (!st.data) return html`<${Empty} />`;
  const { ev } = st.data;
  const editable = canEditEval(ev);
  if (!editable) return html`<${Redirect} to=${'/evaluation/' + id} />`;
  return html`<${EvalEditor} data=${st.data} refs=${refs} />`;
}

function Redirect({ to }) { useEffect(() => { history.replaceState(null, '', '#' + to); dispatchEvent(new HashChangeEvent('hashchange')); }, []); return null; }

const LOCAL_KEY = (id) => 'jpr_eval_' + id;

function EvalEditor({ data, refs }) {
  const { ev, ver, prev } = data;
  const player = ev.players; const structure = ver.structure;
  const local = (() => { try { const x = JSON.parse(localStorage.getItem(LOCAL_KEY(ev.id)) || 'null'); return x && x.ts > new Date(ev.updated_at).getTime() ? x.d : null; } catch { return null; } })();
  const [answers, setAnswers] = useState(local?.answers || ev.answers || {});
  const [texts, setTexts] = useState({ strengths: ev.strengths || '', improvements: ev.improvements || '', observations: ev.observations || '', final_assessment: ev.final_assessment || '', family_summary: ev.family_summary || '', internal_notes: ev.internal_notes || '', ai_summary: ev.ai_summary || '', ...(local?.texts || {}) });
  const [saveState, setSaveState] = useState('saved');
  const [done, setDone] = useState(null);
  const [showResult, setShowResult] = useState(false);
  const [ai, setAi] = useState({ state: 'idle', objectives: [] });
  const autoAi = useRef(!!ev.ai_summary);
  const [objOpen, setObjOpen] = useState(false);
  const [openBlock, setOpenBlock] = useState(structure.blocks[0]?.id);
  const scores = useMemo(() => computeScores(structure, answers, player, ev.teams?.category_id), [answers]);
  const axes = axesFor(structure);
  const stateRef = useRef({ answers, texts, scores }); stateRef.current = { answers, texts, scores };

  const persist = useCallback(async (extra = {}) => {
    const { answers, texts, scores } = stateRef.current;
    try { localStorage.setItem(LOCAL_KEY(ev.id), JSON.stringify({ ts: Date.now(), d: { answers, texts } })); } catch {}
    setSaveState('saving');
    const { error } = await sb.from('evaluations').update({ answers, ...texts, scores: scores.blocks, overall: scores.overall, completion: scores.completion, ...extra }).eq('id', ev.id);
    if (error) { setSaveState(navigator.onLine ? 'error' : 'offline'); if (Object.keys(extra).length) throw error; return false; }
    setSaveState('saved'); try { localStorage.removeItem(LOCAL_KEY(ev.id)); } catch {}
    return true;
  }, [ev.id]);
  const autosave = useMemo(() => debounce(() => persist(), 1200), [persist]);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; if (local) autosave(); return; } setSaveState('dirty'); autosave(); }, [answers, texts]);
  useEffect(() => { const f = () => autosave.flush(); addEventListener('online', f); const bu = (e) => { if (saveState !== 'saved') { autosave.flush(); } }; addEventListener('beforeunload', bu); return () => { removeEventListener('online', f); removeEventListener('beforeunload', bu); }; }, [saveState]);

  const setA = (indId, v) => setAnswers((a) => { const n = { ...a }; if (n[indId] === v || v === null || v === '') delete n[indId]; else n[indId] = v; return n; });
  const genAI = async () => {
    if (!Object.keys(answers).length) { toast(t('aiValNeedAnswers'), 'error'); return; }
    setAi((x) => ({ ...x, state: 'loading' }));
    try {
      const { data: { session } } = await sb.auth.getSession();
      const r = await fetch('/api/ai-valoracion', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ evaluation_id: ev.id, answers, notes: [texts.observations, texts.strengths, texts.improvements].filter(Boolean).join('\n'), lang: document.documentElement.lang }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.valoracio) throw new Error(d.error || 'error');
      const bullets = (a) => a.map((x) => '• ' + x).join('\n');
      setTexts((x) => ({ ...x, ai_summary: d.valoracio, strengths: x.strengths || bullets(d.fortaleses || []), improvements: x.improvements || bullets(d.millores || []) }));
      setAi({ state: 'done', objectives: d.objectius || [] });
    } catch (e) { setAi((x) => ({ ...x, state: 'error' })); }
  };
  useEffect(() => { if (scores.completion === 100 && !autoAi.current && !texts.ai_summary) { autoAi.current = true; genAI(); } }, [scores.completion]);
  const createObjectives = async () => {
    await q(sb.from('objectives').insert(ai.objectives.map((title) => ({ title, player_id: player.id, evaluation_id: ev.id, created_by: me().id, needs_review: !isManager() }))));
    toast(t('objectivesCreated')); setAi((x) => ({ ...x, objectives: [] }));
  };
  const suggest = () => {
    const si = strengthsAndImprovements(structure, answers, player, ev.teams?.category_id);
    setTexts((x) => ({ ...x, strengths: x.strengths || si.top.map((i) => '• ' + titleCase(i.ind.name)).join('\n'), improvements: x.improvements || si.low.map((i) => '• ' + titleCase(i.ind.name)).join('\n') }));
  };
  // Un sol botó: desa l'informe com a fet i torna a l'equip
  const saveFinal = async () => {
    if (scores.missingRequired > 0) { autosave.flush(); toast(t('missingRequired') + ` (${scores.missingRequired})`, 'error'); return; }
    const status = isManager() && (ev.author_id === me().id || ev.status === 'validated') ? 'validated' : (ev.status === 'validated' ? 'validated' : 'submitted');
    try { await persist({ status }); } catch { return; }
    toast(t('reportSaved'));
    go(isCoach() ? '/' : ev.team_id ? '/team/' + ev.team_id : '/');
  };
  const finish = async (status) => {
    if (status !== 'draft' && scores.missingRequired > 0) { toast(t('missingRequired') + ` (${scores.missingRequired})`, 'error'); return; }
    try { await persist(status === 'draft' ? {} : { status }); } catch { return; }
    if (status === 'draft') { toast(t('saved')); return; }
    // següent jugador
    let next = null;
    if (ev.team_id) {
      const [roster, evs] = await Promise.all([
        q(sb.from('player_teams').select('player_id, dorsal, players(first_name,last_name,archived)').eq('team_id', ev.team_id).eq('active', true).order('dorsal', { nullsFirst: false })),
        q(sb.from('evaluations').select('player_id,status').eq('team_id', ev.team_id).eq(ev.request_id ? 'request_id' : 'template_version_id', ev.request_id || ev.template_version_id).in('status', ['submitted', 'validated'])),
      ]);
      const doneIds = new Set(evs.map((e) => e.player_id)); doneIds.add(ev.player_id);
      next = roster.find((r) => !doneIds.has(r.player_id) && !r.players?.archived);
    }
    setDone({ status, next });
  };

  if (done) return html`<div class="page narrow"><section class="card done-card">
    <div class="done-ic">${Icon('check', 40)}</div>
    <h1>${done.status === 'validated' ? t('st_validated') : t('submitted')}</h1>
    <p>${fullName(player)} · <b>${fmtScore(scores.overall)}</b> / 10</p>
    <${Radar} axes=${axes} series=${[{ name: '', values: scores.blocks }]} size=${280} />
    <div class="btn-col">
      ${done.next ? html`<a class="btn primary big" href=${`#/evaluate?team=${ev.team_id}&player=${done.next.player_id}${ev.request_id ? '&request=' + ev.request_id : `&template=${ver.template_id}&period=${ev.period_id || ''}`}`}>${t('nextPlayer')}: ${fullName(done.next.players)} ${Icon('arrowRight')}</a>` : html`<p class="muted">${t('allDone')}</p>`}
      <a class="btn" href=${'#/evaluation/' + ev.id}>${Icon('eye')} ${t('viewResult')}</a>
      ${ev.team_id ? html`<a class="btn ghost" href=${'#/team/' + ev.team_id}>${t('team')}</a>` : null}
    </div></section></div>`;

  const series = [{ name: t('current'), values: scores.blocks }, prev && { name: t('prevEval') + ' · ' + fmtDate(prev.eval_date), values: prev.scores, dash: '5 4', color: '#9aa0a8' }].filter(Boolean);
  return html`<div class="eval-page">
    <header class="eval-head">
      <a class="icon-btn" href=${ev.team_id ? '#/team/' + ev.team_id : '#/'} aria-label=${t('back')}>${Icon('back')}</a>
      <${PlayerPhoto} player=${player} size=${46} />
      <div class="eh-title"><b>${fullName(player)}</b><small>${ver.templates?.name} · v${ver.version} · ${ev.eval_periods?.name || fmtDate(ev.eval_date)} ${ev.status === 'returned' ? '· ' : ''}${ev.status === 'returned' ? html`<span class="badge st-returned">${t('st_returned')}</span>` : null}</small></div>
      <div class="eh-prog"><div class="eh-pct"><b>${scores.completion}%</b><small>${t('completion')}</small></div><${Progress} value=${scores.completion} /></div>
      <span class=${'save-ind ' + saveState}>${saveState === 'saving' ? t('saving') : saveState === 'saved' ? t('autosaved') : saveState === 'offline' ? t('offlineSaved') : saveState === 'error' ? t('error') : '•'}</span>
    </header>
    ${ev.status === 'returned' && ev.return_reason ? html`<div class="alert">${Icon('note')} <b>${t('returnReason')}:</b> ${ev.return_reason}</div>` : null}
    <div class="eval-body">
      <div class="eval-main">
        ${structure.blocks.map((b, bi) => {
          const inds = b.indicators.filter((i) => indicatorApplies(i, player, ev.teams?.category_id));
          const answered = inds.filter((i) => answers[i.id] !== undefined).length;
          const isOpen = openBlock === b.id;
          return html`<section class=${cls('block', isOpen && 'open')} id=${'b-' + b.id}>
            <button class="block-head" onClick=${() => setOpenBlock(isOpen ? null : b.id)} aria-expanded=${isOpen}>
              <span class="bn">${bi + 1}</span><b>${titleCase(b.name)}</b>
              <span class="bh-r"><em>${answered}/${inds.length}</em><${ScorePill} v=${scores.blocks[b.id]} />${Icon(isOpen ? 'up' : 'down')}</span>
            </button>
            ${isOpen ? html`<div class="block-body">${groupBySub(inds).map(([sub, list]) => html`
              ${sub ? html`<h4 class="subsec">${sub}</h4>` : null}
              ${list.map((ind) => html`<${IndicatorInput} ind=${ind} value=${answers[ind.id]} onChange=${(v) => setA(ind.id, v)} />`)}`)}
              ${bi < structure.blocks.length - 1 ? html`<button class="btn ghost block-next" onClick=${() => { setOpenBlock(structure.blocks[bi + 1].id); setTimeout(() => document.getElementById('b-' + structure.blocks[bi + 1].id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }}>${titleCase(structure.blocks[bi + 1].name)} ${Icon('arrowRight', 16)}</button>` : null}
            </div>` : null}
          </section>`;
        })}
        <section class="card ai-card">
          <div class="card-head"><h2>${Icon('sparkle')} ${t('aiValTitle')}</h2>
            <button class=${'btn ' + (texts.ai_summary ? '' : 'primary')} disabled=${ai.state === 'loading'} onClick=${genAI}>${Icon('sparkle', 16)} ${texts.ai_summary ? t('aiValRegen') : t('aiValGen')}</button></div>
          <p class="muted small">${t('aiValHint')}</p>
          ${ai.state === 'loading' ? html`<div class="ai-loading"><span class="spinner"></span>${t('aiValLoading')}</div>` : null}
          ${ai.state === 'error' ? html`<p class="form-msg">${t('aiValError')}</p>` : null}
          ${texts.ai_summary || ai.state === 'done' ? html`<textarea class="ai-text" rows="8" value=${texts.ai_summary} onInput=${(e) => setTexts({ ...texts, ai_summary: e.target.value })}></textarea>` : null}
          ${ai.objectives.length ? html`<div class="ai-obj"><b>${t('aiObjectives')}</b><ul>${ai.objectives.map((o) => html`<li>${o}</li>`)}</ul><button class="btn sm" onClick=${createObjectives}>${Icon('target', 16)} ${t('createObjectives')}</button></div>` : null}
        </section>
        <section class="card texts">
          <div class="card-head"><h2>${t('moreNotes')}</h2><div class="btn-row"><button class="btn sm" onClick=${suggest}>${Icon('target', 16)} ${t('strengths')} / ${t('improvements')}</button></div></div>
          <div class="row2">
            <${Field} label=${t('strengths')}><textarea rows="3" value=${texts.strengths} onInput=${(e) => setTexts({ ...texts, strengths: e.target.value })}></textarea></${Field}>
            <${Field} label=${t('improvements')}><textarea rows="3" value=${texts.improvements} onInput=${(e) => setTexts({ ...texts, improvements: e.target.value })}></textarea></${Field}>
          </div>
          <${Field} label=${t('observations')}><textarea rows="3" value=${texts.observations} onInput=${(e) => setTexts({ ...texts, observations: e.target.value })}></textarea></${Field}>
          <${Field} label=${t('finalAssessment')}><textarea rows="2" value=${texts.final_assessment} onInput=${(e) => setTexts({ ...texts, final_assessment: e.target.value })}></textarea></${Field}>
          <${Field} label=${t('internalNotes')}><textarea rows="2" class="internal" value=${texts.internal_notes} onInput=${(e) => setTexts({ ...texts, internal_notes: e.target.value })}></textarea></${Field}>
          <button class="btn sm" onClick=${() => setObjOpen(true)}>${Icon('target', 16)} ${t('newObjective')}</button>
        </section>
      </div>
      <aside class=${cls('eval-side', showResult && 'show')}>
        <div class="side-card">
          <div class="score-big"><span>${t('overall')}</span><b style=${`color:${scoreColor(scores.overall)}`}>${fmtScore(scores.overall)}</b><small>/ 10</small></div>
          <${Radar} axes=${axes} series=${series} size=${300} />
          ${prev ? html`<${Legend} series=${series} />` : null}
          <ul class="block-scores">${structure.blocks.map((b) => html`<li><span>${titleCase(b.name)}</span><${ScorePill} v=${scores.blocks[b.id]} /></li>`)}</ul>
        </div>
      </aside>
    </div>
    <footer class="eval-foot">
      <button class="btn ghost mob-only" onClick=${() => setShowResult(!showResult)}>${Icon('radar')} ${t('viewResult')}</button>
      <div class="grow"></div>
      <button class="btn primary big-save" onClick=${saveFinal}>${Icon('check')} ${t('save')}</button>
    </footer>
    ${objOpen ? html`<${ObjectiveForm} o=${{ status: 'pending', progress: 0, evaluation_id: ev.id }} onClose=${() => setObjOpen(false)} onSave=${async (o) => { await q(sb.from('objectives').insert({ title: o.title, description: o.description || null, status: o.status, progress: +o.progress || 0, due_date: o.due_date || null, player_id: player.id, evaluation_id: ev.id, created_by: me().id, needs_review: !isManager() })); toast(t('saved')); setObjOpen(false); }} />` : null}
  </div>`;
}

function groupBySub(inds) { const m = new Map(); for (const i of inds) { const k = i.subsection || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(i); } return [...m.entries()]; }

const LV_COLORS = ['var(--lv1)', 'var(--lv2)', 'var(--lv3)', 'var(--lv4)'];
function lvColor(ind, v) { const n = normalize(ind, v); if (n === null) return 'var(--muted)'; return scoreColor(n); }

export function IndicatorInput({ ind, value, onChange }) {
  const has = value !== undefined && value !== null && value !== '';
  return html`<div class=${cls('ind', has && 'answered', ind.required && 'req')}>
    <div class="ind-head"><b>${titleCase(ind.name)}</b>${ind.required ? html`<i class="req-dot" title=${t('required')}>*</i>` : null}${ind.description ? html`<small>${ind.description}</small>` : null}
      ${has && ind.type !== 'text' ? html`<button class="ind-clear" onClick=${() => onChange(null)} aria-label=${t('notEvaluated')}>${Icon('x', 14)}</button>` : null}</div>
    ${ind.type === 'rubric' ? html`<div class=${'levels n' + (ind.levels?.length || 4)}>${(ind.levels || []).map((l, i) => html`<button type="button" class=${cls('lvl', +value === +l.value && 'on')} style=${`--c:${lvColor(ind, l.value)}`} onClick=${() => onChange(+value === +l.value ? null : +l.value)} aria-pressed=${+value === +l.value}>
        <span class="lvl-n">${l.value}</span><span class="lvl-t">${l.label}</span></button>`)}</div>` : null}
    ${ind.type === 'scale' ? html`<div class="scale">${Array.from({ length: (ind.max ?? 10) - (ind.min ?? 1) + 1 }, (_, k) => (ind.min ?? 1) + k).map((n) => html`<button type="button" class=${cls('sc', +value === n && 'on')} style=${`--c:${lvColor(ind, n)}`} onClick=${() => onChange(+value === n ? null : n)}>${n}</button>`)}</div>
      ${ind.labels && value !== undefined && ind.labels[value] ? html`<small class="muted">${ind.labels[value]}</small>` : null}` : null}
    ${ind.type === 'choice' ? html`<div class="choices">${(ind.options || []).map((o) => html`<button type="button" class=${cls('chip', String(value) === String(o.value) && 'on')} onClick=${() => onChange(String(value) === String(o.value) ? null : o.value)}>${o.label}</button>`)}</div>` : null}
    ${ind.type === 'check' ? html`<div class="choices"><button type="button" class=${cls('chip', value === true && 'on')} onClick=${() => onChange(value === true ? null : true)}>${Icon('check', 14)} ${t('yes')}</button><button type="button" class=${cls('chip', value === false && 'on')} onClick=${() => onChange(value === false ? null : false)}>${t('no')}</button></div>` : null}
    ${ind.type === 'text' ? html`<input value=${value || ''} maxlength="280" onInput=${(e) => onChange(e.target.value)} />` : null}
  </div>`;
}

