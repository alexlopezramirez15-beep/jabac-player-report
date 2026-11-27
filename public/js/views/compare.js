import { html, useState, useMemo, sb, q, t, useRefs, useAsync, Loading, Select, Icon, PlayerPhoto, Empty, fullName, fmtDate, getVersion, Radar, Legend, axesFor, ScorePill, cls, titleCase, normalize, teamAverage, fmtScore, latestVersion, SERIES_COLORS, LineChart } from '../lib.js';

const COLORS = ['#111111', '#c8102e', '#2f6fb3', '#1f8a5b'];

export function CompareView({ q: qs }) {
  const refs = useRefs();
  const [tplId, setTplId] = useState(null);
  const [period, setPeriod] = useState(null);
  const [sel, setSel] = useState(qs.players ? qs.players.split(',') : []);
  const [search, setSearch] = useState(''); const [withTeam, setWithTeam] = useState(true);
  const tpl = refs && (refs.templates.find((x) => x.id === tplId) || refs.templates.find((x) => x.active));
  const [st] = useAsync(async () => {
    if (!tpl) return null;
    const vids = tpl.template_versions.map((v) => v.id);
    const evals = await q(sb.from('evaluations').select('id, player_id, team_id, scores, overall, answers, eval_date, period_id, template_version_id, players(id, first_name, last_name, photo_path, main_position), teams(name), eval_periods(name)').in('template_version_id', vids).eq('author_role', 'coach').in('status', ['submitted', 'validated']).order('eval_date'));
    const ver = await getVersion(latestVersion(tpl).id);
    return { evals, ver };
  }, [tpl?.id]);
  if (!refs || !st.data && st.loading) return html`<${Loading} />`;
  const data = st.data;
  const evals = (data?.evals || []).filter((e) => !period || e.period_id === period);
  const latestBy = evals.reduce((m, e) => { m[e.player_id] = e; return m; }, {});
  const candidates = Object.values(latestBy).filter((e) => !search || fullName(e.players).toLowerCase().includes(search.toLowerCase()));
  const chosen = sel.map((id) => latestBy[id]).filter(Boolean);
  const structure = data?.ver?.structure; const axes = axesFor(structure);
  const team0 = chosen[0]?.team_id;
  const teamEvals = team0 ? Object.values(evals.filter((e) => e.team_id === team0).reduce((m, e) => { m[e.player_id] = e; return m; }, {})) : [];
  const series = [...chosen.map((e, i) => ({ name: fullName(e.players), values: e.scores, color: COLORS[i] })), withTeam && teamEvals.length > 1 && { name: t('teamAverage') + ' · ' + (chosen[0]?.teams?.name || ''), values: teamAverage(teamEvals, axes.map((a) => a.id)), color: '#9aa0a8', dash: '4 3' }].filter(Boolean);
  const inds = structure ? structure.blocks.flatMap((b) => b.indicators.filter((i) => i.type !== 'text').map((i) => ({ ...i, block: b }))) : [];
  const toggle = (id) => setSel((s) => s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? s : [...s, id]);
  // fortaleses diferencials: indicador on el jugador supera la mitjana de la resta en >= 1.5 punts
  const diff = chosen.map((e) => {
    const others = chosen.filter((o) => o !== e);
    const items = inds.map((ind) => { const v = normalize(ind, e.answers?.[ind.id]); const ov = others.map((o) => normalize(ind, o.answers?.[ind.id])).filter((x) => x !== null); if (v === null || !ov.length) return null; return { ind, d: v - ov.reduce((a, b) => a + b, 0) / ov.length }; }).filter(Boolean);
    return { e, plus: items.filter((x) => x.d >= 1.5).sort((a, b) => b.d - a.d).slice(0, 4), minus: items.filter((x) => x.d <= -1.5).sort((a, b) => a.d - b.d).slice(0, 4) };
  });
  return html`<div class="page">
    <div class="page-head"><div><p class="eyebrow">${Icon('lock', 12)} ${t('internalUse')}</p><h1>${t('compareTitle')}</h1></div></div>
    <div class="filters">
      <${Select} value=${tpl?.id} onChange=${(v) => { setTplId(v); setSel([]); }} options=${refs.templates.map((x) => ({ value: x.id, label: x.name }))} />
      <${Select} value=${period} onChange=${setPeriod} placeholder=${t('period') + ': ' + t('latestRadar')} options=${refs.periods.map((p) => ({ value: p.id, label: p.name }))} />
      <label class="check"><input type="checkbox" checked=${withTeam} onChange=${(e) => setWithTeam(e.target.checked)} /> ${t('teamAverage')}</label>
    </div>
    <div class="compare-layout">
      <section class="card picker">
        <p class="muted small">${t('comparePick')}</p>
        <input type="search" placeholder=${t('search')} value=${search} onInput=${(e) => setSearch(e.target.value)} />
        ${st.loading ? html`<${Loading} />` : candidates.length ? html`<ul class="pick-list">${candidates.map((e) => { const i = sel.indexOf(e.player_id); return html`<li><button class=${cls('pick-row', i >= 0 && 'on')} onClick=${() => toggle(e.player_id)} style=${i >= 0 ? `--c:${COLORS[i]}` : ''}>
          <${PlayerPhoto} player=${e.players} size=${30} /><span><b>${fullName(e.players)}</b><small>${e.teams?.name || ''} · ${fmtDate(e.eval_date)}</small></span><${ScorePill} v=${e.overall} /></button></li>`; })}</ul>` : html`<${Empty} text=${t('noEvaluations')} />`}
      </section>
      <div class="stack">
        ${chosen.length ? html`
          <section class="card"><${Legend} series=${series} /><${Radar} axes=${axes} series=${series} showValues=${chosen.length === 1} size=${380} />
            <div class="cmp-blocks"><table class="table compact"><thead><tr><th></th>${chosen.map((e, i) => html`<th class="num" style=${`color:${COLORS[i]}`}>${e.players.first_name}</th>`)}</tr></thead>
              <tbody>${axes.map((a) => { const vals = chosen.map((e) => e.scores?.[a.id] ?? null); const mx = Math.max(...vals.filter((v) => v !== null)); return html`<tr><td>${a.label}</td>${vals.map((v) => html`<td class=${cls('num', v === mx && chosen.length > 1 && 'best')}>${fmtScore(v)}</td>`)}</tr>`; })}
              <tr class="avg-row"><td><b>${t('overall')}</b></td>${chosen.map((e) => html`<td class="num"><b>${fmtScore(e.overall)}</b></td>`)}</tr></tbody></table></div></section>
          ${chosen.length > 1 ? html`<section class="card"><h2>${t('differential')}</h2><div class="diff-grid">${diff.map((d, i) => html`<div class="diff" style=${`--c:${COLORS[i]}`}><h3>${fullName(d.e.players)}</h3>
            <p class="pos">${d.plus.length ? d.plus.map((x) => titleCase(x.ind.name)).join(' · ') : '—'}</p><p class="neg">${d.minus.length ? d.minus.map((x) => titleCase(x.ind.name)).join(' · ') : '—'}</p></div>`)}</div>
            <p class="muted small"><span class="pos">■ ${t('strengths')}</span> · <span class="neg">■ ${t('improvements')}</span></p></section>` : null}
          <section class="card flush"><div class="card-head pad"><h2>${t('byIndicator')}</h2></div><div class="table-wrap"><table class="table compact">
            <thead><tr><th>${t('indicators')}</th>${chosen.map((e, i) => html`<th class="num" style=${`color:${COLORS[i]}`}>${e.players.first_name}</th>`)}</tr></thead>
            <tbody>${structure.blocks.map((b) => html`<tr class="grp"><td colspan=${chosen.length + 1}>${titleCase(b.name)}</td></tr>${b.indicators.filter((i) => i.type !== 'text').map((ind) => { const vals = chosen.map((e) => e.answers?.[ind.id]); const nv = vals.map((v) => normalize(ind, v)); const mx = Math.max(...nv.filter((v) => v !== null)); return html`<tr><td>${titleCase(ind.name)}</td>${vals.map((v, k) => html`<td class=${cls('num', nv[k] === mx && chosen.length > 1 && 'best')}>${v === undefined ? '—' : String(v === true ? '✓' : v === false ? '✗' : v)}</td>`)}</tr>`; })}`)}</tbody></table></div></section>
          <${Evolution} chosen=${chosen} all=${data.evals} axes=${axes} />
        ` : html`<section class="card"><${Empty} text=${t('comparePick')} /></section>`}
      </div>
    </div>
  </div>`;
}

function Evolution({ chosen, all }) {
  const per = chosen.map((e) => all.filter((x) => x.player_id === e.player_id));
  const n = Math.max(...per.map((p) => p.length));
  if (n < 2) return null;
  const labels = Array.from({ length: n }, (_, i) => '#' + (i + 1));
  const series = chosen.map((e, i) => ({ name: fullName(e.players), color: COLORS[i], values: labels.map((_, k) => per[i][k]?.overall ?? null) }));
  return html`<section class="card"><h2>${t('evolution')}</h2><${Legend} series=${series} /><${LineChart} labels=${labels} series=${series} /></section>`;
}
