// Placeholder shown while a dashboard page loads its data (instead of an empty or blank page).
const Bar = ({ className = '' }) => <div className={`animate-pulse rounded-xl ${className}`} style={{ background: 'var(--surface-2)' }} />;

export default function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6" aria-busy="true" aria-label="Loading">
      <Bar className="h-8 w-56" />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Bar className="h-40" />
          <Bar className="h-12" />
          <Bar className="h-12" />
          <Bar className="h-28" />
        </div>
        <Bar className="hidden h-[420px] lg:block" />
      </div>
    </div>
  );
}
