import type { ConnectionStatus } from '../../../services/roomConnection/roomConnection.types';

export type ConnectionBannerProps = {
  status: ConnectionStatus;
};

const MESSAGES: Record<ConnectionStatus, string | null> = {
  connecting: 'Conectando à sala...',
  open: null,
  reconnecting: 'Conexão caiu. Tentando voltar...',
  closed: 'Você não está mais conectado a esta sala.',
};

export function ConnectionBannerView(props: ConnectionBannerProps) {
  const message = MESSAGES[props.status];
  if (!message) return null;

  return (
    <p className="notice notice--info" role="status">
      {message}
    </p>
  );
}
