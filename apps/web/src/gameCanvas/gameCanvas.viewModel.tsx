import { useGameCanvasModel } from './gameCanvas.model';
import { GameCanvasView } from './gameCanvas.view';
import { DRAW_TOOLS, PALETTE, type GameCanvasProps } from './gameCanvas.types';

export function GameCanvasViewModel(props: GameCanvasProps) {
  const model = useGameCanvasModel(props);

  return (
    <GameCanvasView
      containerRef={model.containerRef}
      canvasRef={model.canvasRef}
      canDraw={props.canDraw}
      isDrawer={props.isDrawer}
      roundPhase={props.roundPhase}
      drawerName={props.drawerName}
      drawerWord={props.drawerWord}
      hintDisplay={props.hintDisplay}
      wordChoices={props.wordChoices}
      canRequestHint={props.canRequestHint}
      hintsUsed={props.hintsUsed}
      maxHints={props.maxHints}
      roundResult={props.roundResult}
      topicVote={props.topicVote}
      hasRespondedToVote={props.hasRespondedToVote}
      isSubmittingVote={props.isSubmittingVote}
      timerEndsAt={props.timerEndsAt}
      timerTotalSeconds={props.timerTotalSeconds}
      serverOffsetMs={props.serverOffsetMs}
      tool={model.tool}
      color={model.color}
      width={model.width}
      opacity={model.opacity}
      canUndo={model.canUndo}
      canRedo={model.canRedo}
      palette={PALETTE}
      tools={DRAW_TOOLS}
      onSelectTool={model.setTool}
      onSelectColor={model.setColor}
      onSelectWidth={model.setWidth}
      onSelectOpacity={model.setOpacity}
      onUndo={model.handleUndo}
      onRedo={model.handleRedo}
      onClear={model.handleClear}
      onChooseWord={props.onChooseWord}
      onRequestHint={props.onRequestHint}
      onSubmitTopicVote={props.onSubmitTopicVote}
      onPointerDown={model.handlePointerDown}
      onPointerMove={model.handlePointerMove}
      onPointerUp={model.handlePointerUp}
    />
  );
}
