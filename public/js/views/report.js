import { html, useState, useEffect, sb, q, t, toast, downloadFile, useAsync, Loading, Icon, PlayerPhoto, fmtDate, fullName, age, posLabel, getVersion, Radar, Legend, LineChart, axesFor, ScorePill, titleCase, answerLabel, indicatorApplies, normalize, teamAverage, fmtScore, scoreColor, strengthsAndImprovements, isCoach, logAction } from '../lib.js';
import { CLUB_NAME } from '../config.js';
import { LevelDots } from './evaluation.js';

// Ajusta les pàgines A4 a l'amplada de la pantalla (mòbil/tauleta)
function useFit() {
  useEffect(() => {
    const f = () => { const w = Math.min(window.innerWidth, document.documentElement.clientWidth || 9999); const fit = Math.min(1, (w - 16) / 794); document.documentElement.style.setProperty('--fit', fit.toFixed(4)); };
    f(); addEventListener('resize', f); return () => { removeEventListener('resize', f); document.documentElement.style.removeProperty('--fit'); };
  }, []);
}

// Genera un PDF A4 real (no depèn de la impressió del navegador, que al mòbil descol·loca el disseny)
async function buildPdf(fileName, setBusy) {
  setBusy(true);
  const root = document.querySelector('.print-root');
  root.classList.add('capturing');
  try {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm'),
      import('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/+esm'),
    ]);
    await document.fonts?.ready;
    await new Promise((r) => setTimeout(r, 120));
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    const pages = [...root.querySelectorAll('.a4')];
    let first = true;
    for (const el of pages) {
      const canvas = await html2canvas(el, { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false, windowWidth: 1100 });
      const pxPerMm = canvas.width / 210; const pageH = Math.round(297 * pxPerMm);
      const hMm = canvas.height / pxPerMm;
      if (hMm <= 297 * 1.25) { // una mica més llarga que un A4: s'encaixa reduint-la, sense partir-la
        const scale = Math.min(1, 297 / hMm); const w = 210 * scale;
        if (!first) pdf.addPage(); first = false;
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (210 - w) / 2, 0, w, hMm * scale);
        continue;
      }
      for (let y = 0; y < canvas.height - 4; y += pageH) {
        const h = Math.min(pageH, canvas.height - y);
        const slice = document.createElement('canvas'); slice.width = canvas.width; slice.height = h;
        slice.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (!first) pdf.addPage(); first = false;
        pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, h / pxPerMm);
      }
    }
    const blob = pdf.output('blob');
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const file = new File([blob], fileName, { type: 'application/pdf' });
    if (mobile && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: fileName }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    downloadFile(fileName, blob, 'application/pdf');
  } catch (e) { console.error(e); toast(t('error'), 'error'); }
  finally { root.classList.remove('capturing'); setBusy(false); }
}

function PrintBar({ title, fileName }) {
  const [busy, setBusy] = useState(false);
  useFit();
  // ?auto=1 → genera el PDF en obrir la pàgina (botó "Descarregar informe")
  useEffect(() => { if (/[?&]auto=1/.test(location.hash)) { const tm = setTimeout(() => buildPdf(fileName, setBusy), 700); return () => clearTimeout(tm); } }, []);
  return html`<div class="print-bar no-print">
    <button class="btn" onClick=${() => (history.length > 1 ? history.back() : window.close())} aria-label=${t('back')}>${Icon('back')}<span class="hide-sm">${t('back')}</span></button>
    <b>${title}</b><span class="grow"></span>
    <button class="btn hide-sm" onClick=${() => window.print()}>${t('print')}</button>
    <button class="btn primary" disabled=${busy} onClick=${() => buildPdf(fileName, setBusy)}>${busy ? html`<span class="spinner"></span>` : Icon('download')} PDF</button>
    ${busy ? html`<div class="pdf-busy"><span class="spinner"></span>${t('loading')}</div>` : null}</div>`;
}

function Letterhead({ subtitle }) {
  return html`<header class="lh">
    <img src="assets/escut.png" alt="" />
    <div class="lh-t"><b>JABAC PLAYER REPORT</b><span>${CLUB_NAME} · ${subtitle}</span></div>
    <div class="lh-r">${fmtDate(new Date().toISOString())}</div>
  </header>`;
}

