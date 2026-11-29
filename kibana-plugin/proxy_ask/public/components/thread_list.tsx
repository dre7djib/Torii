import React, { useState } from 'react';
import { i18n } from '@kbn/i18n';
import {
  EuiButton,
  EuiButtonIcon,
  EuiConfirmModal,
  EuiFlexGroup,
  EuiFlexItem,
  EuiListGroup,
  EuiListGroupItem,
  EuiSpacer,
} from '@elastic/eui';
import type { Thread } from '../state/types';
import { TextModal } from './text_modal';

export const ThreadList: React.FC<{
  threads: Thread[];
  activeId: string;
  asking: boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}> = ({ threads, activeId, asking, onOpen, onNew, onRename, onDelete }) => {
  const [renaming, setRenaming] = useState<Thread | null>(null);
  const [deleting, setDeleting] = useState<Thread | null>(null);
  return (
    <>
      <EuiButton fill fullWidth iconType="plus" onClick={onNew} isDisabled={asking} data-test-subj="proxyAskNewChat">
        {i18n.translate('proxyAsk.threads.new', { defaultMessage: 'New chat' })}
      </EuiButton>
      <EuiSpacer size="s" />
      <EuiListGroup flush gutterSize="none">
        {threads.map((t) => (
          <EuiFlexGroup key={t.id} gutterSize="none" alignItems="center" responsive={false}>
            <EuiFlexItem style={{ minWidth: 0 }}>
              <EuiListGroupItem
                label={t.title}
                showToolTip
                wrapText={false}
                isActive={t.id === activeId}
                isDisabled={asking}
                onClick={() => onOpen(t.id)}
                size="s"
              />
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiButtonIcon
                iconType="pencil"
                isDisabled={asking}
                aria-label={i18n.translate('proxyAsk.threads.rename', { defaultMessage: 'Rename' })}
                onClick={() => setRenaming(t)}
              />
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiButtonIcon
                iconType="trash"
                color="danger"
                aria-label={i18n.translate('proxyAsk.threads.delete', { defaultMessage: 'Delete' })}
                onClick={() => setDeleting(t)}
              />
            </EuiFlexItem>
          </EuiFlexGroup>
        ))}
      </EuiListGroup>
      {renaming && (
        <TextModal
          title={i18n.translate('proxyAsk.threads.renameTitle', { defaultMessage: 'Rename chat' })}
          label={i18n.translate('proxyAsk.threads.titleLabel', { defaultMessage: 'Title' })}
          initial={renaming.title}
          onCancel={() => setRenaming(null)}
          onSave={(title) => {
            onRename(renaming.id, title);
            setRenaming(null);
          }}
        />
      )}
      {deleting && (
        <EuiConfirmModal
          title={i18n.translate('proxyAsk.threads.deleteTitle', { defaultMessage: 'Delete this chat?' })}
          confirmButtonText={i18n.translate('proxyAsk.threads.deleteConfirm', { defaultMessage: 'Delete' })}
          cancelButtonText={i18n.translate('proxyAsk.modal.cancel', { defaultMessage: 'Cancel' })}
          buttonColor="danger"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            onDelete(deleting.id);
            setDeleting(null);
          }}
          data-test-subj="proxyAskDeleteModal"
        >
          {deleting.title}
        </EuiConfirmModal>
      )}
    </>
  );
};
