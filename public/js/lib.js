import { html, render, useState, useEffect, useRef, useMemo, useCallback } from 'https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js';
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { t, getLang, posLabel } from './i18n.js';

export { html, render, useState, useEffect, useRef, useMemo, useCallback, t, getLang, posLabel };

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

// ---------- Estat global mínim ----------
export const store = { profile: null, session: null, listeners: new Set(), cache: {} };
export function setProfile(p) { store.profile = p; store.listeners.forEach((f) => f()); }
export const me = () => store.profile;
export const isAdmin = () => store.profile?.role === 'superadmin';
export const isCoord = () => store.profile?.role === 'coordinator';
export const isCoach = () => store.profile?.role === 'coach';
export const isManager = () => isAdmin() || isCoord();
// pot editar un informe: l'autor mentre no estigui validat; coordinació i direcció sempre
export const canEditEval = (e) => !!e && ((e.author_id === store.profile?.id && ['draft', 'returned', 'submitted'].includes(e.status)) || isManager());
// Elimina el jugador de tota l'app (foto inclosa). Retorna true si s'ha eliminat.
export async function deletePlayerEverywhere(player) {
  if (!confirm(t('deletePlayerConfirm').replace('{name}', `${player.first_name || ''} ${player.last_name || ''}`.trim()))) return false;
  const { data: files } = await sb.storage.from('player-photos').list(player.id);
  if (files?.length) await sb.storage.from('player-photos').remove(files.map((f) => `${player.id}/${f.name}`));
  await q(sb.rpc('delete_player_everywhere', { p_player: player.id }));
  toast(t('playerDeleted')); return true;
}
export const isGkArea = () => !!store.profile?.gk_area;
// coordinadors d'un equip (principal + addicionals)
export const COORD_EMBED = 'team_coordinators(coordinator_id, profiles(id,full_name,email))';
export function teamCoordIds(team) { return [...new Set([team?.coordinator_id, ...(team?.team_coordinators || []).map((c) => c.coordinator_id)].filter(Boolean))]; }
export function coordNames(team) { const l = (team?.team_coordinators || []).map((c) => c.profiles?.full_name || c.profiles?.email).filter(Boolean); return l.length ? l.join(', ') : (team?.coordinator?.full_name || '—'); }
export const isTeamCoord = (team) => isCoord() && teamCoordIds(team).includes(store.profile?.id);

// ---------- Navegació ----------
export function go(path) { location.hash = '#' + path; }
export function parseHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  return { path, parts, q };
}

