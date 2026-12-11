import { useReactFlow } from '@xyflow/react';
import { useMemo } from 'react';
import { fitted, lookingAt, select, type ViewState } from './view-state.ts';

/** Low enough that the largest graph the analyzer can report still fits on screen. */
export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 4;
export const FIT = { minZoom: MIN_ZOOM, maxZoom: 1, padding: 0.1 };

export type ChangeView = (change: (state: ViewState) => ViewState) => void;

/** What the toolbar buttons and the keys both do, each remembered afterwards. */
export function useGraphActions(change: ChangeView) {
  const flow = useReactFlow();
  return useMemo(() => {
    const remember = (): void => {
      change((state) => lookingAt(state, flow.getViewport()));
    };
    /** Fits once the graph has been drawn again with whatever has just changed. */
    const fit = (): void => {
      setTimeout(() => {
        void flow.fitView(FIT);
      });
    };
    return {
      zoomIn: (): void => {
        void flow.zoomIn().then(remember);
      },
      zoomOut: (): void => {
        void flow.zoomOut().then(remember);
      },
      /** Moves what is looked at by this much, in screen pixels. */
      pan: (x: number, y: number): void => {
        const now = flow.getViewport();
        void flow.setViewport({ x: now.x - x, y: now.y - y, zoom: now.zoom }).then(remember);
      },
      fit: (): void => {
        change(fitted);
        fit();
      },
      reset: (): void => {
        change((state) => fitted(select(state, undefined)));
        fit();
      },
      rearrange: (): void => {
        change((state) => fitted({ ...state, moved: [] }));
        fit();
      },
    };
  }, [flow, change]);
}
