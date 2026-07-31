import { useWordSubmissionModel } from './wordSubmission.model';
import { WordSubmissionView } from './wordSubmission.view';

export function WordSubmissionViewModel() {
  const model = useWordSubmissionModel();
  if (!model.snapshot || !model.submission) return null;

  return (
    <WordSubmissionView
      theme={model.snapshot.room.theme}
      words={model.words}
      maxWords={model.submission.maxWordsPerPlayer}
      players={model.submission.players}
      currentPlayerId={model.snapshot.you.id}
      endsAt={model.submission.endsAt}
      serverOffsetMs={model.connection.serverOffsetMs}
      isReady={model.isReady}
      isSaving={model.isSaving}
      isSubmittingReady={model.isSubmittingReady}
      connectionOpen={model.connection.connection === 'open'}
      validationMessage={model.validationMessage}
      onWordChange={model.handleWordChange}
      onReady={model.handleReady}
    />
  );
}
