import { sb, q } from '../lib.js';

// Carrega el context d'avaluació accessible per l'usuari (RLS filtra al servidor)
export async function loadWorkspace({ seasonId } = {}) {
  let teamsQ = sb.from('teams').select('*, categories(name, sort_order), seasons(name), coordinator:profiles!teams_coordinator_id_fkey(id,full_name,email), team_coordinators(coordinator_id, profiles(id,full_name,email)), team_coaches(coach_id, profiles(id,full_name,email))').order('name');
  if (seasonId) teamsQ = teamsQ.eq('season_id', seasonId);
  const teams = await q(teamsQ);
  const teamIds = teams.map((x) => x.id);
  if (!teamIds.length) return { teams, roster: [], requests: [], evaluations: [], objectives: [], players: [] };
  const [roster, requests, evaluations] = await Promise.all([
    q(sb.from('player_teams').select('*, players(*)').in('team_id', teamIds)),
    q(sb.from('report_requests').select('*, templates(name), eval_periods(name, sort_order)').in('team_id', teamIds).order('due_date')),
    q(sb.from('evaluations').select('id, request_id, player_id, team_id, template_version_id, period_id, author_id, author_role, status, scores, overall, completion, eval_date, updated_at, submitted_at, profiles:profiles!evaluations_author_id_fkey(full_name)').in('team_id', teamIds).order('eval_date')),
  ]);
  const playerIds = [...new Set(roster.map((r) => r.player_id))];
  const objectives = playerIds.length ? await q(sb.from('objectives').select('*, players(first_name,last_name)').in('player_id', playerIds.slice(0, 900))) : [];
  const players = roster.filter((r) => r.players && !r.players.archived).map((r) => ({ ...r.players, team_id: r.team_id, dorsal: r.dorsal, active: r.active }));
  return { teams, roster, requests, evaluations, objectives, players };
}

// Estat de compliment d'una sol·licitud: per cada jugador actiu, l'informe d'entrenador associat
export function requestStatus(req, ws) {
  const players = ws.roster.filter((r) => r.team_id === req.team_id && r.active && r.players && !r.players.archived);
  const evs = ws.evaluations.filter((e) => e.request_id === req.id && e.author_role === 'coach');
  const rows = players.map((r) => {
    const mine = evs.filter((e) => e.player_id === r.player_id);
    const best = mine.find((e) => e.status === 'validated') || mine.find((e) => e.status === 'submitted') || mine.find((e) => e.status === 'returned') || mine[0];
    return { player: r.players, dorsal: r.dorsal, evaluation: best || null, status: best?.status || 'none' };
  });
  const done = rows.filter((r) => ['submitted', 'validated'].includes(r.status)).length;
  return { rows, total: rows.length, done, validated: rows.filter((r) => r.status === 'validated').length, pct: rows.length ? Math.round((done / rows.length) * 100) : 0 };
}
