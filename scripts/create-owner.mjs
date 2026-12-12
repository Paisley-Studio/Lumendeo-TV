// Make the first Owner. Run once, on your own computer:
//   node scripts/create-owner.mjs path/to/service-account.json owner@example.com "Your Name"
// The person must have signed in once at /admin (with Google or email) so their account exists.
// After this, the Owner invites everyone else from Admin > Team.
import { loadServiceAccount, accessToken, enc } from './google.mjs';

const [file, email, name = ''] = process.argv.slice(2);
if (!file || !email) { console.error('Usage: node scripts/create-owner.mjs <service-account.json> <email> [name]'); process.exit(1); }
const sa = loadServiceAccount(file);
const token = await accessToken(sa);
const P = sa.project_id;
const idt = async (path, body) => {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${P}/${path}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error?.message || r.status); return d;
};
const users = (await idt('accounts:lookup', { email: [email.toLowerCase()] })).users || [];
if (!users.length) { console.error(`No account for ${email}. Open /admin, sign in once with that email, then run this again.`); process.exit(1); }
const uid = users[0].localId;
await idt('accounts:update', { localId: uid, customAttributes: JSON.stringify({ role: 'owner' }) });
const doc = { name: name || email, email: email.toLowerCase(), role: 'owner', active: true, joinedAt: Date.now(), invitedBy: 'setup-script' };
const r = await fetch(`https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents/staff/${uid}`, { method: 'PATCH', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, enc(v)])) }) });
if (!r.ok) throw new Error(`Could not write the staff record: ${(await r.json()).error?.message}`);
console.log(`${email} is now the Owner. Sign out of /admin and sign in again to pick up the role.`);
