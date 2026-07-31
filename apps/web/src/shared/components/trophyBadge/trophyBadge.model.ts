import { useEffect, useMemo, useRef } from 'react';
import lottie from 'lottie-web/build/player/lottie_light';

import { trophyForPlace, type TrophyPlace } from './trophyBadge.palette';

/** Último quadro: a taça em pé, que é como ela fica depois da entrada. */
const FINAL_FRAME = 70;

/**
 * A taça sobe uma vez e fica. O `delayMs` escalona os três lugares para o
 * pódio montar em sequência em vez de estourar tudo junto.
 */
export function useTrophyBadgeModel(place: TrophyPlace, delayMs: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const data = useMemo(() => trophyForPlace(place), [place]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const animation = lottie.loadAnimation({
      container,
      renderer: 'svg',
      loop: false,
      autoplay: false,
      animationData: data,
    });

    if (still) {
      animation.goToAndStop(FINAL_FRAME, true);
      return () => animation.destroy();
    }

    const timer = window.setTimeout(() => animation.play(), delayMs);

    return () => {
      window.clearTimeout(timer);
      animation.destroy();
    };
  }, [data, delayMs]);

  return { containerRef };
}
