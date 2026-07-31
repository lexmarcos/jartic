import './lobby.css';

import { PlayerList } from '../playerList';
import { ConfirmDialog } from '../shared/components/confirmDialog';
import { Icon } from '../shared/components/icon';
import { SettingSlider } from '../shared/components/settingSlider';
import { SiteHeader } from '../shared/components/siteHeader';
import type { GameMode } from '../services/protocol/events';
import type { LobbyViewProps } from './lobby.types';

/* O modo é escolhido na criação da sala; aqui ele é só informação. */
const MODES: Record<GameMode, { label: string; hint: string; hasTheme: boolean }> = {
  classic: {
    label: 'Clássico',
    hint: 'A IA prepara duas opções secretas por rodada.',
    hasTheme: true,
  },
  custom: {
    label: 'Custom',
    hint: 'Cada pessoa desenha somente as próprias palavras.',
    hasTheme: true,
  },
  /* Em Cores o assunto é fixo: mostrar "Tema: Cores" seria repetir o modo. */
  colors: {
    label: 'Cores',
    hint: 'A resposta de cada rodada é uma cor.',
    hasTheme: false,
  },
};

export function LobbyView(props: LobbyViewProps) {
  const locked = !props.isLeader;
  const mode = MODES[props.settings.gameMode];

  return (
    <main className="shell stack">
      <SiteHeader
        linkToHome
        tagline={
          props.isLeader
            ? 'Ajuste a partida e chame a galera'
            : 'Aguardando o líder começar a partida'
        }
      />

      <section className="panel panel--primary reveal reveal--1">
        <h1 className="panel__title panel__title--orange">
          <span className="lobby__room-name">{props.roomName}</span>
        </h1>

        <div className="lobby__hero">
          <div className="lobby__theme">
            <span className="lobby__block-label">
              {mode.hasTheme ? 'Tema da sala' : 'Modo de jogo'}
            </span>
            <strong className="lobby__theme-value">
              {mode.hasTheme ? props.theme : mode.label}
            </strong>

            <p className="lobby__mode">
              {mode.hasTheme ? <span className="chip lobby__mode-chip">{mode.label}</span> : null}
              <span>{mode.hint}</span>
            </p>
          </div>

          <div className="lobby__invite">
            <span className="lobby__block-label">Convide a galera</span>
            <p className="lobby__code" aria-label={`Código da sala: ${props.code}`}>
              {props.code}
            </p>
            <button
              type="button"
              className={`button button--secondary button--block${
                props.linkCopied ? ' lobby__copy--done' : ''
              }`}
              onClick={props.onCopyLink}
            >
              {props.linkCopied ? 'Link copiado!' : 'Copiar link do convite'}
            </button>
          </div>
        </div>

        {props.generationError ? (
          <p className="notice notice--error lobby__alert" role="alert">
            <Icon name="alert" />
            <span>{props.generationError}</span>
          </p>
        ) : null}

        {props.isPreparing ? (
          <p className="notice notice--info lobby__alert" role="status">
            <Icon name="pencil" />
            <span className="blink">Preparando os próximos desenhos...</span>
          </p>
        ) : null}
      </section>

      <div className="lobby__columns reveal reveal--2">
        <PlayerList
          players={props.players}
          currentPlayerId={props.currentPlayerId}
          canKick={props.isLeader}
          maxPlayers={props.settings.maxPlayers}
          onKick={props.onKick}
        />

        <section className="panel">
          <h2 className="panel__title">
            <span>Configurações da partida</span>
            {locked ? <span className="badge badge--grey">só leitura</span> : null}
          </h2>

          {locked ? (
            <p className="lobby__locked-hint">
              <Icon name="crown" />
              <span>Só o líder da sala pode mudar estes ajustes.</span>
            </p>
          ) : null}

          <div className="lobby__settings">
            <SettingSlider
              id="lobby-max-players"
              label="Máximo de jogadores"
              value={props.settings.maxPlayers}
              valueLabel={`${props.settings.maxPlayers}`}
              min={2}
              max={12}
              step={1}
              hint="De 2 a 12 pessoas na sala."
              disabled={locked}
              onChange={(value) => props.onChangeSetting('maxPlayers', value)}
            />

            <SettingSlider
              id="lobby-duration"
              label="Duração da rodada"
              value={props.settings.roundDurationSeconds}
              valueLabel={`${props.settings.roundDurationSeconds}s`}
              min={30}
              max={180}
              step={5}
              hint="Tempo que o desenhista tem por palavra."
              disabled={locked}
              onChange={(value) => props.onChangeSetting('roundDurationSeconds', value)}
            />

            {props.settings.gameMode === 'custom' ? (
              <SettingSlider
                id="lobby-max-words"
                label="Palavras por jogador"
                value={props.settings.custom.maxWordsPerPlayer}
                valueLabel={`${props.settings.custom.maxWordsPerPlayer}`}
                min={1}
                max={10}
                step={1}
                hint="Cada pessoa pode cadastrar menos, inclusive nenhuma."
                disabled={locked}
                onChange={(value) => props.onChangeSetting('maxWordsPerPlayer', value)}
              />
            ) : null}

            <SettingSlider
              id="lobby-score-target"
              label={
                props.settings.gameMode === 'custom' ? 'Pontuação máxima' : 'Meta de pontos'
              }
              value={props.settings.scoreTarget}
              valueLabel={`${props.settings.scoreTarget}`}
              min={30}
              max={500}
              step={10}
              hint="A partida acaba quando alguém chega lá."
              disabled={locked}
              onChange={(value) => props.onChangeSetting('scoreTarget', value)}
            />
          </div>

          <div className="lobby__switches">
            <label className="switch">
              <input
                className="switch__box"
                type="checkbox"
                checked={props.settings.isPublic}
                disabled={locked}
                onChange={(event) => props.onToggleSetting('isPublic', event.target.checked)}
              />
              <span className="switch__text">
                <span className="switch__title">Sala pública</span>
                <span className="switch__hint">Aparece na lista da página inicial.</span>
              </span>
            </label>

            <label className="switch">
              <input
                className="switch__box"
                type="checkbox"
                checked={props.settings.allowJoinInProgress}
                disabled={locked}
                onChange={(event) =>
                  props.onToggleSetting('allowJoinInProgress', event.target.checked)
                }
              />
              <span className="switch__text">
                <span className="switch__title">Entrada com a partida rolando</span>
                <span className="switch__hint">
                  Quem chegar atrasado entra na rodada seguinte.
                </span>
              </span>
            </label>
          </div>
        </section>
      </div>

      <div className="lobby__actions-bar reveal reveal--3">
        <div className="lobby__actions">
          <button type="button" className="button button--ghost" onClick={props.onAskLeave}>
            Sair da sala
          </button>
          {props.isLeader ? (
            <button
              type="button"
              className="button button--danger"
              onClick={props.onAskFinishRoom}
            >
              Finalizar sala
            </button>
          ) : null}
          <button
            type="button"
            className="button button--lg button--success lobby__start"
            disabled={!props.canStart}
            onClick={props.onStart}
          >
            {props.isPreparing ? 'Preparando...' : 'Iniciar partida'}
          </button>
        </div>

        {props.startHint ? <p className="lobby__start-hint">{props.startHint}</p> : null}
      </div>

      {props.pendingExit ? (
        <ConfirmDialog
          tone="danger"
          title={props.pendingExit === 'leave' ? 'Sair da sala' : 'Finalizar sala'}
          question={
            props.pendingExit === 'leave'
              ? 'Quer mesmo sair desta sala?'
              : 'Quer mesmo finalizar a sala agora?'
          }
          detail={
            props.pendingExit === 'leave'
              ? 'Você volta para a página inicial e precisa do link ou do código para entrar de novo.'
              : 'Todo mundo é desconectado na hora e nada da partida é salvo.'
          }
          confirmLabel={props.pendingExit === 'leave' ? 'Sair da sala' : 'Finalizar sala'}
          cancelLabel="Ficar na sala"
          onConfirm={props.onConfirmExit}
          onCancel={props.onCancelExit}
        />
      ) : null}
    </main>
  );
}
