"use client";

/**
 * Whether a horizontally scrolling box has more to show on either side (critique F33: report amounts off-screen).
 * Follows scrolling and resizing of the box and of its content.
 */
import { useEffect, useState, type RefObject } from "react";

export interface ScrollEdges {
  left: boolean;
  right: boolean;
}

const SLACK = 2;

export function useScrollEdges(ref: RefObject<HTMLElement | null>): ScrollEdges {
  const [edges, setEdges] = useState<ScrollEdges>({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > SLACK;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - SLACK;
      setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [ref]);
  return edges;
}
