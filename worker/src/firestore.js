// Minimal Firestore REST client for the Worker, using the service account.
// Supports get, batch get, queries, commits with preconditions and field transforms,
// and read-write transactions with retry.
import { googleToken } from './auth.js';
import { HttpError } from './util.js';

const API = 'https://firestore.googleapis.com/v1';

export class Firestore {
  constructor(env) {
    this.env = env;
    this.project = env.FIREBASE_PROJECT_ID;
    this.root = `projects/${this.project}/databases/(default)/documents`;
  }

  name(path) { return `${this.root}/${path}`; }

  async req(method, url, body) {
    const token = await googleToken(this.env);
    const res = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 404 && method === 'GET') return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const status = data?.error?.status || '';
      if (status === 'ABORTED' || res.status === 409) throw new HttpError(409, 'aborted', 'Transaction contention');
      if (status === 'FAILED_PRECONDITION' && /exist/i.test(data?.error?.message || '')) throw new HttpError(409, 'precondition', data.error.message);
      if (status === 'ALREADY_EXISTS' || status === 'NOT_FOUND') throw new HttpError(409, 'precondition', data.error.message);
      console.error('firestore', res.status, status, (data?.error?.message || '').slice(0, 200));
      throw new HttpError(502, 'database', 'Database error');
    }
    return data;
  }

  async get(path, tx) {
    const url = `${API}/${this.name(path)}${tx ? `?transaction=${encodeURIComponent(tx)}` : ''}`;
    const doc = await this.req('GET', url);
    return doc ? decodeDoc(doc) : null;
  }

  // Returns documents in the same order as paths (null when missing).
  async getAll(paths, tx) {
    if (!paths.length) return [];
    const body = { documents: paths.map((p) => this.name(p)) };
    if (tx) body.transaction = tx;
    const res = await this.req('POST', `${API}/${this.root}:batchGet`, body);
    const byName = new Map();
    for (const r of res) if (r.found) byName.set(r.found.name, decodeDoc(r.found));
    return paths.map((p) => byName.get(this.name(p)) || null);
  }

  // structured query; `parent` is a document path for subcollection queries.
  async query(q, { parent = '', tx } = {}) {
    const url = `${API}/${parent ? this.name(parent) : this.root}:runQuery`;
    const body = { structuredQuery: q };
    if (tx) body.transaction = tx;
    const res = await this.req('POST', url, body);
    return res.filter((r) => r.document).map((r) => decodeDoc(r.document));
  }

  async count(q) {
    const res = await this.req('POST', `${API}/${this.root}:runAggregationQuery`, {
      structuredAggregationQuery: { structuredQuery: q, aggregations: [{ alias: 'n', count: {} }] },
    });
    return Number(res?.[0]?.result?.aggregateFields?.n?.integerValue || 0);
  }

  async commit(writes, tx) {
    if (!writes.length) return null;
    const body = { writes };
    if (tx) body.transaction = tx;
    return this.req('POST', `${API}/${this.root}:commit`, body);
  }

  // Run fn(tx) in a read-write transaction. fn reads with tx.get/getAll/query and
  // queues writes with tx.write(...). Retries on contention.
  async transaction(fn, attempts = 6) {
    const rollback = (t) => this.req('POST', `${API}/${this.root}:rollback`, { transaction: t }).catch(() => {});
    for (let i = 0; ; i++) {
      const { transaction } = await this.req('POST', `${API}/${this.root}:beginTransaction`, { options: { readWrite: {} } });
      const writes = [];
      const tx = {
        id: transaction,
        get: (p) => this.get(p, transaction),
        getAll: (ps) => this.getAll(ps, transaction),
        query: (q, o = {}) => this.query(q, { ...o, tx: transaction }),
        write: (...w) => writes.push(...w.flat()),
      };
      let result;
      try {
        result = await fn(tx);
        if (writes.length) await this.commit(writes, transaction);
        else await rollback(transaction);
        return result;
      } catch (e) {
        // Business errors from fn roll back and surface. Contention is retried.
        if (e.code !== 'aborted' || i >= attempts - 1) {
          if (e.code !== 'aborted') await rollback(transaction);
          throw e;
        }
        await new Promise((r) => setTimeout(r, 40 * 2 ** i + Math.random() * 60));
      }
    }
  }

  // ---------- write builders ----------
  set(path, data) { return { update: { name: this.name(path), fields: encodeFields(data) } }; }
  create(path, data) { return { ...this.set(path, data), currentDocument: { exists: false } }; }
  // Update only the given fields (dotted paths allowed, nested objects flattened by `paths`).
  merge(path, data, { mustExist = false, transforms } = {}) {
    const flat = flatten(data);
    const w = {
      update: { name: this.name(path), fields: encodeFields(unflatten(flat)) },
      updateMask: { fieldPaths: Object.keys(flat).map(fieldPath) },
    };
    if (mustExist) w.currentDocument = { exists: true };
    if (transforms) w.updateTransforms = transforms;
    return w;
  }
  // Atomic increments and server timestamps. incs: { 'a.b': 1 }
  inc(path, incs, { max, mustExist = false } = {}) {
    const fieldTransforms = Object.entries(incs).map(([k, v]) => ({ fieldPath: fieldPath(k), increment: encodeValue(v) }));
    if (max) for (const [k, v] of Object.entries(max)) fieldTransforms.push({ fieldPath: fieldPath(k), maximum: encodeValue(v) });
    const w = { transform: { document: this.name(path), fieldTransforms } };
    if (mustExist) w.currentDocument = { exists: true };
    return w;
  }
  delete(path, { mustExist = false } = {}) {
    const w = { delete: this.name(path) };
    if (mustExist) w.currentDocument = { exists: true };
    return w;
  }
  // Remove fields from a document.
  unset(path, fields) {
    return { update: { name: this.name(path), fields: {} }, updateMask: { fieldPaths: fields.map(fieldPath) } };
  }
}

