import { apiEnabled, request, response, ApiError } from './httpClient';
import { currentOwner } from './workspaceRepository';
import type { Courseware, CoursewareProgress, SlideCover } from '../domain/courseware';

type FileEntry = { ownerId: string; coursewareId: string; revision: string; file: Blob };
type CoverEntry = { ownerId: string; coursewareId: string; revision: string; cover: SlideCover };
const DATABASE = 'classspark-courseware';
const VERSION = 1;
let connection: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('当前浏览器不支持课件本地存储，请使用新版 Chrome 或 Edge')); return; }
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('documents', { keyPath: ['ownerId', 'id'] }).createIndex('owner', 'ownerId');
      db.createObjectStore('files', { keyPath: ['ownerId', 'coursewareId', 'revision'] });
      db.createObjectStore('covers', { keyPath: ['ownerId', 'coursewareId', 'revision'] });
      db.createObjectStore('progress', { keyPath: ['ownerId', 'classId', 'coursewareId', 'revision'] });
      db.createObjectStore('flags');
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); connection = undefined; };
      resolve(request.result);
    };
    request.onerror = () => { connection = undefined; reject(new Error('无法打开课件存储，请检查浏览器的存储权限')); };
    request.onblocked = () => { connection = undefined; reject(new Error('其他页面正在使用旧版课件存储，请关闭旧页面后重试')); };
  });
  return connection;
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('读取课件失败'));
  });
}
function completed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(new Error('课件未能保存，可能是浏览器空间不足。请保留原文件后重试。'));
  });
}

async function seed(ownerId: string): Promise<void> {
  if (ownerId !== 'demo') return;
  const db = await open();
  const already = await result(db.transaction('flags').objectStore('flags').get('seeded:' + ownerId));
  if (already) return;
  const transaction = db.transaction(['documents', 'flags'], 'readwrite');
  const done = completed(transaction), now = Date.now();
  const demos: Courseware[] = [
    { id: 'demo-idiom-story', ownerId, name: '成语里的小智慧', description: '从三个成语故事出发，一起发现生活里的道理', subjectId: 'chinese', grade: '四年级', unit: '趣味成语', bankId: 'idioms', kind: 'pptx', fileName: '成语里的小智慧.pptx', size: 0, pageCount: 6, revision: 'demo-v1', createdAt: now, updatedAt: now, favorite: true, demoKey: 'idiom' },
    { id: 'demo-word-adventure', ownerId, name: 'Hello, little explorers!', description: '认识水果与课堂里的英语单词', subjectId: 'english', grade: '四年级', unit: 'Words around us', bankId: 'english', kind: 'pptx', fileName: 'Hello-little-explorers.pptx', size: 0, pageCount: 5, revision: 'demo-v1', createdAt: now - 86400000, updatedAt: now - 86400000, favorite: false, demoKey: 'english' },
  ];
  demos.forEach(document => transaction.objectStore('documents').put(document));
  transaction.objectStore('flags').put(true, 'seeded:' + ownerId);
  await done;
}

