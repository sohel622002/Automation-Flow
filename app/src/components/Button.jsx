const VARIANTS = {
  primary: 'bg-brand-500 text-black border-brand-500 hover:bg-brand-600 hover:border-brand-600',
  default: 'bg-surface-200 text-foreground border-border-strong hover:bg-surface-300',
  secondary: 'bg-transparent text-foreground-light border-border-strong hover:bg-surface-200',
  warning: 'bg-warning-500 text-black border-warning-500 hover:bg-warning-600',
  destructive: 'bg-destructive-500 text-white border-destructive-500 hover:bg-destructive-600',
  outline: 'bg-transparent text-foreground border-border-strong hover:bg-surface-200',
  ghost: 'bg-transparent text-foreground-light border-transparent hover:bg-surface-200',
  link: 'bg-transparent text-brand-link border-transparent hover:underline p-0',
};

const SIZES = {
  tiny: 'px-2 py-1 text-xs',
  small: 'px-2.5 py-1.5 text-xs',
  medium: 'px-3 py-1.5 text-sm',
  large: 'px-4 py-2 text-sm',
  huge: 'px-5 py-2.5 text-base',
};

export default function Button({
  variant = 'default',
  size = 'small',
  className = '',
  disabled = false,
  type = 'button',
  children,
  ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      className={`focus-ring inline-flex items-center justify-center gap-1.5 rounded-md border font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
