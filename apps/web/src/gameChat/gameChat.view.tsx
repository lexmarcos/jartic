import './gameChat.css';

import type { GameChatViewProps } from './gameChat.types';

const KIND_CLASS: Record<string, string> = {
  system: 'game-chat__message--system',
  join: 'game-chat__message--join',
  leave: 'game-chat__message--leave',
  correct: 'game-chat__message--correct',
  close: 'game-chat__message--close',
  player: '',
};

export function GameChatView(props: GameChatViewProps) {
  return (
    <section className="panel panel--tight game-chat">
      <h2 className="panel__title">Chat &amp; palpites</h2>

      <ul className="game-chat__messages" ref={props.listRef} aria-live="polite">
        {props.rows.map((row) => (
          <li
            key={row.id}
            className={`game-chat__message ${KIND_CLASS[row.kind] ?? ''}${
              row.isOwn ? ' game-chat__message--own' : ''
            }`}
          >
            {row.authorName && row.kind === 'player' ? (
              <strong className="game-chat__author">{row.authorName}:</strong>
            ) : null}{' '}
            <span>{row.text}</span>
          </li>
        ))}
      </ul>

      {props.feedback ? (
        <p className={`game-chat__feedback game-chat__feedback--${props.feedback.tone}`}>
          {props.feedback.text}
        </p>
      ) : null}

      <form
        className="game-chat__form"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit();
        }}
      >
        <label className="visually-hidden" htmlFor="game-chat-input">
          Mensagem
        </label>
        <input
          id="game-chat-input"
          className="input"
          value={props.draft}
          maxLength={200}
          autoComplete="off"
          placeholder={props.placeholder}
          disabled={props.disabled}
          onChange={(event) => props.onDraftChange(event.target.value)}
        />
        <button type="submit" className="button button--secondary" disabled={props.disabled}>
          Enviar
        </button>
      </form>
    </section>
  );
}