const localRepository = {
  async list(ownerId: string): Promise<Courseware[]> {
    await seed(ownerId);
    const db = await open();
    return result(db.transaction('documents').objectStore('documents').index('owner').getAll(ownerId));
  },
  async get(ownerId: string, id: string): Promise<Courseware | undefined> {
    await seed(ownerId);
    return result((await open()).transaction('documents').objectStore('documents').get([ownerId, id]));
  },
  async save(document: Courseware, file?: Blob, cover?: SlideCover): Promise<void> {
    const db = await open(), transaction = db.transaction(['documents', 'files', 'covers'], 'readwrite');
    const done = completed(transaction);
    // Metadata, original file and cover are committed atomically.
    transaction.objectStore('documents').put(document);
    if (file) transaction.objectStore('files').put({ ownerId: document.ownerId, coursewareId: document.id, revision: document.revision, file } satisfies FileEntry);
    if (cover) transaction.objectStore('covers').put({ ownerId: document.ownerId, coursewareId: document.id, revision: document.revision, cover } satisfies CoverEntry);
    await done;
  },
  async file(document: Courseware): Promise<Blob | undefined> {
    const value = await result<FileEntry | undefined>((await open()).transaction('files').objectStore('files').get([document.ownerId, document.id, document.revision]));
    return value?.file;
  },
  async cover(document: Courseware): Promise<SlideCover | undefined> {
    const value = await result<CoverEntry | undefined>((await open()).transaction('covers').objectStore('covers').get([document.ownerId, document.id, document.revision]));
    return value?.cover;
  },
  async cacheCover(document: Courseware, cover: SlideCover): Promise<void> {
    const transaction = (await open()).transaction('covers', 'readwrite'), done = completed(transaction);
    transaction.objectStore('covers').put({ ownerId: document.ownerId, coursewareId: document.id, revision: document.revision, cover } satisfies CoverEntry);
    await done;
  },
  async progress(ownerId: string, classId: string, coursewareId: string, revision: string): Promise<CoursewareProgress | undefined> {
    return result((await open()).transaction('progress').objectStore('progress').get([ownerId, classId, coursewareId, revision]));
  },
  async saveProgress(progress: CoursewareProgress): Promise<void> {
    const transaction = (await open()).transaction('progress', 'readwrite'), done = completed(transaction);
    transaction.objectStore('progress').put(progress);
    await done;
  },
  async purge(document: Courseware): Promise<void> {
    const transaction = (await open()).transaction(['documents', 'files', 'covers', 'progress'], 'readwrite'), done = completed(transaction);
    transaction.objectStore('documents').delete([document.ownerId, document.id]);
    for (const storeName of ['files', 'covers', 'progress']) {
      const request = transaction.objectStore(storeName).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if (cursor.value.ownerId === document.ownerId && cursor.value.coursewareId === document.id) cursor.delete();
        cursor.continue();
      };
    }
    await done;
  },
};

const remote = () => apiEnabled && currentOwner() !== 'demo';
const path = (id: string) => '/courseware/' + encodeURIComponent(id);
export const coursewareRepository: typeof localRepository = {
  list: owner => remote() ? request<Courseware[]>('/courseware') : localRepository.list(owner),
  get: async (owner, id) => { if (!remote()) return localRepository.get(owner,id); try { return await request<Courseware>(path(id)); } catch (e) { if (e instanceof ApiError && e.status === 404) return undefined; throw e; } },
  save: async (document, file, cover) => {
    if (!remote()) return localRepository.save(document,file,cover);
    const body = new FormData(); body.append('document', new Blob([JSON.stringify(document)], { type: 'text/plain;charset=UTF-8' }), 'document.json');
    if (file) body.append('file', file, document.fileName);
    await request<Courseware>(path(document.id), {method:'PUT', body});
    if (cover) await localRepository.cacheCover(document,cover).catch(() => {});
  },
  file: document => remote() ? response(path(document.id)+'/file?revision='+encodeURIComponent(document.revision)).then(value=>value.blob()) : localRepository.file(document),
  cover: document => localRepository.cover(document),
  cacheCover: (document,cover) => localRepository.cacheCover(document,cover),
  progress: async (owner,classId,id,revision) => remote() ? (await request<CoursewareProgress | null>(path(id)+'/progress?'+new URLSearchParams({classId,revision}))) || undefined : localRepository.progress(owner,classId,id,revision),
  saveProgress: progress => remote() ? request<void>(path(progress.coursewareId)+'/progress',{method:'PUT',body:JSON.stringify(progress)}) : localRepository.saveProgress(progress),
  purge: document => remote() ? request<void>(path(document.id),{method:'DELETE'}) : localRepository.purge(document),
};

// Metadata deletion keeps original courseware files and other classes' progress.
export async function cleanLocalDeletion(ownerId: string, kind: 'class' | 'bank', id: string): Promise<void> {
  await seed(ownerId);
  const storeName = kind === 'class' ? 'progress' : 'documents';
  const transaction = (await open()).transaction(storeName, 'readwrite'), done = completed(transaction);
  const cursorRequest = transaction.objectStore(storeName).openCursor();
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result;
    if (!cursor) return;
    const value = cursor.value;
    if (value.ownerId === ownerId) {
      if (kind === 'class' && value.classId === id) cursor.delete();
      if (kind === 'bank' && value.bankId === id) cursor.update({ ...value, bankId: '', updatedAt: Date.now() });
    }
    cursor.continue();
  };
  await done;
}
