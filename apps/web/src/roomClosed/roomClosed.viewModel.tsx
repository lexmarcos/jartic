import { useRoomClosedModel } from './roomClosed.model';
import { RoomClosedView } from './roomClosed.view';
import type { RoomClosedProps } from './roomClosed.types';

export function RoomClosedViewModel(props: RoomClosedProps) {
  const model = useRoomClosedModel(props);

  return (
    <RoomClosedView
      message={props.message}
      reason={props.reason}
      detail={model.detail}
      onGoHome={model.handleGoHome}
    />
  );
}
