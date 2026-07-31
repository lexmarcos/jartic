import type { ReactNode } from 'react';

export type ConfirmDialogProps = {
  title: string;
  question: ReactNode;
  /** Consequência do "sim" — o que não dá para desfazer depois. */
  detail?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` pinta o título e o botão de confirmar de vermelho. */
  tone?: 'danger' | 'neutral';
  onConfirm: () => void;
  onCancel: () => void;
};

export type ConfirmDialogViewProps = ConfirmDialogProps & {
  titleId: string;
  cancelRef: React.RefObject<HTMLButtonElement>;
};
