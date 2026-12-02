import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../lib/theme.jsx';
import { cn } from '../lib/format.js';

export default function ThemeToggle({ className }) {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={dark ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'}
      aria-pressed={dark}
      title={dark ? 'Tema terang' : 'Tema gelap'}
      className={cn(
        'grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-ink-200 bg-white text-ink-600 shadow-sm transition hover:border-ink-300 hover:bg-ink-50 hover:text-ink-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20',
        className,
      )}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}