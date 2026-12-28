import { Printer } from 'lucide-react';
import { BRAND } from '../../branding';

interface BottoneStampaProps {
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
}

export function BottoneStampa({
  onClick,
  disabled = false,
  title = 'Stampa PDF',
  size = 'sm',
  className = '',
  ariaLabel,
}: BottoneStampaProps) {
  const sizeClass =
    size === 'xs'
      ? 'px-2.5 py-1 text-xs gap-1'
      : size === 'md'
        ? 'px-4 py-2 text-sm gap-2'
        : 'px-3 py-1.5 text-xs gap-1.5';
  const iconClass = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel || title}
      style={{
        backgroundColor: BRAND.coloreLogoGialloHex,
        color: BRAND.coloreLogoBluHex,
      }}
      className={`inline-flex items-center justify-center rounded-lg border border-[#E0BE00] font-bold hover:brightness-95 disabled:opacity-55 disabled:cursor-not-allowed transition cursor-pointer shrink-0 whitespace-nowrap print:hidden ${sizeClass} ${className}`}
    >
      <Printer className={iconClass} />
      <span>stampa</span>
    </button>
  );
}
