import { describe, expect, it } from 'vitest';
import { GraphViewStore } from '../../src/extension/src/panel/graph-view-store.ts';

const ID = 'a'.repeat(32);

describe('GraphViewStore', () => {
  it('starts with the graph, nothing selected and nothing moved', () => {
    expect(new GraphViewStore().get()).toEqual({ view: 'graph', moved: [] });
  });

  it('keeps the last state it was given, and can be emptied', () => {
    const store = new GraphViewStore();
    const state = {
      view: 'list' as const,
      selectedId: ID,
      moved: [{ id: ID, x: 1, y: 2 }],
      viewport: { x: 0, y: 0, zoom: 0.5 },
    };

    store.set(state);
    expect(store.get()).toEqual(state);

    store.clear();
    expect(store.get()).toEqual({ view: 'graph', moved: [] });
  });
});
