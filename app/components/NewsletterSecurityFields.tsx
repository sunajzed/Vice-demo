import { useEffect, useId, useRef, useState } from 'react';
import { useRouteLoaderData } from 'react-router';
import type { RootLoader } from '~/root';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          execution?: 'render' | 'execute';
          appearance?: 'always' | 'execute' | 'interaction-only';
          'response-field'?: boolean;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface NewsletterSecurityFieldsProps {
  /** Increment to reset the Turnstile widget after a failed submission. */
  resetTrigger?: number;
  /** Optional override for the server-signed timing token. */
  formToken?: string;
  /** Optional callback whenever the Turnstile token updates. */
  onTokenChange?: (token: string) => void;
}

/**
 * Renders invisible Cloudflare Turnstile verification, an off-screen honeypot
 * decoy field, and a server-signed timing token inside newsletter forms.
 */
export function NewsletterSecurityFields({
  resetTrigger = 0,
  formToken,
  onTokenChange,
}: NewsletterSecurityFieldsProps) {
  const rootData = useRouteLoaderData<RootLoader>('root');
  const siteKey = rootData?.publicTurnstileSiteKey;
  const timingToken = formToken || rootData?.newsletterFormToken || '';
  const honeypotId = useId();

  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  onTokenChangeRef.current = onTokenChange;

  const [turnstileToken, setTurnstileToken] = useState('');

  useEffect(() => {
    if (!siteKey || typeof window === 'undefined') return;

    let cancelled = false;

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current !== null) return;

      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        execution: 'render',
        'response-field': false,
        callback: (token: string) => {
          if (cancelled) return;
          setTurnstileToken(token);
          onTokenChangeRef.current?.(token);
        },
        'expired-callback': () => {
          if (cancelled) return;
          setTurnstileToken('');
          onTokenChangeRef.current?.('');
          if (widgetIdRef.current !== null) {
            window.turnstile?.reset(widgetIdRef.current);
          }
        },
        'error-callback': () => {
          if (cancelled) return;
          setTurnstileToken('');
          onTokenChangeRef.current?.('');
        },
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      let script = document.querySelector<HTMLScriptElement>(
        'script[src*="challenges.cloudflare.com/turnstile/v0/api.js"]',
      );
      if (!script) {
        script = document.createElement('script');
        script.src = TURNSTILE_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }

      const pollInterval = window.setInterval(() => {
        if (window.turnstile) {
          window.clearInterval(pollInterval);
          renderWidget();
        }
      }, 100);

      return () => {
        cancelled = true;
        window.clearInterval(pollInterval);
        if (widgetIdRef.current !== null && window.turnstile) {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
      };
    }

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetTrigger > 0 && widgetIdRef.current !== null && window.turnstile) {
      setTurnstileToken('');
      onTokenChangeRef.current?.('');
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetTrigger]);

  return (
    <>
      {/* Signed form render timestamp for sub-second bot submission detection */}
      <input type="hidden" name="_ts_token" value={timingToken} />

      {/* Cloudflare Turnstile verification token */}
      <input
        type="hidden"
        name="cf-turnstile-response"
        value={turnstileToken}
      />

      {/* Off-screen honeypot decoy field — invisible to users, filled by bots */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '-9999px',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          opacity: 0,
          pointerEvents: 'none',
        }}
      >
        <input
          id={honeypotId}
          type="text"
          name="hp_field"
          tabIndex={-1}
          autoComplete="new-password"
          data-lpignore="true"
          data-1p-ignore="true"
          defaultValue=""
        />
      </div>

      {/* Invisible Turnstile mount container */}
      <div ref={containerRef} style={{ display: 'none' }} />
    </>
  );
}
