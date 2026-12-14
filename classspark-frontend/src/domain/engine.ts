import type { ActiveMatch, Match, PlayerResult, PlayerRound, Question, Quota, SeatPlan, Standing, Student, Workspace } from './types';

import { uid } from './id';
export { uid } from './id';
export function weekKey(time: number = Date.now()): string {
  const d = new Date(time + 8 * 3600_000);
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}
export const weekEnd = (key: string) => new Date(Date.parse(key + 'T00:00:00+08:00') + 6 * 86400_000).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric' });
export const dateLabel = (time: number) => new Date(time).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export const durationLabel = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
export function shuffle<T>(array: T[], rng = Math.random): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}
export function randomizedQuestions(questions: Question[]): Question[] {
  return shuffle(questions).map(q => {
    const indexes = shuffle(q.options.map((_, i) => i));
    return { ...q, options: indexes.map(i => q.options[i]), answer: indexes.indexOf(q.answer) };
  });
}
export function makeMatch(data: Workspace, classId: string, subjectId: string, bankId: string, studentIds: [string, string], count: number, duration: number, quota: Quota): ActiveMatch {
  const bank = data.banks.find(b => b.id === bankId && b.subjectId === subjectId);
  if (!bank || bank.questions.length < count || !Number.isInteger(count) || count < 1 || count > 100) throw new Error('题库题目不足，或题量不在 1～100 之间');
  if (!Number.isFinite(duration) || duration < 10_000 || duration > 1800_000) throw new Error('比赛时限应为 10 秒～30 分钟');
  if (studentIds[0] === studentIds[1]) throw new Error('请选择两名不同的学生');
  const standings = getStandings(data, classId, subjectId);
  const students = studentIds.map(id => {
    const s = data.students.find(x => x.id === id && x.classId === classId && !x.archived);
    if (!s) throw new Error('请选择本班在读学生');
    const standing = standings.find(x => x.student.id === id);
    const blocked = eligibility(standing, quota);
    if (blocked) throw new Error(`${s.name}：${blocked}`);
    return s;
  });
  const selected = shuffle(bank.questions).slice(0, count);
  const toPlayer = (s: Student): PlayerRound => ({ studentId: s.id, name: s.name, number: s.number, avatar: s.avatar, questions: randomizedQuestions(selected), answers: [] });
  return { id: uid(), classId, subjectId, bankId, bankName: bank.name, count, duration, startedAt: Date.now(), players: [toPlayer(students[0]), toPlayer(students[1])] };
}
export function answerRound(match: ActiveMatch, side: 0 | 1, questionId: string, choice: number, now = Date.now()): ActiveMatch {
  const player = match.players[side];
  const current = player.questions[player.answers.length];
  if (player.finishedAt || now >= match.startedAt + match.duration || !current || current.id !== questionId || !Number.isInteger(choice) || choice < 0 || choice >= current.options.length) return match;
  const next = { ...player, answers: [...player.answers, { questionId, choice, at: now }] };
  const updated: PlayerRound = next.answers.length === match.count ? { ...next, finishedAt: now } : next;
  return { ...match, players: match.players.map((p, i) => i === side ? updated : p) as [PlayerRound, PlayerRound] };
}
export function scorePlayer(player: PlayerRound, match: ActiveMatch): PlayerResult {
  const correct = player.answers.filter(a => player.questions.find(q => q.id === a.questionId)?.answer === a.choice).length;
  const wrong = player.answers.length - correct;
  const unanswered = match.count - player.answers.length;
  return { ...player, correct, wrong, unanswered, score: correct * 10 - (wrong + unanswered) * 5, elapsed: player.finishedAt ? Math.min(match.duration, Math.max(0, player.finishedAt - match.startedAt)) : match.duration };
}
export function finishMatch(match: ActiveMatch, now = Date.now()): Match {
  const players = match.players.map(p => scorePlayer(p, match)) as [PlayerResult, PlayerResult];
  let winner: 0 | 1 | null = null;
  if (players[0].score !== players[1].score) winner = players[0].score > players[1].score ? 0 : 1;
  else if (players[0].elapsed !== players[1].elapsed) winner = players[0].elapsed < players[1].elapsed ? 0 : 1;
  const finishedAt = match.players.every(p => p.finishedAt !== undefined) ? Math.max(...match.players.map(p => p.finishedAt!)) : now;
  const createdAt = Math.min(finishedAt, match.startedAt + match.duration, now);
  return { id: match.id, classId: match.classId, subjectId: match.subjectId, bankName: match.bankName, createdAt, count: match.count, duration: match.duration, status: 'completed', players, winner, coursewareContext: match.coursewareContext };
}
export function commitMatch(data: Workspace, matchId: string, now = Date.now()): Workspace {
  if (!data.activeMatch || data.activeMatch.id !== matchId || data.matches.some(x => x.id === matchId)) return data;
  if (now < data.activeMatch.startedAt + data.activeMatch.duration && !data.activeMatch.players.every(p => p.finishedAt !== undefined)) return data;
  return { ...data, matches: [...data.matches, finishMatch(data.activeMatch, now)], activeMatch: undefined };
}
// null selects the class total. Each subject keeps its own zero floor.
export function getStandings(data: Workspace, classId: string, subjectId: string | null, week = weekKey()) {
  const map = new Map(data.students.filter(s => s.classId === classId).map(student => [student.id, {
    student, points: 0, played: 0, wins: 0, losses: 0, draws: 0, rank: 0, subjectPoints: new Map<string, number>(),
  }]));
  const matches = data.matches.filter(m => m.status === 'completed' && m.classId === classId
    && (subjectId === null || m.subjectId === subjectId) && weekKey(m.createdAt) === week);
  matches.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const match of matches) {
    match.players.forEach((player, side) => {
      const row = map.get(player.studentId);
      if (!row) return;
      row.played++;
      const previous = row.subjectPoints.get(match.subjectId) ?? 0;
      let points = previous;
      if (match.winner === null) row.draws++;
      else if (match.winner === side) { row.wins++; points += 10; }
      else { row.losses++; points = Math.max(0, previous - 5); }
      row.subjectPoints.set(match.subjectId, points);
      row.points += points - previous;
    });
  }
  const rows = [...map.values()].filter(x => !x.student.archived || x.played > 0).sort((a, b) =>
    b.points - a.points || Number(!a.played) - Number(!b.played)
    || a.student.number.localeCompare(b.student.number, 'zh-CN', { numeric: true }));
  rows.forEach((row, i) => {
    if (row.played) row.rank = i > 0 && rows[i - 1].points === row.points ? rows[i - 1].rank : i + 1;
  });
  return rows;
}
export function eligibility(s: Standing | undefined, quota: Quota): string | undefined {
  if (!s || quota.mode === 'unlimited') return;
  if (quota.mode === 'matches' && s.played >= quota.limit) return `本周已参赛 ${s.played} 场`;
  if (quota.mode === 'losses' && s.losses >= quota.limit) return `本周已失败 ${s.losses} 场`;
}
export function normalizeSeats(plan: SeatPlan, students?: Student[]): SeatPlan {
  const valid = students ? new Set(students.filter(student => !student.archived).map(student => student.id)) : undefined;
  const assignments: Record<number, string> = {}, seen = new Set<string>();
  for (const [key, id] of Object.entries(plan.assignments)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= plan.rows * plan.cols || !id || seen.has(id) || (valid && !valid.has(id))) continue;
    assignments[index] = id; seen.add(id);
  }
  return { ...plan, assignments, locked: [], blocked: [] };
}
export function randomizeSeats(plan: SeatPlan, students: Student[], rng = Math.random): SeatPlan {
  const remaining = shuffle([...new Set(students.filter(student => !student.archived).map(student => student.id))], rng);
  const total = plan.rows * plan.cols;
  if (remaining.length > total) throw new Error('可用座位不足，请增加行列');
  return { ...plan, locked: [], blocked: [], assignments: Object.fromEntries(remaining.map((id, index) => [index, id])) };
}
export function moveStudent(plan: SeatPlan, studentId: string, target: number | null): SeatPlan {
  if (target !== null && (!Number.isInteger(target) || target < 0 || target >= plan.rows * plan.cols)) throw new Error('目标座位不存在');
  const current = normalizeSeats(plan);
  const fromKey = Object.keys(current.assignments).find(key => current.assignments[Number(key)] === studentId);
  const from = fromKey === undefined ? undefined : Number(fromKey);
  const assignments = { ...current.assignments };
  const other = target === null ? undefined : assignments[target];
  if (from !== undefined) delete assignments[from];
  if (target !== null) assignments[target] = studentId;
  if (other && from !== undefined && from !== target) assignments[from] = other;
  return { ...current, assignments };
}
export function resizeSeats(plan: SeatPlan, rows: number, cols: number): SeatPlan {
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1 || rows > 20 || cols > 20) throw new Error('座位行列不正确');
  const current = normalizeSeats(plan), assignments: Record<number, string> = {};
  for (let row = 0; row < Math.min(current.rows, rows); row++) for (let col = 0; col < Math.min(current.cols, cols); col++) {
    const old = row * current.cols + col, next = row * cols + col;
    if (current.assignments[old]) assignments[next] = current.assignments[old];
  }
  return { ...current, rows, cols, assignments, aisles: current.aisles.filter(value => value < cols) };
}
