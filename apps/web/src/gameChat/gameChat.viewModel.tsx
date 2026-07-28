import { useGameChatModel } from './gameChat.model';
import { GameChatView } from './gameChat.view';
import type { GameChatProps } from './gameChat.types';

export function GameChatViewModel(props: GameChatProps & { disabled?: boolean }) {
  const model = useGameChatModel(props);

  return (
    <GameChatView
      guessRows={model.guessRows}
      recordRows={model.recordRows}
      draft={model.draft}
      placeholder={model.placeholder}
      feedback={model.feedback}
      disabled={props.disabled ?? false}
      listRef={model.listRef}
      recordsRef={model.recordsRef}
      onDraftChange={model.setDraft}
      onSubmit={model.handleSubmit}
    />
  );
}
