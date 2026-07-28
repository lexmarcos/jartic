import { useCountdownModel } from './countdown.model';
import { CountdownView } from './countdown.view';
import type { CountdownProps } from './countdown.types';

export function CountdownViewModel(props: CountdownProps) {
  const model = useCountdownModel(props);

  if (!model.active) return null;

  return (
    <CountdownView
      secondsLeft={model.secondsLeft}
      progress={model.progress}
      urgent={model.urgent}
      label={props.label}
      showBar={props.showBar ?? true}
    />
  );
}
