import type { ChatMessage, GuessOutcome } from '../services/protocol/events';

export type GameChatProps = {
  messages: ChatMessage[];
  currentPlayerId: string | null;
  canGuess: boolean;
  isDrawer: boolean;
  hasGuessed: boolean;
  guessFeedback: { outcome: GuessOutcome; points: number; at: number } | null;
  onSend: (text: string) => void;
};

export type ChatRow = ChatMessage & {
  isOwn: boolean;
};

export type GameChatViewProps = {
  rows: ChatRow[];
  draft: string;
  placeholder: string;
  feedback: { tone: 'good' | 'warn' | 'bad'; text: string } | null;
  disabled: boolean;
  listRef: React.RefObject<HTMLUListElement>;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
};
