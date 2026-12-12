// Vault encryption, webhook signatures and CloudFront/S3 signing, with Firestore and keys mocked.
import { describe, it, expect, vi, beforeAll } from 'vitest';

const store = {};
vi.mock('../../worker/src/firestore.js', () => ({
  Firestore: class {
    async get(p) { return store[p] || null; }
    async getAll(ps) { return ps.map((p) => store[p] || null); }
    set(p, d) { return { p, d }; }
    merge(p, d) { return { p, d, merge: true }; }
    async commit(ws) { for (const w of ws) store[w.p] = w.merge ? { ...(store[w.p] || {}), ...w.d } : w.d; }
  },
}));

const env = { VAULT_KEY: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))), FIREBASE_PROJECT_ID: 'demo' };
let vault, paystack, media;
beforeAll(async () => {
  vault = await import('../../worker/src/vault.js');
  paystack = await import('../../worker/src/paystack.js');
  media = await import('../../worker/src/media.js');
});

describe('vault', () => {
  it('stores secrets encrypted and returns only the last four characters as status', async () => {
    const sk = 'sk_test_abcdefghijklmnopqrstuvwxyz123456';
    await vault.saveKeys(env, 'paystack', { publicKey: 'pk_test_abcdefghijklmnopqrstuvwxyz123456', secretKey: sk }, { uid: 'o', name: 'Owner' });
    expect(JSON.stringify(store['vault/paystack'])).not.toContain(sk);
    const status = await vault.keyStatus(env);
    expect(status.paystack.fields.secretKey.last4).toBe('3456');
    expect(JSON.stringify(status)).not.toContain(sk);
    vault.clearKeyCache();
    expect((await vault.getKeys(env, 'paystack')).secretKey).toBe(sk);
  });
  it('rejects malformed keys and mixed test/live pairs', async () => {
    await expect(vault.saveKeys(env, 'paystack', { secretKey: 'not-a-key' }, { uid: 'o' })).rejects.toThrow();
    await expect(vault.saveKeys(env, 'paystack', { publicKey: 'pk_live_abcdefghijklmnopqrstuvwxyz123456' }, { uid: 'o' })).rejects.toThrow(/both/);
  });
  it('a different VAULT_KEY cannot decrypt', async () => {
    vault.clearKeyCache();
    const mod = await import('../../worker/src/vault.js?other');
    const other = { ...env, VAULT_KEY: btoa(String.fromCharCode(...new Uint8Array(32))) };
    expect(await mod.getKeys(other, 'paystack')).toBeNull();
  });
});

describe('webhook signature', () => {
  it('accepts the right HMAC-SHA512 and rejects forgeries', async () => {
    vault.clearKeyCache();
    const body = '{"event":"charge.success","data":{"reference":"LDTEST123"}}';
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('sk_test_abcdefghijklmnopqrstuvwxyz123456'), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
    const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(await paystack.validSignature(env, body, sig)).toBe(true);
    expect(await paystack.validSignature(env, body.replace('LDTEST123', 'LDOTHER99'), sig)).toBe(false);
    expect(await paystack.validSignature(env, body, 'f'.repeat(128))).toBe(false);
    expect(await paystack.validSignature(env, body, '')).toBe(false);
  });
});

describe('signed links', () => {
  it('CloudFront canned-policy URLs expire and carry a signature', async () => {
    const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-1' }, true, ['sign', 'verify']);
    const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
    const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der)).match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`;
    const { url, expiresAt } = await media.signedUrl(env, 'films/abc.mp4', 6 * 3600, { domain: 'media.example.com', keyPairId: 'KTESTKEY123', privateKey: pem });
    expect(url).toMatch(/^https:\/\/media\.example\.com\/films\/abc\.mp4\?Expires=\d+&Signature=[A-Za-z0-9~_-]+&Key-Pair-Id=KTESTKEY123$/);
    expect(expiresAt - Date.now()).toBeGreaterThan(5.9 * 3600e3);
    // The signature verifies against the policy with the public key.
    const exp = url.match(/Expires=(\d+)/)[1];
    const sig = url.match(/Signature=([^&]+)/)[1].replace(/-/g, '+').replace(/_/g, '=').replace(/~/g, '/');
    const policy = `{"Statement":[{"Resource":"https://media.example.com/films/abc.mp4","Condition":{"DateLessThan":{"AWS:EpochTime":${exp}}}}]}`;
    expect(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', kp.publicKey, Uint8Array.from(atob(sig), (c) => c.charCodeAt(0)), new TextEncoder().encode(policy))).toBe(true);
  });
  it('S3 presigned part URLs use SigV4 and expire', async () => {
    store['vault/aws'] = undefined;
    vault.clearKeyCache();
    await vault.saveKeys(env, 'aws', { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', bucket: 'lumendeo-media', region: 'eu-north-1' }, { uid: 'o' });
    const u = new URL(await media.presign(env, { method: 'PUT', key: 'films/abc.mp4', query: { partNumber: '1', uploadId: 'xyz' }, expires: 3600 }));
    expect(u.host).toBe('lumendeo-media.s3.eu-north-1.amazonaws.com');
    expect(u.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(u.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(u.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
  });
});
