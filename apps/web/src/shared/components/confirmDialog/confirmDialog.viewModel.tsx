import { useConfirmDialogModel } from './confirmDialog.model';
import { ConfirmDialogView } from './confirmDialog.view';
import type { ConfirmDialogProps } from './confirmDialog.types';

export function ConfirmDialogViewModel(props: ConfirmDialogProps) {
  const model = useConfirmDialogModel(props.onCancel);

  return <ConfirmDialogView {...props} titleId={model.titleId} cancelRef={model.cancelRef} />;
}
