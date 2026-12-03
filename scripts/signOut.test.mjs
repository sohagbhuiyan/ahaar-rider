// Unit tests for src/lib/signOut.ts: how a rider session ends on the phone.
// Run: npm test   (plain `node --test`; Node >= 22.18 strips the TypeScript types natively).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSignOut, logoutWith, signOutOnServer, withTimeout } from '../src/lib/signOut.ts';

const never = () => new Promise(() => {});
const tick = () => new Promise((r) => setImmediate(r));

function localSteps(log, over = {}) {
  return {
    clearSession: () => log.push('clearSession'),
    removeStoredToken: async () => log.push('removeStoredToken'),
    leavePrivateScreens: () => log.push('leavePrivateScreens'),
    stopTracking: async () => log.push('stopTracking'),
    clearNotifications: async () => log.push('clearNotifications'),
    ...over,
  };
}

function serverSteps(log, over = {}) {
  return {
    readToken: async () => 'api-token',
    takePushToken: () => 'push-token',
    dropPushToken: async (push, auth) => log.push(`dropPushToken:${push}:${auth}`),
    revoke: async (auth) => log.push(`revoke:${auth}`),
    ...over,
  };
}

test('withTimeout gives up on work that never ends, and never rejects', async () => {
  assert.equal(await withTimeout(never(), 10), undefined);
  assert.equal(await withTimeout(Promise.resolve(7), 10), 7);
  assert.equal(await withTimeout(Promise.reject(new Error('x')), 10), undefined);
});

test('wipes the session and token and leaves signed-in screens before any device clean-up', async () => {
  const log = [];
  await createSignOut(localSteps(log)).signOutLocally();
  assert.deepEqual(log.slice(0, 3), ['clearSession', 'removeStoredToken', 'leavePrivateScreens']);
  assert.deepEqual(log.slice(3).sort(), ['clearNotifications', 'stopTracking']);
});

test('a stuck native call never holds sign-out', async () => {
  const log = [];
  const started = Date.now();
  await createSignOut(localSteps(log, { stopTracking: never, clearNotifications: never }), 30).signOutLocally();
  assert.ok(Date.now() - started < 1000);
  assert.deepEqual(log, ['clearSession', 'removeStoredToken', 'leavePrivateScreens']);
});

test('still deletes the token and navigates when a step throws', async () => {
  const log = [];
  await createSignOut(
    localSteps(log, {
      clearSession: () => {
        throw new Error('store');
      },
      removeStoredToken: async () => {
        log.push('removeStoredToken');
        throw new Error('keystore');
      },
    }),
  ).signOutLocally();
  assert.ok(log.includes('removeStoredToken'));
  assert.ok(log.includes('leavePrivateScreens'));
});

test('concurrent sign-outs (several 401s at once) run once', async () => {
  const log = [];
  const s = createSignOut(localSteps(log));
  const a = s.signOutLocally();
  const b = s.signOutLocally();
  assert.equal(a, b);
  assert.equal(s.isSigningOut(), true);
  await a;
  assert.equal(s.isSigningOut(), false);
  assert.equal(log.filter((x) => x === 'clearSession').length, 1);
});

test('logout signs out on the phone without waiting for the server', async () => {
  const log = [];
  const local = createSignOut(localSteps(log));
  let serverDone;
  await logoutWith(local, serverSteps(log, { revoke: never }), (done) => (serverDone = done));
  // Back at sign-in although the server never answered.
  assert.ok(log.includes('leavePrivateScreens'));
  assert.ok(serverDone instanceof Promise);
});

test('logout tells the server with the token read before it was deleted: push token first', async () => {
  const log = [];
  let done;
  await logoutWith(createSignOut(localSteps(log)), serverSteps(log), (d) => (done = d));
  await done;
  const server = log.filter((x) => x.startsWith('drop') || x.startsWith('revoke'));
  assert.deepEqual(server, ['dropPushToken:push-token:api-token', 'revoke:api-token']);
  assert.ok(log.indexOf('removeStoredToken') < log.indexOf('dropPushToken:push-token:api-token'));
});

test('logout offline: signed out here, server errors swallowed', async () => {
  const log = [];
  const fail = async () => {
    throw new Error('offline');
  };
  let done;
  await logoutWith(createSignOut(localSteps(log)), serverSteps(log, { dropPushToken: fail, revoke: fail }), (d) => (done = d));
  await assert.doesNotReject(done);
  assert.ok(log.includes('removeStoredToken'));
});

test('no server call without a token, and no push call without a push token', async () => {
  const log = [];
  let called = false;
  await logoutWith(createSignOut(localSteps(log)), serverSteps(log, { readToken: async () => null }), () => (called = true));
  await tick();
  assert.equal(called, false);

  const log2 = [];
  await signOutOnServer('t', null, serverSteps(log2));
  assert.deepEqual(log2, ['revoke:t']);
});
