import type { CreateRoomErrors, CreateRoomFormInput } from './createRoom.schema';

export type CreateRoomViewProps = {
  form: CreateRoomFormInput;
  errors: CreateRoomErrors;
  submitError: string | null;
  isSubmitting: boolean;
  themeSuggestions: string[];
  roomNamePreview: string | null;
  onFieldChange: <K extends keyof CreateRoomFormInput>(
    field: K,
    value: CreateRoomFormInput[K],
  ) => void;
  onPickSuggestion: (theme: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
};
