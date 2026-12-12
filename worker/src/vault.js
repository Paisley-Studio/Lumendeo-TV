// Encrypted key storage. Each secret field is sealed with AES-GCM using VAULT_KEY and a
// fresh 96-bit IV, and stored in vault/{provider}. Firestore rules deny all client access.
// Decrypted values live only in this isolate's memory, for at most 60 seconds, and are
// never logged or returned to a browser.
import { HttpError, b64, unb64, enc } from './util.js';
import { Firestore } from './firestore.js';

export const PROVIDERS = {
  paystack: {
    label: 'Paystack',
    fields: {
      publicKey: { label: 'Public key', secret: false, pattern: /^pk_(test|live)_[A-Za-z0-9]{20,80}$/, placeholder: 'pk_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' },
      secretKey: { label: 'Secret key', secret: true, pattern: /^sk_(test|live)_[A-Za-z0-9]{20,80}$/, placeholder: 'sk_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' },
    },
  },
  aws: {
    label: 'AWS storage',
    fields: {
      accessKeyId: { label: 'Access key ID', secret: true, pattern: /^(AKIA|ASIA)[A-Z0-9]{12,20}$/, placeholder: 'AKIAXXXXXXXXXXXXXXXX' },
      secretAccessKey: { label: 'Secret access key', secret: true, pattern: /^[A-Za-z0-9/+=]{30,60}$/, placeholder: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' },
      bucket: { label: 'Bucket name', secret: false, pattern: /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, placeholder: 'lumendeo-media' },
      region: { label: 'Region', secret: false, pattern: /^[a-z]{2}(-gov)?-[a-z]+-\d$/, placeholder: 'eu-north-1', default: 'eu-north-1' },
    },
  },
  cloudfront: {
    label: 'CloudFront',
    fields: {
      domain: { label: 'Domain', secret: false, pattern: /^[a-z0-9.-]+\.[a-z]{2,}$/, placeholder: 'd1234abcd.cloudfront.net or media.lumendeo.tv' },
      keyPairId: { label: 'Key pair ID', secret: false, pattern: /^K[A-Z0-9]{8,20}$/, placeholder: 'K2JCJMDEHXQW5F' },
      privateKey: { label: 'Private key (PEM)', secret: true, multiline: true, pattern: /^-----BEGIN (RSA )?PRIVATE KEY-----[\s\S]{200,5000}-----END (RSA )?PRIVATE KEY-----$/, placeholder: '-----BEGIN PRIVATE KEY-----\n…\n-----END PRIVATE KEY-----' },
    },
  },
};

let aesKey = null;
async function key(env) {
  if (aesKey) return aesKey;
  if (!env.VAULT_KEY) throw new HttpError(503, 'not-configured', 'VAULT_KEY is not set');
  const raw = unb64(env.VAULT_KEY);
  if (raw.length !== 32) throw new HttpError(503, 'not-configured', 'VAULT_KEY must be 32 random bytes, base64');
  aesKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return aesKey;
}

async function seal(env, provider, field, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  // Bind the ciphertext to its slot so it cannot be moved to another field.
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${provider}.${field}`) }, await key(env), enc.encode(value));
  return { iv: b64(iv), ct: b64(ct) };
}
async function open(env, provider, field, box) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(`${provider}.${field}`) }, await key(env), unb64(box.ct));
  return new TextDecoder().decode(pt);
}

const cache = new Map(); // provider -> { at, values }

export async function getKeys(env, provider) {
  const hit = cache.get(provider);
  if (hit && Date.now() - hit.at < 60000) return hit.values;
  const db = new Firestore(env);
  const doc = await db.get(`vault/${provider}`);
  const values = {};
  if (doc?.fields) {
    for (const [name, box] of Object.entries(doc.fields)) {
      try { values[name] = await open(env, provider, name, box); } catch { /* wrong VAULT_KEY or tampered */ }
    }
  }
  const def = PROVIDERS[provider];
  for (const [name, f] of Object.entries(def.fields)) if (!values[name] && f.default) values[name] = f.default;
  const complete = Object.keys(def.fields).every((n) => values[n]);
  const out = complete ? values : null;
  cache.set(provider, { at: Date.now(), values: out });
  return out;
}
export const clearKeyCache = () => cache.clear();

// Public status for the panel: last four characters, who changed it and when. Never values.
export async function keyStatus(env) {
  const db = new Firestore(env);
  const docs = await db.getAll(Object.keys(PROVIDERS).map((p) => `vault/${p}`));
  const out = {};
  Object.keys(PROVIDERS).forEach((p, i) => {
    const d = docs[i];
    const fields = {};
    for (const [name, f] of Object.entries(PROVIDERS[p].fields)) {
      const meta = d?.meta?.[name];
      fields[name] = { set: !!d?.fields?.[name] || !!f.default, last4: meta?.last4 || '', plain: f.secret ? undefined : meta?.plain, label: f.label, placeholder: f.placeholder, secret: f.secret, multiline: !!f.multiline };
    }
    out[p] = {
      label: PROVIDERS[p].label,
      fields,
      updatedAt: d?.updatedAt || null,
      updatedBy: d?.updatedByName || null,
      lastTest: d?.lastTest || null,
      complete: Object.values(fields).every((f) => f.set),
      mode: p === 'paystack' ? (d?.meta?.secretKey?.mode || null) : undefined,
    };
  });
  return out;
}

// Save fields; blank fields keep the stored value. Returns the names of changed fields.
export async function saveKeys(env, provider, input, actor) {
  const def = PROVIDERS[provider];
  if (!def) throw new HttpError(404, 'not-found', 'Unknown provider');
  const db = new Firestore(env);
  const existing = (await db.get(`vault/${provider}`)) || {};
  const fields = { ...(existing.fields || {}) };
  const meta = { ...(existing.meta || {}) };
  const changed = [];
  for (const [name, f] of Object.entries(def.fields)) {
    let v = input[name];
    if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) continue;
    if (typeof v !== 'string') throw new HttpError(400, 'invalid', `${f.label} must be text`);
    v = f.multiline ? v.trim().replace(/\r\n/g, '\n') : v.trim();
    if (!f.pattern.test(v)) throw new HttpError(400, 'invalid', `${f.label} does not look right. Expected something like: ${f.placeholder.split('\n')[0]}`);
    fields[name] = await seal(env, provider, name, v);
    meta[name] = { last4: f.multiline ? v.replace(/-----END[\s\S]*$/, '').replace(/\s/g, '').slice(-4) : v.slice(-4), ...(f.secret ? {} : { plain: v }) };
    if (provider === 'paystack' && name === 'secretKey') meta[name].mode = v.startsWith('sk_live_') ? 'live' : 'test';
    changed.push(name);
  }
  if (provider === 'paystack' && meta.publicKey?.plain && meta.secretKey?.mode) {
    const pubMode = meta.publicKey.plain.startsWith('pk_live_') ? 'live' : 'test';
    if (pubMode !== meta.secretKey.mode) throw new HttpError(400, 'invalid', 'The public and secret keys must both be test keys or both be live keys.');
  }
  if (!changed.length) return [];
  const writes = [db.set(`vault/${provider}`, { fields, meta, updatedAt: Date.now(), updatedBy: actor.uid, updatedByName: actor.name || actor.email || actor.uid, lastTest: existing.lastTest || null })];
  // Non-secret public settings that pages need (media domain, Paystack public key).
  if (provider === 'cloudfront' && meta.domain?.plain) writes.push(db.merge('settings/public', { mediaDomain: meta.domain.plain }));
  if (provider === 'paystack') writes.push(db.merge('settings/public', { paystackMode: meta.secretKey?.mode || null }));
  await db.commit(writes);
  clearKeyCache();
  return changed;
}

export async function recordTest(env, provider, result) {
  const db = new Firestore(env);
  await db.commit([db.merge(`vault/${provider}`, { lastTest: { ok: result.ok, message: result.message.slice(0, 300), at: Date.now() } })]);
}
