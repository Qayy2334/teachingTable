import { useEffect, useRef, useState } from 'react';
import type { DragEvent, PointerEvent } from 'react';

type DropTarget = number | 'pool' | undefined;
type Gesture = { pointerId: number; classId: string; studentId: string; startX: number; startY: number; moved: boolean };

export function useSeatDrag(classId: string, onDrop: (studentId: string, target: number | null) => void) {
  const gesture = useRef<Gesture | null>(null), suppressClickUntil = useRef(0);
  const [drag, setDrag] = useState<{ studentId: string; x: number; y: number } | null>(null);
  const [target, setTarget] = useState<DropTarget>();
  const targetAt = (x: number, y: number): DropTarget => {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-seat-target]');
    if (!element || element.dataset.seatClass !== classId) return;
    const value = element.dataset.seatTarget;
    if (value === 'pool') return 'pool';
    if (value !== undefined && /^\d+$/.test(value)) return Number(value);
  };
  const cancel = () => { gesture.current = null; setDrag(null); setTarget(undefined); };
  useEffect(() => { cancel(); }, [classId]);

  const handlers = (studentId: string) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button !== 0 || gesture.current) return;
      gesture.current = { pointerId: event.pointerId, classId, studentId, startX: event.clientX, startY: event.clientY, moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId || current.classId !== classId) return;
      if (!current.moved && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 6) return;
      current.moved = true; event.preventDefault();
      setDrag({ studentId: current.studentId, x: event.clientX, y: event.clientY });
      setTarget(targetAt(event.clientX, event.clientY));
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId) return;
      const destination = targetAt(event.clientX, event.clientY);
      cancel();
      if (current.moved) {
        suppressClickUntil.current = Date.now() + 250;
        event.preventDefault();
        if (current.classId === classId && destination !== undefined) onDrop(current.studentId, destination === 'pool' ? null : destination);
      }
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) { if (gesture.current?.pointerId === event.pointerId) cancel(); },
    onLostPointerCapture(event: PointerEvent<HTMLElement>) { if (gesture.current?.pointerId === event.pointerId) cancel(); },
    onDragStart(event: DragEvent<HTMLElement>) { event.preventDefault(); },
  });
  return { drag, target, handlers, suppressClick: () => Date.now() < suppressClickUntil.current };
}
