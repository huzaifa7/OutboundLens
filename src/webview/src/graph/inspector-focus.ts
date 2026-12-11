/**
 * New results redraw the inspector, which can take away whatever in it had the keyboard (F6
 * FR-031). Call before the redraw; if focus was in the inspector, the function returned puts it
 * back afterwards: on the same piece of evidence, else the heading, else the graph.
 */
export function holdInspectorFocus(): (() => void) | undefined {
  const held = document.activeElement;
  if (!held?.closest('.graph-inspector')) return undefined;
  const findingId = held.closest('li[data-finding-id]')?.getAttribute('data-finding-id');
  const action = held.getAttribute('data-open');

  return () => {
    if (document.activeElement === held) return;
    const panel = document.querySelector('.graph-inspector');
    const item = panel?.querySelector<HTMLElement>(`li[data-finding-id="${findingId ?? ''}"]`);
    const control =
      (action === null
        ? item
        : (item?.querySelector<HTMLElement>(`[data-open="${action}"]`) ?? item)) ??
      panel?.querySelector<HTMLElement>('h2') ??
      document.querySelector<HTMLElement>('.graph-canvas');
    control?.focus({ preventScroll: true });
  };
}
