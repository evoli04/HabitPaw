const listeners = new Set();

export function subscribeAuthState(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(event) {
  for (const listener of listeners) {
    listener(event);
  }
}

export function emitSessionChange(session) {
  notify({ type: 'session', session });
}

export function emitTokensUpdated(tokens) {
  notify({ type: 'tokens', tokens });
}

export function emitAuthInvalidated() {
  notify({ type: 'invalidated' });
}
