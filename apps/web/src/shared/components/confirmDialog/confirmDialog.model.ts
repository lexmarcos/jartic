import { useEffect, useId, useRef } from 'react';

/**
 * Teclado e foco do diálogo: Esc cancela e o foco começa em "Cancelar", para
 * quem abriu por engano sair com um Enter.
 */
export function useConfirmDialogModel(onCancel: () => void) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return { titleId, cancelRef };
}
