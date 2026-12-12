// S3 (Signature Version 4, always s3v4) and CloudFront signed URLs, with Web Crypto only.
// Uploads go straight from the admin's browser to S3 with presigned multipart URLs;
// film bytes never pass through the Worker.
import { getKeys } from './vault.js';
import { HttpError, hex, enc, randomId } from './util.js';
import { pemToDer } from './auth.js';

export const PART_SIZE = 10 * 1024 * 1024;
const MAX_FILM = 30 * 1024 ** 3;

async function aws(env) {
  const k = await getKeys(env, 'aws');
  if (!k) throw new HttpError(503, 'storage-unavailable', 'Add the AWS storage keys in Keys and health first.');
  return k;
}

const uriEncode = (s, keepSlash) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(keepSlash ? /%2F/g : /$^/, '/');
const amzDate = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

async function hmac(key, data) {
  const k = key instanceof CryptoKey ? key : await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, typeof data === 'string' ? enc.encode(data) : data));
}
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? enc.encode(s) : s));

const keyCache = new Map();
async function signingKey(secret, date, region) {
  const ck = `${secret.slice(-6)}:${date}:${region}`;
  if (keyCache.has(ck)) return keyCache.get(ck);
  let k = await hmac(enc.encode(`AWS4${secret}`), date);
  k = await hmac(k, region);
  k = await hmac(k, 's3');
  k = await hmac(k, 'aws4_request');
  const imported = await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  if (keyCache.size > 8) keyCache.clear();
  keyCache.set(ck, imported);
  return imported;
}

function endpoint(k) {
  // Buckets with dots break virtual-hosted TLS; use path style for them.
  return k.bucket.includes('.')
    ? { host: `s3.${k.region}.amazonaws.com`, prefix: `/${k.bucket}` }
    : { host: `${k.bucket}.s3.${k.region}.amazonaws.com`, prefix: '' };
}

