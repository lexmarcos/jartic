import { useEffect, useState } from 'react';

import type { CountdownModelProps } from './countdown.types';

/**
 * Cronômetro visual.
 *
 * O navegador nunca decide quando uma fase acaba: ele apenas desenha a
 * contagem a partir do prazo absoluto enviado pelo servidor, corrigido pelo
 * desvio de relógio medido na conexão.
 */
export function useCountdownModel({
  endsAt,
  serverOffsetMs,
  totalSeconds,
}: CountdownModelProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endsAt === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  if (endsAt === null) {
    return { secondsLeft: 0, progress: 0, urgent: false, active: false };
  }

  const remainingMs = Math.max(0, endsAt - (now + serverOffsetMs));
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const total = totalSeconds && totalSeconds > 0 ? totalSeconds : null;
  const progress = total ? Math.min(1, Math.max(0, remainingMs / (total * 1000))) : 0;

  return {
    secondsLeft,
    progress,
    urgent: secondsLeft <= 10,
    active: true,
  };
}
