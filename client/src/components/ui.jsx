import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import { cn, initials, statusMeta } from '../lib/format.js';

const buttonBase =
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20 disabled:pointer-events-none disabled:opacity-60 active:scale-[0.985]';

const buttonVariants = {
  primary: 'bg-ink-900 text-white shadow-sm hover:bg-ink-800',
  brand: 'bg-brand-600 text-white shadow-sm shadow-brand-900/10 hover:bg-brand-700',
  soft: 'border border-brand-100 bg-brand-50 text-brand-700 hover:bg-brand-100',
  outline: 'border border-ink-200 bg-white text-ink-700 shadow-sm hover:border-ink-300 hover:bg-ink-50',
  ghost: 'text-ink-600 hover:bg-ink-100 hover:text-ink-900',
  danger: 'bg-rose-600 text-white shadow-sm hover:bg-rose-700',
  dangerSoft: 'border border-rose-100 bg-rose-50 text-rose-600 hover:bg-rose-100',
  white: 'bg-white text-ink-900 shadow-sm hover:bg-ink-50',
};

const buttonSizes = {
  xs: 'h-8 rounded-lg px-2.5 text-[12px]',
  sm: 'h-9 rounded-lg px-3 text-[13px]',
  md: 'h-10 rounded-xl px-4 text-sm',
  lg: 'h-12 rounded-xl px-5 text-sm',
  icon: 'h-9 w-9 rounded-lg p-0',
  iconSm: 'h-8 w-8 rounded-lg p-0',
  iconLg: 'h-10 w-10 rounded-xl p-0',
};

export function buttonClass({ variant = 'primary', size = 'md', className = '' } = {}) {
  return cn(buttonBase, buttonVariants[variant] || buttonVariants.primary, buttonSizes[size] || buttonSizes.md, className);
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  leftIcon: LeftIcon,
  rightIcon: RightIcon,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, className })}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : LeftIcon ? <LeftIcon className="h-4 w-4" /> : null}
      {children}
      {!loading && RightIcon ? <RightIcon className="h-4 w-4" /> : null}
    </button>
  );
}

const inputClass =
  'w-full rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-sm text-ink-900 shadow-[0_1px_2px_rgba(16,24,40,0.03)] outline-none transition placeholder:text-ink-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-400';

export function Input({ className, invalid, ...props }) {
  return (
    <input
      className={cn(inputClass, invalid && 'border-rose-300 focus:border-rose-400 focus:ring-rose-500/10', className)}
      {...props}
    />
  );
}

export function Textarea({ className, invalid, ...props }) {
  return (
    <textarea
      className={cn(inputClass, 'resize-y leading-relaxed', invalid && 'border-rose-300', className)}
      {...props}
    />
  );
}

export function Select({ className, children, invalid, ...props }) {
  return (
    <div className={cn('relative', className)}>
      <select
        className={cn(
          inputClass,
          'cursor-pointer appearance-none pr-9',
          invalid && 'border-rose-300 focus:border-rose-400 focus:ring-rose-500/10',
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
    </div>
  );
}

export function Field({ label, htmlFor, hint, error, children, className, required }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? (
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={htmlFor} className="text-[13px] font-semibold text-ink-700">
            {label}
            {required ? <span className="ml-0.5 text-rose-500">*</span> : null}
          </label>
          {hint ? <span className="text-[11px] text-ink-400">{hint}</span> : null}
        </div>
      ) : null}
      {children}
      {error ? <p className="text-xs font-medium text-rose-600">{error}</p> : null}
    </div>
  );
}

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn('rounded-2xl border border-ink-200/70 bg-white shadow-card', className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function Badge({ children, className, dot, dotClassName }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset',
        className,
      )}
    >
      {dot ? <span className={cn('h-1.5 w-1.5 rounded-full', dotClassName || dot)} /> : null}
      {children}
    </span>
  );
}

