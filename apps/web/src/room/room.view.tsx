import './room.css';

import { SiteHeader } from '../shared/components/siteHeader';
import type { RoomJoinViewProps } from './room.types';

export function RoomJoinView(props: RoomJoinViewProps) {
  return (
    <main className="shell stack">
      <SiteHeader linkToHome />

      <section className="panel room-join">
        <h1 className="panel__title panel__title--orange">Entrar na sala {props.roomId}</h1>

        {props.isLoading ? <p className="muted">Procurando a sala...</p> : null}

        {props.loadError ? (
          <>
            <p className="notice notice--error" role="alert">
              {props.loadError}
            </p>
            <button type="button" className="button" onClick={props.onGoHome}>
              Voltar para a página inicial
            </button>
          </>
        ) : null}

        {props.room ? (
          <>
            <p className="room-join__name">{props.room.name}</p>
            <p className="muted">
              {props.room.theme ? `Tema: ${props.room.theme}` : 'Tema secreto'} ·{' '}
              {props.room.playerCount}/{props.room.maxPlayers} jogadores ·{' '}
              {props.room.statusLabel}
            </p>

            <form
              className="room-join__form"
              onSubmit={(event) => {
                event.preventDefault();
                props.onJoin();
              }}
            >
              <div className="field">
                <label className="field__label" htmlFor="room-join-nickname">
                  Seu apelido
                </label>
                <input
                  id="room-join-nickname"
                  className="input"
                  value={props.nickname}
                  maxLength={18}
                  onChange={(event) => props.onNicknameChange(event.target.value)}
                />
                {props.error ? <p className="field__error">{props.error}</p> : null}
              </div>

              <button
                type="submit"
                className="button button--success"
                disabled={props.isJoining || !props.room.joinable}
              >
                {props.isJoining ? 'Entrando...' : 'Entrar na sala'}
              </button>
            </form>

            {!props.room.joinable ? (
              <p className="notice notice--error">
                Esta sala não está aceitando novos jogadores agora.
              </p>
            ) : null}
          </>
        ) : null}
      </section>
    </main>
  );
}