// ---------- Utilitats ----------
export const fmtDate = (d) => { if (!d) return '—'; const x = new Date(d.length === 10 ? d + 'T12:00:00' : d); return x.toLocaleDateString(getLang() === 'es' ? 'es-ES' : 'ca-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }); };
export const fmtDateTime = (d) => d ? new Date(d).toLocaleString(getLang() === 'es' ? 'es-ES' : 'ca-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export const age = (bd) => { if (!bd) return null; const b = new Date(bd), n = new Date(); let a = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--; return a; };
export const fullName = (p) => p ? `${p.first_name || ''} ${p.last_name || ''}`.trim() : '—';
export const daysUntil = (d) => d ? Math.ceil((new Date(d + 'T23:59:59') - new Date()) / 86400000) : null;
export const fmtScore = (v) => (v === null || v === undefined || isNaN(v)) ? '—' : Number(v).toFixed(1);
export const cls = (...a) => a.filter(Boolean).join(' ');
export const debounce = (fn, ms) => { let tm; const d = (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(tm); fn(...a); }; return d; };
export const uid = () => Math.random().toString(36).slice(2, 10);

export async function q(promise) {
  const { data, error } = await promise;
  if (error) { console.error(error); toast(error.message || t('error'), 'error'); throw error; }
  return data;
}
export async function logAction(action, entity, id, details) { try { await sb.rpc('log_activity', { p_action: action, p_entity: entity, p_entity_id: id ? String(id) : null, p_details: details || null }); } catch {} }

// ---------- Toast ----------
export function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = 'toast toast-' + kind; el.textContent = msg; el.setAttribute('role', 'status');
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600); setTimeout(() => el.remove(), 3100);
}

// ---------- Fotos privades (URL signades temporals) ----------
const photoCache = new Map();
export async function photoUrl(path) {
  if (!path) return null;
  const c = photoCache.get(path); if (c && c.exp > Date.now()) return c.url;
  const { data } = await sb.storage.from('player-photos').createSignedUrl(path, 3600);
  if (data?.signedUrl) photoCache.set(path, { url: data.signedUrl, exp: Date.now() + 3500e3 });
  return data?.signedUrl || null;
}
export function PlayerPhoto({ player, size = 44 }) {
  const [url, setUrl] = useState(null);
  useEffect(() => { let on = true; photoUrl(player?.photo_path).then((u) => on && setUrl(u)); return () => { on = false; }; }, [player?.photo_path]);
  const ini = ((player?.first_name || '?')[0] + (player?.last_name || '')[0] || '').toUpperCase();
  return html`<div class="avatar" style=${`width:${size}px;height:${size}px;font-size:${size * 0.36}px`}>
    ${url ? html`<img src=${url} alt="" crossorigin="anonymous" />` : html`<span>${ini}</span>`}</div>`;
}

// ---------- Puntuació ----------
// Normalitza qualsevol escala a 0–10 (el nivell mínim val > 0) i ignora indicadors sense avaluar.
export function indicatorApplies(ind, player, categoryId) {
  if (ind.positions?.length && player?.main_position && !ind.positions.includes(player.main_position)) return false;
  if (ind.categories?.length && categoryId && !ind.categories.includes(categoryId)) return false;
  return true;
}
export function indRange(ind) {
  if (ind.type === 'rubric') { const v = (ind.levels || []).map((l) => +l.value); return [Math.min(...v, 1), Math.max(...v, 1)]; }
  if (ind.type === 'choice') { const v = (ind.options || []).map((l) => +l.value); return [Math.min(...v, 0), Math.max(...v, 1)]; }
  if (ind.type === 'check') return [0, 1];
  return [ind.min ?? 1, ind.max ?? 10];
}
export function normalize(ind, v) {
  if (v === null || v === undefined || v === '' || ind.type === 'text') return null;
  const [mn, mx] = indRange(ind);
  if (ind.type === 'check') return v ? 10 : 0;
  return Math.max(0, Math.min(10, ((+v - mn + 1) / (mx - mn + 1)) * 10));
}
export function computeScores(structure, answers, player, categoryId) {
  const blocks = {}; let tw = 0, ts = 0, req = 0, reqDone = 0, all = 0, allDone = 0;
  const groups = {}; // eixos del radar (si la plantilla en defineix)
  for (const b of structure?.blocks || []) {
    let w = 0, s = 0;
    for (const ind of b.indicators || []) {
      if (!indicatorApplies(ind, player, categoryId)) continue;
      const v = answers?.[ind.id];
      const answered = v !== undefined && v !== null && v !== '';
      if (ind.type !== 'text') { all++; if (answered) allDone++; }
      if (ind.required) { req++; if (answered) reqDone++; }
      const n = normalize(ind, v);
      if (n !== null) {
        const iw = +ind.weight || 1; w += iw; s += n * iw;
        if (ind.radar) { const g = groups[ind.radar] || (groups[ind.radar] = { w: 0, s: 0 }); g.w += iw; g.s += n * iw; }
      }
    }
    blocks[b.id] = w ? +(s / w).toFixed(2) : null;
    if (w) { const bw = +b.weight || 1; tw += bw; ts += blocks[b.id] * bw; }
  }
  for (const r of structure?.radar || []) blocks[r.id] = groups[r.id]?.w ? +(groups[r.id].s / groups[r.id].w).toFixed(2) : null;
  const denom = req || all;
  const completion = denom ? Math.round(((req ? reqDone : allDone) / denom) * 100) : 0;
  return { blocks, overall: tw ? +(ts / tw).toFixed(2) : null, completion, missingRequired: req - reqDone };
}
export const scoreColor = (v) => v === null || v === undefined ? 'var(--muted)' : v >= 8 ? 'var(--lv4)' : v >= 6 ? 'var(--lv3)' : v >= 4 ? 'var(--lv2)' : 'var(--lv1)';

// ---------- Gràfic de radar (SVG) ----------
export const SERIES_COLORS = ['#0b0b0c', '#8a8f98', '#c8102e', '#2f6fb3', '#1f8a5b'];
export function Radar({ axes, series, size = 320, max = 10, showValues = true }) {
  // axes: [{id,label}] ; series: [{name, values:{id:v}, color, dash}]
  const n = axes.length; const cx = size / 2, cy = size / 2, r = size / 2 - 62;
  if (n < 3) return html`<div class="radar-empty">${axes.map((a) => html`<div class="bar-row"><span>${a.label}</span><b>${fmtScore(series[0]?.values?.[a.id])}</b></div>`)}</div>`;
  const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i, v) => [cx + Math.cos(ang(i)) * r * (v / max), cy + Math.sin(ang(i)) * r * (v / max)];
  const rings = [2.5, 5, 7.5, 10];
  return html`<svg class="radar" viewBox=${`0 0 ${size} ${size}`} role="img" aria-label="Radar">
    ${rings.map((rv) => html`<polygon points=${axes.map((_, i) => pt(i, rv).join(',')).join(' ')} class="radar-ring" fill="none" stroke="#dcdcd8" stroke-width="1" />`)}
    ${axes.map((a, i) => { const [x, y] = pt(i, max); return html`<line x1=${cx} y1=${cy} x2=${x} y2=${y} class="radar-axis" stroke="#dcdcd8" stroke-width="1" />`; })}
    ${series.map((s, si) => {
      const pts = axes.map((a, i) => { const v = s.values?.[a.id]; return v === null || v === undefined ? null : pt(i, v); });
      const valid = pts.filter(Boolean);
      if (!valid.length) return null;
      const color = s.color || SERIES_COLORS[si % SERIES_COLORS.length];
      return html`<g>
        <polygon points=${pts.map((p, i) => (p || [cx, cy]).join(',')).join(' ')} fill=${color} fill-opacity=${si === 0 ? 0.16 : 0.06} stroke=${color} stroke-width=${si === 0 ? 2.4 : 1.6} stroke-dasharray=${s.dash || ''} stroke-linejoin="round" />
        ${pts.map((p) => p && html`<circle cx=${p[0]} cy=${p[1]} r=${si === 0 ? 3.6 : 2.6} fill=${color} />`)}
      </g>`;
    })}
    ${axes.map((a, i) => {
      const [x, y] = pt(i, max * 1.13); const anchor = Math.abs(x - cx) < 8 ? 'middle' : x > cx ? 'start' : 'end';
      const v = series[0]?.values?.[a.id];
      const words = wrapLabel(a.label, 16);
      return html`<text x=${x} y=${y - (words.length - 1) * 6} text-anchor=${anchor} class="radar-label" fill="#141416" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="11.5">
        ${words.map((w, k) => html`<tspan x=${x} dy=${k ? 12 : 0}>${w}</tspan>`)}
        ${showValues && v !== null && v !== undefined ? html`<tspan x=${x} dy="13" class="radar-val" fill="#74777d" font-weight="800" font-size="13">${fmtScore(v)}</tspan>` : null}
      </text>`;
    })}
  </svg>`;
}
function wrapLabel(s, n) { const w = String(s).split(' '); const out = []; let cur = ''; for (const x of w) { if ((cur + ' ' + x).trim().length > n && cur) { out.push(cur); cur = x; } else cur = (cur + ' ' + x).trim(); } if (cur) out.push(cur); return out.slice(0, 3); }