export function StatusBadge({ status, className }) {
  const meta = statusMeta(status);
  return (
    <Badge className={cn(meta.className, className)} dot={meta.dot}>
      {meta.label}
    </Badge>
  );
}

export function Toggle({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20',
        checked ? 'bg-brand-500' : 'bg-ink-300',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <span
        className={cn(
          'theme-keep-light inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-[23px]' : 'translate-x-[4px]',
        )}
      />
    </button>
  );
}

const avatarPalettes = [
  'bg-brand-100 text-brand-700',
  'bg-amber-100 text-amber-700',
  'bg-sky-100 text-sky-700',
  'bg-violet-100 text-violet-700',
  'bg-rose-100 text-rose-700',
  'bg-teal-100 text-teal-700',
];

const avatarSizes = {
  xs: 'h-7 w-7 rounded-lg text-[10px]',
  sm: 'h-9 w-9 rounded-xl text-[11px]',
  md: 'h-10 w-10 rounded-xl text-xs',
  lg: 'h-12 w-12 rounded-2xl text-sm',
};

export function Avatar({ name, size = 'md', className }) {
  const palette = avatarPalettes[Math.abs(initials(name).charCodeAt(0) || 0) % avatarPalettes.length];
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center font-bold tracking-wide',
        palette,
        avatarSizes[size] || avatarSizes.md,
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function Spinner({ className }) {
  return <Loader2 className={cn('h-5 w-5 animate-spin text-brand-600', className)} />;
}

export function Skeleton({ className }) {
  return <div className={cn('animate-pulse rounded-lg bg-ink-100', className)} />;
}

export function ProgressBar({ value = 0, max = 100, className, barClassName }) {
  const percentage = max > 0 ? Math.min(100, Math.max(0, (Number(value) / Number(max)) * 100)) : 0;
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-ink-100', className)}>
      <div
        className={cn('h-full rounded-full bg-brand-500 transition-all duration-500', barClassName)}
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-ink-50 text-ink-400 ring-1 ring-ink-100">
        {Icon ? <Icon className="h-6 w-6" /> : <Info className="h-6 w-6" />}
      </div>
      <h3 className="text-sm font-bold text-ink-800">{title}</h3>
      {description ? <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-ink-500">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function PageHeader({ title, description, actions }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Callout({ tone = 'brand', icon: Icon, title, children, className, action }) {
  const tones = {
    brand: 'border-brand-200/70 bg-brand-50/70 text-brand-900',
    amber: 'border-amber-200/80 bg-amber-50/80 text-amber-900',
    rose: 'border-rose-200/80 bg-rose-50/80 text-rose-900',
    slate: 'border-ink-200 bg-ink-50 text-ink-700',
  };
  const iconTones = {
    brand: 'text-brand-600',
    amber: 'text-amber-600',
    rose: 'text-rose-500',
    slate: 'text-ink-500',
  };
  const IconComponent = Icon || Info;
  return (
    <div className={cn('flex items-start gap-3 rounded-xl border p-4', tones[tone], className)}>
      <IconComponent className={cn('mt-0.5 h-[18px] w-[18px] shrink-0', iconTones[tone])} />
      <div className="min-w-0 flex-1 text-[13px] leading-relaxed">
        {title ? <p className="mb-0.5 font-bold">{title}</p> : null}
        <div className={cn(title && 'text-opacity-80', 'text-[13px]')}>{children}</div>
      </div>
      {action}
    </div>
  );
}

const modalSizes = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
  hideClose = false,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = original;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center overflow-y-auto p-0 sm:items-center sm:p-6">
      <div
        className="fixed inset-0 bg-ink-950/45 backdrop-blur-[2px]"
        onClick={() => onClose?.()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || 'Dialog'}
        className={cn(
          'relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-ink-200/60 bg-white shadow-float animate-modal sm:rounded-2xl',
          modalSizes[size] || modalSizes.md,
          className,
        )}
      >
        {title || !hideClose ? (
          <div className="flex items-start justify-between gap-4 border-b border-ink-100 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              {title ? <h2 className="text-base font-extrabold tracking-tight text-ink-900 sm:text-lg">{title}</h2> : null}
              {description ? <p className="mt-1 text-[13px] leading-relaxed text-ink-500">{description}</p> : null}
            </div>
            {!hideClose ? (
              <button
                type="button"
                onClick={onClose}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer ? <div className="flex items-center justify-end gap-2 border-t border-ink-100 bg-ink-25 px-5 py-3.5 sm:px-6">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Konfirmasi',
  description,
  confirmLabel = 'Ya, lanjutkan',
  cancelLabel = 'Batal',
  danger = true,
  loading = false,
  children,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'brand'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children || <p className="text-sm leading-relaxed text-ink-500">Tindakan ini tidak dapat dibatalkan.</p>}
    </Modal>
  );
}

export function CopyButton({ value, label, tone = 'light', className, showValue = false }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(value ?? ''));
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = String(value ?? '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  };

  if (showValue) {
    return (
      <button
        type="button"
        onClick={copy}
        className={cn(
          'group flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition',
          tone === 'dark'
            ? 'border-white/10 bg-white/5 text-ink-200 hover:bg-white/10'
            : 'border-ink-200 bg-ink-25 text-ink-600 hover:border-ink-300 hover:bg-ink-50',
          className,
        )}
      >
        <code className="min-w-0 flex-1 truncate font-mono">{value}</code>
        {copied ? <Check className="h-3.5 w-3.5 shrink-0 text-brand-500" /> : <Copy className="h-3.5 w-3.5 shrink-0 text-ink-400" />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition',
        tone === 'dark'
          ? 'text-ink-300 hover:bg-white/10 hover:text-white'
          : 'text-ink-500 hover:bg-ink-100 hover:text-ink-800',
        className,
      )}
      title={copied ? 'Tersalin' : 'Salin'}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-brand-500" /> : <Copy className="h-3.5 w-3.5" />}
      {label !== undefined ? (copied ? 'Tersalin' : label) : null}
    </button>
  );
}

export function CodeBlock({ code, label = 'bash', className }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-white/10 bg-ink-950', className)}>
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">{label}</span>
        <CopyButton value={code} label="Salin" tone="dark" />
      </div>
      <pre className="scroll-thin max-h-[420px] overflow-auto p-4 text-[12.5px] leading-[1.7] text-ink-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const ToastContext = createContext(null);

const toastIcons = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

const toastStyles = {
  success: 'border-brand-200 text-brand-700 bg-brand-50/40',
  error: 'border-rose-200 text-rose-700 bg-rose-50/40',
  info: 'border-sky-200 text-sky-700 bg-sky-50/40',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const remove = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (type, message, title) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((current) => [...current.slice(-3), { id, type, message, title }]);
      setTimeout(() => remove(id), 4600);
    },
    [remove],
  );

  const toast = useMemo(
    () => ({
      success: (message, title) => push('success', message, title),
      error: (message, title) => push('error', message, title),
      info: (message, title) => push('info', message, title),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-4 sm:left-auto sm:right-5 sm:top-5 sm:items-end">
        {toasts.map((item) => {
          const Icon = toastIcons[item.type] || Info;
          return (
            <div
              key={item.id}
              className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-ink-200/70 bg-white p-3.5 shadow-float animate-toast"
            >
              <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg border', toastStyles[item.type] || toastStyles.info)}>
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                {item.title ? <p className="text-[13px] font-bold text-ink-900">{item.title}</p> : null}
                <p className={cn('text-[13px] leading-snug text-ink-600', item.title && 'mt-0.5')}>{item.message}</p>
              </div>
              <button
                type="button"
                onClick={() => remove(item.id)}
                className="grid h-6 w-6 shrink-0 place-items-center rounded text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
                aria-label="Tutup notifikasi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast harus dipakai di dalam ToastProvider');
  return context;
}