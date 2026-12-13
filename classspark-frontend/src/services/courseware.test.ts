import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createDemoPptx } from '../data/coursewareDemo';
import { clampPage, coursewareReturnPath, progressMatches, readCoursewareLaunch, validateCoursewareFile } from '../domain/courseware';
import type { Courseware, CoursewareLaunch } from '../domain/courseware';
import { cleanLocalDeletion, coursewareRepository as repository } from './coursewareRepository';
import { renderCourseware } from './coursewareRenderer';
import { makeMatch, finishMatch } from '../domain/engine';
import { createWorkspace } from '../data/seed';
import { DEFAULT_QUOTA } from '../domain/types';

const document = (ownerId: string, id: string, revision = 'v1'): Courseware => ({ ownerId, id, revision, name: '课件', description: '', subjectId: 'chinese', grade: '', unit: '', bankId: 'idioms', kind: 'pptx', fileName: '课件.pptx', size: 100, pageCount: 6, createdAt: 1, updatedAt: 1, favorite: false });
describe('真实课件文件与课堂上下文', () => {
  it('真实 PPTX 解析出中文、英语、形状和正确的页面尺寸，而非占位预览', async () => {
    for (const kind of ['idiom', 'english'] as const) {
      const bytes = createDemoPptx(kind), file = new File([bytes.slice().buffer as ArrayBuffer], 'example.pptx');
      const deck = await renderCourseware(file, 'pptx'), first = await deck.page(0);
      expect(deck.pageCount).toBe(kind === 'idiom' ? 6 : 5);
      expect(deck.width / deck.height).toBeCloseTo(16 / 9);
      expect(first.kind).toBe('html');
      if (first.kind === 'html') expect(first.html).toContain(kind === 'idiom' ? '成语里的小智慧' : 'Hello, little explorers!');
    }
  });
  it('拒绝伪装或损坏的 PPTX，校验文件大小和格式', async () => {
    expect(() => validateCoursewareFile({ name: 'old.ppt', size: 200 })).toThrow('PPTX');
    expect(() => validateCoursewareFile({ name: 'big.pptx', size: 101 * 1024 * 1024 })).toThrow('100 MB');
    expect(() => validateCoursewareFile({ name: 'empty.pdf', size: 0 })).toThrow('为空');
    await expect(renderCourseware(new Blob(['invalid zip']), 'pptx')).rejects.toThrow();
    expect(clampPage(500, 6)).toBe(5); expect(clampPage(-2, 6)).toBe(0); expect(clampPage(NaN, 6)).toBe(0);
  });
  it('比赛结算保留课件原页，返回路径安全编码，拒绝非法上下文', () => {
    const context: CoursewareLaunch = { coursewareId: 'id/with space', revision: 'v2', page: 3, classId: 'class0', subjectId: 'chinese', bankId: 'idioms' };
    const match = makeMatch(createWorkspace(), 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 5, 180000, DEFAULT_QUOTA);
    match.coursewareContext = context;
    expect(finishMatch(match).coursewareContext).toEqual(context);
    expect(coursewareReturnPath(context)).toContain('id%2Fwith%20space?class=class0&page=3&revision=v2');
    expect(readCoursewareLaunch({ coursewareLaunch: context })).toEqual(context);
    expect(readCoursewareLaunch({ coursewareLaunch: { ...context, page: -1 } })).toBeUndefined();
  });
});
describe('独立 IndexedDB 课件存储', () => {
  it('删除题库解除同教师课件及回收站的关联，保留文件和其他教师数据', async () => {
    const doc = document('delete-owner', 'bank-clean'), trash = { ...document('delete-owner', 'bank-trash'), trashedAt: 5 }, other = document('delete-other', 'bank-clean');
    for (const value of [doc, trash, other]) await repository.save(value, new Blob(['keep-file']));
    await repository.saveProgress({ ownerId: doc.ownerId, classId: 'c1', coursewareId: doc.id, revision: doc.revision, page: 2, updatedAt: 1 });
    await cleanLocalDeletion(doc.ownerId, 'bank', 'idioms');
    expect((await repository.get(doc.ownerId, doc.id))?.bankId).toBe('');
    expect((await repository.get(doc.ownerId, trash.id))?.bankId).toBe('');
    expect((await repository.get(doc.ownerId, trash.id))?.trashedAt).toBe(5);
    expect((await repository.get(other.ownerId, other.id))?.bankId).toBe('idioms');
    expect(await (await repository.file(doc))?.text()).toBe('keep-file');
    expect((await repository.progress(doc.ownerId, 'c1', doc.id, doc.revision))?.page).toBe(2);
  });
  it('删除班级仅清理该教师该班的课件进度', async () => {
    const progress = { ownerId: 'delete-progress', classId: 'c1', coursewareId: 'lesson', revision: 'v1', page: 2, updatedAt: 1 };
    await repository.saveProgress(progress); await repository.saveProgress({ ...progress, classId: 'c2' }); await repository.saveProgress({ ...progress, ownerId: 'other-progress' });
    await cleanLocalDeletion(progress.ownerId, 'class', 'c1');
    expect(await repository.progress(progress.ownerId, 'c1', 'lesson', 'v1')).toBeUndefined();
    expect((await repository.progress(progress.ownerId, 'c2', 'lesson', 'v1'))?.page).toBe(2);
    expect((await repository.progress('other-progress', 'c1', 'lesson', 'v1'))?.page).toBe(2);
  });

  it('原文件与封面保存后可读取，按教师隔离，回收站与恢复保留进度', async () => {
    const doc = document('teacher-a', 'isolation'), other = document('teacher-b', 'isolation');
    const cover = { kind: 'image' as const, src: 'data:image/png;base64,AA', width: 1280, height: 720 };
    await repository.save(doc, new Blob(['original']), cover); await repository.save(other, new Blob(['other']));
    await repository.saveProgress({ ownerId: doc.ownerId, classId: 'c1', coursewareId: doc.id, revision: doc.revision, page: 2, updatedAt: 1 });
    expect(await (await repository.file(doc))?.text()).toBe('original');
    expect(await repository.cover(doc)).toEqual(cover);
    expect((await repository.list('teacher-a')).map(x => x.ownerId)).toEqual(['teacher-a']);
    await repository.save({ ...doc, trashedAt: 1 }); expect((await repository.get(doc.ownerId, doc.id))?.trashedAt).toBe(1);
    await repository.save({ ...doc, trashedAt: undefined }); expect((await repository.progress(doc.ownerId, 'c1', doc.id, doc.revision))?.page).toBe(2);
    await repository.purge(doc);
    expect(await repository.file(doc)).toBeUndefined(); expect(await repository.cover(doc)).toBeUndefined();
    expect(await repository.progress(doc.ownerId, 'c1', doc.id, doc.revision)).toBeUndefined();
    expect(await (await repository.file(other))?.text()).toBe('other');
  });
  it('班级与课件版本分别记录进度，替换后不会使用旧版本页码', async () => {
    const doc = document('teacher-c', 'replacement'), replacement = { ...doc, revision: 'v2', pageCount: 2 };
    const progress = { ownerId: doc.ownerId, classId: 'c1', coursewareId: doc.id, revision: doc.revision, page: 5, updatedAt: 1 };
    await repository.save(doc, new Blob(['v1'])); await repository.saveProgress(progress);
    await repository.save(replacement, new Blob(['v2']));
    expect(progressMatches(progress, replacement, 'c1')).toBe(false);
    expect(progressMatches(progress, doc, 'c2')).toBe(false);
    expect(await repository.progress(doc.ownerId, 'c2', doc.id, 'v1')).toBeUndefined();
    expect(await repository.progress(doc.ownerId, 'c1', doc.id, 'v2')).toBeUndefined();
    expect(await (await repository.file(replacement))?.text()).toBe('v2');
    await repository.purge(replacement); expect(await repository.file(doc)).toBeUndefined();
  });
});
