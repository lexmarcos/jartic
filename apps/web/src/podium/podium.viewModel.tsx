import { usePodiumModel } from './podium.model';
import { PodiumView } from './podium.view';
import type { PodiumProps } from './podium.types';

export function PodiumViewModel(props: PodiumProps) {
  const model = usePodiumModel(props);

  return (
    <PodiumView
      steps={model.steps}
      scoreboard={props.scoreboard}
      winnerNames={model.winnerNames}
      currentPlayerId={props.currentPlayerId}
      isLeader={props.isLeader}
      isPreparing={props.isPreparing}
      decisionEndsAt={props.decisionEndsAt}
      serverOffsetMs={props.serverOffsetMs}
      onFinishRoom={props.onFinishRoom}
      onContinueRoom={props.onContinueRoom}
    />
  );
}
