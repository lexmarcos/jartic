import { useScoreboardModel } from './scoreboard.model';
import { ScoreboardView } from './scoreboard.view';
import type { ScoreboardProps } from './scoreboard.types';

export function ScoreboardViewModel(props: ScoreboardProps) {
  const model = useScoreboardModel(props);

  return (
    <ScoreboardView rows={model.rows} isEmpty={model.isEmpty} title={props.title ?? 'Placar'} />
  );
}
