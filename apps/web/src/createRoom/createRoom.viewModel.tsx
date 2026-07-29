import { useCreateRoomModel } from './createRoom.model';
import { CreateRoomView } from './createRoom.view';

export function CreateRoomViewModel() {
  const model = useCreateRoomModel();

  return (
    <CreateRoomView
      form={model.form}
      errors={model.errors}
      submitError={model.submitError}
      isSubmitting={model.isSubmitting}
      themeSuggestions={model.themeSuggestions}
      roomNamePreview={model.roomNamePreview}
      onFieldChange={model.handleFieldChange}
      onPickSuggestion={model.handlePickSuggestion}
      onSubmit={model.handleSubmit}
      onCancel={model.handleCancel}
    />
  );
}
