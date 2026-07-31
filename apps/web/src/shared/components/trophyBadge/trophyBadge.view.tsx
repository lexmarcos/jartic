import './trophyBadge.css';

import type { RefObject } from 'react';

export type TrophyBadgeViewProps = {
  containerRef: RefObject<HTMLDivElement>;
  label: string;
};

export function TrophyBadgeView(props: TrophyBadgeViewProps) {
  return (
    <div className="trophy-badge" role="img" aria-label={props.label} ref={props.containerRef} />
  );
}