export function Legend({ series }) {
  return html`<div class="legend">${series.filter(Boolean).map((s, i) => html`<span><i style=${`background:${s.color || SERIES_COLORS[i % SERIES_COLORS.length]};${s.dash ? 'opacity:.6' : ''}`}></i>${s.name}</span>`)}</div>`;
}

// ---------- Gràfic de línies (evolució) ----------
export function LineChart({ labels, series, height = 200, max = 10 }) {
  const W = 640, H = height, pl = 30, pr = 12, pt = 12, pb = 34;
  const n = labels.length; if (!n) return html`<p class="muted">${t('noEvaluations')}</p>`;
  const x = (i) => pl + (n === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (n - 1));
  const y = (v) => pt + (1 - v / max) * (H - pt - pb);
  return html`<svg class="linechart" viewBox=${`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img">
    ${[0, 2.5, 5, 7.5, 10].map((g) => html`<g><line x1=${pl} x2=${W - pr} y1=${y(g)} y2=${y(g)} class="grid" stroke="#e2e2df" /><text x=${pl - 6} y=${y(g) + 3} text-anchor="end" class="axis-t" fill="#74777d" font-size="10.5" font-family="Barlow, Arial, sans-serif">${g}</text></g>`)}
    ${labels.map((l, i) => html`<text x=${x(i)} y=${H - 12} text-anchor="middle" class="axis-t" fill="#74777d" font-size="10.5" font-family="Barlow, Arial, sans-serif">${l}</text>`)}
    ${series.map((s, si) => {
      const color = s.color || SERIES_COLORS[si % SERIES_COLORS.length];
      const pts = s.values.map((v, i) => v === null || v === undefined ? null : [x(i), y(v)]);
      let d = ''; pts.forEach((p) => { if (p) d += (d ? ' L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); });
      return html`<g><path d=${d} fill="none" stroke=${color} stroke-width=${si === 0 ? 2.6 : 1.6} stroke-dasharray=${s.dash || ''} />
        ${pts.map((p, i) => p && html`<circle cx=${p[0]} cy=${p[1]} r="3.4" fill=${color}><title>${s.name}: ${fmtScore(s.values[i])}</title></circle>`)}</g>`;
    })}
  </svg>`;
}

// ---------- Components UI ----------
export function Modal({ title, onClose, children, wide, footer }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose?.(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return html`<div class="modal-bg" onClick=${(e) => e.target === e.currentTarget && onClose?.()}>
    <div class=${cls('modal', wide && 'wide')} role="dialog" aria-modal="true" aria-label=${title}>
      <header><h3>${title}</h3><button class="icon-btn" onClick=${onClose} aria-label=${t('close')}>${Icon('x')}</button></header>
      <div class="modal-body">${children}</div>
      ${footer ? html`<footer>${footer}</footer>` : null}
    </div></div>`;
}
export function Progress({ value, label }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return html`<div class="progress" title=${label || v + '%'}><div style=${`width:${v}%;background:${v >= 100 ? 'var(--lv4)' : v >= 50 ? 'var(--ink)' : 'var(--lv2)'}`}></div></div>`;
}
export function StatusBadge({ status }) {
  if (status === 'submitted' || status === 'validated') return null; // informe acabat: sense etiqueta
  return html`<span class=${'badge st-' + (status || 'none')}>${t('st_' + (status || 'none'))}</span>`;
}
export function Empty({ text, children }) { return html`<div class="empty">${Icon('inbox')}<p>${text || t('empty')}</p>${children}</div>`; }
export function Loading() { return html`<div class="loading"><span class="spinner"></span>${t('loading')}</div>`; }
export function Field({ label, children, hint }) { return html`<label class="field"><span>${label}</span>${children}${hint ? html`<small>${hint}</small>` : null}</label>`; }
export function Select({ value, onChange, options, placeholder, ...rest }) {
  return html`<select value=${value ?? ''} onChange=${(e) => onChange(e.target.value || null)} ...${rest}>
    ${placeholder !== undefined ? html`<option value="">${placeholder}</option>` : null}
    ${options.map((o) => html`<option value=${o.value} selected=${String(o.value) === String(value ?? '')}>${o.label}</option>`)}</select>`;
}
export function Tabs({ tabs, value, onChange }) {
  return html`<div class="tabs" role="tablist">${tabs.map((tb) => html`<button role="tab" aria-selected=${value === tb.id} class=${cls('tab', value === tb.id && 'on')} onClick=${() => onChange(tb.id)}>${tb.label}${tb.count !== undefined ? html`<em>${tb.count}</em>` : null}</button>`)}</div>`;
}
export function ScorePill({ v }) { return html`<span class="score-pill" style=${`--c:${scoreColor(v)}`}>${fmtScore(v)}</span>`; }

const ICONS = {
  home: 'M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  users: 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  clipboard: 'M9 2h6a1 1 0 011 1v2H8V3a1 1 0 011-1zM8 4H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-2M9 12h6M9 16h4',
  chart: 'M3 3v18h18M7 15l4-4 3 3 5-6',
  radar: 'M12 2l9 6.5-3.5 10.5h-11L3 8.5zM12 7l4.5 3.3-1.7 5.2H9.2L7.5 10.3z',
  layers: 'M12 2l10 5-10 5L2 7zM2 17l10 5 10-5M2 12l10 5 10-5',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z',
  bell: 'M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
  plus: 'M12 5v14M5 12h14', x: 'M18 6L6 18M6 6l12 12', check: 'M20 6L9 17l-5-5',
  chevron: 'M9 18l6-6-6-6', back: 'M15 18l-6-6 6-6', file: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M8 13h8M8 17h5',
  download: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3', upload: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z', trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 11-7.8 7.8 5.5 5.5 0 017.8-7.8zM15.5 7.5l3 3L22 7l-3-3',
  copy: 'M20 9h-9a2 2 0 00-2 2v9a2 2 0 002 2h9a2 2 0 002-2v-9a2 2 0 00-2-2zM5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0114.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0020.5 15',
  target: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 18a6 6 0 100-12 6 6 0 000 12zM12 14a2 2 0 100-4 2 2 0 000 4z',
  sparkle: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.5-6.9A2 2 0 0016.7 4H7.3a2 2 0 00-1.8 1.1z',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 100-6 3 3 0 000 6z',
  arrowRight: 'M5 12h14M12 5l7 7-7 7', menu: 'M3 12h18M3 6h18M3 18h18', clock: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2',
  lock: 'M19 11H5a2 2 0 00-2 2v7a2 2 0 002 2h14a2 2 0 002-2v-7a2 2 0 00-2-2zM7 11V7a5 5 0 0110 0v4', archive: 'M21 8v13H3V8M1 3h22v5H1zM10 12h4',
  up: 'M18 15l-6-6-6 6', down: 'M6 9l6 6 6-6', note: 'M4 4h16v12H8l-4 4z',
};
export function Icon(name, size = 18) {
  return html`<svg class="ic" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICONS[name] || ''} /></svg>`;
}

// ---------- Dades compartides ----------
export async function loadRefs(force) {
  if (store.cache.refs && !force) return store.cache.refs;
  const [seasons, categories, periods, templates] = await Promise.all([
    q(sb.from('seasons').select('*').order('start_date', { ascending: false })),
    q(sb.from('categories').select('*').order('sort_order')),
    q(sb.from('eval_periods').select('*').order('sort_order')),
    q(sb.from('templates').select('*, template_versions(id,version,published,created_at)').order('name')),
  ]);
  templates.forEach((tp) => tp.template_versions.sort((a, b) => b.version - a.version));
  const refs = { seasons, categories, periods, templates, currentSeason: seasons.find((s) => s.is_current) || seasons[0] };
  store.cache.refs = refs; dispatchEvent(new CustomEvent('jpr:refs', { detail: refs })); return refs;
}
export function useRefs() {
  const [r, setR] = useState(store.cache.refs || null);
  useEffect(() => { const f = (e) => setR(e.detail); addEventListener('jpr:refs', f); loadRefs().then(setR).catch(() => {}); return () => removeEventListener('jpr:refs', f); }, []);
  return r;
}
export const latestVersion = (tp) => tp?.template_versions?.find((v) => v.published) || tp?.template_versions?.[0];
const tvCache = new Map();
export async function getVersion(id) {
  if (tvCache.has(id)) return tvCache.get(id);
  const v = await q(sb.from('template_versions').select('*, templates(name)').eq('id', id).single());
  tvCache.set(id, v); return v;
}
export function templateForTeam(team, refs) {
  const pl = refs.templates.filter((x) => x.player_type !== 'goalkeeper');
  if (team?.template_id) return pl.find((x) => x.id === team.template_id) || refs.templates.find((x) => x.id === team.template_id);
  return pl.find((x) => x.active && x.category_ids?.includes(team?.category_id)) || pl.find((x) => x.active);
}
// Plantilla segons el tipus de jugador: els porters tenen el seu propi informe
export const isGK = (p) => p?.player_type === 'goalkeeper';
export function gkTemplate(team, refs) {
  const gk = refs.templates.filter((x) => x.active && x.player_type === 'goalkeeper');
  return gk.find((x) => x.category_ids?.includes(team?.category_id)) || gk[0] || null;
}
export function templateForPlayer(team, player, refs, fallbackId) {
  if (isGK(player)) return gkTemplate(team, refs) || refs.templates.find((x) => x.id === fallbackId) || templateForTeam(team, refs);
  const fb = fallbackId && refs.templates.find((x) => x.id === fallbackId && x.player_type !== 'goalkeeper');
  return fb || templateForTeam(team, refs);
}
export function GkBadge({ player }) { return isGK(player) ? html`<span class="gk-badge" title=${t('type_goalkeeper')}>${t('gkShort')}</span>` : null; }
export function useAsync(fn, deps) {
  const [st, setSt] = useState({ loading: true, data: null, error: null });
  const reload = useCallback(() => { setSt((s) => ({ ...s, loading: true })); return fn().then((data) => setSt({ loading: false, data, error: null })).catch((error) => setSt({ loading: false, data: null, error })); }, deps);
  useEffect(() => { reload(); }, [reload]);
  return [st, reload];
}
export function axesFor(structure) { const src = structure?.radar?.length >= 3 ? structure.radar : (structure?.blocks || []); return src.map((b) => ({ id: b.id, label: titleCase(b.name) })); }
export function blockAxes(structure) { return (structure?.blocks || []).map((b) => ({ id: b.id, label: titleCase(b.name) })); }
export function titleCase(s) { if (!s) return ''; if (s !== s.toUpperCase()) return s; return s.toLowerCase().replace(/(^|[\s\-'’(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|I|D'|La|Les|El|Els)\b/g, (m) => m.toLowerCase()).replace(/^(.)/, (m) => m.toUpperCase()); }
export function teamAverage(evals, blockIds) {
  const out = {}; for (const id of blockIds) { const vals = evals.map((e) => e.scores?.[id]).filter((v) => v !== null && v !== undefined); out[id] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null; } return out;
}
export function downloadFile(name, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export function strengthsAndImprovements(structure, answers, player, categoryId, n = 3) {
  const items = [];
  for (const b of structure?.blocks || []) for (const ind of b.indicators || []) {
    if (!indicatorApplies(ind, player, categoryId)) continue;
    const v = normalize(ind, answers?.[ind.id]); if (v !== null) items.push({ ind, block: b, v });
  }
  items.sort((a, b) => b.v - a.v);
  return { top: items.slice(0, n).filter((x) => x.v >= 5), low: items.slice(-n).reverse().filter((x) => x.v < 7.5).sort((a, b) => a.v - b.v) };
}
export function answerLabel(ind, v) {
  if (v === undefined || v === null || v === '') return t('notEvaluated');
  if (ind.type === 'rubric') { const l = ind.levels?.find((x) => +x.value === +v); return l ? `${t('level')} ${v} · ${l.label}` : v; }
  if (ind.type === 'choice') { const o = ind.options?.find((x) => String(x.value) === String(v)); return o?.label || v; }
  if (ind.type === 'check') return v ? t('yes') : t('no');
  if (ind.type === 'scale') { const l = ind.labels?.[v]; return l ? `${v} · ${l}` : `${v} / ${ind.max ?? 10}`; }
  return String(v);
}

// ---------- Actuar com un altre usuari (direcció esportiva) ----------
const IMP_KEY = 'jpr_impersonator';
export function impersonator() { try { return JSON.parse(localStorage.getItem(IMP_KEY) || 'null'); } catch { return null; } }
export async function startImpersonation(user, callAccounts) {
  const { data: { session } } = await sb.auth.getSession();
  const d = await callAccounts({ action: 'impersonate', user_id: user.id }, session.access_token);
  if (!d.ok) { toast(t('error'), 'error'); return; }
  localStorage.setItem(IMP_KEY, JSON.stringify({ access_token: session.access_token, refresh_token: session.refresh_token, admin: store.profile?.full_name || '', target: d.name, role: d.role, since: Date.now() }));
  sessionStorage.setItem('jpr_logged', '1');
  const { error } = await sb.auth.verifyOtp({ token_hash: d.token_hash, type: 'magiclink' });
  if (error) { localStorage.removeItem(IMP_KEY); toast(error.message, 'error'); return; }
  location.hash = '#/'; location.reload();
}
export async function stopImpersonation() {
  const imp = impersonator();
  await sb.auth.signOut({ scope: 'local' }); // només aquesta sessió: no tanca les sessions reals de l'usuari
  localStorage.removeItem(IMP_KEY);
  if (imp?.refresh_token) {
    const { error } = await sb.auth.setSession({ access_token: imp.access_token, refresh_token: imp.refresh_token });
    if (!error) { try { await sb.rpc('log_activity', { p_action: 'impersonate_end', p_entity: 'profile', p_entity_id: null, p_details: { target: imp.target } }); } catch {} }
  }
  location.hash = '#/admin/users'; location.reload();
}
