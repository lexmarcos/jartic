import { useBrushLoopModel } from './brushLoop.model';
import { BrushLoopView } from './brushLoop.view';

export function BrushLoopViewModel(props: { className?: string }) {
  const model = useBrushLoopModel();

  return <BrushLoopView containerRef={model.containerRef} className={props.className} />;
}
