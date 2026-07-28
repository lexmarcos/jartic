export type ContinueMode = 'sameTheme' | 'newTheme';

export type ContinueRoomModalProps = {
  open: boolean;
  currentTheme: string;
  onCancel: () => void;
  onConfirm: (mode: ContinueMode, theme?: string) => void;
};

export type ContinueRoomModalViewProps = {
  currentTheme: string;
  mode: ContinueMode;
  theme: string;
  error: string | null;
  onSelectMode: (mode: ContinueMode) => void;
  onThemeChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
};
