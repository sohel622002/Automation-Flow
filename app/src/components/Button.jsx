const VARIANTS = {
  primary: 'bg-brand-500 text-on-brand border-brand-500 hover:bg-brand-600 hover:border-brand-600',
  default: 'bg-surface-100 text-foreground border-border-control hover:bg-surface-200',
  warning: 'bg-warning-500 text-[#2b1d00] border-warning-500 hover:brightness-95',
  success: 'bg-success-600 text-background border-success-600 hover:brightness-95',
  destructive: 'bg-surface-100 text-destructive-500 border-border-control hover:bg-destructive-200',
  ghost: 'bg-transparent text-foreground-light border-transparent hover:bg-surface-300 hover:text-foreground',
};

const SIZES = {
  tiny: 'px-2 py-1 text-xs',
  small: 'px-3 py-1.5 text-[13px]',
  large: 'px-4 py-2.5 text-sm',
};

export default function Button({ variant = 'default', size = 'small', className = '', type = 'button', children, ...rest }) {
  return (
    <button
      type={type}
      className={`focus-ring inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
