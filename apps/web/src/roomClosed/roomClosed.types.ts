export type RoomClosedProps = {
  message: string;
  reason: 'leaderFinished' | 'decisionTimeout' | 'empty' | 'idle' | null;
};

export type RoomClosedViewProps = RoomClosedProps & {
  detail: string;
  onGoHome: () => void;
};
