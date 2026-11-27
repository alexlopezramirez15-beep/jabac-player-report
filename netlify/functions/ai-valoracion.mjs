// Valoració constructiva amb IA a partir del que l'entrenador ha marcat a l'informe.
// - Només usuaris autenticats amb accés a l'avaluació (les polítiques RLS de Supabase ho comproven).
// - No s'envia el nom del jugador ni dades identificatives: només les valoracions.
// - La IA no modifica puntuacions; el text és editable abans d'enviar.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://yvddfmuzrxukmminpjpm.supabase.co';
const SUPABASE_KEY = 'sb_publishable_yLoo7PH90p1_9nQyDxGZPg_L5BLBIrP';
const MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5'];

const json = (b, s = 200) => Response.json(b, { status: s });

function normalize(ind, v) {
  if (v === undefined || v === null || v === '' || ind.type === 'text') return null;
  if (ind.type === 'check') return v ? 10 : 0;
  let mn = 1, mx = 10;
  if (ind.type === 'rubric') { const vs = (ind.levels || []).map((l) => +l.value); mn = Math.min(...vs, 1); mx = Math.max(...vs, 1); }
  else if (ind.type === 'choice') { const vs = (ind.options || []).map((l) => +l.value); mn = Math.min(...vs, 0); mx = Math.max(...vs, 1); }
  else { mn = ind.min ?? 1; mx = ind.max ?? 10; }
  return Math.max(0, Math.min(10, ((+v - mn + 1) / (mx - mn + 1)) * 10));
}

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'auth' }, 401);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const { evaluation_id, answers: live, notes = '', lang = 'ca' } = body || {};
  if (!evaluation_id) return json({ error: 'bad_request' }, 400);

  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: ev, error } = await sb.from('evaluations')
    .select('id, player_id, template_version_id, eval_date, answers, author_id, players(main_position, birth_date), eval_periods(name)')
    .eq('id', evaluation_id).single();
  if (error || !ev) return json({ error: 'forbidden' }, 403);
  const { data: ver } = await sb.from('template_versions').select('structure, templates(name)').eq('id', ev.template_version_id).single();
  const { data: prevRows } = await sb.from('evaluations').select('scores, overall, eval_date, eval_periods(name)')
    .eq('player_id', ev.player_id).eq('template_version_id', ev.template_version_id).in('status', ['submitted', 'validated'])
    .neq('id', ev.id).lt('eval_date', ev.eval_date).order('eval_date', { ascending: false }).limit(1);

  const answers = live && typeof live === 'object' ? live : (ev.answers || {});
  const blocks = ver?.structure?.blocks || [];
  const lines = []; const blockScores = []; let answered = 0;
  for (const b of blocks) {
    lines.push(`\n## ${b.name}`);
    let s = 0, w = 0;
    for (const ind of b.indicators || []) {
      const v = answers[ind.id];
      if (v === undefined || v === null || v === '') { lines.push(`- ${ind.name}: (sense avaluar — ignora-ho)`); continue; }
      answered++;
      let label = String(v);
      if (ind.type === 'rubric') {
        const l = (ind.levels || []).find((x) => +x.value === +v);
        label = `nivell ${v} de ${(ind.levels || []).length}${l ? ` → "${l.label}"` : ''}`;
      } else if (ind.type === 'choice') label = (ind.options || []).find((o) => String(o.value) === String(v))?.label || label;
      else if (ind.type === 'check') label = v ? 'sí' : 'no';
      lines.push(`- ${ind.name}: ${label}`);
      const n = normalize(ind, v); if (n !== null) { s += n * (ind.weight || 1); w += ind.weight || 1; }
    }
    blockScores.push(`${b.name}: ${w ? (s / w).toFixed(1) : 'sense dades'}`);
  }
  if (!answered) return json({ error: 'no_answers' }, 400);
  const prev = prevRows?.[0];
  const prevTxt = prev ? `Avaluació anterior comparable (${prev.eval_periods?.name || prev.eval_date}): ${blocks.map((b) => `${b.name} ${prev.scores?.[b.id] != null ? Number(prev.scores[b.id]).toFixed(1) : '-'}`).join(', ')}.` : 'No hi ha avaluació anterior comparable.';
  const age = ev.players?.birth_date ? Math.floor((Date.now() - new Date(ev.players.birth_date)) / 31557600000) : null;
  const language = lang === 'es' ? 'castellano (España)' : 'català';

  const system = `Ets un formador expert de futbol base d'una acadèmia (UFB Jabac i Terrassa). Redactes la valoració d'un informe d'avaluació d'un/a futbolista menor d'edat, que llegiran el cos tècnic i la família.
Escriu en ${language}.
ESTIL: molt constructiu, motivador i respectuós; parla de procés i aprenentatge, no de defectes. Reconeix primer el que fa bé i presenta les millores com a reptes assolibles amb accions concretes d'entrenament. Llenguatge clar i proper, sense tecnicismes innecessaris.
REGLES ESTRICTES:
- Basa't NOMÉS en les valoracions marcades i les notes de l'entrenador. No inventis fets, partits, actituds, dades físiques ni res que no consti.
- No canviïs ni reinterpretis les puntuacions; pots referir-te als nivells assolits amb paraules.
- Ignora els indicadors sense avaluar (no són un zero).
- Cap diagnòstic mèdic, psicològic ni de cap altre tipus. No comparis amb altres jugadors.
- No escriguis cap nom ni pronom de gènere per referir-te al jugador: usa frases sense subjecte explícit (p. ex. "Mostra un bon domini…", "Té l'oportunitat de…").
Respon NOMÉS amb un JSON vàlid amb aquesta forma:
{"valoracio": "2-3 paràgrafs breus (120-200 paraules en total)", "fortaleses": ["3-4 punts breus"], "millores": ["2-3 punts breus, formulats en positiu"], "objectius": ["2-3 objectius individuals concrets i observables per al proper període"]}`;
  const user = `Informe: ${ver?.templates?.name || ''} · Període: ${ev.eval_periods?.name || ev.eval_date}${age ? ` · Edat aproximada: ${age} anys` : ''}${ev.players?.main_position ? ` · Posició: ${ev.players.main_position}` : ''}
Escala: els nivells més alts indiquen més domini (normalitzat 0-10).

VALORACIONS MARCADES:${lines.join('\n')}

PUNTUACIÓ PER BLOCS (0-10): ${blockScores.join('; ')}
${prevTxt}
${notes ? `\nNOTES DE L'ENTRENADOR:\n${String(notes).slice(0, 1500)}` : ''}`;

  const anthropic = new Anthropic();
  let text = ''; let lastErr = null;
  for (const model of MODELS) {
    try {
      const msg = await anthropic.messages.create({ model, max_tokens: 1400, system, messages: [{ role: 'user', content: user }] });
      text = (msg.content || []).map((c) => c.text || '').join('');
      if (text) break;
    } catch (e) { lastErr = e; }
  }
  if (!text) return json({ error: 'ai_error', detail: String(lastErr?.message || lastErr || '').slice(0, 200) }, 502);
  const m = text.match(/\{[\s\S]*\}/);
  let out;
  try { out = JSON.parse(m ? m[0] : text); } catch { return json({ error: 'parse_error' }, 502); }
  try { await sb.rpc('log_activity', { p_action: 'ai_valoracio', p_entity: 'evaluation', p_entity_id: ev.id, p_details: null }); } catch {}
  const arr = (x) => (Array.isArray(x) ? x.map(String).slice(0, 5) : []);
  return json({ valoracio: String(out.valoracio || ''), fortaleses: arr(out.fortaleses), millores: arr(out.millores), objectius: arr(out.objectius) });
};

export const config = { path: '/api/ai-valoracion' };
