import { html, useState, useEffect, sb, q, t, toast, useRefs, loadRefs, useAsync, Loading, Modal, Field, Select, Icon, Empty, fmtDate, me, go, posLabel, cls, uid, titleCase, logAction, downloadFile } from '../lib.js';
import { POSITIONS } from '../i18n.js';
import { IndicatorInput } from './evaluate.js';

export function TemplatesView() {
  const [st, reload] = useAsync(() => q(sb.from('templates').select('*, template_versions(id, version, published, created_at)').order('name')), []);
  const refs = useRefs();
  const [creating, setCreating] = useState(false);
  if (st.loading || !refs) return html`<${Loading} />`;
  const create = async (name) => {
    const tp = await q(sb.from('templates').insert({ name, created_by: me().id }).select('id').single());
    await q(sb.from('template_versions').insert({ template_id: tp.id, version: 1, published: true, structure: { blocks: [{ id: uid(), name: 'BLOC 1', weight: 1, indicators: [] }] }, created_by: me().id }));
    await loadRefs(true); go('/templates/' + tp.id);
  };
  const duplicate = async (tp) => {
    const v = tp.template_versions.sort((a, b) => b.version - a.version)[0];
    const full = await q(sb.from('template_versions').select('structure').eq('id', v.id).single());
    const n = await q(sb.from('templates').insert({ name: tp.name + ' (còpia)', description: tp.description, category_ids: tp.category_ids, created_by: me().id }).select('id').single());
    await q(sb.from('template_versions').insert({ template_id: n.id, version: 1, published: true, structure: full.structure, created_by: me().id }));
    await loadRefs(true); reload();
  };
  const toggle = async (tp) => { await q(sb.from('templates').update({ active: !tp.active }).eq('id', tp.id)); await loadRefs(true); reload(); };
  return html`<div class="page">
    <div class="page-head"><h1>${t('templates')}</h1><button class="btn primary" onClick=${() => setCreating(true)}>${Icon('plus')} ${t('newTemplate')}</button></div>
    <div class="team-grid">${st.data.map((tp) => { const v = [...tp.template_versions].sort((a, b) => b.version - a.version)[0]; return html`<div class=${cls('team-card', !tp.active && 'arch')}>
      <div class="tc-top"><span class="cat-tag">${t('version')} ${v?.version || 1} · ${t('type_' + (tp.player_type || 'player'))}</span><span class=${'badge ' + (tp.active ? 'st-validated' : 'st-draft')}>${tp.active ? t('active') : t('inactive')}</span></div>
      <h3>${tp.name}</h3><p class="muted">${tp.description || ''}</p>
      <p class="muted small">${(tp.category_ids || []).map((c) => refs.categories.find((x) => x.id === c)?.name).filter(Boolean).join(' · ')}</p>
      <div class="btn-row"><a class="btn sm primary" href=${'#/templates/' + tp.id}>${Icon('edit', 16)} ${t('edit')}</a><button class="btn sm" onClick=${() => duplicate(tp)}>${Icon('copy', 16)} ${t('duplicate')}</button><button class="btn sm ghost" onClick=${() => toggle(tp)}>${tp.active ? t('deactivate') : t('activate')}</button></div>
    </div>`; })}</div>
    ${creating ? html`<${NameModal} title=${t('newTemplate')} onClose=${() => setCreating(false)} onSave=${create} />` : null}
  </div>`;
}
function NameModal({ title, onClose, onSave }) {
  const [n, setN] = useState('');
  return html`<${Modal} title=${title} onClose=${onClose}><form class="form" onSubmit=${(e) => { e.preventDefault(); onSave(n); }}><${Field} label=${t('name')}><input value=${n} onInput=${(e) => setN(e.target.value)} required autofocus /></${Field}><div class="form-actions"><button class="btn primary">${t('create')}</button></div></form></${Modal}>`;
}

