import { Icon } from '../shared/components/icon';

export function MusicToggle(props: { muted: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="button button--small button--ghost game__music-toggle"
      aria-pressed={props.muted}
      onClick={props.onToggle}
    >
      <Icon name={props.muted ? 'volume-muted' : 'volume-high'} />
      {props.muted ? 'Ativar música' : 'Silenciar música'}
    </button>
  );
}
