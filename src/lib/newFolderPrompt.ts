import { useAppStore } from "../store/useAppStore";
import type { Folder } from "../types";
import { t } from '../i18n'

/** Opens the "New Folder" prompt with an explicit destination picker, so the
 *  sidebar button and the keyboard shortcut behave identically. */
export function openNewFolderPrompt() {
  const { folders, selectedFolderId, openPrompt, createFolder } =
    useAppStore.getState();

  const flatten = (
    list: Folder[],
    depth: number,
  ): { id: string | null; label: string }[] =>
    list.flatMap((f) => [
      { id: f.id, label: `${"  ".repeat(depth)}${f.name}` },
      ...flatten(f.children, depth + 1),
    ]);

  openPrompt({
    title: t('newFolderPrompt.newFolder'),
    placeholder: t('newFolderPrompt.folderName'),
    confirmLabel: t('newFolderPrompt.create'),
    destinations: [{ id: null, label: t('newFolderPrompt.libraryRoot') }, ...flatten(folders, 0)],
    initialDestinationId: selectedFolderId ?? null,
    onConfirm: (name, destinationId) => createFolder(name, destinationId ?? null),
  });
}
