import React, { useState } from 'react';
import { i18n } from '@kbn/i18n';
import {
  EuiButton,
  EuiButtonEmpty,
  EuiFieldText,
  EuiForm,
  EuiFormRow,
  EuiModal,
  EuiModalBody,
  EuiModalFooter,
  EuiModalHeader,
  EuiModalHeaderTitle,
  EuiTextArea,
} from '@elastic/eui';

// One-field modal, used to rename a chat and to edit a question.
export const TextModal: React.FC<{
  title: string;
  label: string;
  initial: string;
  multiline?: boolean;
  onSave: (value: string) => void;
  onCancel: () => void;
}> = ({ title, label, initial, multiline, onSave, onCancel }) => {
  const [value, setValue] = useState(initial);
  const valid = value.trim().length > 0;
  const submit = () => valid && onSave(value.trim());
  return (
    <EuiModal onClose={onCancel} data-test-subj="proxyAskTextModal">
      <EuiModalHeader>
        <EuiModalHeaderTitle>{title}</EuiModalHeaderTitle>
      </EuiModalHeader>
      <EuiModalBody>
        <EuiForm component="form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <EuiFormRow label={label} fullWidth>
            {multiline ? (
              <EuiTextArea fullWidth autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
            ) : (
              <EuiFieldText fullWidth autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
            )}
          </EuiFormRow>
        </EuiForm>
      </EuiModalBody>
      <EuiModalFooter>
        <EuiButtonEmpty onClick={onCancel}>
          {i18n.translate('proxyAsk.modal.cancel', { defaultMessage: 'Cancel' })}
        </EuiButtonEmpty>
        <EuiButton fill onClick={submit} isDisabled={!valid} data-test-subj="proxyAskModalSave">
          {i18n.translate('proxyAsk.modal.save', { defaultMessage: 'Save' })}
        </EuiButton>
      </EuiModalFooter>
    </EuiModal>
  );
};
