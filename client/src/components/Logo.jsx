import { useId } from 'react';
import { cn } from '../lib/format.js';

export function LogoMark({ className }) {
  const gradientId = useId().replaceAll(':', '');
  return (
    <span
      className={cn(
        'relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-brand-400 via-brand-500 to-brand-700 shadow-sm shadow-brand-900/20',
        className,
      )}
    >
      <span className="absolute inset-x-0 top-0 h-px bg-white/[0.4]" />
      <svg viewBox="0 0 24 24" className="relative h-[19px] w-[19px] text-white" fill="currentColor">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1" />
        </defs>
        <path d="M4.2 11.9 19.8 4.4a.5.5 0 0 1 .65.65l-5.3 15.1a.5.5 0 0 1-.92.06l-2.05-4.55-4.8-1.63-3.25-1.1a.5.5 0 0 1 .07-.94Zm5.75 3.44 3.3 3.55 2.85-8.05-6.15 4.5Z" />
      </svg>
    </span>
  );
}

export function Logo({ className, textClassName, markClassName, subtitle = false, onDark = false }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark className={markClassName} />
      <span className="min-w-0">
        <span
          className={cn(
            'block text-[17px] font-extrabold leading-none tracking-[-0.03em]',
            onDark ? 'text-white' : 'text-ink-900',
            textClassName,
          )}
        >
          Tristan
        </span>
        {subtitle ? (
          <span
            className={cn(
              'mt-1 block text-[9px] font-bold uppercase leading-none tracking-[0.16em]',
              onDark ? 'text-brand-300/80' : 'text-ink-400',
            )}
          >
            WhatsApp Gateway
          </span>
        ) : null}
      </span>
    </span>
  );
}