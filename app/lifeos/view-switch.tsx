"use client";

export default function ViewSwitch<T extends string>({ label, views, current, onChange, className = "" }: {
  label: string;
  views: readonly (readonly [T, string])[];
  current: T;
  onChange: (view: T) => void;
  className?: string;
}) {
  return <div role="group" aria-label={label} className={`lifeos-view-switch ${className}`}>
    {views.map(([view, title]) => (
      <button key={view} type="button" aria-pressed={current === view} onClick={() => onChange(view)} className="lifeos-view-link">
        {title}
      </button>
    ))}
  </div>;
}
