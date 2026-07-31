import './lobby.css';

import { PlayerList } from '../playerList';
import { SiteHeader } from '../shared/components/siteHeader';
import type { LobbyViewProps } from './lobby.types';

export function LobbyView(props: LobbyViewProps) {
  return (
    <main className="shell stack">
      <SiteHeader linkToHome />

      <section className="panel">
        <h1 className="panel__title panel__title--orange">
          <span>{props.roomName}</span>
          <span className="badge">Código {props.code}</span>
        </h1>

        <p className="lobby__theme">
          <span className="lobby__theme-label">Tema</span>
          <strong>{props.theme}</strong>
        </p>

        <div className="row">
          <button type="button" className="button button--secondary" onClick={props.onCopyLink}>
            {props.linkCopied ? 'Link copiado!' : 'Copiar link do convite'}
          </button>
          <button type="button" className="button button--ghost" onClick={props.onLeave}>
            Sair da sala
          </button>
          {props.isLeader ? (
            <button
              type="button"
              className="button button--danger"
              onClick={props.onFinishRoom}
            >
              Finalizar sala
            </button>
          ) : null}
        </div>

        {props.generationError ? (
          <p className="notice notice--error lobby__alert" role="alert">
            {props.generationError}
          </p>
        ) : null}

        {props.isPreparing ? (
          <p className="notice lobby__alert blink" role="status">
            Preparando os próximos desenhos...
          </p>
        ) : null}
      </section>

      <div className="lobby__columns">
        <PlayerList
          players={props.players}
          currentPlayerId={props.currentPlayerId}
          canKick={props.isLeader}
          maxPlayers={props.settings.maxPlayers}
          onKick={props.onKick}
        />

        <section className="panel panel--tight">
          <h2 className="panel__title">Configurações da partida</h2>

          <fieldset className="segmented lobby__mode">
            <legend className="field__label">Modo de jogo</legend>
            <div className="segmented__options">
              {(
                [
                  { value: 'classic', label: 'Clássico' },
                  { value: 'custom', label: 'Custom' },
                  { value: 'colors', label: 'Cores' },
                ] as const
              ).map((mode) => (
                <label className="segmented__option" key={mode.value}>
                  <input
                    type="radio"
                    name="lobby-game-mode"
                    checked={props.settings.gameMode === mode.value}
                    disabled={!props.isLeader}
                    onChange={() => props.onChangeMode(mode.value)}
                  />
                  <span>{mode.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="lobby__settings">
            <div className="field">
              <label className="field__label" htmlFor="lobby-score-target">
                {props.settings.gameMode === 'custom' ? 'Pontuação máxima' : 'Meta de pontos'}
              </label>
              <input
                id="lobby-score-target"
                className="input"
                type="number"
                min={30}
                max={500}
                step={10}
                value={props.settings.scoreTarget}
                disabled={!props.isLeader}
                onChange={(event) =>
                  props.onChangeSetting('scoreTarget', Number(event.target.value))
                }
              />
            </div>

            {props.settings.gameMode === 'custom' ? (
              <div className="field">
                <label className="field__label" htmlFor="lobby-max-words">
                  Palavras por jogador
                </label>
                <input
                  id="lobby-max-words"
                  className="input"
                  type="number"
                  min={1}
                  max={10}
                  value={props.settings.custom.maxWordsPerPlayer}
                  disabled={!props.isLeader}
                  onChange={(event) =>
                    props.onChangeSetting('maxWordsPerPlayer', Number(event.target.value))
                  }
                />
              </div>
            ) : null}

            <div className="field">
              <label className="field__label" htmlFor="lobby-duration">
                Duração da rodada (s)
              </label>
              <input
                id="lobby-duration"
                className="input"
                type="number"
                min={30}
                max={180}
                step={5}
                value={props.settings.roundDurationSeconds}
                disabled={!props.isLeader}
                onChange={(event) =>
                  props.onChangeSetting('roundDurationSeconds', Number(event.target.value))
                }
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="lobby-max-players">
                Máximo de jogadores
              </label>
              <input
                id="lobby-max-players"
                className="input"
                type="number"
                min={2}
                max={12}
                value={props.settings.maxPlayers}
                disabled={!props.isLeader}
                onChange={(event) =>
                  props.onChangeSetting('maxPlayers', Number(event.target.value))
                }
              />
            </div>
          </div>

          <div className="lobby__switches">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={props.settings.isPublic}
                disabled={!props.isLeader}
                onChange={(event) => props.onToggleSetting('isPublic', event.target.checked)}
              />
              Sala pública
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={props.settings.allowJoinInProgress}
                disabled={!props.isLeader}
                onChange={(event) =>
                  props.onToggleSetting('allowJoinInProgress', event.target.checked)
                }
              />
              Entrada durante a partida
            </label>
          </div>

          <button
            type="button"
            className="button button--success button--block lobby__start"
            disabled={!props.canStart}
            onClick={props.onStart}
          >
            {props.isPreparing ? 'Preparando...' : 'Iniciar partida'}
          </button>
          {props.startHint ? <p className="field__hint">{props.startHint}</p> : null}
        </section>
      </div>
    </main>
  );
}
