import type { ReactNode } from 'react';

export type ToastTone = 'info' | 'error';

export type ToastProps = {
  message: string;
  tone?: ToastTone;
  onDismiss?: () => void;
};

export type ToastViewportProps = {
  children: ReactNode;
};
