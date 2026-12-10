import assert from 'node:assert/strict';
import test from 'node:test';
import { selectTerminalResult } from '../../src/lib/terminalSelection.ts';

const first = { id: 'first' };
const middle = { id: 'middle' };
const last = { id: 'last' };

test('keeps the same terminal when live results shift or reorder', () => {
  assert.equal(selectTerminalResult([first, middle, last], middle.id), middle);
  assert.equal(selectTerminalResult([middle, last], middle.id), middle);
  assert.equal(selectTerminalResult([last, first, middle], middle.id), middle);
});

test('selects the first available terminal after the selection disappears', () => {
  assert.equal(selectTerminalResult([first, last], middle.id), first);
  assert.equal(selectTerminalResult([last], null), last);
});

test('does not select an empty list and clamps arrow navigation at the boundaries', () => {
  const results = [first, middle, last];
  assert.equal(selectTerminalResult([], middle.id, 1), undefined);
  assert.equal(selectTerminalResult([], null, -1), undefined);
  assert.equal(selectTerminalResult(results, first.id, -1), first);
  assert.equal(selectTerminalResult(results, last.id, 1), last);
  assert.equal(selectTerminalResult(results, middle.id, 1), last);
  assert.equal(selectTerminalResult(results, middle.id, -1), first);
});
