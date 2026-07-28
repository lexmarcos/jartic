import { SiteHeader } from '../shared/components/siteHeader';
import type { RoomClosedViewProps } from './roomClosed.types';

export function RoomClosedView(props: RoomClosedViewProps) {
  return (
    <main className="shell stack">
      <SiteHeader linkToHome />

      <section className="panel" role="status">
        <h1 className="panel__title panel__title--pink">Sala encerrada</h1>
        <p className="subtitle">{props.message}</p>
        {props.detail ? <p className="muted">{props.detail}</p> : null}
        <p>
          As salas do Jartic são temporárias: quando acabam, tudo some da memória do servidor.
        </p>
        <button type="button" className="button" onClick={props.onGoHome}>
          Voltar para a página inicial
        </button>
      </section>
    </main>
  );
}
