export type ContinueMode = 'sameTheme' | 'newTheme';

export type ContinueRoomModalProps = {
  open: boolean;
  currentTheme: string;
  canChangeTheme: boolean;
  onCancel: () => void;
  onConfirm: (mode: ContinueMode, theme?: string) => void;
};

export type ContinueRoomModalViewProps = {
  currentTheme: string;
  canChangeTheme: boolean;
  mode: ContinueMode;
  theme: string;
  error: string | null;
  onSelectMode: (mode: ContinueMode) => void;
  onThemeChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
};
