// Firestore rules tests (run with: npm run test:rules — starts the emulator).
import { readFileSync } from 'node:fs';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, addDoc } from 'firebase/firestore';

let env;
const ROLES = ['owner', 'manager', 'editor', 'support', 'analyst'];

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-lumendeo',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const r of ROLES) await setDoc(doc(db, `staff/${r}1`), { role: r, active: true, name: r });
    await setDoc(doc(db, 'staff/removed1'), { role: 'manager', active: false });
    await setDoc(doc(db, 'films/pub'), { title: 'War Room', slug: 'war-room', status: 'published', priceCents: 1000 });
    await setDoc(doc(db, 'films/draft'), { title: 'Draft', slug: 'draft', status: 'draft' });
    await setDoc(doc(db, 'filmFiles/pub'), { videoKey: 'films/abc.mp4' });
    await setDoc(doc(db, 'users/alice'), { name: 'Alice', phone: '254712345678', creditBalance: 1 });
    await setDoc(doc(db, 'users/bob'), { name: 'Bob', phone: '254799999999' });
    await setDoc(doc(db, 'payments/LDALICE1'), { uid: 'alice', filmId: 'pub', amountCents: 1000, status: 'paid' });
    await setDoc(doc(db, 'payments/LDBOB1'), { uid: 'bob', filmId: 'pub', amountCents: 1000, status: 'paid' });
    await setDoc(doc(db, 'entitlements/alice_pub'), { uid: 'alice', filmId: 'pub' });
    await setDoc(doc(db, 'credits/c1'), { uid: 'alice', status: 'available' });
    await setDoc(doc(db, 'progress/alice_pub'), { uid: 'alice', filmId: 'pub', pos: 120 });
    await setDoc(doc(db, 'vault/paystack'), { fields: { secretKey: { iv: 'x', ct: 'y' } } });
    await setDoc(doc(db, 'auditLog/1'), { action: 'x' });
    await setDoc(doc(db, 'promos/FREE'), { kind: 'percent', value: 100 });
    await setDoc(doc(db, 'streams/alice'), { a: {} });
    await setDoc(doc(db, 'site/published'), { config: {} });
    await setDoc(doc(db, 'site/draft'), { config: {} });
    await setDoc(doc(db, 'sessions/s1'), { filmId: 'pub', uid: null });
    await setDoc(doc(db, 'suggestions/sg1'), { uid: 'bob', type: 'request', message: 'Please show The Chosen', status: 'new', createdAt: 1 });
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const viewer = (uid = 'alice') => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const staff = (role, uid = `${role}1`) => env.authenticatedContext(uid, { role }).firestore();

describe('public', () => {
  it('reads published films and the published site only', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'films/pub')));
    await assertFails(getDoc(doc(anon(), 'films/draft')));
    await assertSucceeds(getDoc(doc(anon(), 'site/published')));
    await assertFails(getDoc(doc(anon(), 'site/draft')));
    await assertFails(getDoc(doc(anon(), 'filmFiles/pub')));
  });
});

describe('a signed-in viewer cannot cheat', () => {
  it('cannot grant themselves an entitlement', async () => {
    await assertFails(setDoc(doc(viewer('bob'), 'entitlements/bob_pub'), { uid: 'bob', filmId: 'pub', source: 'payment' }));
  });
  it('cannot give themselves credits or edit their balance', async () => {
    await assertFails(setDoc(doc(viewer('bob'), 'credits/free1'), { uid: 'bob', status: 'available' }));
    await assertFails(updateDoc(doc(viewer('alice'), 'users/alice'), { creditBalance: 99 }));
    await assertFails(updateDoc(doc(viewer('alice'), 'credits/c1'), { status: 'available', expiresAt: 9e12 }));
  });
  it('cannot make themselves staff', async () => {
    await assertFails(setDoc(doc(viewer('bob'), 'staff/bob'), { role: 'owner', active: true }));
    // A forged role claim without a staff record gets nothing.
    await assertFails(getDoc(doc(env.authenticatedContext('bob', { role: 'owner' }).firestore(), 'users/alice')));
  });
  it('cannot mark a payment paid or create one', async () => {
    await assertFails(updateDoc(doc(viewer('bob'), 'payments/LDBOB1'), { status: 'paid' }));
    await assertFails(setDoc(doc(viewer('bob'), 'payments/LDNEW'), { uid: 'bob', status: 'paid', amountCents: 1 }));
  });
  it('reads only their own records', async () => {
    await assertSucceeds(getDoc(doc(viewer('alice'), 'users/alice')));
    await assertFails(getDoc(doc(viewer('alice'), 'users/bob')));
    await assertSucceeds(getDoc(doc(viewer('alice'), 'payments/LDALICE1')));
    await assertFails(getDoc(doc(viewer('alice'), 'payments/LDBOB1')));
    await assertSucceeds(getDocs(query(collection(viewer('alice'), 'payments'), where('uid', '==', 'alice'))));
    await assertFails(getDocs(collection(viewer('alice'), 'payments')));
    await assertSucceeds(getDoc(doc(viewer('alice'), 'progress/alice_pub')));
  });
  it('cannot read the vault, audit log, promos, stream records or sessions', async () => {
    for (const p of ['vault/paystack', 'auditLog/1', 'promos/FREE', 'streams/alice', 'sessions/s1', 'filmFiles/pub']) {
      await assertFails(getDoc(doc(viewer('alice'), p)));
    }
  });
  it('cannot edit films or the site', async () => {
    await assertFails(updateDoc(doc(viewer('alice'), 'films/pub'), { priceCents: 0 }));
    await assertFails(setDoc(doc(viewer('alice'), 'site/published'), { config: { rules: { priceCents: 0 } } }));
  });
});

