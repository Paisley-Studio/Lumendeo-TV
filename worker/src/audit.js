// Audit log: who changed what and when, with before and after values, never secrets.
import { Firestore } from './firestore.js';
import { randomId } from './util.js';

const SECRET_KEYS = /secret|privateKey|private_key|password|token|accessKeyId|signature/i;

export function scrub(v, depth = 0) {
  if (v === null || v === undefined || depth > 4) return v ?? null;
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => scrub(x, depth + 1));
  if (typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (k.startsWith('__')) continue;
      out[k] = SECRET_KEYS.test(k) ? '[hidden]' : scrub(x, depth + 1);
    }
    return out;
  }
  if (typeof v === 'string') return v.length > 500 ? `${v.slice(0, 500)}…` : v;
  return v;
}

export async function audit(env, actor, action, target, details = {}) {
  const db = new Firestore(env);
  const at = Date.now();
  // Time-ordered id so the log reads newest first without an index.
  const id = `${(9999999999999 - at).toString().padStart(13, '0')}${randomId(6)}`;
  await db.commit([db.set(`auditLog/${id}`, {
    at, action, target: String(target || '').slice(0, 200),
    actorUid: actor?.uid || null, actorName: actor?.name || actor?.email || null, actorRole: actor?.role || null,
    before: scrub(details.before ?? null), after: scrub(details.after ?? null), note: details.note ? String(details.note).slice(0, 300) : null,
    removed: details.removed ?? null,
  })]).catch((e) => console.error('audit write failed', action, e.code));
}
