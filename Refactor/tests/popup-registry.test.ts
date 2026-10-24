import test from 'node:test';
import assert from 'node:assert/strict';
import { activatePopupOwner, registerPopupOwner } from '../src/hooks/popupRegistry';

test('opening a popup dismisses other owners while preserving its own family', () => {
  const dismissed: string[] = [];
  const closeColumn = () => dismissed.push('column');
  const closeUser = () => dismissed.push('user');
  const closeTask = () => dismissed.push('task');
  const unregister = [closeColumn, closeUser, closeTask].map(registerPopupOwner);
  try {
    activatePopupOwner(closeColumn);
    assert.deepEqual(dismissed, ['user', 'task']);
    dismissed.length = 0;
    activatePopupOwner(closeTask);
    assert.deepEqual(dismissed, ['column', 'user']);
  } finally {
    unregister.forEach((remove) => remove());
  }
});

test('unmounted popup owners are no longer dismissed', () => {
  let calls = 0;
  const close = () => { calls += 1; };
  const unregister = registerPopupOwner(close);
  unregister();
  activatePopupOwner(() => {});
  assert.equal(calls, 0);
});
