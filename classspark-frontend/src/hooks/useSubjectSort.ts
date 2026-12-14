import { useId, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent, PointerEvent } from 'react';
import { useWorkspace } from './useWorkspace';
import { reorderSubjects } from '../domain/subjects';

type Destination = { id: string; before: boolean };
type Gesture = { pointerId: number; subjectId: string; x: number; y: number; moved: boolean };

export function useSubjectSort(direction: 'horizontal' | 'vertical', disabled = false) {
  const { data, update, notify, saveBlocked } = useWorkspace(), group = useId();
  const gesture = useRef<Gesture | null>(null), clickUntil = useRef(0);
  const [drag, setDrag] = useState<{ id: string; name: string; x: number; y: number } | null>(null), [target, setTarget] = useState<Destination>();
  const unavailable = disabled || saveBlocked;
  const destination = (x: number, y: number): Destination | undefined => {
    const hit = document.elementFromPoint(x, y);
    const list = hit?.closest<HTMLElement>('.subject-settings-list, .subject-tabs');
    if (!list || hit?.closest('[data-total-tab]') || list.querySelector('[data-sort-subject]')?.getAttribute('data-sort-group') !== group) return;
    const horizontal = direction === 'horizontal';
    const element = hit?.closest<HTMLElement>('[data-sort-subject]');
    // Dropping in a gap inserts before the next item, including between wrapped rows.
    if (!element) {
      const items = Array.from(list.querySelectorAll<HTMLElement>('[data-sort-subject]'));
      const next = items.find(item => {
        const box = item.getBoundingClientRect();
        return y < box.top || (horizontal && y <= box.bottom && x < box.left);
      });
      return { id: (next ?? items[items.length - 1]).dataset.sortSubject!, before: !!next };
    }
    const id = element.dataset.sortSubject!, box = element.getBoundingClientRect();
    const fraction = horizontal ? (x - box.left) / box.width : (y - box.top) / box.height;
    const movingBack = data.subjects.findIndex(s => s.id === id) < data.subjects.findIndex(s => s.id === gesture.current?.subjectId);
    return { id, before: fraction < (movingBack ? 0.65 : 0.35) };
  };
  const cancel = () => { gesture.current = null; setDrag(null); setTarget(undefined); };
  const move = (sourceId: string, to: Destination) => {
    if (unavailable || reorderSubjects(data.subjects, sourceId, to.id, to.before) === data.subjects) return;
    if (update(previous => ({ ...previous, subjects: reorderSubjects(previous.subjects, sourceId, to.id, to.before) }))) notify('科目顺序已更新');
  };
  const handlers = (id: string) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (unavailable || event.button !== 0 || gesture.current) return;
      clickUntil.current = 0;
      gesture.current = { pointerId: event.pointerId, subjectId: id, x: event.clientX, y: event.clientY, moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId) return;
      if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 6) return;
      current.moved = true; event.preventDefault();
      setDrag({ id: current.subjectId, name: data.subjects.find(s => s.id === current.subjectId)?.name || '', x: event.clientX, y: event.clientY });
      setTarget(destination(event.clientX, event.clientY));
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId) return;
      const to = destination(event.clientX, event.clientY); cancel();
      if (current.moved) { clickUntil.current = Date.now() + 300; event.preventDefault(); if (to) move(current.subjectId, to); }
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) { if (gesture.current?.pointerId === event.pointerId) cancel(); },
    onLostPointerCapture(event: PointerEvent<HTMLElement>) { if (gesture.current?.pointerId === event.pointerId) cancel(); },
    onDragStart(event: DragEvent<HTMLElement>) { event.preventDefault(); },
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (!event.altKey || unavailable) return;
      const keys = direction === 'horizontal' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const step = event.key === keys[0] ? -1 : 1, index = data.subjects.findIndex(s => s.id === id), adjacent = data.subjects[index + step];
      if (adjacent) move(id, { id: adjacent.id, before: step < 0 });
    },
  });
  return { drag, handlers, unavailable, suppressClick: () => Date.now() < clickUntil.current,
    attributes: (id: string) => ({ 'data-sort-subject': id, 'data-sort-group': group }),
    className: (id: string) => (drag?.id === id ? ' subject-sort-dragging' : '') + (drag && drag.id !== id && target?.id === id ? target.before ? ' subject-sort-before' : ' subject-sort-after' : ''),
  };
}
