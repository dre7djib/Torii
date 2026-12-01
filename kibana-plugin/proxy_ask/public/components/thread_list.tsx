import React, { useState } from 'react';
import { i18n } from '@kbn/i18n';
import {
  EuiButton,
  EuiButtonIcon,
  EuiConfirmModal,
  EuiContextMenuItem,
  EuiContextMenuPanel,
  EuiFlexGroup,
  EuiFlexItem,
  EuiListGroup,
  EuiListGroupItem,
  EuiPopover,
  EuiSpacer,
} from '@elastic/eui';
import type { Thread } from '../state/types';
import { TextModal } from './text_modal';

// Row menu. Rename waits for the answer in progress; delete is only refused for the
// conversation being answered (another one can be deleted meanwhile).
const RowMenu: React.FC<{
  thread: Thread;
  renameDisabled: boolean;
  deleteDisabled: boolean;
  onRename: () => void;
  onDelete: () => void;
}> = ({ thread, renameDisabled, deleteDisabled, onRename, onDelete }) => {
  const [open, setOpen] = useState(false);
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <EuiPopover
      isOpen={open}
      closePopover={() => setOpen(false)}
      panelPaddingSize="none"
      anchorPosition="downRight"
      button={
        <EuiButtonIcon
          iconType="boxesHorizontal"
          aria-label={i18n.translate('proxyAsk.threads.menu', {
            defaultMessage: 'Actions for {title}',
            values: { title: thread.title },
          })}
          onClick={() => setOpen((o) => !o)}
          data-test-subj="proxyAskThreadMenu"
        />
      }
    >
      <EuiContextMenuPanel
        items={[
          <EuiContextMenuItem
            key="rename"
            icon="pencil"
            disabled={renameDisabled}
            onClick={pick(onRename)}
            data-test-subj="proxyAskThreadRename"
          >
            {i18n.translate('proxyAsk.threads.rename', { defaultMessage: 'Rename' })}
          </EuiContextMenuItem>,
          <EuiContextMenuItem
            key="delete"
            icon="trash"
            disabled={deleteDisabled}
            onClick={pick(onDelete)}
            data-test-subj="proxyAskThreadDelete"
          >
            <span style={deleteDisabled ? undefined : { color: 'var(--euiColorDanger)' }}>
              {i18n.translate('proxyAsk.threads.delete', { defaultMessage: 'Delete' })}
            </span>
          </EuiContextMenuItem>,
        ]}
      />
    </EuiPopover>
  );
};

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
      <EuiSpacer size="m" />
      <EuiListGroup flush gutterSize="none">
        {threads.map((t) => (
          <EuiFlexGroup key={t.id} gutterSize="xs" alignItems="center" responsive={false}>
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
              <RowMenu
                thread={t}
                renameDisabled={asking}
                deleteDisabled={asking && t.id === activeId}
                onRename={() => setRenaming(t)}
                onDelete={() => setDeleting(t)}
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
