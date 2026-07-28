import { usePlayerListModel } from './playerList.model';
import { PlayerListView } from './playerList.view';
import type { PlayerListProps } from './playerList.types';

export function PlayerListViewModel(props: PlayerListProps & { maxPlayers?: number }) {
  const model = usePlayerListModel(props);

  return (
    <PlayerListView
      rows={model.rows}
      maxPlayers={props.maxPlayers ?? null}
      onKick={props.onKick}
    />
  );
}
