import { Globe } from 'lucide-react';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../game/i18n';

interface LanguageSwitcherProps {
  lang: LanguageCode;
  ariaLabel: string;
  onChange: (lang: LanguageCode) => void;
  compact?: boolean;
  className?: string;
}

export function LanguageSwitcher({
  lang,
  ariaLabel,
  onChange,
  compact = false,
  className = '',
}: LanguageSwitcherProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      data-testid="language-switcher"
      className={`pointer-events-auto inline-flex items-center border border-white/15 bg-zinc-950/80 shadow-lg ${className}`}
    >
      {!compact && (
        <span className="flex items-center border-r border-white/12 px-2 py-1 text-zinc-400">
          <Globe className="h-3 w-3" />
        </span>
      )}
      {SUPPORTED_LANGUAGES.map((opt) => {
        const active = opt.code === lang;
        return (
          <button
            key={opt.code}
            type="button"
            data-testid={`lang-btn-${opt.code}`}
            title={opt.label}
            aria-pressed={active}
            onClick={(e) => {
              e.currentTarget.blur();
              onChange(opt.code);
            }}
            className={`font-mono-hud cursor-pointer font-semibold tracking-[0.08em] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 ${
              compact ? 'px-1.5 py-1 text-[9px]' : 'px-2 py-1 text-[10px]'
            } ${
              active
                ? 'bg-amber-400 text-zinc-950'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            {opt.short}
          </button>
        );
      })}
    </div>
  );
}
