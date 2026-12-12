import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, Download, Maximize2, Minimize2, Monitor, Play, RotateCcw, Swords } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../hooks/useWorkspace';
import { Badge, Button, Empty } from '../components/ui';
import { SlideSurface } from '../components/courseware/SlideSurface';
import type { Courseware, CoursewareLaunch, SlideCover } from '../domain/courseware';
import { clampPage } from '../domain/courseware';
import { coursewareRepository as repository } from '../services/coursewareRepository';
import { downloadCourseware, loadCourseware } from '../services/coursewareRenderer';
import type { CoursewareDeck } from '../services/coursewareRenderer';

export function CoursewareViewer() {
  const { id = '' } = useParams(), navigate = useNavigate(), [params, setParams] = useSearchParams();
  const { owner, data, notify, remote, classId: globalClass, setClassId: setGlobalClass, setSubjectId } = useWorkspace();
  const requested = params.get('class');
  const [classId, setClassId] = useState(requested !== null ? requested : globalClass);
  const [doc, setDoc] = useState<Courseware>(), [deck, setDeck] = useState<CoursewareDeck>(), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [page, setPage] = useState(0), [pageInput, setPageInput] = useState('1'), [ready, setReady] = useState(false), [readyFor, setReadyFor] = useState(''), [resumed, setResumed] = useState(false), [presenting, setPresenting] = useState(false);
  const root = useRef<HTMLDivElement>(null), queryApplied = useRef(false);
  const classes = data.classes.filter(c => !c.archived), validClass = classes.some(c => c.id === classId) ? classId : '';
  useEffect(() => {
    let alive = true; setDoc(undefined); setDeck(undefined); setReady(false); setError(''); queryApplied.current = false;
    (async () => {
      const document = await repository.get(owner, id);
      if (!document || document.trashedAt) throw new Error('这份课件不存在，或已移入回收站。请返回课件库查看。');
      const loaded = await loadCourseware(document);
      if (!alive) return;
      setDoc(document); setDeck(loaded);
      await repository.save({ ...document, lastOpenedAt: Date.now() });
    })().catch(e => { if (alive) setError(e.message || '课件无法打开，请重新上传'); });
    return () => { alive = false; };
  }, [owner, id, retry]);
  const progressScope = [owner, doc?.id, doc?.revision, validClass].join(':');
  useEffect(() => {
    if (!doc || !deck) return;
    let alive = true; setReady(false); setReadyFor('');
    (async () => {
      const saved = validClass ? await repository.progress(owner, validClass, doc.id, doc.revision) : undefined;
      if (!alive) return;
      const queryPage = !queryApplied.current && params.get('revision') === doc.revision && params.get('class') === validClass && params.has('page') ? Number(params.get('page')) : undefined;
      const target = clampPage(queryPage ?? saved?.page ?? 0, deck.pageCount);
      queryApplied.current = true; setPage(target); setPageInput(String(target + 1)); setResumed(queryPage === undefined && target > 0); setReadyFor(progressScope); setReady(true);
    })().catch(e => { if (alive) { setPage(0); setPageInput('1'); setReadyFor(progressScope); setReady(true); notify(e.message); } });
    return () => { alive = false; };
  }, [doc?.id, doc?.revision, deck, validClass, owner]);
  useEffect(() => {
    if (!doc || !deck || !ready || readyFor !== progressScope) return;
    setPageInput(String(page + 1));
    setParams({ class: validClass, revision: doc.revision, page: String(page) }, { replace: true });
    if (validClass) void repository.saveProgress({ ownerId: owner, classId: validClass, coursewareId: doc.id, revision: doc.revision, page, updatedAt: Date.now() }).catch(e => notify(e.message));
  }, [doc?.id, doc?.revision, ready, readyFor, page, validClass, owner]);
  useEffect(() => {
    const changed = () => { if (!document.fullscreenElement) setPresenting(false); };
    document.addEventListener('fullscreenchange', changed);
    return () => { document.removeEventListener('fullscreenchange', changed); if (document.fullscreenElement === root.current) void document.exitFullscreen().catch(() => {}); };
  }, []);
  const go = (target: number) => { if (!deck || !ready) return; setPage(clampPage(target, deck.pageCount)); setResumed(false); };
  const stopPresenting = () => { setPresenting(false); if (document.fullscreenElement === root.current) void document.exitFullscreen().catch(() => {}); };
  const present = (fromStart: boolean) => {
    if (fromStart) go(0);
    setPresenting(true);
    if (root.current?.requestFullscreen && !document.fullscreenElement) void root.current.requestFullscreen().catch(() => notify('已进入网页演示模式；浏览器未允许系统全屏'));
  };
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { stopPresenting(); return; }
      if (!ready || !deck || event.ctrlKey || event.metaKey || event.altKey || (event.target instanceof HTMLElement && event.target.closest('input,select,textarea,[contenteditable]')) || document.querySelector('dialog[open]')) return;
      if (event.key === ' ' && event.target instanceof HTMLElement && event.target.closest('button')) return;
      const next = ['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(event.key), previous = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key);
      if (next || previous || event.key === 'Home' || event.key === 'End') { event.preventDefault(); go(event.key === 'Home' ? 0 : event.key === 'End' ? deck.pageCount - 1 : page + (next ? 1 : -1)); }
    };
    window.addEventListener('keydown', keydown); return () => window.removeEventListener('keydown', keydown);
  }, [page, ready, deck]);
  const launch = async () => {
    if (!doc || !validClass || !bank || !ready) return;
    try {
      await repository.saveProgress({ ownerId: owner, classId: validClass, coursewareId: doc.id, revision: doc.revision, page, updatedAt: Date.now() });
      const context: CoursewareLaunch = { coursewareId: doc.id, revision: doc.revision, page, classId: validClass, subjectId: doc.subjectId, bankId: bank.id };
      setGlobalClass(validClass); setSubjectId(doc.subjectId); stopPresenting();
      navigate('/arena', { state: { coursewareLaunch: context } });
    } catch (e) { notify((e as Error).message); }
  };
  const bank = data.banks.find(b => b.id === doc?.bankId && b.subjectId === doc.subjectId), subject = data.subjects.find(s => s.id === doc?.subjectId);
  if (error) return <div className="cw-view-error"><Empty title="课件暂时打不开" description={error}><Button variant="secondary" onClick={() => navigate('/courseware')}>返回课件库</Button><Button onClick={() => setRetry(x => x + 1)}>重新尝试</Button></Empty></div>;
  if (!doc || !deck) return <div className="cw-view-error" role="status"><span className="cw-spinner" /><h2>正在打开课件…</h2><Button variant="secondary" onClick={() => navigate('/courseware')}>返回课件库</Button></div>;
  return <div className={'cw-viewer ' + (presenting ? 'cw-presenting' : '')} ref={root}>
    <header className="cw-viewer-header"><button className="cw-back" aria-label="返回课件库" onClick={() => { stopPresenting(); navigate('/courseware'); }}><ArrowLeft size={20} /></button><div className="cw-viewer-name"><strong>{doc.name}</strong><span><Badge>{subject?.icon} {subject?.name || '课件'}</Badge><small>{doc.kind.toUpperCase()} · {deck.pageCount} 页</small><small><Monitor size={12} /> {remote ? '服务器保存' : '本机保存'}</small></span></div><div className="cw-viewer-actions"><select aria-label="上课班级" value={validClass} onChange={e => { setReady(false); setClassId(e.target.value); if (e.target.value) setGlobalClass(e.target.value); }}><option value="">仅预览，不记录班级进度</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><Button variant="secondary" title="下载原文件" aria-label="下载课件原文件" onClick={() => { void downloadCourseware(doc).catch(e => notify(e.message)); }}><Download size={17} /></Button><Button variant="secondary" disabled={!ready} onClick={() => present(true)}><RotateCcw size={15} />从头演示</Button><Button disabled={!ready} onClick={() => present(false)}><Play size={16} fill="currentColor" />从当前页演示</Button></div></header>
    <div className="cw-viewer-workspace"><aside className="cw-thumbnails"><div className="cw-thumbnail-heading"><BookOpen size={16} /><strong>页面</strong><span>{deck.pageCount}</span></div><div className="cw-thumbnail-list">{Array.from({ length: deck.pageCount }, (_, index) => <Thumbnail key={index} deck={deck} index={index} selected={page === index} onClick={() => go(index)} />)}</div></aside>
      <div className="cw-stage-area">{resumed && <div className="cw-resume-note"><ClockIcon />已接着{classes.find(c => c.id === validClass)?.name || '上次'}的第 {page + 1} 页上课<Button variant="ghost" onClick={() => go(0)}>从第 1 页开始</Button><button aria-label="关闭进度提示" onClick={() => setResumed(false)}>×</button></div>}<div className="cw-main-stage">{ready ? <DeckPage deck={deck} page={page} /> : <span className="cw-spinner" />}</div><div className="cw-viewer-bottom"><span>{ready ? '← → 方向键翻页 · Home / End 首尾页' : '正在读取班级进度…'}</span><div className="cw-pagination"><button aria-label="上一页" disabled={!ready || page === 0} onClick={() => go(page - 1)}><ChevronLeft size={20} /></button><form onSubmit={e => { e.preventDefault(); go(Number(pageInput) - 1); (e.currentTarget.elements[0] as HTMLInputElement).blur(); }}><input aria-label="跳转课件页码" type="number" min={1} max={deck.pageCount} value={pageInput} onChange={e => setPageInput(e.target.value)} onBlur={() => setPageInput(String(page + 1))} /><span>/ {deck.pageCount}</span></form><button aria-label="下一页" disabled={!ready || page === deck.pageCount - 1} onClick={() => go(page + 1)}><ChevronRight size={20} /></button></div><button className="cw-fullscreen-toggle" onClick={() => presenting ? stopPresenting() : present(false)} aria-label={presenting ? '退出演示' : '全屏演示'}>{presenting ? <Minimize2 size={18} /> : <Maximize2 size={18} />}<span>{presenting ? '退出演示 · Esc' : '全屏'}</span></button></div>
      </div>
    </div><footer className="cw-lesson-bar"><div><span className="cw-lesson-icon"><Swords size={20} /></span><span><strong>课堂 PK</strong><small>{bank ? '已关联：' + bank.name + ' · ' + bank.questions.length + ' 道题' : '在课件库的“编辑课件信息”中关联同科目题库'}{!validClass && ' · 请先选择上课班级'}</small></span></div><Button disabled={!validClass || !bank || !ready} onClick={() => { void launch(); }}><Swords size={17} />发起课堂 PK</Button></footer>
    {deck.warnings.length > 0 && <div className="cw-compatibility-note">{deck.warnings[0]}</div>}
  </div>;
}
function ClockIcon() { return <RotateCcw size={16} />; }
function DeckPage({ deck, page }: { deck: CoursewareDeck; page: number }) {
  const [slide, setSlide] = useState<SlideCover>(), [error, setError] = useState('');
  useEffect(() => { let alive = true; setSlide(undefined); setError(''); deck.page(page).then(result => { if (alive) setSlide(result); }).catch(e => { if (alive) setError(e.message); }); return () => { alive = false; }; }, [deck, page]);
  return slide ? <SlideSurface slide={slide} label={'第 ' + (page + 1) + ' 页课件'} /> : error ? <div className="cw-page-error" role="alert">这一页暂时无法显示：{error}</div> : <span className="cw-spinner" />;
}
function Thumbnail({ deck, index, selected, onClick }: { deck: CoursewareDeck; index: number; selected: boolean; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null), [visible, setVisible] = useState(false);
  useEffect(() => { const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setVisible(true); observer.disconnect(); } }, { rootMargin: '180px' }); if (ref.current) observer.observe(ref.current); return () => observer.disconnect(); }, []);
  useEffect(() => { if (selected) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [selected]);
  return <button className={'cw-thumbnail ' + (selected ? 'active' : '')} ref={ref} onClick={onClick} aria-label={'第 ' + (index + 1) + ' 页'} aria-current={selected ? 'page' : undefined}><span>{index + 1}</span><div>{visible && <DeckPage deck={deck} page={index} />}</div></button>;
}
