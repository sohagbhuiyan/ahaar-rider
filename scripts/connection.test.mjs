// Unit tests for src/lib/connection.ts: when the "no internet" notice shows and what happens after.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { onReconnected, requestFailedToConnect, serverAnswered, useConnectionStore } from '../src/lib/connection.ts';

const offline = () => useConnectionStore.getState().offline;

test('one lost request is not "offline", two in a row are', () => {
  requestFailedToConnect();
  assert.equal(offline(), false);
  serverAnswered();
  requestFailedToConnect();
  assert.equal(offline(), false);
  requestFailedToConnect();
  assert.equal(offline(), true);
  serverAnswered();
});

test('coming back is announced once', () => {
  let times = 0;
  const stop = onReconnected(() => (times += 1));
  serverAnswered();
  assert.equal(times, 0);
  requestFailedToConnect();
  requestFailedToConnect();
  serverAnswered();
  serverAnswered();
  assert.equal(times, 1);
  assert.equal(offline(), false);
  stop();
});
