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
export function getStandings(data: Workspace, classId: string, subjectId: string, week = weekKey()): Standing[] {
  const map = new Map(data.students.filter(s => s.classId === classId).map(s => [s.id, { student: s, points: 0, played: 0, wins: 0, losses: 0, draws: 0, rank: 0 }]));
  data.matches.filter(m => m.classId === classId && m.subjectId === subjectId && m.status === 'completed' && weekKey(m.createdAt) === week).sort((a, b) => a.createdAt - b.createdAt).forEach(m => {
    m.players.forEach((p, i) => {
      const s = map.get(p.studentId); if (!s) return;
      s.played++;
      if (m.winner === null) s.draws++;
      else if (m.winner === i) { s.points += 10; s.wins++; }
      else { s.points = Math.max(0, s.points - 5); s.losses++; }
    });
  });
  const rows = [...map.values()].filter(x => !x.student.archived || x.played > 0).sort((a, b) => b.points - a.points || a.student.number.localeCompare(b.student.number, 'zh-CN', { numeric: true }));
  rows.forEach((row, i) => { row.rank = i > 0 && rows[i - 1].points === row.points ? rows[i - 1].rank : i + 1; });
  return rows;
}
export function eligibility(s: Standing | undefined, quota: Quota): string | undefined {
  if (!s || quota.mode === 'unlimited') return;
  if (quota.mode === 'matches' && s.played >= quota.limit) return `本周已参赛 ${s.played} 场`;
  if (quota.mode === 'losses' && s.losses >= quota.limit) return `本周已失败 ${s.losses} 场`;
}
export function randomizeSeats(plan: SeatPlan, students: Student[], rng = Math.random): SeatPlan {
  const total = plan.rows * plan.cols;
  const validStudents = new Set(students.filter(s => !s.archived).map(s => s.id));
  const locked = plan.locked.filter(i => i < total && !plan.blocked.includes(i) && validStudents.has(plan.assignments[i]));
  const assignments: Record<number, string> = {};
  locked.forEach(i => { assignments[i] = plan.assignments[i]; });
  const fixed = new Set(Object.values(assignments));
  const remaining = shuffle(students.filter(s => !s.archived && !fixed.has(s.id)).map(s => s.id), rng);
  const spaces = Array.from({ length: total }, (_, i) => i).filter(i => !locked.includes(i) && !plan.blocked.includes(i));
  if (remaining.length > spaces.length) throw new Error('可用座位不足，请增加行列或减少空位');
  spaces.forEach((seat, i) => { if (remaining[i]) assignments[seat] = remaining[i]; });
  return { ...plan, locked, assignments };
}
export function moveStudent(plan: SeatPlan, studentId: string, target: number | null): SeatPlan {
  const fromKey = Object.keys(plan.assignments).find(k => plan.assignments[Number(k)] === studentId);
  const from = fromKey === undefined ? undefined : Number(fromKey);
  if (from !== undefined && plan.locked.includes(from)) throw new Error('请先解锁该学生的座位');
  if (target !== null && (target < 0 || target >= plan.rows * plan.cols || plan.blocked.includes(target) || plan.locked.includes(target))) throw new Error('这个座位不可移动，请先解除锁定或空位设置');
  const assignments = { ...plan.assignments };
  const other = target === null ? undefined : assignments[target];
  if (from !== undefined) delete assignments[from];
  if (target !== null) assignments[target] = studentId;
  if (other && from !== undefined && from !== target) assignments[from] = other;
  return { ...plan, assignments };
}
export function resizeSeats(plan: SeatPlan, rows: number, cols: number): SeatPlan {
  const assignments: Record<number, string> = {};
  const blocked: number[] = [], locked: number[] = [];
  for (let row = 0; row < Math.min(plan.rows, rows); row++) for (let col = 0; col < Math.min(plan.cols, cols); col++) {
    const old = row * plan.cols + col, next = row * cols + col;
    if (plan.assignments[old]) assignments[next] = plan.assignments[old];
    if (plan.blocked.includes(old)) blocked.push(next);
    if (plan.locked.includes(old)) locked.push(next);
  }
  return { ...plan, rows, cols, assignments, blocked, locked, aisles: plan.aisles.filter(x => x < cols) };
}
