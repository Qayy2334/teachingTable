import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Armchair, Check, GripVertical, Printer, RotateCcw, Save, Search, Settings2, Shuffle, X } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { useSeatDrag } from '../hooks/useSeatDrag';
import { moveStudent, normalizeSeats, randomizeSeats, resizeSeats } from '../domain/engine';
import { DEFAULT_SEATS } from '../domain/types';
import type { SeatPlan } from '../domain/types';
import { Avatar, Badge, Button, ClassSelect, Confirm, Empty, Modal, PageHeading, useScope } from '../components/ui';

export function Seating() {
  const { data, update, notify } = useWorkspace(), { classId } = useScope();
  const roster = data.students.filter(student => student.classId === classId && !student.archived);
  const plan = normalizeSeats(data.seats[classId] || DEFAULT_SEATS, roster);
  const [selection, setSelection] = useState<{ classId: string; studentId: string } | null>(null);
  const [search, setSearch] = useState(''), [layout, setLayout] = useState(false), [clear, setClear] = useState(false);
  const selected = selection?.classId === classId && roster.some(student => student.id === selection.studentId) ? selection.studentId : null;
  const assigned = new Set(Object.values(plan.assignments)), pool = roster.filter(student => !assigned.has(student.id));
  const currentClass = data.classes.find(item => item.id === classId);
  const save = (next: SeatPlan) => {
    const clean = normalizeSeats(next, roster);
    update(current => ({ ...current, seats: { ...current.seats, [classId]: { ...clean, updatedAt: Date.now() } } }));
  };
  const move = (studentId: string, target: number | null) => {
    if (!roster.some(student => student.id === studentId)) return;
    try { save(moveStudent(plan, studentId, target)); setSelection(null); }
    catch (error) { notify((error as Error).message); }
  };
  const { drag, target, handlers, suppressClick } = useSeatDrag(classId, move);
  const draggedStudent = drag ? roster.find(student => student.id === drag.studentId) : undefined;
  const choose = (studentId: string) => setSelection(selected === studentId ? null : { classId, studentId });
  const seatClick = (index: number) => {
    if (selected) { move(selected, index); return; }
    if (plan.assignments[index]) choose(plan.assignments[index]);
  };
  const randomize = () => {
    try { save(randomizeSeats(plan, roster)); setSelection(null); notify('随机排座完成'); }
    catch (error) { notify((error as Error).message); }
  };

  return <div onClickCapture={event => { if (suppressClick()) { event.preventDefault(); event.stopPropagation(); } }}>
    <div className="no-print"><PageHeading title="班级座位表"><ClassSelect /></PageHeading></div>
    {!currentClass ? <section className="panel"><Empty title="先选择一个班级" description="请先创建班级并导入学生。" /></section> : <>
      <div className="seating-toolbar no-print">
        <div className="button-group"><Button onClick={randomize} disabled={!roster.length}><Shuffle size={17} />随机排座</Button><Button variant="secondary" onClick={() => setLayout(true)}><Settings2 size={17} />布局设置</Button></div>
        <div className="button-group"><button className="icon-button" aria-label="清空座位安排" onClick={() => setClear(true)}><RotateCcw size={18} /></button><Button variant="secondary" onClick={() => window.print()}><Printer size={17} />打印</Button><Button variant="secondary" onClick={() => { save(plan); notify('座位表已保存'); }}><Save size={17} />保存座位表</Button></div>
      </div>
      <div className="seating-workspace">
        <aside className={'panel unseated-panel no-print' + (target === 'pool' ? ' seat-drop-target' : '')} data-seat-target="pool" data-seat-class={classId}>
          <div className="panel-heading"><h3>待安排学生 <Badge color="gray">{pool.length}</Badge></h3></div>
          <label className="search-box"><Search size={16} /><input placeholder="搜索学生…" value={search} onChange={event => setSearch(event.target.value)} /></label>
          <div className="unseated-list">{pool.filter(student => student.name.includes(search) || student.number.includes(search)).map(student => <button key={student.id} type="button" className={'unseated-student seat-draggable' + (selected === student.id ? ' selected' : '') + (drag?.studentId === student.id ? ' seat-drag-source' : '')} draggable={false} {...handlers(student.id)} onClick={() => choose(student.id)}>
            <GripVertical size={14} /><Avatar index={student.avatar} size="sm" /><span><strong>{student.name}</strong><small>{student.number}</small></span>
          </button>)}{!pool.length && <div className="all-seated"><strong>已全部安排</strong></div>}</div>
          {selected && <Button variant="secondary" className="full-width" onClick={() => move(selected, null)}>移回待安排区</Button>}
        </aside>
        <section className="panel classroom-board">
          <div className="classroom-board-header"><h2>{currentClass.name} <span>座位表</span></h2><div className="seating-counts"><span>{assigned.size} / {roster.length} 已安排</span></div></div>
          <div className="teacher-desk"><span>👩🏻‍🏫</span>讲台<span className="front-label">教室前方</span></div>
          {selected && !drag && <div className="seating-mode-hint no-print"><Check size={15} />已选中 {roster.find(student => student.id === selected)?.name}，点击目标座位。<button className="icon-button" aria-label="取消选择学生" onClick={() => setSelection(null)}><X size={15} /></button></div>}
          <div className="seat-grid-scroll"><div className="seat-grid" style={{ minWidth: plan.cols > 8 ? plan.cols * 78 : undefined }}>
            {Array.from({ length: plan.rows }, (_, row) => <div className="seat-row" key={row}><span className="row-number">{row + 1}</span>{Array.from({ length: plan.cols }, (_, col) => {
              const index = row * plan.cols + col, student = roster.find(item => item.id === plan.assignments[index]);
              return <div key={index} data-seat-target={index} data-seat-class={classId} className={'seat-slot' + (student?.id === selected ? ' seat-selected' : '') + (target === index ? ' seat-drop-target' : '') + (drag?.studentId === student?.id && student ? ' seat-drag-source' : '') + (plan.aisles.includes(col + 1) ? ' after-aisle' : '')}>
                <button type="button" className={'seat-main' + (student ? ' seat-draggable' : '')} draggable={false} {...(student ? handlers(student.id) : {})} aria-label={row + 1 + '排' + (col + 1) + '列' + (student ? ' ' + student.name : ' 空座位')} onClick={() => seatClick(index)}>
                  {student ? <><Avatar index={student.avatar} /><strong>{student.name}</strong><small>{student.number}</small></> : <><Armchair size={23} /><small>空座位</small></>}
                </button>
              </div>;
            })}</div>)}
          </div></div>
          <div className="classroom-back"><span />教室后方<span /></div>
          <div className="seat-board-footer"><span>{plan.rows * plan.cols} 个座位 · {plan.rows} 排 {plan.cols} 列</span><span className="no-print"><Check size={13} />调整自动保存</span></div>
        </section>
      </div>
    </>}
    {drag && draggedStudent && createPortal(<div className="seat-drag-ghost" aria-hidden="true" style={{ left: drag.x, top: drag.y }}><Avatar index={draggedStudent.avatar} size="sm" /><span>{draggedStudent.name}</span></div>, document.body)}
    {layout && <Modal title="设置教室布局" onClose={() => setLayout(false)}><form onSubmit={event => {
      event.preventDefault(); const form = new FormData(event.currentTarget), rows = Number(form.get('rows')), cols = Number(form.get('cols'));
      if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || rows > 12 || cols < 1 || cols > 12) return;
      const aisles = [...new Set(String(form.get('aisles')).split(/[,，\s]+/).map(Number).filter(value => Number.isInteger(value) && value > 0 && value < cols))];
      save({ ...resizeSeats(plan, rows, cols), aisles }); setLayout(false); setSelection(null); notify('教室布局已更新');
    }}><div className="modal-body form-stack"><div className="form-grid"><label>排数<input name="rows" type="number" min={1} max={12} required defaultValue={plan.rows} /></label><label>每排列数<input name="cols" type="number" min={1} max={12} required defaultValue={plan.cols} /></label></div><label>在哪些列之后留过道<input name="aisles" defaultValue={plan.aisles.join(', ')} placeholder="例如：2, 4" /></label></div><footer><Button variant="secondary" onClick={() => setLayout(false)}>取消</Button><Button type="submit">应用布局</Button></footer></form></Modal>}
    {clear && <Confirm title="清空当前班级的座位安排？" label="确认清空" onClose={() => setClear(false)} onConfirm={() => { save({ ...plan, assignments: {} }); setSelection(null); setClear(false); notify('座位已清空'); }}>学生全部回到待安排区，行列和过道设置保留。</Confirm>}
  </div>;
}