export function ReportPrint({ id, mode }) {
  const internal = mode === 'internal' && !isCoach();
  const [st] = useAsync(async () => {
    const ev = await q(sb.from('evaluations').select('*, players(*), teams(id, name, categories(name), seasons(name)), eval_periods(name), author:profiles!evaluations_author_id_fkey(full_name), validator:profiles!evaluations_validated_by_fkey(full_name)').eq('id', id).single());
    const ver = await getVersion(ev.template_version_id);
    const hist = await q(sb.from('evaluations').select('id, scores, overall, eval_date, author_role, template_version_id, eval_periods(name)').eq('player_id', ev.player_id).eq('template_version_id', ev.template_version_id).eq('author_role', ev.author_role).in('status', ['submitted', 'validated']).lte('eval_date', ev.eval_date).order('eval_date'));
    const objectives = await q(sb.from('objectives').select('*').eq('player_id', ev.player_id).order('created_at', { ascending: false }));
    let team = [];
    if (internal && ev.team_id) team = await q(sb.from('evaluations').select('player_id, scores, eval_date').eq('team_id', ev.team_id).eq('template_version_id', ev.template_version_id).eq('author_role', 'coach').in('status', ['submitted', 'validated']).order('eval_date'));
    logAction('report_' + (internal ? 'internal' : 'family'), 'evaluation', id);
    return { ev, ver, hist, objectives, team };
  }, [id, mode]);
  useEffect(() => { document.title = 'Informe · JABAC PLAYER REPORT'; }, []);
  if (st.loading) return html`<${Loading} />`;
  if (!st.data) return html`<p>—</p>`;
  const { ev, ver, hist, objectives, team } = st.data;
  const p = ev.players; const axes = axesFor(ver.structure);
  const prev = hist.filter((h) => h.id !== ev.id).slice(-1)[0];
  const teamLatest = Object.values(team.reduce((m, e) => { m[e.player_id] = e; return m; }, {}));
  const series = [
    { name: fmtDate(ev.eval_date), values: ev.scores, color: '#111' },
    prev && { name: t('prevEval') + ' · ' + fmtDate(prev.eval_date), values: prev.scores, dash: '5 4', color: '#9aa0a8' },
    internal && teamLatest.length > 1 && { name: t('teamAverage'), values: teamAverage(teamLatest, axes.map((a) => a.id)), color: '#2f6fb3', dash: '2 3' },
  ].filter(Boolean);
  const si = strengthsAndImprovements(ver.structure, ev.answers, p, ev.teams?.categories?.id);
  const objs = objectives.filter((o) => o.evaluation_id === ev.id || !['achieved', 'not_achieved'].includes(o.status)).slice(0, 6);
  const evoSeries = [{ name: t('overall'), values: [...hist.map((h) => h.overall)], color: '#111' }, ...ver.structure.blocks.map((b, i) => ({ name: titleCase(b.name), values: hist.map((h) => h.scores?.[b.id] ?? null), color: ['#8a8f98', '#c8102e', '#2f6fb3', '#1f8a5b', '#b7791f'][i % 5], dash: '4 3' }))];
  return html`<div class="print-root">
    <${PrintBar} title=${internal ? t('pdfInternal') : t('pdfFamily')} fileName=${`Informe_${(p.first_name + '_' + (p.last_name || '')).replace(/\s+/g, '_')}_${ev.eval_date}${internal ? '_intern' : ''}.pdf`} />
    <article class="a4">
      <${Letterhead} subtitle=${internal ? t('pdfInternal') : t('reportTitle')} />
      ${internal ? html`<div class="conf-band">${Icon('lock', 12)} ${t('internalUse')} — CONFIDENCIAL</div>` : null}
      <section class="r-id">
        <${PlayerPhoto} player=${p} size=${104} />
        <div class="r-name"><small>${ev.teams?.categories?.name || ''} · ${ev.teams?.name || ''}</small><h1>${p.first_name} <span>${p.last_name}</span></h1>
          <div class="r-facts">
            <div><span>${t('birthDate')}</span><b>${fmtDate(p.birth_date)}</b></div>
            <div><span>${t('mainPosition')}</span><b>${posLabel(p.main_position)}</b></div>
            <div><span>${t('foot')}</span><b>${p.dominant_foot ? t('foot_' + p.dominant_foot) : '—'}</b></div>
            <div><span>${t('season')}</span><b>${ev.teams?.seasons?.name || '—'}</b></div>
            <div><span>${t('period')}</span><b>${ev.eval_periods?.name || '—'}</b></div>
            <div><span>${t('date')}</span><b>${fmtDate(ev.eval_date)}</b></div>
            <div><span>${t('responsibleCoach')}</span><b>${ev.author?.full_name || '—'}</b></div>
            <div><span>${t('template')}</span><b>${ver.templates?.name}</b></div>
          </div></div>
        <div class="r-score"><span>${t('finalAssessment')}</span><b>${fmtScore(ev.overall)}</b><small>/ 10</small></div>
      </section>
      <section class="r-summary">
        <div class="r-radar"><h2>${t('evalSummary')}</h2><${Radar} axes=${axes} series=${series} size=${330} />${series.length > 1 ? html`<${Legend} series=${series} />` : null}</div>
        <div class="r-blocks">
          <h2>${t('blocks')}</h2>
          ${ver.structure.blocks.map((b) => { const v = ev.scores?.[b.id]; return html`<div class="r-bar"><span>${titleCase(b.name)}</span><div><i style=${`width:${(v || 0) * 10}%;background:${scoreColor(v)}`}></i></div><b>${fmtScore(v)}</b></div>`; })}
          <div class="r-two">
            <div><h3>${t('strengths')}</h3>${ev.strengths ? html`<p class="pre">${ev.strengths}</p>` : html`<ul>${si.top.map((x) => html`<li>${titleCase(x.ind.name)}</li>`)}</ul>`}</div>
            <div><h3>${t('improvements')}</h3>${ev.improvements ? html`<p class="pre">${ev.improvements}</p>` : html`<ul>${si.low.map((x) => html`<li>${titleCase(x.ind.name)}</li>`)}</ul>`}</div>
          </div>
        </div>
      </section>
      ${ev.ai_summary ? html`<section class="r-text r-val"><h2>${t('aiValTitle')}</h2><p class="pre">${ev.ai_summary}</p></section>` : null}
      ${ev.observations ? html`<section class="r-text"><h2>${t('observations')}</h2><p class="pre">${ev.observations}</p></section>` : null}
    </article>
    <article class="a4">
      <${Letterhead} subtitle=${fullName(p)} />
      <section><h2>${t('detailed')}</h2>
        <div class="r-detail">${ver.structure.blocks.map((b) => html`<div class="rd-block"><h3>${titleCase(b.name)} <em>${fmtScore(ev.scores?.[b.id])}</em></h3>
          ${b.indicators.filter((i) => indicatorApplies(i, p, null)).map((ind) => { const v = ev.answers?.[ind.id]; const lv = ind.type === 'rubric' ? ind.levels?.find((l) => +l.value === +v) : null; return html`<div class="rd-row">
            <b>${titleCase(ind.name)}</b>${ind.type === 'rubric' && v !== undefined ? html`<${LevelDots} ind=${ind} v=${v} />` : null}
            <span>${lv ? lv.label : answerLabel(ind, v)}</span></div>`; })}
        </div>`)}</div>
      </section>
      ${hist.length > 1 ? html`<section class="r-evo"><h2>${t('evolution')}</h2><${Legend} series=${evoSeries} /><${LineChart} labels=${hist.map((h) => h.eval_periods?.name || fmtDate(h.eval_date))} series=${evoSeries} height=${170} /></section>` : null}
      ${objs.length ? html`<section><h2>${t('objectives')}</h2><table class="r-obj"><tbody>${objs.map((o) => html`<tr><td><b>${o.title}</b>${o.description ? html`<br/><small>${o.description}</small>` : null}</td><td>${t('obj_' + o.status)}</td><td class="num">${o.progress}%</td></tr>`)}</tbody></table></section>` : null}
      ${ev.final_assessment ? html`<section class="r-text"><h2>${t('finalAssessment')}</h2><p class="pre">${ev.final_assessment}</p></section>` : null}
      ${internal && ev.internal_notes ? html`<section class="r-text internal"><h2>${t('internalNotes')}</h2><p class="pre">${ev.internal_notes}</p></section>` : null}
      ${internal && ev.coordinator_comment ? html`<section class="r-text internal"><h2>${t('coordinatorComment')}</h2><p class="pre">${ev.coordinator_comment}</p></section>` : null}
      <footer class="r-sign">
        <div><span>${t('responsibleCoach')}</span><b>${ev.author?.full_name || '—'}</b></div>
        <div><span>${t('coordValidation')}</span><b>${ev.status === 'validated' ? (ev.validator?.full_name || '') + ' · ' + fmtDate(ev.validated_at) : t('pendingValidationShort')}</b></div>
        <div class="r-stamp"><img src="assets/escut.png" alt="" /></div>
      </footer>
      <p class="r-legal">${CLUB_NAME} · Document personal i confidencial. Conté dades d'un/a menor; no es pot difondre sense autorització.</p>
    </article>
  </div>`;
}

