import './home.css';

import { SiteHeader } from '../shared/components/siteHeader';
import type { HomeViewProps } from './home.types';

/**
 * Vitrine de temas do topo. É só ilustração do "escolha qualquer tema":
 * fica fora da árvore de acessibilidade porque a tagline e o passo 1 já
 * dizem a mesma coisa em texto.
 */
const THEME_SAMPLES = [
  'Bosses de Dark Souls 2',
  'Objetos de cozinha',
  'Memes de 2012',
  'Personagens de novela',
  'Coisas que dão medo',
  'Bandas de rock',
  'Tralha da gaveta bagunçada',
  'Comida de festa junina',
  'Bichos que ninguém sabe desenhar',
  'Coisas do escritório',
];

const HOW_IT_WORKS = [
  {
    title: 'Escolha o tema',
    text: 'O líder escolhe um tema qualquer.',
  },
  {
    title: 'Vire palavras',
    text: 'A IA transforma o tema em uma lista de palavras desenháveis.',
  },
  {
    title: 'Desenhe e chute',
    text: 'A cada rodada um jogador desenha e o resto tenta adivinhar no chat.',
  },
  {
    title: 'Some pontos',
    text: 'Quem acerta mais rápido ganha mais pontos. O desenhista pontua por cada acerto.',
  },
];

export function HomeView(props: HomeViewProps) {
  const hasRooms = props.rooms.length > 0;

  return (
    <main className="shell stack home">
      <SiteHeader
        tagline={
          <>
            Desenhe. Adivinhe. Ria.{' '}
            <span className="site-header__tagline-soft">
              Escolha qualquer tema que você pensar
            </span>
          </>
        }
      />

      <div className="home__themes" aria-hidden="true">
        <ul className="home__themes-track">
          {[...THEME_SAMPLES, ...THEME_SAMPLES].map((theme, index) => (
            <li className="chip home__theme" key={`${theme}-${index}`}>
              {theme}
            </li>
          ))}
        </ul>
      </div>

      <section className="panel panel--primary home__entry reveal reveal--1">
        <h1 className="panel__title panel__title--orange">Comece a jogar</h1>

        <div className="field">
          <label className="field__label" htmlFor="home-nickname">
            Seu apelido
          </label>

          <div className="home__entry-row">
            <input
              id="home-nickname"
              className="input input--lg"
              value={props.nickname}
              maxLength={18}
              autoComplete="nickname"
              placeholder="Como querem te chamar?"
              aria-invalid={props.nicknameError ? true : undefined}
              aria-describedby={props.nicknameError ? 'home-nickname-error' : undefined}
              onChange={(event) => props.onNicknameChange(event.target.value)}
            />
            <button
              type="button"
              className="button button--lg home__entry-cta"
              onClick={props.onCreateRoom}
            >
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

      <section className="panel reveal reveal--2">
        <h2 className="panel__title">
          <span className="home__rooms-heading">
            Salas públicas
            {hasRooms ? <span className="badge">{props.rooms.length}</span> : null}
          </span>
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

        {!props.isLoading && !props.loadError && !hasRooms ? (
          <div className="home__empty">
            <p className="home__empty-title">Nenhuma sala aberta agora.</p>
            <p className="home__empty-text">Abra a sua, escolha um tema e chame a galera.</p>
            <button type="button" className="button button--small" onClick={props.onCreateRoom}>
              Criar a primeira
            </button>
          </div>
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

      <section className="panel home__how reveal reveal--3">
        <h2 className="panel__title panel__title--green">Como funciona</h2>
        <ol className="home__steps">
          {HOW_IT_WORKS.map((step, index) => (
            <li className="home__step" key={step.title}>
              <span className="home__step-number" aria-hidden="true">
                {index + 1}
              </span>
              <h3 className="home__step-title">{step.title}</h3>
              <p className="home__step-text">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
