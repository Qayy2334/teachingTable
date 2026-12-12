import { useState } from 'react';
import { Armchair, Check, GripVertical, LayoutGrid, LockKeyhole, Printer, RotateCcw, Save, Search, Settings2, Shuffle, UnlockKeyhole, X } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { moveStudent, randomizeSeats, resizeSeats } from '../domain/engine';
import { DEFAULT_SEATS } from '../domain/types';
import type { SeatPlan } from '../domain/types';
import { Avatar, Badge, Button, ClassSelect, Confirm, Empty, Modal, PageHeading, useScope } from '../components/ui';

export function Seating() {
  const { data, update, notify } = useWorkspace(), { classId } = useScope();
  const plan = data.seats[classId] || DEFAULT_SEATS;
  const roster = data.students.filter(s => s.classId === classId && !s.archived);
  const [selectedState, setSelected] = useState<{ classId: string; studentId: string } | null>(null), [search, setSearch] = useState(''), [layout, setLayout] = useState(false), [clear, setClear] = useState(false), [editingSpaces, setEditingSpaces] = useState(false);
  const selected = selectedState?.classId === classId ? selectedState.studentId : null;
  const assigned = new Set(Object.values(plan.assignments)), pool = roster.filter(s => !assigned.has(s.id)), currentClass = data.classes.find(c => c.id === classId);
  const capacity = plan.rows * plan.cols - plan.blocked.length;
  const save = (next: SeatPlan) => update(d => ({ ...d, seats: { ...d.seats, [classId]: { ...next, updatedAt: Date.now() } } }));
  const move = (studentId: string, target: number | null) => { try { save(moveStudent(plan, studentId, target)); setSelected(null); } catch (e) { notify((e as Error).message); } };
  const randomize = () => { try { save(randomizeSeats(plan, roster)); setSelected(null); notify('随机排座完成，已锁定的座位保持不变'); } catch (e) { notify((e as Error).message); } };
  const seatClick = (index: number) => {
    if (editingSpaces) {
      if (plan.locked.includes(index)) { notify('请先解锁这个座位'); return; }
      const blocked = plan.blocked.includes(index) ? plan.blocked.filter(i => i !== index) : [...plan.blocked, index];
      const assignments = { ...plan.assignments }; if (blocked.includes(index)) delete assignments[index];
      save({ ...plan, blocked, assignments }); return;
    }
    if (plan.blocked.includes(index)) return;
    if (selected) { move(selected, index); return; }
    const id = plan.assignments[index];
    if (!id) return;
    if (plan.locked.includes(index)) { notify('该座位已锁定，点击小锁可以解锁'); return; }
    setSelected({ classId, studentId: id });
  };
  return <>
    <div className="no-print"><PageHeading title="班级座位表" subtitle="随机排座，轻松微调。锁定的位置，重新随机时也会留在原地。"><ClassSelect /></PageHeading></div>
    {!currentClass ? <section className="panel"><Empty title="先选择一个班级" description="到我的班级导入学生后，就可以开始排座了。" /></section> : <>
      <div className="seating-toolbar no-print"><div className="button-group"><Button onClick={randomize} disabled={!roster.length}><Shuffle size={17} />随机排座</Button><Button variant="secondary" onClick={() => setLayout(true)}><Settings2 size={17} />布局设置</Button><Button variant={editingSpaces ? 'primary' : 'secondary'} onClick={() => { setEditingSpaces(!editingSpaces); setSelected(null); }}><LayoutGrid size={17} />{editingSpaces ? '完成空位设置' : '设置空位'}</Button></div><div className="button-group"><button className="icon-button" aria-label="清空座位安排" onClick={() => setClear(true)}><RotateCcw size={18} /></button><Button variant="secondary" onClick={() => window.print()}><Printer size={17} />打印</Button><Button variant="secondary" onClick={() => { save(plan); notify('座位表已保存，重新打开会恢复当前安排'); }}><Save size={17} />保存座位表</Button></div></div>
      <div className="seating-workspace">
        <aside className="panel unseated-panel no-print" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (roster.some(s => s.id === id)) move(id, null); }}><div className="panel-heading"><div><h3>待安排学生 <Badge color="gray">{pool.length}</Badge></h3><p>拖入座位，或点击学生后点座位</p></div></div><label className="search-box"><Search size={16} /><input placeholder="搜索学生…" value={search} onChange={e => setSearch(e.target.value)} /></label><div className="unseated-list">{pool.filter(s => s.name.includes(search) || s.number.includes(search)).map(s => <button key={s.id} className={'unseated-student ' + (selected === s.id ? 'selected' : '')} draggable onDragStart={e => e.dataTransfer.setData('text/plain', s.id)} onClick={() => setSelected(selected === s.id ? null : { classId, studentId: s.id })}><GripVertical size={14} /><Avatar index={s.avatar} size="sm" /><span><strong>{s.name}</strong><small>{s.number}</small></span></button>)}{!pool.length && <div className="all-seated"><span>🌱</span><strong>已全部安排</strong><p>将学生拖回这里，<br />可以暂时移出座位。</p></div>}</div>{selected && <Button variant="secondary" className="full-width" onClick={() => move(selected, null)}>移回待安排区</Button>}</aside>
        <section className="panel classroom-board"><div className="classroom-board-header"><div><h2>{currentClass.name} <span>座位表</span></h2></div><div className="seating-counts"><span><i className="legend-dot purple-dot" />{assigned.size} / {roster.length} 已安排</span><span><LockKeyhole size={13} />{plan.locked.length} 已锁定</span></div></div>
          <div className="teacher-desk"><span>👩🏻‍🏫</span>讲台<span className="front-label">教室前方</span></div>
          {editingSpaces && <div className="seating-mode-hint no-print"><LayoutGrid size={15} />点击格子设为或取消空位，原学生会回到待安排区。</div>}
          {selected && !editingSpaces && <div className="seating-mode-hint no-print"><Check size={15} />已选中 {roster.find(s => s.id === selected)?.name}，点击目标座位进行移动或交换。<button className="icon-button" aria-label="取消选择学生" onClick={() => setSelected(null)}><X size={15} /></button></div>}
          <div className="seat-grid-scroll"><div className="seat-grid" style={{ minWidth: plan.cols > 8 ? plan.cols * 78 : undefined }}>{Array.from({ length: plan.rows }, (_, row) => <div className="seat-row" key={row}><span className="row-number">{row + 1}</span>{Array.from({ length: plan.cols }, (_, col) => {
            const index = row * plan.cols + col, student = roster.find(s => s.id === plan.assignments[index]), blocked = plan.blocked.includes(index), locked = plan.locked.includes(index);
            return <div key={index} className={'seat-slot ' + (blocked ? 'seat-blocked' : '') + (locked ? ' seat-locked' : '') + (student?.id === selected ? ' seat-selected' : '') + (plan.aisles.includes(col + 1) ? ' after-aisle' : '')} draggable={!!student && !locked && !editingSpaces} onDragStart={e => { if (student && !locked) e.dataTransfer.setData('text/plain', student.id); }} onDragOver={e => { if (!blocked && !locked) e.preventDefault(); }} onDrop={e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (roster.some(s => s.id === id)) move(id, index); }}>
              <button className="seat-main" aria-label={row + 1 + '排' + (col + 1) + '列' + (student ? ' ' + student.name : blocked ? ' 空位' : ' 空座位') + (locked ? ' 已锁定' : '')} onClick={() => seatClick(index)}>{blocked ? <><span className="blocked-cross">×</span><small>空位</small></> : student ? <><Avatar index={student.avatar} /><strong>{student.name}</strong><small>{student.number}</small></> : <><Armchair size={23} /><small>空座位</small></>}</button>
              {student && !editingSpaces && <button className="seat-lock-button no-print" aria-label={(locked ? '解锁' : '锁定') + student.name + '的座位'} title={locked ? '点击解锁' : '点击锁定'} onClick={() => save({ ...plan, locked: locked ? plan.locked.filter(i => i !== index) : [...plan.locked, index] })}>{locked ? <LockKeyhole size={13} /> : <UnlockKeyhole size={13} />}</button>}
            </div>;
          })}</div>)}</div></div>
          <div className="classroom-back"><span />教室后方<span /></div><div className="seat-board-footer"><span><LockKeyhole size={13} />锁定座位不参与随机调整</span><span>{capacity} 个可用座位 · {plan.rows} 排 {plan.cols} 列</span><span className="no-print"><Check size={13} />调整自动保存</span></div>
        </section>
      </div>
      <div className="gentle-banner seating-tips no-print"><span>💡</span><div><strong>操作说明</strong><p>拖动学生可以交换位置；触摸屏上可先点学生、再点座位。点击座位右上角的小锁，让指定位置在重新随机时保持不变。</p></div></div>
    </>}
    {layout && <Modal title="设置教室布局" onClose={() => setLayout(false)}><form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget), rows = Number(f.get('rows')), cols = Number(f.get('cols')); if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || rows > 12 || cols < 1 || cols > 12) return; const aisles = [...new Set(String(f.get('aisles')).split(/[,，\s]+/).map(Number).filter(x => Number.isInteger(x) && x > 0 && x < cols))]; const next = resizeSeats(plan, rows, cols); save({ ...next, aisles }); setLayout(false); setSelected(null); notify('教室布局已更新，超出范围的学生已移回待安排区'); }}><div className="modal-body form-stack"><div className="form-grid"><label>排数<input name="rows" type="number" min={1} max={12} required defaultValue={plan.rows} /></label><label>每排列数<input name="cols" type="number" min={1} max={12} required defaultValue={plan.cols} /></label></div><label>在哪些列之后留过道<input name="aisles" defaultValue={plan.aisles.join(', ')} placeholder="例如：2, 4" /><small className="muted">填写列号，用逗号分隔。过道不占用学生座位。</small></label><p className="muted small">每个格子代表一名学生。缩小布局时，超出范围的学生会移回待安排区，已有名单和比赛积分不受影响。</p></div><footer><Button variant="secondary" onClick={() => setLayout(false)}>取消</Button><Button type="submit">应用布局</Button></footer></form></Modal>}
    {clear && <Confirm title="清空当前班级的座位安排？" label="确认清空" onClose={() => setClear(false)} onConfirm={() => { save({ ...plan, assignments: {}, locked: [] }); setSelected(null); setClear(false); notify('座位已清空，学生全部回到待安排区'); }}>学生会全部回到待安排区，同时解除座位锁定。行列、过道及空位设置继续保留。</Confirm>}
  </>;
}
