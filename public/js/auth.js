// Viewer sign-in: anonymous on first Watch, then optionally linked to Google or email.
// If the Google or email account already exists, the Worker merges this browser's
// purchases and credits into it (both ID tokens are verified server-side).
import { loadFirebase } from './firebase.js';
import { api, setTokenSource } from './api.js';

let ready;
export async function authReady() {
  ready ||= loadFirebase().then(async (fb) => {
    await fb.auth.authStateReady();
    setTokenSource(() => {
      const u = fb.auth.currentUser;
      if (!u) throw new Error('signed-out');
      return u.getIdToken();
    });
    return fb;
  });
  return ready;
}

export async function currentUser() {
  const { auth } = await authReady();
  return auth.currentUser;
}

export async function ensureUser() {
  const { auth, m } = await authReady();
  if (auth.currentUser) return auth.currentUser;
  const cred = await m.signInAnonymously(auth);
  return cred.user;
}

export const isLinked = (u) => !!u && !u.isAnonymous;

async function mergeInto(m, auth, signIn, anonToken) {
  await signIn();
  await auth.currentUser.getIdToken(true);
  await api('/api/account/merge', { method: 'POST', auth: true, body: { fromToken: anonToken } });
}

async function afterLink(user) {
  await user.getIdToken(true);
  await api('/api/me', { method: 'PATCH', auth: true, body: { syncProfile: true } }).catch(() => {});
}

export async function saveWithGoogle() {
  const { auth, m } = await authReady();
  const user = auth.currentUser || (await ensureUser());
  const provider = new m.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  if (!user.isAnonymous) return user;
  try {
    const res = await m.linkWithPopup(user, provider);
    await afterLink(res.user);
    return res.user;
  } catch (e) {
    if (e.code !== 'auth/credential-already-in-use') throw e;
    const anonToken = await user.getIdToken();
    const cred = m.GoogleAuthProvider.credentialFromError(e);
    await mergeInto(m, auth, () => m.signInWithCredential(auth, cred), anonToken);
    return auth.currentUser;
  }
}

export async function saveWithEmail(email, password) {
  const { auth, m } = await authReady();
  const user = auth.currentUser || (await ensureUser());
  if (!user.isAnonymous) return user;
  try {
    const res = await m.linkWithCredential(user, m.EmailAuthProvider.credential(email, password));
    await afterLink(res.user);
    return res.user;
  } catch (e) {
    if (e.code !== 'auth/email-already-in-use') throw e;
    const anonToken = await user.getIdToken();
    await mergeInto(m, auth, () => m.signInWithEmailAndPassword(auth, email, password), anonToken);
    return auth.currentUser;
  }
}

// Sign in on a new device (no anonymous purchases to merge).
export async function signInGoogle() {
  const { auth, m } = await authReady();
  if (auth.currentUser?.isAnonymous) return saveWithGoogle();
  const res = await m.signInWithPopup(auth, new m.GoogleAuthProvider());
  return res.user;
}
export async function signInEmail(email, password) {
  const { auth, m } = await authReady();
  if (auth.currentUser?.isAnonymous) return saveWithEmail(email, password);
  return (await m.signInWithEmailAndPassword(auth, email, password)).user;
}
export async function resetPassword(email) {
  const { auth, m } = await authReady();
  await m.sendPasswordResetEmail(auth, email);
}
export async function signOut() {
  const { auth, m } = await authReady();
  await m.signOut(auth);
  localStorage.removeItem('ld-owned');
}

export function authMessage(e) {
  const map = {
    'auth/popup-closed-by-user': 'The sign-in window was closed before finishing.',
    'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups and try again.',
    'auth/wrong-password': 'That password is not right. Try again or reset it.',
    'auth/invalid-credential': 'That email and password do not match. Try again or reset your password.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/weak-password': 'Use a password with at least 8 characters.',
    'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'auth/network-request-failed': 'We could not reach the server. Check your connection.',
    'auth/admin-restricted-operation': 'New sign-ups are paused for now.',
  };
  return map[e?.code] || e?.message || 'Something went wrong. Please try again.';
}