describe('suggestions', () => {
  const ok = () => ({ uid: 'bob', type: 'request', message: 'Please show The Chosen', status: 'new', createdAt: Date.now(), filmTitle: 'The Chosen', rating: 0 });
  it('a signed-in viewer can create a valid suggestion', async () => {
    await assertSucceeds(addDoc(collection(viewer('bob'), 'suggestions'), ok()));
  });
  it('rejects wrong owner, extra fields, oversize text and preset status', async () => {
    await assertFails(addDoc(collection(viewer('bob'), 'suggestions'), { ...ok(), uid: 'alice' }));
    await assertFails(addDoc(collection(viewer('bob'), 'suggestions'), { ...ok(), admin: true }));
    await assertFails(addDoc(collection(viewer('bob'), 'suggestions'), { ...ok(), message: 'x'.repeat(2001) }));
    await assertFails(addDoc(collection(viewer('bob'), 'suggestions'), { ...ok(), status: 'done' }));
    await assertFails(addDoc(collection(anon(), 'suggestions'), ok()));
  });
  it('only editorial staff can read and triage, and only status and assignee', async () => {
    await assertSucceeds(updateDoc(doc(staff('editor'), 'suggestions/sg1'), { status: 'reading' }));
    await assertFails(updateDoc(doc(staff('editor'), 'suggestions/sg1'), { message: 'changed' }));
    await assertFails(getDoc(doc(staff('analyst'), 'suggestions/sg1')));
    await assertFails(getDoc(doc(staff('support'), 'suggestions/sg1')));
  });
});

describe('staff roles stay inside their permissions', () => {
  it('nobody can read the vault or write the audit log, not even the Owner', async () => {
    for (const r of ROLES) {
      await assertFails(getDoc(doc(staff(r), 'vault/paystack')));
      await assertFails(setDoc(doc(staff(r), 'auditLog/2'), { action: 'forged' }));
      await assertFails(getDoc(doc(staff(r), 'progress/alice_pub')));
    }
  });
  it('people and payment data: Owner, Manager and Support only', async () => {
    for (const r of ['owner', 'manager', 'support']) {
      await assertSucceeds(getDoc(doc(staff(r), 'users/alice')));
      await assertSucceeds(getDoc(doc(staff(r), 'payments/LDBOB1')));
    }
    for (const r of ['editor', 'analyst']) {
      await assertFails(getDoc(doc(staff(r), 'users/alice')));
      await assertFails(getDoc(doc(staff(r), 'payments/LDBOB1')));
      await assertFails(getDoc(doc(staff(r), 'credits/c1')));
    }
  });
  it('films: Owner, Manager and Editor can edit; Support and Analyst cannot', async () => {
    for (const r of ['owner', 'manager', 'editor']) await assertSucceeds(updateDoc(doc(staff(r), 'films/draft'), { title: `Draft ${r}`, slug: 'draft', status: 'draft' }));
    for (const r of ['support', 'analyst']) await assertFails(updateDoc(doc(staff(r), 'films/draft'), { title: 'x' }));
    await assertFails(deleteDoc(doc(staff('manager'), 'films/draft')));
    await assertSucceeds(deleteDoc(doc(staff('owner'), 'films/draft')));
  });
  it('site draft is editorial only, and no client can publish', async () => {
    await assertSucceeds(getDoc(doc(staff('editor'), 'site/draft')));
    await assertFails(getDoc(doc(staff('support'), 'site/draft')));
    for (const r of ROLES) await assertFails(setDoc(doc(staff(r), 'site/published'), { config: {} }));
  });
  it('no role can grant entitlements, credits or staff roles directly', async () => {
    for (const r of ROLES) {
      await assertFails(setDoc(doc(staff(r), 'entitlements/bob_pub'), { uid: 'bob', filmId: 'pub' }));
      await assertFails(setDoc(doc(staff(r), 'credits/x'), { uid: 'bob', status: 'available' }));
      await assertFails(setDoc(doc(staff(r), `staff/${r}1`), { role: 'owner', active: true }));
    }
  });
  it('a removed team member loses access immediately, whatever their token says', async () => {
    await assertFails(getDoc(doc(staff('manager', 'removed1'), 'users/alice')));
    await assertFails(getDoc(doc(staff('manager', 'removed1'), 'sessions/s1')));
  });
  it('a role claim that does not match the staff record is refused', async () => {
    await assertFails(getDoc(doc(env.authenticatedContext('analyst1', { role: 'owner' }).firestore(), 'users/alice')));
  });
});
