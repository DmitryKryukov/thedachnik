import type { ComponentProps } from 'react';
import { TaskModal } from '../../../components/Modals/TaskModal';
import { TrackModal } from '../../../components/Modals/TrackModal';
import { TrackEditModal } from '../../../components/Modals/TrackEditModal';
import { TagModal } from '../../../components/Modals/TagModal';
import { TagEditModal } from '../../../components/Modals/TagEditModal';
import { TypeModal } from '../../../components/Modals/TypeModal';
import { TypeEditModal } from '../../../components/Modals/TypeEditModal';
import { AssigneeModal } from '../../../components/Modals/AssigneeModal';
import { AssigneeEditModal } from '../../../components/Modals/AssigneeEditModal';
import { MetaDialog } from '../../../components/Modals/MetaDialog';
import { SettingsModal } from '../../../components/Modals/SettingsModal';
import { AccountModal } from '../../../components/Modals/AccountModal';
import { HotkeysModal } from '../../../components/Modals/HotkeysModal';
import { HelpModal } from '../../../components/Modals/HelpModal';
import type { BoardDialogsApi } from '../model/useBoardDialogs';

interface Props {
  dialogs: BoardDialogsApi;
  settings: Omit<ComponentProps<typeof SettingsModal>, 'open' | 'onClose'>;
  account: Omit<ComponentProps<typeof AccountModal>, 'open' | 'onClose'>;
}

export function BoardDialogs({ dialogs, settings, account }: Props) {
  return <>
    <TaskModal {...dialogs.taskProps} />
    <TrackModal {...dialogs.trackProps} />
    <TrackEditModal {...dialogs.trackEditProps} />
    <TagModal {...dialogs.tagProps} />
    <TagEditModal {...dialogs.tagEditProps} />
    <TypeModal {...dialogs.typeProps} />
    <TypeEditModal {...dialogs.typeEditProps} />
    <AssigneeModal {...dialogs.assigneeProps} />
    <AssigneeEditModal {...dialogs.assigneeEditProps} />
    <MetaDialog {...dialogs.boardMetaProps} />
    <MetaDialog {...dialogs.selectionMetaProps} />
    <SettingsModal {...settings} open={dialogs.utility === 'settings'} onClose={dialogs.closeUtility} />
    <AccountModal {...account} open={dialogs.utility === 'account'} onClose={dialogs.closeUtility} />
    <HotkeysModal open={dialogs.utility === 'hotkeys'} onClose={dialogs.closeUtility} />
    <HelpModal open={dialogs.utility === 'help'} onClose={dialogs.closeUtility} />
  </>;
}
