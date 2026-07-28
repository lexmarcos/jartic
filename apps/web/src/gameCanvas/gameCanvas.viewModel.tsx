import { useGameCanvasModel } from './gameCanvas.model';
import { GameCanvasView } from './gameCanvas.view';
import { PALETTE, WIDTHS, type GameCanvasProps } from './gameCanvas.types';

export function GameCanvasViewModel(props: GameCanvasProps) {
  const model = useGameCanvasModel(props);

  return (
    <GameCanvasView
      containerRef={model.containerRef}
      canvasRef={model.canvasRef}
      canDraw={props.canDraw}
      drawerName={props.drawerName}
      tool={model.tool}
      color={model.color}
      width={model.width}
      canUndo={model.canUndo}
      canRedo={model.canRedo}
      palette={PALETTE}
      widths={WIDTHS}
      onSelectTool={model.setTool}
      onSelectColor={model.setColor}
      onSelectWidth={model.setWidth}
      onUndo={model.handleUndo}
      onRedo={model.handleRedo}
      onClear={model.handleClear}
      onPointerDown={model.handlePointerDown}
      onPointerMove={model.handlePointerMove}
      onPointerUp={model.handlePointerUp}
    />
  );
}
