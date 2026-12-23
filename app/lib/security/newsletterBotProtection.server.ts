/**
 * Server-side bot protection, Cloudflare Turnstile verification,
 * honeypot/timing validation, and spam/dot-trick email sanitization
 * for all newsletter signup endpoints.
 */

const TURNSTILE_SITEVERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const MIN_SUBMISSION_DELAY_MS = 1500; // 1.5 seconds
const MAX_TOKEN_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  'burnermail.io',
  'crazymailing.com',
  'dispostable.com',
  'dropmail.me',
  'emailondeck.com',
  'fakeinbox.com',
  'getairmail.com',
  'getnada.com',
  'grr.la',
  'guerrillamail.com',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'inboxbear.com',
  'mailcatch.com',
  'maildrop.cc',
  'mailinator.com',
  'mailinator.net',
  'mailnesia.com',
  'mintemail.com',
  'mohmal.com',
  'mytemp.email',
  'pokemail.net',
  'sharklasers.com',
  'spam4.me',
  'spamgourmet.com',
  'temp-mail.io',
  'temp-mail.org',
  'tempail.com',
  'tempinbox.com',
  'tempmail.com',
  'tempmail.net',
  'tempr.email',
  'throwawaymail.com',
  'trashmail.com',
  'trashmail.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
]);

const textEncoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/**
 * Generates an HMAC-signed timestamp token for form render time verification.
 */
export async function createNewsletterTimingToken(secret?: string): Promise<string> {
  const signingSecret = secret || 'fallback-newsletter-timing-secret';
  const timestamp = Date.now().toString();
  const key = await getHmacKey(signingSecret);
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(timestamp),
  );
  return `${timestamp}.${toBase64Url(new Uint8Array(signature))}`;
}

/**
 * Verifies the HMAC signature and ensures the form was not submitted faster than 1.5s.
 */
export async function verifyNewsletterTimingToken(
  token: string,
  secret?: string,
): Promise<{ valid: boolean; reason?: string }> {
  if (!token || !token.includes('.')) {
    return { valid: false, reason: 'Missing or invalid form timing token.' };
  }

  const [timestampStr, sigStr] = token.split('.');
  const timestampMs = Number(timestampStr);
  if (!Number.isFinite(timestampMs) || timestampMs <= 0 || !sigStr) {
    return { valid: false, reason: 'Malformed form timing token.' };
  }

  const sigBytes = fromBase64Url(sigStr);
  if (!sigBytes) {
    return { valid: false, reason: 'Invalid form timing signature.' };
  }

  const signingSecret = secret || 'fallback-newsletter-timing-secret';
  const key = await getHmacKey(signingSecret);
  const isSignatureValid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    textEncoder.encode(timestampStr),
  );

  if (!isSignatureValid) {
    return { valid: false, reason: 'Tampered form timing token.' };
  }

  const elapsedMs = Date.now() - timestampMs;
  if (elapsedMs < 0 || elapsedMs < MIN_SUBMISSION_DELAY_MS) {
    return {
      valid: false,
      reason: 'Submission was too fast. Please wait a moment and try again.',
    };
  }

  if (elapsedMs > MAX_TOKEN_AGE_MS) {
    return {
      valid: false,
      reason: 'Form session expired. Please refresh the page and try again.',
    };
  }

  return { valid: true };
}

/**
 * Verifies a Cloudflare Turnstile response token against the Siteverify API.
 */
export async function verifyTurnstileToken(
  token: string,
  secretKey?: string,
  remoteIp?: string | null,
): Promise<{ success: boolean; error?: string }> {
  if (!secretKey) {
    console.error('TURNSTILE_SECRET_KEY is not configured in environment.');
    return {
      success: false,
      error: 'Security verification is currently unavailable. Please try again later.',
    };
  }

  if (!token || !token.trim()) {
    return {
      success: false,
      error: 'Security verification failed. Please refresh and try again.',
    };
  }

  try {
    const body = new URLSearchParams({
      secret: secretKey,
      response: token.trim(),
    });
    if (remoteIp) {
      body.set('remoteip', remoteIp);
    }

    const response = await fetch(TURNSTILE_SITEVERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!response.ok) {
      console.error('Turnstile siteverify HTTP error:', response.status);
      return {
        success: false,
        error: 'Unable to verify security check. Please try again.',
      };
    }

    const data = (await response.json()) as {
      success?: boolean;
      'error-codes'?: string[];
    };

    if (!data.success) {
      console.warn('Turnstile verification rejected:', data['error-codes']);
      return {
        success: false,
        error: 'Security verification failed. Please try again.',
      };
    }

    return { success: true };
  } catch (err) {
    console.error('Turnstile siteverify request error:', err);
    return {
      success: false,
      error: 'Security verification error. Please try again.',
    };
  }
}

