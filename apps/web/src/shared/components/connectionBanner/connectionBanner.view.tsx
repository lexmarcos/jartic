import './connectionBanner.css';

import type { ConnectionStatus } from '../../../services/roomConnection/roomConnection.types';
import { Toast } from '../toast';

export type ConnectionBannerProps = {
  status: ConnectionStatus;
  onRetry?: () => void;
};

const MESSAGES: Record<ConnectionStatus, string | null> = {
  connecting: 'Conectando à sala...',
  open: null,
  reconnecting: 'Conexão caiu. Tentando voltar — seus pontos estão guardados.',
  closed: 'Você não está mais conectado a esta sala.',
  failed: 'Não conseguimos reconectar. Seus pontos continuam guardados na sala.',
};

export function ConnectionBannerView(props: ConnectionBannerProps) {
  const message = MESSAGES[props.status];
  if (!message) return null;

  if (props.status === 'failed' && props.onRetry) {
    return (
      <div className="connection-banner">
        <Toast message={message} tone="error" />
        <button type="button" className="button button--secondary" onClick={props.onRetry}>
          Tentar de novo
        </button>
      </div>
    );
  }

  return <Toast message={message} />;
}