// Presigned URL (query signature) for the browser.
export async function presign(env, { method, key, query = {}, expires = 3600 }) {
  const k = await aws(env);
  const { host, prefix } = endpoint(k);
  const now = new Date();
  const date = amzDate(now), day = date.slice(0, 8);
  const scope = `${day}/${k.region}/s3/aws4_request`;
  const q = {
    ...query,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${k.accessKeyId}/${scope}`,
    'X-Amz-Date': date,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': 'host',
  };
  const path = `${prefix}/${uriEncode(key, true)}`;
  const qs = Object.keys(q).sort().map((n) => `${uriEncode(n)}=${uriEncode(String(q[n]))}`).join('&');
  const canonical = [method, path, qs, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', date, scope, await sha256(canonical)].join('\n');
  const sig = hex(await hmac(await signingKey(k.secretAccessKey, day, k.region), toSign));
  return `https://${host}${path}?${qs}&X-Amz-Signature=${sig}`;
}

// Header-signed request from the Worker itself.
async function s3(env, { method, key = '', query = {}, body = '', headers = {}, creds }) {
  const k = creds || (await aws(env));
  const { host, prefix } = endpoint(k);
  const date = amzDate(), day = date.slice(0, 8);
  const scope = `${day}/${k.region}/s3/aws4_request`;
  const payloadHash = await sha256(body);
  const h = { host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': date, ...Object.fromEntries(Object.entries(headers).map(([a, b]) => [a.toLowerCase(), b])) };
  const names = Object.keys(h).sort();
  const path = `${prefix}/${uriEncode(key, true)}`;
  const qs = Object.keys(query).sort().map((n) => `${uriEncode(n)}=${uriEncode(String(query[n]))}`).join('&');
  const canonical = [method, path, qs, names.map((n) => `${n}:${String(h[n]).trim()}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', date, scope, await sha256(canonical)].join('\n');
  const sig = hex(await hmac(await signingKey(k.secretAccessKey, day, k.region), toSign));
  const auth = `AWS4-HMAC-SHA256 Credential=${k.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}`;
  const { host: _h, ...send } = h;
  return fetch(`https://${host}${path}${qs ? `?${qs}` : ''}`, { method, headers: { ...send, authorization: auth }, body: body || undefined });
}

const xmlVal = (xml, tag) => xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1] || '';

// ---------- multipart upload ----------
export const KINDS = {
  film: { prefix: 'films', exts: ['mp4'], types: ['video/mp4'], max: MAX_FILM },
  trailer: { prefix: 'trailers', exts: ['mp4'], types: ['video/mp4'], max: 2 * 1024 ** 3 },
  image: { prefix: 'images', exts: ['webp', 'avif', 'jpg', 'png', 'svg'], types: ['image/webp', 'image/avif', 'image/jpeg', 'image/png', 'image/svg+xml'], max: 8 * 1024 ** 2 },
  font: { prefix: 'images/fonts', exts: ['woff2'], types: ['font/woff2', 'application/octet-stream', ''], max: 2 * 1024 ** 2 },
};

export function newKey(kind, ext) {
  const k = KINDS[kind];
  if (!k || !k.exts.includes(ext)) throw new HttpError(400, 'invalid', 'That file type is not allowed here');
  return `${k.prefix}/${randomId(20)}.${ext}`;
}

export function validKey(key, kind) {
  const k = KINDS[kind];
  return !!k && new RegExp(`^${k.prefix}/[A-Za-z0-9]{20}(-\\d{3,4})?\\.(${k.exts.join('|')})$`).test(key);
}

export async function startMultipart(env, { key, type }) {
  const res = await s3(env, { method: 'POST', key, query: { uploads: '' }, headers: { 'content-type': type || 'application/octet-stream' } });
  const text = await res.text();
  if (!res.ok) throw new HttpError(502, 'storage', `Storage refused the upload (${xmlVal(text, 'Code') || res.status})`);
  return xmlVal(text, 'UploadId');
}

export async function partUrls(env, { key, uploadId, parts }) {
  const out = {};
  for (const n of parts) out[n] = await presign(env, { method: 'PUT', key, query: { partNumber: String(n), uploadId }, expires: 3600 * 6 });
  return out;
}

export async function listParts(env, { key, uploadId }) {
  const parts = [];
  let marker = '';
  for (let i = 0; i < 20; i++) {
    const res = await s3(env, { method: 'GET', key, query: { uploadId, 'max-parts': '1000', ...(marker ? { 'part-number-marker': marker } : {}) } });
    const text = await res.text();
    if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, 'storage', 'That upload can no longer be resumed. Start it again.');
    for (const m of text.matchAll(/<Part>([\s\S]*?)<\/Part>/g)) {
      parts.push({ n: Number(xmlVal(m[1], 'PartNumber')), etag: xmlVal(m[1], 'ETag').replace(/&quot;/g, '"'), size: Number(xmlVal(m[1], 'Size')) });
    }
    if (xmlVal(text, 'IsTruncated') !== 'true') break;
    marker = xmlVal(text, 'NextPartNumberMarker');
  }
  return parts;
}

export async function completeMultipart(env, { key, uploadId, parts }) {
  const body = `<CompleteMultipartUpload>${parts.sort((a, b) => a.n - b.n).map((p) => `<Part><PartNumber>${p.n}</PartNumber><ETag>${String(p.etag).replace(/[<>&]/g, '')}</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
  const res = await s3(env, { method: 'POST', key, query: { uploadId }, body, headers: { 'content-type': 'application/xml' } });
  const text = await res.text();
  if (!res.ok || /<Error>/.test(text)) throw new HttpError(502, 'storage', `Could not finish the upload (${xmlVal(text, 'Code') || res.status})`);
  return true;
}

export async function abortMultipart(env, { key, uploadId }) {
  await s3(env, { method: 'DELETE', key, query: { uploadId } });
}

export async function headObject(env, key) {
  const res = await s3(env, { method: 'HEAD', key });
  if (!res.ok) return null;
  return { size: Number(res.headers.get('content-length') || 0), type: res.headers.get('content-type') || '' };
}

export async function deleteObject(env, key) {
  const res = await s3(env, { method: 'DELETE', key });
  return res.ok || res.status === 204;
}

// ---------- CloudFront ----------
function derLen(n) {
  if (n < 128) return [n];
  const b = [];
  while (n) { b.unshift(n & 0xff); n >>= 8; }
  return [0x80 | b.length, ...b];
}
// Wrap a PKCS#1 RSA key (BEGIN RSA PRIVATE KEY) in PKCS#8 so Web Crypto can import it.
function pkcs1to8(pkcs1) {
  const algo = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octet = [0x04, ...derLen(pkcs1.length), ...pkcs1];
  const inner = [0x02, 0x01, 0x00, ...algo, ...octet];
  return new Uint8Array([0x30, ...derLen(inner.length), ...inner]);
}

const cfKeys = new Map();
async function cfKey(pem) {
  const id = pem.slice(-40);
  if (cfKeys.has(id)) return cfKeys.get(id);
  let der = pemToDer(pem);
  if (/BEGIN RSA PRIVATE KEY/.test(pem)) der = pkcs1to8(der);
  const k = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-1' }, false, ['sign']);
  cfKeys.clear();
  cfKeys.set(id, k);
  return k;
}

const cfB64 = (buf) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/=/g, '_').replace(/\//g, '~'); };

// Canned-policy signed URL for one object, valid for `seconds`.
export async function signedUrl(env, key, seconds = 6 * 3600, creds) {
  const cf = creds || (await getKeys(env, 'cloudfront'));
  if (!cf) throw new HttpError(503, 'media-unavailable', 'Film delivery is not set up yet.');
  const url = `https://${cf.domain}/${key.split('/').map((s) => encodeURIComponent(s)).join('/')}`;
  const expires = Math.floor(Date.now() / 1000) + seconds;
  const policy = `{"Statement":[{"Resource":"${url}","Condition":{"DateLessThan":{"AWS:EpochTime":${expires}}}}]}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await cfKey(cf.privateKey), enc.encode(policy));
  return { url: `${url}?Expires=${expires}&Signature=${cfB64(sig)}&Key-Pair-Id=${cf.keyPairId}`, expiresAt: expires * 1000 };
}

export async function publicUrl(env, key) {
  if (!key) return null;
  const cf = await getKeys(env, 'cloudfront');
  return cf ? `https://${cf.domain}/${key}` : null;
}

// ---------- connection tests ----------
export async function testAws(env, creds) {
  const k = creds || (await getKeys(env, 'aws'));
  if (!k) return { ok: false, message: 'Fill in all four AWS fields first.' };
  const key = `healthcheck/${randomId(12)}.txt`;
  const put = await s3(env, { method: 'PUT', key, body: 'ok', headers: { 'content-type': 'text/plain' }, creds: k });
  if (!put.ok) {
    const code = xmlVal(await put.text(), 'Code');
    const hint = { InvalidAccessKeyId: 'The access key ID is not recognised.', SignatureDoesNotMatch: 'The secret access key does not match the access key ID.', NoSuchBucket: 'There is no bucket with that name in this region.', AccessDenied: 'The key works but is not allowed to write to this bucket. Check the IAM policy in SETUP.md.', PermanentRedirect: 'The bucket is in a different region. Check the region.', AuthorizationHeaderMalformed: 'The region does not match the bucket.' }[code];
    return { ok: false, message: hint || `Storage answered with ${code || put.status}.` };
  }
  const del = await s3(env, { method: 'DELETE', key, creds: k });
  if (!del.ok && del.status !== 204) return { ok: false, message: 'Wrote a test file but could not delete it. Allow s3:DeleteObject in the IAM policy.' };
  // The raw bucket address must refuse anonymous reads.
  const { host, prefix } = endpoint(k);
  const raw = await fetch(`https://${host}${prefix}/healthcheck/none.txt`, { method: 'GET' });
  const priv = raw.status === 403;
  return { ok: priv, message: priv ? 'Wrote and deleted a test file. The bucket refuses public access.' : `Wrote and deleted a test file, but the raw bucket address answered ${raw.status} instead of 403. Turn on Block Public Access.` };
}

export async function testCloudFront(env, creds) {
  const cf = creds || (await getKeys(env, 'cloudfront'));
  if (!cf) return { ok: false, message: 'Fill in the CloudFront domain, key pair ID and private key first.' };
  try { await cfKey(cf.privateKey); } catch { return { ok: false, message: 'The private key could not be read. Paste the whole PEM file, including the BEGIN and END lines.' }; }
  const awsKeys = await getKeys(env, 'aws');
  if (!awsKeys) return { ok: false, message: 'The key looks valid. Add the AWS storage keys too, so the test can place a file to fetch.' };
  const key = `films/healthcheck-${randomId(10)}.txt`;
  const put = await s3(env, { method: 'PUT', key, body: 'ok', headers: { 'content-type': 'text/plain' } });
  if (!put.ok) return { ok: false, message: 'Could not place a test file in storage. Test the AWS card first.' };
  try {
    const { url } = await signedUrl(env, key, 120, cf);
    const signed = await fetch(url, { cf: { cacheTtl: 0 } });
    const unsigned = await fetch(`https://${cf.domain}/${key}`, { cf: { cacheTtl: 0 } });
    if (signed.status !== 200) return { ok: false, message: `A signed link was refused (${signed.status}). Check the key pair ID, that its public key is in the distribution's key group, and that films/* is set to restrict viewer access.` };
    if (unsigned.status !== 403) return { ok: false, message: `Films can be fetched without a signature (${unsigned.status}). Set films/* to "Restrict viewer access" with your key group.` };
    return { ok: true, message: 'Signed film links work, and unsigned film links are refused.' };
  } finally {
    await s3(env, { method: 'DELETE', key }).catch(() => {});
  }
}
