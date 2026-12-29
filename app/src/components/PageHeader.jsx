export default function PageHeader({ title, description, children }) {
  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-semibold leading-tight tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-[62ch] text-[13px] text-foreground-lighter">{description}</p>}
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </header>
  );
}
