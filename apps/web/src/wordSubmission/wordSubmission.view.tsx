import './wordSubmission.css';

import { Countdown } from '../shared/components/countdown';
import { SiteHeader } from '../shared/components/siteHeader';
import type { WordSubmissionViewProps } from './wordSubmission.types';

const STATUS_LABELS = {
  choosingWords: 'Escolhendo palavras',
  ready: 'Pronto',
  disconnected: 'Desconectado',
} as const;

export function WordSubmissionView(props: WordSubmissionViewProps) {
  return (
    <main className="shell stack word-submission">
      <SiteHeader tagline="Prepare suas palavras antes do primeiro desenho" />

      <section className="panel panel--primary word-submission__intro">
        <div>
          <span className="word-submission__kicker">Modo Custom · preparação</span>
          <h1 className="panel__title panel__title--orange">Suas palavras, seu traço</h1>
          <p>
            Cadastre até <strong>{props.maxWords} palavras</strong> sobre o assunto:
          </p>
          <p className="word-submission__theme">{props.theme}</p>
        </div>
        <Countdown
          endsAt={props.endsAt}
          serverOffsetMs={props.serverOffsetMs}
          totalSeconds={60}
          label="A preparação termina em"
        />
      </section>

      <div className="word-submission__layout">
        <section className="panel">
          <h2 className="panel__title">O que você vai desenhar</h2>
          <p className="field__hint">
            Você pode deixar campos vazios. Depois de ficar pronto, a lista não poderá ser
            alterada.
          </p>

          <div className="word-submission__fields">
            {props.words.map((word, index) => (
              <div className="field word-submission__field" key={index}>
                <label className="field__label" htmlFor={`custom-word-${index}`}>
                  Palavra {index + 1}
                </label>
                <input
                  id={`custom-word-${index}`}
                  className="input"
                  value={word}
                  maxLength={60}
                  autoFocus={index === 0}
                  disabled={props.isReady || props.isSubmittingReady}
                  placeholder={index === 0 ? 'Ex.: Sir Alonne' : 'Opcional'}
                  onChange={(event) => props.onWordChange(index, event.target.value)}
                />
              </div>
            ))}
          </div>

          {props.validationMessage ? (
            <p className="notice notice--error" role="alert">
              {props.validationMessage}
            </p>
          ) : (
            <p className="word-submission__save" role="status">
              {props.isReady
                ? 'Palavras bloqueadas. Aguardando a partida começar.'
                : props.isSaving
                  ? 'Salvando no servidor...'
                  : 'Rascunho salvo no servidor.'}
            </p>
          )}

          <button
            type="button"
            className="button button--success button--block"
            disabled={
              props.isReady ||
              props.isSubmittingReady ||
              !props.connectionOpen ||
              Boolean(props.validationMessage)
            }
            onClick={props.onReady}
          >
            {props.isReady
              ? 'Você está pronto'
              : props.isSubmittingReady
                ? 'Confirmando...'
                : 'Estou pronto'}
          </button>
        </section>

        <section className="panel panel--tight">
          <h2 className="panel__title">Preparação da sala</h2>
          <ul className="word-submission__players">
            {props.players.map((player) => (
              <li
                key={player.playerId}
                className={`word-submission__player word-submission__player--${player.status}`}
              >
                <span>
                  <strong>{player.nickname}</strong>
                  {player.playerId === props.currentPlayerId ? <small>você</small> : null}
                </span>
                <span className="word-submission__status">
                  {STATUS_LABELS[player.status]}
                </span>
              </li>
            ))}
          </ul>
          <p className="field__hint word-submission__waiting">
            A partida começa quando todos os conectados estiverem prontos ou quando o tempo
            terminar.
          </p>
        </section>
      </div>
    </main>
  );
}
