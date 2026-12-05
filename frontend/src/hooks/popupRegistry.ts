/** A nested popup belongs to its parent owner; activating a root closes peers. */
const popupOwners = new Set<() => void>();

export function registerPopupOwner(close: () => void): () => void {
  popupOwners.add(close);
  return () => { popupOwners.delete(close); };
}

export function activatePopupOwner(close: () => void): void {
  popupOwners.forEach((closeOther) => {
    if (closeOther !== close) closeOther();
  });
}
