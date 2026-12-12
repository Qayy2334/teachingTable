import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import type { Courseware, SlideCover } from '../../domain/courseware';
import { coursewareRepository } from '../../services/coursewareRepository';
import { loadCourseware } from '../../services/coursewareRenderer';

export function SlideSurface({ slide, label }: { slide: SlideCover; label: string }) {
  const container = useRef<HTMLDivElement>(null), [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(entries => { const rect = entries[0].contentRect; setSize({ width: rect.width, height: rect.height }); });
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  const source = useMemo(() => {
    if (slide.kind !== 'html') return '';
    const html = DOMPurify.sanitize(slide.html, { FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'audio', 'video', 'form', 'input'], FORBID_ATTR: ['srcset'] });
    // Isolated document with no scripts, network requests, navigation or inherited app styles.
    const css = slide.css.replace(/<\/style/gi, '');
    return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data: blob:; style-src &#39;unsafe-inline&#39;; font-src data:; base-uri &#39;none&#39;; form-action &#39;none&#39;"><style>' + css + '\nhtml,body{margin:0!important;padding:0!important;overflow:hidden;background:white;width:100%;height:100%} .slide{margin:0!important;box-shadow:none!important;}</style></head><body class="pptxjs">' + html + '</body></html>';
  }, [slide]);
  const scale = Math.min(size.width / slide.width, size.height / slide.height) || 0;
  return <div ref={container} className="cw-slide-surface" role="img" aria-label={label}>
    {slide.kind === 'image' ? <img src={slide.src} alt="" draggable={false} /> : <iframe title={label} tabIndex={-1} sandbox="" referrerPolicy="no-referrer" srcDoc={source} style={{ width: slide.width, height: slide.height, transform: `translate(-50%, -50%) scale(${scale})` }} />}
  </div>;
}

export function CoursewareCover({ document }: { document: Courseware }) {
  const [slide, setSlide] = useState<SlideCover>(), [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      let cover = await coursewareRepository.cover(document);
      if (!cover) { cover = await (await loadCourseware(document)).page(0); await coursewareRepository.cacheCover(document, cover); }
      if (alive) setSlide(cover);
    })().catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [document.ownerId, document.id, document.revision]);
  return slide ? <SlideSurface slide={slide} label={document.name + '封面'} /> : <div className="cw-cover-placeholder">{error ? '封面暂不可用 · 点击重试打开' : '正在准备封面…'}</div>;
}