/**
 * Checks for Gmail dot-tricks, disposable email domains, and gibberish/spam name patterns.
 */
export function sanitizeNewsletterPayload(
  rawName: string,
  rawEmail: string,
): { valid: boolean; error?: string } {
  const name = rawName.trim();
  const email = rawEmail.trim().toLowerCase();

  // 1. Name spam / gibberish checks
  if (!name || name.length < 2 || name.length > 80) {
    return { valid: false, error: 'Please enter a valid name.' };
  }

  if (/(https?:\/\/|www\.|<|>)/i.test(name)) {
    return { valid: false, error: 'Please enter a valid name.' };
  }

  // Block 5+ repeated identical characters (e.g. "aaaaaa")
  if (/(.)\1{4,}/i.test(name)) {
    return { valid: false, error: 'Please enter a valid name.' };
  }

  // Check each alphabetic word in name for bot-generated gibberish
  const nameWords = name.split(/\s+/).filter(Boolean);
  for (const word of nameWords) {
    const lettersOnly = word.replace(/[^a-zA-Z]/g, '');
    if (lettersOnly.length >= 6) {
      const vowelMatches = lettersOnly.match(/[aeiouyAEIOUY]/g);
      const vowelCount = vowelMatches ? vowelMatches.length : 0;
      // 6+ letter word with zero vowels or 6+ consecutive consonants
      if (
        vowelCount === 0 ||
        /[bcdfghjklmnpqrstvwxz]{6,}/i.test(lettersOnly) ||
        (lettersOnly.length >= 10 && vowelCount / lettersOnly.length < 0.15)
      ) {
        return { valid: false, error: 'Please enter a valid name.' };
      }
    }
  }

  // 2. Email format & domain checks
  const atIndex = email.indexOf('@');
  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }

  const localPart = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);

  if (
    !domain ||
    !domain.includes('.') ||
    domain.startsWith('.') ||
    domain.endsWith('.') ||
    domain.includes('..')
  ) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }

  if (
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..')
  ) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }

  // Disposable / temporary email domain check
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return {
      valid: false,
      error: 'Temporary or disposable email addresses are not allowed.',
    };
  }

  // Gmail / Googlemail dot-trick check (used for list bombing / duplicate bypass)
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    const dotCount = (localPart.match(/\./g) || []).length;
    const localWithoutDots = localPart.replace(/\./g, '');
    if (
      dotCount >= 4 ||
      (dotCount >= 3 &&
        localWithoutDots.length > 0 &&
        dotCount / localWithoutDots.length >= 0.35)
    ) {
      return {
        valid: false,
        error: 'Please enter a valid Gmail address without excessive dots.',
      };
    }
  }

  return { valid: true };
}

export interface NewsletterValidationResult {
  ok: boolean;
  status?: number;
  error?: string;
}

/**
 * Runs all bot-protection checks (honeypot, timing token, payload sanitizer, Turnstile)
 * before any Shopify/Klaviyo API call is dispatched.
 */
export async function validateNewsletterSubmission({
  request,
  formData,
  env,
  name,
  email,
}: {
  request: Request;
  formData: FormData;
  env: Env;
  name: string;
  email: string;
}): Promise<NewsletterValidationResult> {
  // 1. Honeypot check (visually hidden decoy fields filled by bots)
  const honeypot =
    (formData.get('hp_field') as string | null) ??
    (formData.get('hp_company') as string | null) ??
    (formData.get('b_comment') as string | null) ??
    '';
  if (honeypot.trim().length > 0) {
    return {
      ok: false,
      status: 400,
      error: 'Unable to process your request.',
    };
  }

  // 2. Signed timestamp / minimum interaction delay check (>= 1.5s)
  const timingToken = (formData.get('_ts_token') as string | null) || '';
  const timingResult = await verifyNewsletterTimingToken(
    timingToken,
    env.SESSION_SECRET,
  );
  if (!timingResult.valid) {
    return {
      ok: false,
      status: 400,
      error: timingResult.reason || 'Invalid form submission.',
    };
  }

  // 3. Name, email, Gmail dot-trick, and disposable domain sanitization
  const sanitizeResult = sanitizeNewsletterPayload(name, email);
  if (!sanitizeResult.valid) {
    return {
      ok: false,
      status: 400,
      error: sanitizeResult.error || 'Please enter valid details.',
    };
  }

  // 4. Cloudflare Turnstile server-side verification
  const turnstileToken =
    (formData.get('cf-turnstile-response') as string | null) || '';
  const remoteIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    null;

  const turnstileResult = await verifyTurnstileToken(
    turnstileToken,
    env.TURNSTILE_SECRET_KEY,
    remoteIp,
  );
  if (!turnstileResult.success) {
    return {
      ok: false,
      status: 403,
      error: turnstileResult.error || 'Security verification failed.',
    };
  }

  return { ok: true };
}