export function TemplateEditor({ id }) {
  const refs = useRefs();
  const [st, reload] = useAsync(async () => {
    const tp = await q(sb.from('templates').select('*, template_versions(id, version, published, structure, created_at)').eq('id', id).single());
    tp.template_versions.sort((a, b) => b.version - a.version);
    const v = tp.template_versions[0];
    const { count } = await sb.from('evaluations').select('id', { count: 'exact', head: true }).eq('template_version_id', v.id);
    return { tp, v, used: count || 0 };
  }, [id]);
  const [meta, setMeta] = useState(null); const [s, setS] = useState(null); const [openInd, setOpenInd] = useState(null); const [preview, setPreview] = useState(false); const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { if (st.data) { setMeta({ name: st.data.tp.name, description: st.data.tp.description || '', category_ids: st.data.tp.category_ids || [], player_type: st.data.tp.player_type || 'player' }); setS(JSON.parse(JSON.stringify(st.data.v.structure))); setDirty(false); } }, [st.data]);
  useEffect(() => { const f = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  if (!refs || !st.data || !s || !meta) return html`<${Loading} />`;
  const { tp, v, used } = st.data;
  const upd = (fn) => { const n = JSON.parse(JSON.stringify(s)); fn(n); setS(n); setDirty(true); };
  const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
  const save = async (asNew) => {
    // validació
    for (const b of s.blocks) { if (!b.name.trim()) return toast(t('block') + ': ' + t('name'), 'error'); for (const i of b.indicators) if (!i.name.trim()) return toast(t('indicators') + ': ' + t('name'), 'error'); }
    setBusy(true);
    try {
      await q(sb.from('templates').update({ name: meta.name, description: meta.description || null, category_ids: meta.category_ids, player_type: meta.player_type }).eq('id', id));
      if (asNew || used > 0) {
        await q(sb.from('template_versions').insert({ template_id: id, version: v.version + 1, structure: s, published: true, created_by: me().id }));
        logAction('template_new_version', 'template', id, { version: v.version + 1 });
      } else await q(sb.from('template_versions').update({ structure: s }).eq('id', v.id));
      toast(t('saved')); await loadRefs(true); setDirty(false); reload();
    } finally { setBusy(false); }
  };
  const newInd = () => ({ id: uid(), name: '', type: 'rubric', required: true, weight: 1, min: 1, max: 4, levels: [1, 2, 3, 4].map((n) => ({ value: n, label: '' })), positions: [] });
  return html`<div class="page">
    <a class="crumb" href="#/templates">${Icon('back', 16)} ${t('templates')}</a>
    <div class="page-head"><div><h1>${meta.name}</h1><p class="muted">${t('version')} ${v.version} · ${fmtDate(v.created_at)} · ${used} ${t('nav_reports').toLowerCase()}</p></div>
      <div class="btn-row"><button class="btn" onClick=${() => setPreview(!preview)}>${Icon('eye')} ${t('preview2')}</button>
        <button class="btn" onClick=${() => downloadFile(meta.name.replace(/\s+/g, '_') + '_v' + v.version + '.json', JSON.stringify(s, null, 2), 'application/json')}>${Icon('download')} JSON</button>
        ${used === 0 ? html`<button class="btn" disabled=${busy} onClick=${() => save(true)}>${t('publishVersion')}</button>` : null}
        <button class="btn primary" disabled=${busy || !dirty} onClick=${() => save(false)}>${Icon('check')} ${used > 0 ? t('publishVersion') : t('saveVersion')}</button></div></div>
    ${used > 0 ? html`<div class="alert info">${Icon('lock')} ${t('versionLocked')}</div>` : null}
    <section class="card">
      <div class="row2"><${Field} label=${t('name')}><input value=${meta.name} onInput=${(e) => { setMeta({ ...meta, name: e.target.value }); setDirty(true); }} /></${Field}>
        <${Field} label=${t('description')}><input value=${meta.description} onInput=${(e) => { setMeta({ ...meta, description: e.target.value }); setDirty(true); }} /></${Field}></div>
      <div class="field"><span>${t('templateFor')}</span><div class="seg">${['player', 'goalkeeper'].map((k) => html`<button type="button" class=${cls('seg-btn', meta.player_type === k && 'on')} onClick=${() => { setMeta({ ...meta, player_type: k }); setDirty(true); }}>${t('type_' + k)}</button>`)}</div></div>
      <div class="field"><span>${t('templateCategories')}</span><div class="chips">${refs.categories.map((c) => html`<button type="button" class=${cls('chip', meta.category_ids.includes(c.id) && 'on')} onClick=${() => { const set = new Set(meta.category_ids); set.has(c.id) ? set.delete(c.id) : set.add(c.id); setMeta({ ...meta, category_ids: [...set] }); setDirty(true); }}>${c.name}</button>`)}</div></div>
    </section>
    <section class="card">
      <h2>${Icon('radar')} ${t('radarAxes')}</h2>
      <p class="muted small">${t('radarHelp')}</p>
      <div class="radar-axes">${(s.radar || []).map((r, ri) => html`<div class="lv-edit"><span class="bn">${ri + 1}</span><input value=${r.name} onInput=${(e) => upd((n) => { n.radar[ri].name = e.target.value; })} /><small class="muted nowrap">${s.blocks.reduce((a, b) => a + b.indicators.filter((i) => i.radar === r.id).length, 0)} ${t('indicators').toLowerCase()}</small><button class="icon-btn danger" onClick=${() => upd((n) => { const id = n.radar[ri].id; n.radar.splice(ri, 1); n.blocks.forEach((b) => b.indicators.forEach((i) => { if (i.radar === id) delete i.radar; })); })}>${Icon('x', 16)}</button></div>`)}</div>
      <button class="btn sm" onClick=${() => upd((n) => { n.radar = n.radar || []; n.radar.push({ id: 'r' + uid(), name: '' }); })}>${Icon('plus', 16)} ${t('addAxis')}</button>
      ${(s.radar || []).length && (s.radar || []).length < 3 ? html`<p class="form-msg">${t('radarMin')}</p>` : null}
    </section>
    ${preview ? html`<section class="card"><h2>${t('preview2')}</h2>${s.blocks.map((b) => html`<h3>${titleCase(b.name)}</h3>${b.indicators.map((i) => html`<${IndicatorInput} ind=${i} value=${undefined} onChange=${() => {}} />`)}`)}</section>` : null}
    ${s.blocks.map((b, bi) => html`<section class="card builder-block">
      <div class="bb-head">
        <span class="bn">${bi + 1}</span>
        <input class="bb-name" value=${b.name} placeholder=${t('block')} onInput=${(e) => upd((n) => { n.blocks[bi].name = e.target.value; })} />
        <label class="mini">${t('weight')}<input type="number" min="0" step="0.5" value=${b.weight ?? 1} onInput=${(e) => upd((n) => { n.blocks[bi].weight = +e.target.value; })} /></label>
        <button class="icon-btn" onClick=${() => upd((n) => move(n.blocks, bi, -1))} title=${t('up')}>${Icon('up')}</button>
        <button class="icon-btn" onClick=${() => upd((n) => move(n.blocks, bi, 1))} title=${t('down')}>${Icon('down')}</button>
        <button class="icon-btn danger" onClick=${() => confirm(t('confirmDelete')) && upd((n) => n.blocks.splice(bi, 1))} title=${t('delete')}>${Icon('trash')}</button>
      </div>
      <div class="bb-inds">${b.indicators.map((ind, ii) => { const open = openInd === ind.id; return html`<div class=${cls('bi', open && 'open')}>
        <div class="bi-head" onClick=${() => setOpenInd(open ? null : ind.id)}>
          <b>${ind.name || '—'}</b><small>${t('type_' + ind.type)}${ind.required ? ' · *' : ''}${ind.weight !== 1 ? ' · ×' + ind.weight : ''}${ind.positions?.length ? ' · ' + ind.positions.map(posLabel).join(', ') : ''}${ind.subsection ? ' · ' + ind.subsection : ''}${ind.radar ? ' · ◎ ' + ((s.radar || []).find((r) => r.id === ind.radar)?.name || '') : ''}</small>
          <span class="grow"></span>
          <button class="icon-btn" onClick=${(e) => { e.stopPropagation(); upd((n) => move(n.blocks[bi].indicators, ii, -1)); }}>${Icon('up', 16)}</button>
          <button class="icon-btn" onClick=${(e) => { e.stopPropagation(); upd((n) => move(n.blocks[bi].indicators, ii, 1)); }}>${Icon('down', 16)}</button>
          <button class="icon-btn danger" onClick=${(e) => { e.stopPropagation(); confirm(t('confirmDelete')) && upd((n) => n.blocks[bi].indicators.splice(ii, 1)); }}>${Icon('trash', 16)}</button>
        </div>
        ${open ? html`<${IndEditor} ind=${ind} refs=${refs} radar=${s.radar || []} onChange=${(fn) => upd((n) => fn(n.blocks[bi].indicators[ii]))} />` : null}
      </div>`; })}</div>
      <button class="btn sm" onClick=${() => { const ni = newInd(); upd((n) => n.blocks[bi].indicators.push(ni)); setOpenInd(ni.id); }}>${Icon('plus', 16)} ${t('addIndicator')}</button>
    </section>`)}
    <button class="btn" onClick=${() => upd((n) => n.blocks.push({ id: uid(), name: '', weight: 1, indicators: [] }))}>${Icon('plus')} ${t('addBlock')}</button>
  </div>`;
}

function IndEditor({ ind, refs, radar, onChange }) {
  const set = (k, v) => onChange((x) => { x[k] = v; });
  const setType = (tp) => onChange((x) => {
    x.type = tp;
    if (tp === 'rubric' && !x.levels?.length) x.levels = [1, 2, 3, 4].map((n) => ({ value: n, label: '' }));
    if (tp === 'scale') { x.min = x.min ?? 1; x.max = x.max && x.max > 4 ? x.max : 10; }
    if (tp === 'choice' && !x.options?.length) x.options = [{ label: '', value: 1 }, { label: '', value: 2 }, { label: '', value: 3 }];
    if (tp === 'text') x.required = false;
  });
  return html`<div class="ind-editor">
    <div class="row2"><${Field} label=${t('name')}><input value=${ind.name} onInput=${(e) => set('name', e.target.value)} /></${Field}>
      <${Field} label=${t('type')}><${Select} value=${ind.type} onChange=${setType} options=${['rubric', 'scale', 'choice', 'check', 'text'].map((x) => ({ value: x, label: t('type_' + x) }))} /></${Field}></div>
    <div class="row3"><${Field} label=${t('subsection')} hint=${t('optional')}><input value=${ind.subsection || ''} onInput=${(e) => set('subsection', e.target.value || undefined)} /></${Field}>
      <${Field} label=${t('weight')}><input type="number" min="0" step="0.5" value=${ind.weight ?? 1} onInput=${(e) => set('weight', +e.target.value)} /></${Field}>
      <label class="check pad"><input type="checkbox" checked=${!!ind.required} onChange=${(e) => set('required', e.target.checked)} /> ${t('required')}</label></div>
    <${Field} label=${t('description')} hint=${t('optional')}><input value=${ind.description || ''} onInput=${(e) => set('description', e.target.value || undefined)} /></${Field}>
    ${radar.length ? html`<${Field} label=${t('radarAxis')}><${Select} value=${ind.radar} onChange=${(v) => set('radar', v || undefined)} placeholder="—" options=${radar.map((r) => ({ value: r.id, label: r.name || '—' }))} /></${Field}>` : null}
    ${ind.type === 'rubric' ? html`<div class="field"><span>${t('levels')}</span>${(ind.levels || []).map((l, k) => html`<div class="lv-edit"><input type="number" class="num-in" value=${l.value} onInput=${(e) => onChange((x) => { x.levels[k].value = +e.target.value; })} /><textarea rows="2" value=${l.label} onInput=${(e) => onChange((x) => { x.levels[k].label = e.target.value; })}></textarea><button class="icon-btn" onClick=${() => onChange((x) => x.levels.splice(k, 1))}>${Icon('x', 16)}</button></div>`)}
      <button class="btn sm ghost" onClick=${() => onChange((x) => x.levels.push({ value: (x.levels.at(-1)?.value || 0) + 1, label: '' }))}>${Icon('plus', 14)} ${t('addLevel')}</button></div>` : null}
    ${ind.type === 'scale' ? html`<div class="row2"><${Field} label=${t('min')}><input type="number" value=${ind.min ?? 1} onInput=${(e) => set('min', +e.target.value)} /></${Field}><${Field} label=${t('max')}><input type="number" value=${ind.max ?? 10} onInput=${(e) => set('max', +e.target.value)} /></${Field}></div>` : null}
    ${ind.type === 'choice' ? html`<div class="field"><span>${t('options')}</span>${(ind.options || []).map((o, k) => html`<div class="lv-edit"><input value=${o.label} placeholder=${t('name')} onInput=${(e) => onChange((x) => { x.options[k].label = e.target.value; })} /><input type="number" class="num-in" value=${o.value} title=${t('score')} onInput=${(e) => onChange((x) => { x.options[k].value = +e.target.value; })} /><button class="icon-btn" onClick=${() => onChange((x) => x.options.splice(k, 1))}>${Icon('x', 16)}</button></div>`)}
      <button class="btn sm ghost" onClick=${() => onChange((x) => x.options.push({ label: '', value: (x.options.length || 0) + 1 }))}>${Icon('plus', 14)} ${t('addOption')}</button></div>` : null}
    <div class="field"><span>${t('onlyPositions')} <small class="muted">(${t('optional')})</small></span><div class="chips">${Object.keys(POSITIONS).map((k) => html`<button type="button" class=${cls('chip', ind.positions?.includes(k) && 'on')} onClick=${() => onChange((x) => { const s = new Set(x.positions || []); s.has(k) ? s.delete(k) : s.add(k); x.positions = [...s]; })}>${posLabel(k)}</button>`)}</div></div>
    <div class="field"><span>${t('onlyCategories')} <small class="muted">(${t('optional')})</small></span><div class="chips">${refs.categories.map((c) => html`<button type="button" class=${cls('chip', ind.categories?.includes(c.id) && 'on')} onClick=${() => onChange((x) => { const s = new Set(x.categories || []); s.has(c.id) ? s.delete(c.id) : s.add(c.id); x.categories = [...s]; })}>${c.name}</button>`)}</div></div>
  </div>`;
}