// ---------- query helpers ----------
const OPS = { '==': 'EQUAL', '!=': 'NOT_EQUAL', '<': 'LESS_THAN', '<=': 'LESS_THAN_OR_EQUAL', '>': 'GREATER_THAN', '>=': 'GREATER_THAN_OR_EQUAL', in: 'IN', 'array-contains': 'ARRAY_CONTAINS' };
export function where(field, op, value) {
  return { fieldFilter: { field: { fieldPath: fieldPath(field) }, op: OPS[op], value: encodeValue(value) } };
}
export function q(collection, { filters = [], order = [], limit, startAfter, select, allDescendants = false } = {}) {
  const s = { from: [{ collectionId: collection, allDescendants }] };
  if (filters.length === 1) s.where = filters[0];
  else if (filters.length > 1) s.where = { compositeFilter: { op: 'AND', filters } };
  if (order.length) s.orderBy = order.map(([f, d = 'asc']) => ({ field: { fieldPath: fieldPath(f) }, direction: d === 'desc' ? 'DESCENDING' : 'ASCENDING' }));
  if (limit) s.limit = limit;
  if (startAfter) s.startAt = { values: startAfter.map(encodeValue), before: false };
  if (select) s.select = { fields: select.map((f) => ({ fieldPath: fieldPath(f) })) };
  return s;
}

// ---------- encoding ----------
const SIMPLE = /^[A-Za-z_][A-Za-z0-9_]*$/;
export function fieldPath(path) {
  return path.split('.').map((seg) => (SIMPLE.test(seg) ? seg : `\`${seg.replace(/\\/g, '\\\\').replace(/`/g, '\\`')}\``)).join('.');
}
// Map keys used in counter paths must be simple; anything else becomes "other".
export const key = (s) => {
  const k = String(s ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return k ? (/^[a-z_]/.test(k) ? k : `_${k}`) : 'unknown';
};

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && Object.keys(v).length && !v.__replace) flatten(v, p, out);
    else out[p] = v && v.__replace ? v.value : v;
  }
  return out;
}
function unflatten(flat) {
  const out = {};
  for (const [p, v] of Object.entries(flat)) {
    const parts = p.split('.');
    let o = out;
    for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] ||= {};
    o[parts[parts.length - 1]] = v;
  }
  return out;
}
// Wrap a map value so merge() replaces it whole instead of merging its keys.
export const whole = (value) => ({ __replace: true, value });

export function encodeValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  if (typeof v === 'object') return { mapValue: { fields: encodeFields(v) } };
  throw new Error('Unsupported value');
}
export function encodeFields(obj) {
  const f = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) f[k] = encodeValue(v);
  return f;
}
export function decodeValue(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  if ('referenceValue' in v) return v.referenceValue;
  return null;
}
export function decodeFields(fields) {
  const o = {};
  for (const [k, v] of Object.entries(fields || {})) o[k] = decodeValue(v);
  return o;
}
function decodeDoc(doc) {
  const id = doc.name.split('/').pop();
  return { id, __path: doc.name.split('/documents/')[1], __updated: doc.updateTime ? Date.parse(doc.updateTime) : 0, ...decodeFields(doc.fields) };
}
