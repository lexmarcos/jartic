import './brushLoop.css';

import type { RefObject } from 'react';

export type BrushLoopViewProps = {
  containerRef: RefObject<HTMLDivElement>;
  className?: string;
};

/** Só enfeite: o conteúdo útil do cartão está no texto ao lado. */
export function BrushLoopView(props: BrushLoopViewProps) {
  return (
    <div
      className={`brush-loop${props.className ? ` ${props.className}` : ''}`}
      ref={props.containerRef}
      aria-hidden="true"
    />
  );
}
