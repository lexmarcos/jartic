import { useMemo } from 'react';

import type { PodiumProps, PodiumStep } from './podium.types';

const STEPS: Array<{
  place: 1 | 2 | 3;
  medalTone: PodiumStep['medalTone'];
  heightClass: string;
  /* A taça sobe do último lugar para o primeiro: a vitória chega por último. */
  delayMs: number;
}> = [
  { place: 2, medalTone: 'silver', heightClass: 'podium__step--second', delayMs: 260 },
  { place: 1, medalTone: 'gold', heightClass: 'podium__step--first', delayMs: 520 },
  { place: 3, medalTone: 'bronze', heightClass: 'podium__step--third', delayMs: 0 },
];

/** Monta o pódio em ordem visual (2º, 1º, 3º), sem degraus vazios. */
export function usePodiumModel(props: PodiumProps) {
  const steps = useMemo<PodiumStep[]>(
    () =>
      STEPS.map((step) => ({
        ...step,
        entry: props.podium.find((entry) => entry.position === step.place) ?? null,
      })).filter((step): step is PodiumStep => step.entry !== null),
    [props.podium],
  );
  const winnerNames = useMemo(
    () =>
      props.winnerIds
        .map((winnerId) => props.scoreboard.find((entry) => entry.playerId === winnerId)?.nickname)
        .filter((name): name is string => Boolean(name)),
    [props.scoreboard, props.winnerIds],
  );

  return { steps, winnerNames };
}
