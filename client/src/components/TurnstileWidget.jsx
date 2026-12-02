import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { cn } from '../lib/format.js';
import { useTheme } from '../lib/theme.jsx';

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise = null;

function loadTurnstile() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Turnstile hanya tersedia di browser.'));
  }
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${SCRIPT_SRC}"]`);
    const fail = () => {
      scriptPromise = null;
      reject(new Error('Gagal memuat Cloudflare Turnstile.'));
    };

    if (existing) {
      existing.addEventListener('load', () => resolve(window.turnstile), { once: true });
      existing.addEventListener('error', fail, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      script.remove();
      fail();
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export default function TurnstileWidget({
  onToken,
  resetKey = 0,
  action = 'auth',
  className,
}) {
  const { theme } = useTheme();
  const dark = theme === 'dark';

  const { data, isLoading, isError } = useQuery({
    queryKey: ['config'],
    queryFn: api.config,
    staleTime: 5 * 60 * 1000,
  });

  const config = data?.turnstile;
  const siteKey = config?.site_key || '';
  const enabled = Boolean(config?.enabled && siteKey);

  const containerRef = useRef(null);
  const widgetRef = useRef(null);
  const onTokenRef = useRef(onToken);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!enabled || !siteKey || !containerRef.current) return undefined;

    let cancelled = false;
    setFailed(false);
    onTokenRef.current?.(null);

    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !containerRef.current || !turnstile) return;

        if (widgetRef.current) {
          try {
            turnstile.remove(widgetRef.current);
          } catch {
            // abaikan
          }
          widgetRef.current = null;
        }
        containerRef.current.innerHTML = '';
        widgetRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: dark ? 'dark' : 'light',
          language: 'id',
          size: 'flexible',
          callback: (token) => onTokenRef.current?.(token),
          'expired-callback': () => onTokenRef.current?.(null),
          'error-callback': () => {
            setFailed(true);
            onTokenRef.current?.(null);
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          onTokenRef.current?.(null);
        }
      });

    return () => {
      cancelled = true;
      if (widgetRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetRef.current);
        } catch {
          // abaikan
        }
        widgetRef.current = null;
      }
      if (containerRef.current) containerRef.current.innerHTML = '';
    };
  }, [enabled, siteKey, action, dark]);

  useEffect(() => {
    if (!resetKey || !widgetRef.current || !window.turnstile) return;
    try {
      window.turnstile.reset(widgetRef.current);
      setFailed(false);
      onTokenRef.current?.(null);
    } catch {
      // abaikan
    }
  }, [resetKey]);

  if (isLoading) {
    return (
      <div className={cn('flex min-h-[64px] items-center justify-center gap-2 text-[11px] text-ink-400', className)}>
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-ink-200 border-t-brand-500" />
        Menyiapkan verifikasi keamanan...
      </div>
    );
  }

  if (isError) {
    return (
      <div className={cn('flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[11.5px] text-rose-700', className)}>
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        Verifikasi keamanan tidak dapat dimuat. Muat ulang halaman lalu coba lagi.
      </div>
    );
  }

  if (!enabled) return null;

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-500">
          <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
          Verifikasi keamanan
        </span>
        <span className="text-[10px] text-ink-400">Cloudflare Turnstile</span>
      </div>
      <div className="flex min-h-[65px] items-center justify-center">
        <div ref={containerRef} />
      </div>
      {failed ? (
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-rose-600">
          <AlertCircle className="h-3.5 w-3.5" />
          Verifikasi gagal dimuat. Muat ulang halaman lalu coba lagi.
        </p>
      ) : null}
    </div>
  );
}