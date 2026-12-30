// Web Push primitives with node:crypto only (no npm dependency).
//
//   - VAPID (RFC 8292): an ES256 JWT that tells the push service who is sending.
//   - Message encryption (RFC 8291) in the aes128gcm content coding (RFC 8188):
//     only the browser that created the subscription can read the payload.
//   - An allow-list of push services. The endpoint comes from the client, so
//     without it this backend could be used to send requests to any host (SSRF).

import {
  createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign,
} from 'node:crypto';

const CURVE = 'prime256v1';
const RECORD_SIZE = 4096;
// RFC 8291 section 4: one record of at most 4096 bytes, minus the 86-byte
// header, the 16-byte tag and the 1-byte padding delimiter.
export const MAX_PAYLOAD_BYTES = 3993;
export const MAX_ENDPOINT_LENGTH = 1024;
const PUSH_TIMEOUT_MS = 5000;
const VAPID_WINDOW_SEC = 6 * 3600;

// Push services of the browsers that support Web Push. Checked 2026-12-29:
//   Chrome (and Chromium browsers) https://developer.chrome.com/blog/web-push-interop-wins
//   Firefox  https://mozilla-services.github.io/autopush-rs/http.html
//   Safari   https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers
//   Edge     https://learn.microsoft.com/en-us/windows/apps/design/shell/tiles-and-notifications/firewall-allowlist-config
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com'];
const PUSH_HOST_SUFFIXES = ['.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];

export const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

/** Strict base64url (padding tolerated) of an exact byte length, or null. */
export function decodeB64url(value, length) {
  const text = String(value ?? '').replace(/=+$/, '');
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const bytes = Buffer.from(text, 'base64url');
  return bytes.length === length ? bytes : null;
}

/** The endpoint as a normalised URL string, or null when it is not a known push service. */
export function normalizePushEndpoint(value) {
  const raw = String(value ?? '');
  if (!raw || raw.length > MAX_ENDPOINT_LENGTH) return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return null;
  const known = PUSH_HOSTS.includes(url.hostname) || PUSH_HOST_SUFFIXES.some((s) => url.hostname.endsWith(s));
  return known && url.href.length <= MAX_ENDPOINT_LENGTH ? url.href : null;
}

/** True for an uncompressed P-256 point that really is on the curve. */
export function isP256PublicKey(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length !== 65 || bytes[0] !== 4) return false;
  try {
    const ecdh = createECDH(CURVE);
    ecdh.generateKeys();
    ecdh.computeSecret(bytes);
    return true;
  } catch {
    return false;
  }
}

/**
 * VAPID key pair from the private key alone (32 bytes, base64url), so the owner
 * stores a single secret. Throws when the value is not a P-256 private key.
 */
export function vapidFromPrivateKey(privateKey) {
  const d = decodeB64url(String(privateKey ?? '').trim(), 32);
  if (!d) throw new Error('invalid_vapid_private_key');
  const ecdh = createECDH(CURVE);
  ecdh.setPrivateKey(d);
  const pub = ecdh.getPublicKey();
  const key = createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', d: b64url(d), x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33)) },
  });
  return { publicKey: b64url(pub), key };
}

export function generateVapidKeys() {
  const ecdh = createECDH(CURVE);
  ecdh.generateKeys();
  // getPrivateKey() drops leading zero bytes; keep the fixed 32-byte form.
  const d = Buffer.concat([Buffer.alloc(32), ecdh.getPrivateKey()]).subarray(-32);
  return { privateKey: b64url(d), publicKey: b64url(ecdh.getPublicKey()) };
}

/**
 * Expiry of the VAPID token: a fixed 6-hour grid, 6 to 12 h ahead (RFC 8292 allows
 * 24 h). Apple asks senders not to renew the token more than once an hour, so all
 * runs in a window share the same claims.
 */
export const vapidExpiry = (nowSec) => (Math.floor(nowSec / VAPID_WINDOW_SEC) + 2) * VAPID_WINDOW_SEC;

/** Authorization header value for one push service (audience = its origin). */
export function vapidAuthorization({ audience, subject, vapid, exp }) {
  const part = (obj) => b64url(JSON.stringify(obj));
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: audience, exp, sub: subject })}`;
  const signature = sign('sha256', Buffer.from(body), { key: vapid.key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${body}.${b64url(signature)}, k=${vapid.publicKey}`;
}

/**
 * Encrypt a payload for one subscription (RFC 8291, single aes128gcm record).
 * `salt` and `serverPrivateKey` are injected only by the tests (RFC test vector);
 * a real message must use fresh random values.
 * @param {string|Buffer} payload
 * @param {{ p256dh: string, auth: string }} keys base64url, from PushSubscription.toJSON()
 * @returns {Buffer} request body
 */
export function encryptPayload(payload, { p256dh, auth }, { salt = randomBytes(16), serverPrivateKey = null } = {}) {
  const plain = Buffer.from(payload);
  if (plain.length > MAX_PAYLOAD_BYTES) throw new Error('payload_too_large');
  const uaPublic = decodeB64url(p256dh, 65);
  const authSecret = decodeB64url(auth, 16);
  if (!uaPublic || !authSecret) throw new Error('invalid_subscription_keys');

  const server = createECDH(CURVE);
  if (serverPrivateKey) server.setPrivateKey(serverPrivateKey);
  else server.generateKeys();
  const asPublic = server.getPublicKey();

  const hkdf = (ikm, saltBytes, info, length) => Buffer.from(hkdfSync('sha256', ikm, saltBytes, info, length));
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hkdf(server.computeSecret(uaPublic), authSecret, keyInfo, 32);
  const cek = hkdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);

  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  // 0x02 marks the last (here: only) record.
  const sealed = Buffer.concat([cipher.update(Buffer.concat([plain, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(RECORD_SIZE);
  return Buffer.concat([salt, recordSize, Buffer.from([asPublic.length]), asPublic, sealed]);
}

/**
 * POST one encrypted message to a push service.
 * @returns {Promise<{ status: number, retryAfterMs: number }>} status 0 = no answer
 *   (timeout or connection error: the message may or may not have been accepted)
 */
export async function postPush({ endpoint, keys, payload, ttlSec, topic, authorization, fetchImpl = fetch, timeoutMs = PUSH_TIMEOUT_MS }) {
  const body = encryptPayload(payload, keys);
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      redirect: 'manual', // a redirect could lead outside the allow-list
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        authorization,
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(ttlSec),
        urgency: 'normal',
        topic,
      },
      body,
    });
    await res.body?.cancel?.().catch?.(() => {});
    const retryAfter = Number(res.headers?.get?.('retry-after'));
    return { status: res.status, retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 0 };
  } catch {
    return { status: 0, retryAfterMs: 0 };
  }
}
