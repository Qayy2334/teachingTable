import type { Courseware, SlideCover } from '../domain/courseware';
import { MAX_COURSEWARE_PAGES, validateCoursewareFile } from '../domain/courseware';
import { coursewareRepository } from './coursewareRepository';
import { createDemoPptx } from '../data/coursewareDemo';
import { unzipSync, zipSync } from 'fflate';

export type CoursewareDeck = {
  pageCount: number;
  width: number;
  height: number;
  warnings: string[];
  page: (index: number) => Promise<SlideCover>;
  dispose?: () => void;
};
const cache = new Map<string, Promise<CoursewareDeck>>();
const keyOf = (doc: Courseware) => [doc.ownerId, doc.id, doc.revision].join(':');

export async function renderCourseware(file: Blob, kind: 'pptx' | 'pdf'): Promise<CoursewareDeck> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (kind === 'pptx') {
    const { loadPptx, listSlides, renderPresentation, BASE_CSS } = await import('@meshesha/pptxjs');
    // Normalize using the patched ZIP parser before entering the renderer's bundled
    // ZIP implementation. Bound declared inflated size and remove ZIP64 metadata.
    let archive: Uint8Array;
    try {
      let totalSize = 0, entryCount = 0;
      const entries = unzipSync(bytes, { filter: entry => {
        totalSize += entry.originalSize; entryCount++;
        if (totalSize > 256 * 1024 * 1024 || entryCount > 20000) throw new Error('archive limit');
        return true;
      } });
      archive = zipSync(entries, { level: 0 });
    } catch { throw new Error('PPTX 文件损坏、格式不正确或解压后超过 256 MB，请重新另存或拆分后上传'); }
    const pkg = await loadPptx(archive, { limits: { maxUncompressedSize: 256 * 1024 * 1024, maxEntries: 20000 } }).catch(() => { throw new Error('PPTX 文件损坏或格式不正确，请用 PowerPoint 重新另存为 PPTX 后再上传'); });
    const count = listSlides(pkg).length;
    if (!count || count > MAX_COURSEWARE_PAGES) throw new Error('课件需包含 1–200 页，请拆分后上传');
    const rendered = renderPresentation(pkg, { mediaProcess: false, externalMedia: false });
    if (!rendered.slides.length || rendered.slides.length > MAX_COURSEWARE_PAGES) throw new Error('课件需包含 1–200 页，请拆分后上传');
    if (rendered.slides.some(slide => slide.error)) throw new Error('部分幻灯片无法解析，请用 PowerPoint 重新另存为 PPTX 后重试');
    const warnings = ['PPTX 以静态页面呈现；特殊字体、复杂图表可能与 PowerPoint 有差异，请课前检查。'];
    return { pageCount: rendered.slides.length, width: rendered.width, height: rendered.height, warnings,
      page: async index => ({ kind: 'html', html: rendered.slides[index].html, css: BASE_CSS + rendered.css, width: rendered.width, height: rendered.height }) };
  }
  const pdfjs = await import('pdfjs-dist');
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: bytes, cMapUrl: '/pdf-assets/cmaps/', cMapPacked: true,
    standardFontDataUrl: '/pdf-assets/standard_fonts/', wasmUrl: '/pdf-assets/wasm/',
    iccUrl: '/pdf-assets/iccs/', enableXfa: false });
  let pdf: Awaited<typeof task.promise>;
  try { pdf = await task.promise; } catch { await task.destroy(); throw new Error('PDF 无法打开，请确认文件完整且未加密'); }
  if (!pdf.numPages || pdf.numPages > MAX_COURSEWARE_PAGES) { await task.destroy(); throw new Error('课件需包含 1–200 页，请拆分后上传'); }
  const first = await pdf.getPage(1), viewport = first.getViewport({ scale: 1 });
  // A small cache keeps neighboring slides quick without retaining 200 full-size images.
  const pages = new Map<number, Promise<SlideCover>>();
  return { pageCount: pdf.numPages, width: viewport.width, height: viewport.height, warnings: [], dispose: () => { void task.destroy(); },
    page: index => {
      let pending = pages.get(index);
      if (!pending) {
        pending = (async () => {
          const page = await pdf.getPage(index + 1), view = page.getViewport({ scale: Math.min(2, 1600 / page.getViewport({ scale: 1 }).width) });
          const canvas = document.createElement('canvas'); canvas.width = Math.ceil(view.width); canvas.height = Math.ceil(view.height);
          await page.render({ canvas, viewport: view }).promise;
          const cover: SlideCover = { kind: 'image', src: canvas.toDataURL('image/png'), width: view.width, height: view.height };
          canvas.width = canvas.height = 0;
          return cover;
        })();
        pages.set(index, pending);
        if (pages.size > 8) pages.delete(pages.keys().next().value!);
        pending.catch(() => pages.delete(index));
      }
      return pending;
    } };
}

export async function originalCourseware(doc: Courseware): Promise<Blob> {
  let file = await coursewareRepository.file(doc);
  if (!file && doc.demoKey) {
    const response = await fetch('/mascot.png');
    const mascot = response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
    const bytes = createDemoPptx(doc.demoKey, mascot);
    file = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
    await coursewareRepository.save(doc, file);
  }
  if (!file) throw new Error('找不到课件原文件，请返回课件库重新上传或替换文件');
  return file;
}

export function loadCourseware(doc: Courseware): Promise<CoursewareDeck> {
  const key = keyOf(doc);
  let pending = cache.get(key);
  if (!pending) {
    pending = originalCourseware(doc).then(file => renderCourseware(file, doc.kind));
    cache.set(key, pending);
    pending.catch(() => cache.delete(key));
    if (cache.size > 3) {
      const oldest = cache.keys().next().value!;
      const previous = cache.get(oldest); cache.delete(oldest);
      previous?.then(deck => deck.dispose?.()).catch(() => {});
    }
  }
  return pending;
}

export async function prepareCourseware(file: File): Promise<{ deck: CoursewareDeck; cover: SlideCover }> {
  const kind = validateCoursewareFile(file), deck = await renderCourseware(file, kind);
  return { deck, cover: await deck.page(0) };
}
export function rememberCourseware(doc: Courseware, deck: CoursewareDeck) { cache.set(keyOf(doc), Promise.resolve(deck)); }
export function forgetCourseware(doc: Courseware) {
  const pending = cache.get(keyOf(doc)); cache.delete(keyOf(doc));
  pending?.then(deck => deck.dispose?.()).catch(() => {});
}
export async function downloadCourseware(doc: Courseware) {
  const file = await originalCourseware(doc), url = URL.createObjectURL(file), anchor = document.createElement('a');
  anchor.href = url; anchor.download = doc.fileName; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
