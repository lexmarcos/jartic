import { useTrophyBadgeModel } from './trophyBadge.model';
import { TrophyBadgeView } from './trophyBadge.view';
import type { TrophyPlace } from './trophyBadge.palette';

const LABELS: Record<TrophyPlace, string> = {
  1: 'Troféu de ouro, primeiro lugar',
  2: 'Troféu de prata, segundo lugar',
  3: 'Troféu de bronze, terceiro lugar',
};

export function TrophyBadgeViewModel(props: { place: TrophyPlace; delayMs?: number }) {
  const model = useTrophyBadgeModel(props.place, props.delayMs ?? 0);

  return <TrophyBadgeView containerRef={model.containerRef} label={LABELS[props.place]} />;
}
