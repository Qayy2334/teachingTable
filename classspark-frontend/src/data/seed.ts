import type { Match, PlayerResult, Question, Workspace } from '../domain/types';
import { weekKey } from '../domain/engine';

const q = (id: string, text: string, options: string[], answer: number, explanation = ''): Question => ({ id, text, options, answer, explanation });
export const idioms: Question[] = [
  q('zh1', '画蛇添＿', ['足', '脚', '尾', '头'], 0, '画蛇添足：比喻做多余的事，反而坏事。'),
  q('zh2', '守株待＿', ['鹿', '兔', '羊', '马'], 1, '守株待兔：比喻不主动努力，而存侥幸心理。'),
  q('zh3', '“亡羊补牢”告诉我们什么道理？', ['永远不要犯错', '做事越快越好', '出了问题及时补救', '凡事等待别人'], 2),
  q('zh4', '掩＿盗铃', ['目', '口', '鼻', '耳'], 3, '掩耳盗铃：比喻自己欺骗自己。'),
  q('zh5', '井底之＿', ['鱼', '蛙', '蛇', '鸟'], 1),
  q('zh6', '形容做事很有把握的成语是？', ['胸有成竹', '垂头丧气', '自相矛盾', '惊弓之鸟'], 0),
  q('zh7', '“刻舟求剑”讽刺的是哪种做法？', ['勤奋学习', '帮助朋友', '不顾变化，死守旧方法', '认真思考'], 2),
  q('zh8', '杯弓＿影', ['虫', '蛇', '龙', '鸟'], 1),
  q('zh9', '形容人很多、非常拥挤的成语是？', ['门可罗雀', '寥寥无几', '人山人海', '独一无二'], 2),
  q('zh10', '揠苗助长中，“揠”的意思是？', ['浇水', '施肥', '播种', '拔起'], 3),
  q('zh11', '“一丝不苟”形容什么？', ['办事认真细致', '速度很快', '朋友很多', '非常安静'], 0),
  q('zh12', '狐假＿威', ['狮', '豹', '虎', '狼'], 2),
  q('zh13', '“闻鸡起舞”与哪种品质有关？', ['骄傲自满', '勤奋努力', '粗心大意', '胆小怕事'], 1),
  q('zh14', '“全神贯注”的近义词是？', ['心不在焉', '三心二意', '东张西望', '聚精会神'], 3),
  q('zh15', '愚公移＿', ['山', '海', '石', '河'], 0),
  q('zh16', '“滴水穿石”强调的是？', ['水很珍贵', '坚持的力量', '石头很软', '时间很短'], 1),
  q('zh17', '“自相矛盾”中的“矛”是一种？', ['书籍', '乐器', '兵器', '农具'], 2),
  q('zh18', '“叶公好龙”比喻什么？', ['真正喜爱动物', '很有勇气', '知识丰富', '表面爱好，实际并不喜欢'], 3),
  q('zh19', '“雪中送炭”指的是？', ['在困难时给予帮助', '冬天出门游玩', '赞美别人的成绩', '给花园浇水'], 0),
  q('zh20', '南辕北＿', ['路', '辙', '轮', '车'], 1),
];
const englishWords = [['apple', '苹果'], ['banana', '香蕉'], ['orange', '橙子'], ['grape', '葡萄'], ['watermelon', '西瓜'], ['strawberry', '草莓'], ['peach', '桃子'], ['pear', '梨'], ['cherry', '樱桃'], ['lemon', '柠檬'], ['pencil', '铅笔'], ['book', '书'], ['teacher', '老师'], ['classroom', '教室'], ['window', '窗户'], ['friend', '朋友'], ['flower', '花'], ['sunshine', '阳光'], ['butterfly', '蝴蝶'], ['rainbow', '彩虹']];
export const english: Question[] = englishWords.map(([word, meaning], i) => {
  const options = [meaning, englishWords[(i + 3) % 20][1], englishWords[(i + 7) % 20][1], englishWords[(i + 11) % 20][1]];
  const answer = i % 4; [options[0], options[answer]] = [options[answer], options[0]];
  return q('en' + i, word + ' 的中文意思是？', options, answer, word + '：' + meaning);
});
const poems = [
  q('po1', '床前明月光，疑是＿。', ['地上霜', '天上星', '水中月', '山上雪'], 0),
  q('po2', '春眠不觉晓，＿闻啼鸟。', ['时时', '处处', '夜夜', '天天'], 1),
  q('po3', '谁知盘中餐，＿皆辛苦。', ['人人', '处处', '粒粒', '事事'], 2),
  q('po4', '白日依山尽，＿入海流。', ['长江', '溪水', '江水', '黄河'], 3),
  q('po5', '“鹅，鹅，鹅，曲项向天歌”的作者是？', ['骆宾王', '李白', '杜甫', '王维'], 0),
  q('po6', '“独在异乡为异客”的下一句是？', ['遍插茱萸少一人', '每逢佳节倍思亲', '遥知兄弟登高处', '故人西辞黄鹤楼'], 1),
  q('po7', '两岸猿声啼不住，轻舟已过＿。', ['万重浪', '万里江', '万重山', '万里路'], 2),
  q('po8', '“不识庐山真面目，只缘身在此山中”的作者是？', ['王安石', '李白', '杜牧', '苏轼'], 3),
  q('po9', '“停车坐爱枫林晚”中的“坐”是指？', ['因为', '坐下', '座位', '乘坐'], 0),
  q('po10', '“接天莲叶无穷碧”描写的季节是？', ['春天', '夏天', '秋天', '冬天'], 1),
];
const math: Question[] = Array.from({ length: 20 }, (_, i) => { const a = i + 3, b = i % 6 + 2, result = a * b, answer = i % 4; const options = [result + 1, result - 1, result + b, result - b].map(String); options[answer] = String(result); return q('math' + i, a + ' × ' + b + ' = ？', options, answer, a + ' × ' + b + ' = ' + result); });
const names = '陈星禾 许知远 林沐阳 苏念安 沈若曦 周景行 宋予初 何一诺 赵书言 李思齐 王梓涵 张奕辰 吴可欣 郑浩然 徐嘉宁 孙语桐 胡子墨 朱安然 高亦凡 罗雨晴 梁知夏 谢明轩 唐乐瑶 韩清越 冯心悦 于泽宇 董诗涵 萧云舒 程亦然 曹嘉禾 袁若宁 邓星辰 许安宁 林书亦 沈晨曦 夏一川'.split(' ');
export function createWorkspace(demo = true): Workspace {
  const now = Date.now();
  const subjects = [{ id: 'chinese', name: '语文', icon: '📚', color: 'purple' }, { id: 'english', name: '英语', icon: '🔤', color: 'green' }, { id: 'math', name: '数学', icon: '🧮', color: 'yellow' }];
  const empty: Workspace = { version: 1, profile: { name: '林老师', school: '云杉实验小学' }, classes: [], students: [], subjects, banks: [], matches: [], quotas: {}, seats: {} };
  if (!demo) return empty;
  const classes = ['四年级（1）班', '四年级（2）班', '五年级（1）班'].map((name, i) => ({ id: 'class' + i, name, description: '', color: ['purple', 'green', 'yellow'][i] }));
  const students = classes.flatMap((c, n) => names.slice(0, n === 1 ? 32 : 36).map((name, i) => ({ id: c.id + '-s' + i, classId: c.id, number: String(i + 1).padStart(3, '0'), name: n === 0 ? name : names[(i + n * 7) % names.length], avatar: i % 8 })));
  const banks = [
    { id: 'idioms', subjectId: 'chinese', name: '成语小达人', description: '趣味成语 · 补全与释义', icon: '🏮', questions: idioms, updatedAt: now },
    { id: 'poems', subjectId: 'chinese', name: '诗词里的四季', description: '古诗积累 · 名句与理解', icon: '🌿', questions: poems, updatedAt: now - 86400_000 },
    { id: 'english', subjectId: 'english', name: '单词奇遇记', description: '常用单词 · 词义选择', icon: '🍎', questions: english, updatedAt: now - 2 * 86400_000 },
    { id: 'math', subjectId: 'math', name: '口算冒险岛', description: '乘法练习 · 思维热身', icon: '🚀', questions: math, updatedAt: now - 3 * 86400_000 },
  ];
  const matches: Match[] = [];
  for (let i = 0; i < 54; i++) {
    const subjectId = i % 3 === 0 ? 'english' : i % 5 === 0 ? 'math' : 'chinese';
    const bank = banks.find(x => x.subjectId === subjectId)!;
    const left = students[(i * 7 + 2) % 36], right = students[(i * 11 + 9) % 36 === (i * 7 + 2) % 36 ? (i * 11 + 10) % 36 : (i * 11 + 9) % 36];
    const earliest = Math.min(now - 1000, Date.parse(weekKey(now) + 'T08:00:00+08:00'));
    const createdAt = Math.round(earliest + (now - earliest) * (i + 1) / 55);
    const questions = bank.questions.slice(0, 10);
    const players = [left, right].map((s, side) => {
      const correct = 4 + ((i * (side + 2) + side) % 7), elapsed = 42000 + ((i * 17 + side * 29) % 130) * 1000;
      return { studentId: s.id, name: s.name, number: s.number, avatar: s.avatar, questions, answers: questions.map((question, index) => ({ questionId: question.id, choice: index < correct ? question.answer : (question.answer + 1) % 4, at: createdAt - elapsed + index * 2000 })), correct, wrong: 10 - correct, unanswered: 0, score: correct * 10 - (10 - correct) * 5, elapsed, finishedAt: createdAt };
    }) as [PlayerResult, PlayerResult];
    const winner = players[0].score === players[1].score ? (players[0].elapsed === players[1].elapsed ? null : players[0].elapsed < players[1].elapsed ? 0 : 1) : players[0].score > players[1].score ? 0 : 1;
    matches.push({ id: 'demo-' + i, classId: 'class0', subjectId, bankName: bank.name, createdAt, count: 10, duration: 180000, status: 'completed', players, winner });
  }
  return { ...empty, classes, students, banks, matches, seats: { class0: { rows: 6, cols: 6, aisles: [2, 4], blocked: [], locked: [0, 1], assignments: Object.fromEntries(students.filter(s => s.classId === 'class0').map((s, i) => [i, s.id])), updatedAt: now } } };
}
