export type CoursewareKind = 'pptx' | 'pdf';
export type Courseware = {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  subjectId: string;
  grade: string;
  unit: string;
  bankId: string;
  kind: CoursewareKind;
  fileName: string;
  size: number;
  pageCount: number;
  revision: string;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt?: number;
  favorite: boolean;
  trashedAt?: number;
  serverVersion?: number;
  demoKey?: 'idiom' | 'english';
};

export type CoursewareProgress = {
  ownerId: string;
  classId: string;
  coursewareId: string;
  revision: string;
  page: number;
  updatedAt: number;
};

export type CoursewareLaunch = {
  coursewareId: string;
  revision: string;
  page: number;
  classId: string;
  subjectId: string;
  bankId: string;
};

export type SlideCover =
  | { kind: 'html'; html: string; css: string; width: number; height: number }
  | { kind: 'image'; src: string; width: number; height: number };

export const MAX_COURSEWARE_SIZE = 100 * 1024 * 1024;
export const MAX_COURSEWARE_PAGES = 200;

export function validateCoursewareFile(file: Pick<File, 'name' | 'size'>): CoursewareKind {
  if (!file.size) throw new Error('文件为空，请重新选择课件');
  if (file.size > MAX_COURSEWARE_SIZE) throw new Error('单个课件不能超过 100 MB');
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension !== 'pptx' && extension !== 'pdf') {
    throw new Error('请选择 PPTX 或 PDF 文件。旧版 PPT 请先另存为 PPTX。');
  }
  return extension;
}

export function clampPage(page: number, pageCount: number): number {
  return Math.max(0, Math.min(Math.max(0, pageCount - 1), Number.isFinite(page) ? Math.floor(page) : 0));
}

export function formatFileSize(bytes: number): string {
  if (!bytes) return '示例课件';
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

export function progressMatches(progress: CoursewareProgress | undefined, document: Courseware, classId: string): boolean {
  return !!progress && progress.ownerId === document.ownerId && progress.classId === classId &&
    progress.coursewareId === document.id && progress.revision === document.revision;
}

export function coursewareReturnPath(context: CoursewareLaunch): string {
  const params = new URLSearchParams({ class: context.classId, page: String(context.page), revision: context.revision });
  return '/courseware/' + encodeURIComponent(context.coursewareId) + '?' + params;
}

export function readCoursewareLaunch(state: unknown): CoursewareLaunch | undefined {
  if (!state || typeof state !== 'object') return;
  const value = (state as { coursewareLaunch?: Partial<CoursewareLaunch> }).coursewareLaunch;
  if (!value || typeof value.coursewareId !== 'string' || typeof value.revision !== 'string' ||
    typeof value.classId !== 'string' || typeof value.subjectId !== 'string' || typeof value.bankId !== 'string' ||
    typeof value.page !== 'number' || !Number.isInteger(value.page) || value.page < 0) return;
  return value as CoursewareLaunch;
}
