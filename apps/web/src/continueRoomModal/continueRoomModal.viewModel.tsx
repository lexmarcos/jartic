import { useContinueRoomModalModel } from './continueRoomModal.model';
import { ContinueRoomModalView } from './continueRoomModal.view';
import type { ContinueRoomModalProps } from './continueRoomModal.types';

export function ContinueRoomModalViewModel(props: ContinueRoomModalProps) {
  const model = useContinueRoomModalModel(props);

  if (!props.open) return null;

  return (
    <ContinueRoomModalView
      currentTheme={props.currentTheme}
      canChangeTheme={props.canChangeTheme}
      mode={model.mode}
      theme={model.theme}
      error={model.error}
      onSelectMode={model.handleSelectMode}
      onThemeChange={model.handleThemeChange}
      onCancel={props.onCancel}
      onConfirm={model.handleConfirm}
    />
  );
}
