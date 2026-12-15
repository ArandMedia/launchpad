import Link from "@/app/components/StableLink";

const tabs = [
  ["map", "Mission map", "/lifeos/omnis"],
  ["library", "Binder search", "/lifeos/omnis/library"],
] as const;

export default function OmnisTabs({ current }: { current: (typeof tabs)[number][0] }) {
  return <nav aria-label="Operation OMNIS views" className="lifeos-view-switch mb-4 mt-2 px-1">
    {tabs.map(([key, label, href]) => (
      <Link key={key} href={href} aria-current={current === key ? "page" : undefined} className="lifeos-view-link">
        {label}
      </Link>
    ))}
  </nav>;
}
