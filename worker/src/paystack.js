// Paystack: M-PESA STK push (Charge API), card checkout (Transaction API), verification,
// webhook signature checks and refunds. The secret key is read from the vault.
import { getKeys } from './vault.js';
import { HttpError, hex, enc, timingSafeEqual } from './util.js';

const BASE = 'https://api.paystack.co';

async function keys(env) {
  const k = await getKeys(env, 'paystack');
  if (!k?.secretKey) throw new HttpError(503, 'payments-unavailable', 'Payments are not available yet.');
  return k;
}

async function call(env, method, path, body, secretOverride) {
  const secret = secretOverride || (await keys(env)).secretKey;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && data.status !== false, status: res.status, data: data.data, message: data.message || '' };
}

// Paystack needs an email; anonymous viewers get a non-routable placeholder.
export const payerEmail = (user) => (user.email && user.emailVerified ? user.email : `viewer-${user.uid.slice(0, 20).toLowerCase()}@pay.lumendeo.tv`);

export async function chargeMpesa(env, { email, amountCents, currency, phone, reference, metadata }) {
  const r = await call(env, 'POST', '/charge', {
    email,
    amount: amountCents,
    currency,
    reference,
    mobile_money: { phone: `+${phone}`, provider: 'mpesa' },
    metadata,
  });
  if (!r.ok) return { ok: false, reason: classify(r.data?.gateway_response || r.message), message: r.message };
  return { ok: true, status: r.data?.status, display: r.data?.display_text || '' };
}

export async function initializeCard(env, { email, amountCents, currency, reference, callbackUrl, metadata }) {
  const r = await call(env, 'POST', '/transaction/initialize', {
    email, amount: amountCents, currency, reference, callback_url: callbackUrl, channels: ['card'], metadata,
  });
  if (!r.ok || !r.data?.authorization_url) throw new HttpError(502, 'paystack', 'Card payments are not available right now. Please try M-PESA.');
  return r.data.authorization_url;
}

export async function verify(env, reference) {
  const r = await call(env, 'GET', `/transaction/verify/${encodeURIComponent(reference)}`);
  if (r.status === 404 || (!r.ok && /not found/i.test(r.message))) return { found: false };
  if (!r.ok) throw new HttpError(502, 'paystack', 'Could not confirm the payment right now');
  const d = r.data;
  return {
    found: true,
    status: d.status, // success | failed | abandoned | ongoing | pending | reversed
    reference: d.reference,
    amount: d.amount,
    currency: d.currency,
    channel: d.channel,
    fees: Number(d.fees || 0),
    paidAt: d.paid_at ? Date.parse(d.paid_at) : null,
    gatewayResponse: String(d.gateway_response || '').slice(0, 200),
    id: d.id,
  };
}

export async function refund(env, { reference, amountCents }) {
  const r = await call(env, 'POST', '/refund', { transaction: reference, amount: amountCents });
  if (!r.ok) throw new HttpError(502, 'paystack', `Paystack did not accept the refund: ${r.message}`);
  return { id: r.data?.id, status: r.data?.status };
}

// A harmless real call: list one transaction.
export async function testConnection(env, candidate) {
  const k = candidate || (await getKeys(env, 'paystack'));
  if (!k?.secretKey) return { ok: false, message: 'Add the secret key first.' };
  const r = await call(env, 'GET', '/transaction?perPage=1', null, k.secretKey);
  if (r.status === 401) return { ok: false, message: 'Paystack rejected the secret key. Copy it again from Paystack > Settings > API keys.' };
  if (!r.ok) return { ok: false, message: `Paystack answered with an error: ${r.message || r.status}` };
  const mode = k.secretKey.startsWith('sk_live_') ? 'live' : 'test';
  return { ok: true, message: `Connected to Paystack in ${mode} mode.` };
}

// x-paystack-signature is HMAC SHA-512 of the raw body with the secret key.
export async function validSignature(env, rawBody, signature) {
  if (!signature || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const { secretKey } = await keys(env);
  const k = await crypto.subtle.importKey('raw', enc.encode(secretKey), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const mac = hex(await crypto.subtle.sign('HMAC', k, enc.encode(rawBody)));
  return timingSafeEqual(mac, signature.toLowerCase());
}

// Turn Paystack's free-text gateway responses into reasons the viewer can act on.
export function classify(text = '') {
  const s = String(text).toLowerCase();
  if (/cancel|declined by user|rejected by user|user did not|request cancelled/.test(s)) return 'cancelled';
  if (/insufficient|not enough|balance/.test(s)) return 'insufficient_funds';
  if (/pin|initiator|invalid credential|wrong/.test(s)) return 'wrong_pin';
  if (/timeout|timed out|unreachable|not reachable|ds timeout|absent|offline|could not be reached/.test(s)) return 'unreachable';
  if (/limit/.test(s)) return 'limit';
  if (/invalid phone|phone number|msisdn/.test(s)) return 'invalid_phone';
  return 'other';
}
