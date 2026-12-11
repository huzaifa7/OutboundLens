import { useGraphActions, type ChangeView } from './actions.ts';

export function Toolbar({
  onChange,
  legend,
  onToggleLegend,
}: {
  onChange: ChangeView;
  legend: boolean;
  onToggleLegend: () => void;
}) {
  const actions = useGraphActions(onChange);
  const buttons: [label: string, act: () => void][] = [
    ['Zoom in', actions.zoomIn],
    ['Zoom out', actions.zoomOut],
    ['Fit to view', actions.fit],
    ['Reset view', actions.reset],
    ['Re-arrange', actions.rearrange],
    [legend ? 'Hide legend' : 'Show legend', onToggleLegend],
  ];
  return (
    <div role="group" aria-label="Graph controls" className="graph-toolbar">
      {buttons.map(([label, act]) => (
        <button key={label} type="button" onClick={act}>
          {label}
        </button>
      ))}
    </div>
  );
}
