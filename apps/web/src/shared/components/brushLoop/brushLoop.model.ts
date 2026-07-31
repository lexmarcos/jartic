import { useEffect, useRef } from 'react';
import lottie from 'lottie-web/build/player/lottie_light';

import animationData from '../../assets/penDraw.json';

/* Quadro em que o traço já está desenhado — é o que fica na tela quando o
 * sistema pede menos movimento. */
const STILL_FRAME = 90;

/**
 * Carrega o pincel do Jartic no container e devolve a referência para a view.
 * O player é destruído ao desmontar: sem isso o rAF continua rodando depois
 * que o overlay some.
 */
export function useBrushLoopModel() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const animation = lottie.loadAnimation({
      container,
      renderer: 'svg',
      loop: !still,
      autoplay: !still,
      animationData,
      rendererSettings: { progressiveLoad: true },
    });

    if (still) animation.goToAndStop(STILL_FRAME, true);

    return () => animation.destroy();
  }, []);

  return { containerRef };
}
