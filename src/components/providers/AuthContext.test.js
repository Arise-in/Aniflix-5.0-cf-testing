import test, { mock } from 'node:test';
import assert from 'node:assert';

// We must use experimental module mocks BEFORE importing the module under test
mock.module('firebase/auth', {
  namedExports: {
    getAuth: () => ({}),
    onAuthStateChanged: () => {},
    signInWithEmailAndPassword: () => {},
    createUserWithEmailAndPassword: () => {},
    signInWithPopup: () => {},
    signInWithRedirect: () => {},
    getRedirectResult: () => {},
    signOut: () => {},
    updateProfile: () => {},
    GoogleAuthProvider: {}
  }
});
mock.module('firebase/firestore', {
  namedExports: {
    doc: () => ({}),
    getDoc: () => ({}),
    setDoc: () => ({}),
    onSnapshot: () => ({}),
    updateDoc: () => ({}),
    serverTimestamp: () => ({}),
    runTransaction: () => ({})
  }
});
mock.module('@/lib/firebase', {
  namedExports: {
    auth: {},
    authReady: Promise.resolve(),
    db: {},
    firebaseEnvStatus: {},
    googleProvider: {}
  }
});
mock.module('sonner', {
  namedExports: {
    toast: { success: () => {}, error: () => {} }
  }
});
mock.module('@/lib/firestoreService', {
  namedExports: {
    firestoreService: { trackUserActivity: () => {}, generateShortId: () => '123' }
  }
});
mock.module('@/lib/economyService', {
  namedExports: {
    finalizeSignupEconomy: () => ({}),
    getClientFingerprint: () => ({}),
    isUnlimitedActive: () => false,
    readGuestWallet: () => ({})
  }
});
mock.module('@/lib/store', {
  namedExports: {
    useEconomyStore: {
      getState: () => ({ setWallet: () => {}, resetWatchSession: () => {} })
    }
  }
});

test('useAuth hook', async (t) => {
  const React = await import('react');
  const { renderToString } = await import('react-dom/server');
  const { useAuth, AuthProvider } = await import('./AuthContext.js');

  let authValue;

  function TestComponent() {
    authValue = useAuth();
    return React.createElement('div', null, 'Test');
  }

  const html = renderToString(
    React.createElement(AuthProvider, null, React.createElement(TestComponent))
  );

  assert.strictEqual(typeof authValue, 'object', 'useAuth should return an object');
  assert.strictEqual(authValue.loading, true, 'loading should be true initially');
  assert.strictEqual(authValue.user, null, 'user should be null initially');
  assert.strictEqual(typeof authValue.signInWithEmail, 'function', 'should expose signInWithEmail');
});
