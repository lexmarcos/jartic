import { useGameCanvasModel } from './gameCanvas.model';
import { GameCanvasView } from './gameCanvas.view';
import { DRAW_TOOLS, PALETTE, WIDTHS, type GameCanvasProps } from './gameCanvas.types';

export function GameCanvasViewModel(props: GameCanvasProps) {
  const model = useGameCanvasModel(props);

  return (
    <GameCanvasView
      containerRef={model.containerRef}
      canvasRef={model.canvasRef}
      canDraw={props.canDraw}
      drawerName={props.drawerName}
      drawerWord={props.drawerWord}
      roundResult={props.roundResult}
      timerEndsAt={props.timerEndsAt}
      timerTotalSeconds={props.timerTotalSeconds}
      serverOffsetMs={props.serverOffsetMs}
      tool={model.tool}
      color={model.color}
      width={model.width}
      canUndo={model.canUndo}
      canRedo={model.canRedo}
      palette={PALETTE}
      widths={WIDTHS}
      tools={DRAW_TOOLS}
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
