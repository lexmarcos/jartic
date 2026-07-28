import './gameChat.css';

import { Icon } from '../shared/components/icon';
import type { ChatRow, GameChatViewProps } from './gameChat.types';

const KIND_CLASS: Record<string, string> = {
  system: 'game-chat__message--system',
  join: 'game-chat__message--join',
  leave: 'game-chat__message--leave',
  correct: 'game-chat__message--correct',
  close: 'game-chat__message--close',
  player: '',
};

function MessageRow({ row }: { row: ChatRow }) {
  return (
    <li
      className={`game-chat__message ${KIND_CLASS[row.kind] ?? ''}${
        row.isOwn ? ' game-chat__message--own' : ''
      }`}
    >
      {row.authorName && row.kind === 'player' ? (
        <strong className="game-chat__author">{row.authorName}:</strong>
      ) : null}{' '}
      <span>{row.text}</span>
    </li>
  );
}

export function GameChatView(props: GameChatViewProps) {
  return (
    <section className="panel panel--tight game-chat">
      <div className="game-chat__columns">
        <div className="game-chat__col">
          <h2 className="game-chat__col-title">Chat</h2>

          <ul className="game-chat__messages" ref={props.listRef} aria-live="polite">
            {props.guessRows.map((row) => (
              <MessageRow key={row.id} row={row} />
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
            <div className="game-chat__input-wrap">
              <Icon name="pencil" />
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
            </div>
            <button
              type="submit"
              className="button button--secondary"
              disabled={props.disabled}
            >
              Enviar
            </button>
          </form>
        </div>

        <div className="game-chat__col game-chat__col--records">
          <h2 className="game-chat__col-title">Registros</h2>
          <ul
            className="game-chat__messages game-chat__messages--records"
            ref={props.recordsRef}
            aria-live="polite"
          >
            {props.recordRows.map((row) => (
              <MessageRow key={row.id} row={row} />
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
