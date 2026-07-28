import { useMemo } from 'react';

import type { PodiumProps, PodiumStep } from './podium.types';

const STEPS: Array<{
  place: 1 | 2 | 3;
  medalTone: PodiumStep['medalTone'];
  heightClass: string;
}> = [
  { place: 2, medalTone: 'silver', heightClass: 'podium__step--second' },
  { place: 1, medalTone: 'gold', heightClass: 'podium__step--first' },
  { place: 3, medalTone: 'bronze', heightClass: 'podium__step--third' },
];

/** Monta o pódio em ordem visual (2º, 1º, 3º). */
export function usePodiumModel(props: PodiumProps) {
  const steps = useMemo<PodiumStep[]>(
    () =>
      STEPS.map((step) => ({
        ...step,
        entry: props.podium.find((entry) => entry.position === step.place) ?? null,
      })),
    [props.podium],
  );

  return { steps };
}
