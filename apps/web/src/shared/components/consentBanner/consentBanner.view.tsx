import './consentBanner.css';

export interface ConsentBannerViewProps {
  onAccept: () => void;
  onReject: () => void;
}

/** Aviso de privacidade na base da janela, até o jogador decidir (LGPD). */
export function ConsentBannerView(props: ConsentBannerViewProps) {
  return (
    <div className="consent-banner" role="region" aria-label="Aviso de privacidade">
      <div className="panel consent-banner__card">
        <p className="consent-banner__text">
          O Jartic usa o Google Analytics para entender como o jogo é usado e
          melhorar as telas. Ao aceitar, você permite os cookies de medição —
          você pode recusar sem nenhuma perda. Saiba mais na{' '}
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noreferrer"
          >
            política de privacidade do Google
          </a>
          .
        </p>
        <div className="row consent-banner__actions">
          <button type="button" className="button button--ghost" onClick={props.onReject}>
            Recusar
          </button>
          <button type="button" className="button" onClick={props.onAccept}>
            Aceitar
          </button>
        </div>
      </div>
    </div>
  );
}
