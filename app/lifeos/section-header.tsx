export default function SectionHeader({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <header className="px-1 py-1 sm:py-2">
    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-violet-300">{eyebrow}</p>
    <h2 className="mt-1 text-2xl font-bold sm:text-3xl">{title}</h2>
    <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-400">{description}</p>
  </header>;
}
