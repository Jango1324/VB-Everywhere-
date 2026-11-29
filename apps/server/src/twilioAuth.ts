// Verifies the X-Twilio-Signature header on POST /voice/:appId (CLAUDE.md
// section 6.5). PHONE_SKIP_SIGNATURE=1 skips this for local dev / fake-call.mjs,
// when there's no real Twilio account to sign requests.

// Named imports from 'twilio' don't resolve under plain Node ESM (its CJS
// exports aren't statically analyzable) -- import the default and destructure
// at runtime instead.
import twilio from 'twilio';
const { validateRequest } = twilio;

export interface SignedRequest {
  headers: Record<string, unknown>;
  body: Record<string, string>;
  originalUrl: string;
}

export function verifyTwilioSignature(req: SignedRequest): boolean {
  if (process.env.PHONE_SKIP_SIGNATURE === '1') return true;

  const authToken = process.env.PHONE_AUTH_TOKEN;
  const signature = req.headers['x-twilio-signature'];
  const base = process.env.PUBLIC_BASE_URL ?? 'http://localhost:8787';
  const url = `${base}${req.originalUrl}`;

  if (!authToken || typeof signature !== 'string') {
    console.error(`Twilio signature check failed: missing token or signature header (url=${url}, tokenLength=${authToken?.length ?? 0})`);
    return false;
  }

  const ok = validateRequest(authToken, signature, url, req.body);
  if (!ok) console.error(`Twilio signature check failed: url=${url}, tokenLength=${authToken.length}`);
  return ok;
}
