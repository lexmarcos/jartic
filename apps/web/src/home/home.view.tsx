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

/*
 * Texto de SEO da home. As perguntas e respostas PRECISAM bater com o bloco
 * FAQPage do index.html (dados estruturados) — edite os dois juntos.
 */
const FAQ_ITEMS = [
  {
    question: 'O que é o Jartic?',
    answer:
      'O Jartic é um jogo multiplayer online de desenho e adivinhação. Um jogador desenha e os outros tentam adivinhar a palavra no chat, seguindo as regras clássicas do gênero — mas com um diferencial: a IA transforma o tema escolhido pelo líder da sala em uma lista de palavras desenháveis.',
  },
  {
    question: 'O Jartic é grátis?',
    answer:
      'Sim, o Jartic é 100% grátis. Não há planos pagos, assinaturas nem conteúdo bloqueado.',
  },
  {
    question: 'Preciso baixar ou instalar algo para jogar?',
    answer:
      'Não. O Jartic roda direto no navegador, sem download e sem instalação. Basta abrir o site, escolher um apelido e criar ou entrar em uma sala.',
  },
  {
    question: 'Como funciona o Jartic?',
    answer:
      'O líder cria a sala e escolhe qualquer tema. A IA transforma o tema em palavras desenháveis. A cada rodada um jogador desenha e os outros tentam adivinhar no chat; quem acerta mais rápido ganha mais pontos, e o desenhista pontua por cada acerto.',
  },
  {
    question: 'O Jartic é parecido com o Gartic?',
    answer:
      'É do mesmo gênero: desenhar e adivinhar em partidas multiplayer. A diferença é que no Jartic o líder da sala escolhe o tema e a IA gera as palavras a partir dele — dá para jogar com temas de Dark Souls, memes de 2012 ou qualquer coisa que você imaginar.',
  },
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

      {/* Conteúdo textual para SEO: crawlers renderizam o JS, mas texto rico e
          perguntas frequentes dão contexto de sobra ao Google. O FAQPage do
          index.html precisa continuar espelhando este FAQ. */}
      <section className="panel home__seo reveal reveal--4">
        <h2 className="panel__title panel__title--orange">O que é o Jartic?</h2>
        <p className="home__seo-lead">
          O Jartic é um jogo multiplayer online de desenho e adivinhação, feito
          para jogar com amigos direto no navegador — grátis e sem download. O
          líder da sala escolhe qualquer tema, a IA transforma o tema em
          palavras desenháveis e, a cada rodada, um jogador desenha enquanto o
          resto tenta adivinhar no chat.
        </p>
        <p className="home__seo-text">
          Se você curte jogos de desenho como o Gartic, o Jartic é uma
          alternativa com um toque diferente: as palavras não vêm de um banco
          fixo — elas nascem do tema que a sua sala escolher. Quem acerta mais
          rápido ganha mais pontos, o desenhista pontua por cada acerto e o
          pódio coroa quem desenhou e adivinhou melhor.
        </p>

        <h3 className="home__seo-subtitle">Perguntas frequentes</h3>
        <div className="home__faq">
          {FAQ_ITEMS.map((item) => (
            <details className="home__faq-item" key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}
