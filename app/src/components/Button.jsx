const VARIANTS = {
  primary: 'bg-brand-500 text-on-brand border-transparent hover:bg-brand-600',
  soft: 'bg-brand-200 text-brand-link border-transparent hover:bg-brand-300',
  default: 'bg-surface-100 text-foreground border-border-control hover:bg-surface-200',
  warning: 'bg-warning-500 text-[#2b1d00] border-transparent hover:brightness-95',
  success: 'bg-success-600 text-surface-100 border-transparent hover:brightness-110',
  destructive: 'bg-surface-100 text-destructive-500 border-border-control hover:bg-destructive-200',
  ghost: 'bg-transparent text-foreground-light border-transparent hover:bg-surface-300 hover:text-foreground',
};

const SIZES = {
  tiny: 'h-7 px-2.5 text-xs',
  small: 'h-8 px-3 text-[13px]',
  large: 'h-9 px-4 text-[13px]',
};

export default function Button({ variant = 'default', size = 'small', className = '', type = 'button', children, ...rest }) {
  return (
    <button
      type={type}
      className={`focus-ring inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