export function TeamReportPrint({ id, q: qs }) {
  const [st] = useAsync(async () => {
    const team = await q(sb.from('teams').select('*, categories(name), seasons(name), coordinator:profiles!teams_coordinator_id_fkey(full_name), team_coordinators(profiles(full_name))').eq('id', id).single());
    let eq = sb.from('evaluations').select('player_id, scores, overall, template_version_id, period_id, eval_date, players(first_name,last_name,main_position)').eq('team_id', id).eq('author_role', 'coach').in('status', ['submitted', 'validated']).order('eval_date');
    if (qs.request) eq = eq.eq('request_id', qs.request);
    if (qs.version) eq = eq.eq('template_version_id', qs.version);
    if (qs.period) eq = eq.eq('period_id', qs.period);
    const evals = await q(eq);
    const vid = qs.version || evals[evals.length - 1]?.template_version_id;
    const ver = vid ? await getVersion(vid) : null;
    logAction('report_team', 'team', id);
    return { team, evals: evals.filter((e) => e.template_version_id === vid), ver };
  }, [id]);
  if (st.loading) return html`<${Loading} />`;
  const { team, evals, ver } = st.data;
  const latest = Object.values(evals.reduce((m, e) => { m[e.player_id] = e; return m; }, {})).sort((a, b) => (b.overall || 0) - (a.overall || 0));
  const axes = axesFor(ver?.structure); const avg = teamAverage(latest, axes.map((a) => a.id));
  return html`<div class="print-root"><${PrintBar} title=${t('teamReport')} fileName=${`Informe_equip_${team.name.replace(/\s+/g, '_')}.pdf`} />
    <article class="a4">
      <${Letterhead} subtitle=${t('teamReport')} />
      <div class="conf-band">${Icon('lock', 12)} ${t('internalUse')}</div>
      <section class="r-id team"><div class="r-name"><small>${team.categories?.name || ''} · ${team.seasons?.name || ''}</small><h1>${team.name}</h1><p>${t('coordinators')}: ${(team.team_coordinators || []).map((c) => c.profiles?.full_name).filter(Boolean).join(', ') || team.coordinator?.full_name || '—'} · ${ver?.templates?.name || ''} · ${latest.length} ${t('players').toLowerCase()}</p></div></section>
      ${ver ? html`<section class="r-summary"><div class="r-radar"><h2>${t('teamAverage')}</h2><${Radar} axes=${axes} series=${[{ name: t('teamAverage'), values: avg, color: '#111' }]} size=${320} /></div>
        <div class="r-blocks"><h2>${t('blocks')}</h2>${axes.map((a) => html`<div class="r-bar"><span>${a.label}</span><div><i style=${`width:${(avg[a.id] || 0) * 10}%;background:${scoreColor(avg[a.id])}`}></i></div><b>${fmtScore(avg[a.id])}</b></div>`)}</div></section>
      <section><table class="table compact r-table"><thead><tr><th>${t('player')}</th><th>${t('position')}</th>${axes.map((a) => html`<th class="num">${a.label}</th>`)}<th class="num">${t('overall')}</th></tr></thead>
        <tbody>${latest.map((e) => html`<tr><td>${fullName(e.players)}</td><td>${posLabel(e.players?.main_position)}</td>${axes.map((a) => html`<td class="num">${fmtScore(e.scores?.[a.id])}</td>`)}<td class="num"><b>${fmtScore(e.overall)}</b></td></tr>`)}</tbody></table></section>` : html`<p>${t('noEvaluations')}</p>`}
    </article></div>`;
}
