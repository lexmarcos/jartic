import './home.css';

import { SiteHeader } from '../shared/components/siteHeader';
import type { HomeViewProps } from './home.types';

export function HomeView(props: HomeViewProps) {
  return (
    <main className="shell stack">
      <SiteHeader tagline="Desenhe. Adivinhe. Ria. Temas criados por IA." />

      <section className="panel home__entry">
        <h1 className="panel__title panel__title--orange">Comece a jogar</h1>

        <div className="field home__entry">
          <label className="field__label" htmlFor="home-nickname">
            Seu apelido
          </label>

          <div className="home__entry-row">
            <input
              id="home-nickname"
              className="input"
              value={props.nickname}
              maxLength={18}
              autoComplete="nickname"
              placeholder="Como querem te chamar?"
              aria-invalid={props.nicknameError ? true : undefined}
              aria-describedby={props.nicknameError ? 'home-nickname-error' : undefined}
              onChange={(event) => props.onNicknameChange(event.target.value)}
            />
            <button type="button" className="button" onClick={props.onCreateRoom}>
              Criar uma sala
            </button>
          </div>

          {props.nicknameError ? (
            <p className="field__error" id="home-nickname-error">
              {props.nicknameError}
            </p>
          ) : (
            <p className="field__hint">De 2 a 18 caracteres.</p>
          )}
        </div>

        {props.actionError ? (
          <p className="notice notice--error" role="alert">
            {props.actionError}
          </p>
        ) : null}
      </section>

      <section className="panel">
        <h2 className="panel__title">
          <span>Salas públicas</span>
          <button
            type="button"
            className="button button--small button--ghost"
            onClick={props.onRefresh}
          >
            Atualizar
          </button>
        </h2>

        {props.isLoading ? <p className="muted">Procurando salas...</p> : null}

        {props.loadError ? (
          <p className="notice notice--error" role="alert">
            {props.loadError}
          </p>
        ) : null}

        {!props.isLoading && !props.loadError && props.rooms.length === 0 ? (
          <p className="home__empty">
            Nenhuma sala aberta agora. <strong>Crie a primeira!</strong>
          </p>
        ) : null}

        <ul className="home__rooms">
          {props.rooms.map((room) => (
            <li className="home__room" key={room.id}>
              <div className="home__room-info">
                <h3 className="home__room-name">{room.name}</h3>
                <p className="home__room-theme">
                  {room.theme ? `Tema: ${room.theme}` : 'Tema secreto'}
                </p>
                <p className="home__room-meta">
                  <span className={`badge ${room.joinable ? 'badge--green' : 'badge--grey'}`}>
                    {room.statusLabel}
                  </span>
                  <span className="badge badge--blue">
                    {room.playerCount}/{room.maxPlayers} jogadores
                  </span>
                  <span className="badge">{room.roundDurationSeconds}s por rodada</span>
                  <span className="badge">código {room.code}</span>
                </p>
              </div>
              <button
                type="button"
                className="button button--success"
                disabled={!room.joinable || props.joiningRoomId === room.id}
                onClick={() => props.onJoinRoom(room.id)}
              >
                {props.joiningRoomId === room.id ? 'Entrando...' : 'Entrar'}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel panel--tight home__how">
        <h2 className="panel__title panel__title--green">Como funciona</h2>
        <ol className="home__steps">
          <li>
            O líder escolhe um tema qualquer — de bosses de Dark Souls 2 a objetos de cozinha.
          </li>
          <li>A IA transforma o tema em uma lista de palavras desenháveis.</li>
          <li>A cada rodada um jogador desenha e o resto tenta adivinhar no chat.</li>
          <li>
            Quem acerta mais rápido ganha mais pontos. O desenhista pontua por cada acerto.
          </li>
        </ol>
      </section>
    </main>
  );
}
