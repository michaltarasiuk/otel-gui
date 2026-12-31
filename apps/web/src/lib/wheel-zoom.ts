import { useEffect } from "react";
import type { RefObject } from "react";
import { moveRange, zoomRange } from "./range.ts";
import type { TimeRange } from "./range.ts";

interface WheelZoom {
  scroller: RefObject<HTMLElement | null>;
  timeline: RefObject<HTMLElement | null>;
  range: TimeRange;
  full: TimeRange;
  onRangeChange: (range: TimeRange) => void;
}

const MAX_WHEEL_DELTA = 30;
const WHEEL_DELTA_PER_ZOOM = 100;

export function useWheelZoom({ scroller, timeline, range, full, onRangeChange }: WheelZoom) {
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    // React listens passively, which couldn't stop the browser from zooming the page.
    const handleWheel = (event: WheelEvent) => {
      const delta = event.deltaY || event.deltaX;
      const { left = 0, width = 1 } = timeline.current?.getBoundingClientRect() ?? {};
      if (event.ctrlKey || event.metaKey) {
        const anchor = Math.min(Math.max((event.clientX - left) / width, 0), 1);
        const speed = Math.min(Math.max(delta, -MAX_WHEEL_DELTA), MAX_WHEEL_DELTA);
        event.preventDefault();
        onRangeChange(zoomRange(range, Math.exp(speed / WHEEL_DELTA_PER_ZOOM), anchor, full));
      } else if (event.shiftKey) {
        event.preventDefault();
        onRangeChange(moveRange(range, delta / width, full));
      }
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [scroller, timeline, range, full, onRangeChange]);
}
