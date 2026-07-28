export type CountdownModelProps = {
  /** Instante final em milissegundos do relógio do servidor. */
  endsAt: number | null;
  /** Diferença entre o relógio do servidor e o do navegador. */
  serverOffsetMs: number;
  /** Duração total, usada para desenhar a barra de progresso. */
  totalSeconds?: number;
};

export type CountdownViewProps = {
  secondsLeft: number;
  progress: number;
  urgent: boolean;
  label?: string;
  showBar: boolean;
};

export type CountdownProps = CountdownModelProps & {
  label?: string;
  showBar?: boolean;
};
