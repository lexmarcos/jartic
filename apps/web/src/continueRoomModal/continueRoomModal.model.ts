import { useCallback, useEffect, useState } from 'react';

import { newThemeSchema } from './continueRoomModal.schema';
import type { ContinueMode, ContinueRoomModalProps } from './continueRoomModal.types';

/** Estado do modal "continuar sala". */
export function useContinueRoomModalModel(props: ContinueRoomModalProps) {
  const [mode, setMode] = useState<ContinueMode>('sameTheme');
  const [theme, setTheme] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (props.open) {
      setMode('sameTheme');
      setTheme('');
      setError(null);
    }
  }, [props.open]);

  const handleSelectMode = useCallback(
    (next: ContinueMode) => {
      if (!props.canChangeTheme) return;
      setMode(next);
      setError(null);
    },
    [props.canChangeTheme],
  );

  const handleThemeChange = useCallback((value: string) => {
    setTheme(value);
    setError(null);
  }, []);

  const handleConfirm = useCallback(() => {
    if (!props.canChangeTheme || mode === 'sameTheme') {
      props.onConfirm('sameTheme');
      return;
    }

    const result = newThemeSchema.safeParse(theme);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Tema inválido.');
      return;
    }
    props.onConfirm('newTheme', result.data);
  }, [mode, theme, props]);

  return { mode, theme, error, handleSelectMode, handleThemeChange, handleConfirm };
}
