import { notFound } from "next/navigation";
import { blobStore } from "@/lib/exaptation-blob-store";
import { countExperiment } from "@/lib/exaptation-service";
import InterestButton from "./interest-button";

// Public landing page for an experiment the owner approved. Drafts and ended
// experiments return 404. Each visit counts as a view.
export const dynamic = "force-dynamic";

export const metadata = { robots: { index: false, follow: false } };

export default async function ExperimentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const experiment = await countExperiment(slug.slice(0, 80), "view", blobStore);
  if (!experiment) notFound();
  const { page } = experiment;
  return <main className="min-h-screen bg-slate-950 px-5 py-16 text-slate-100">
    <div className="mx-auto max-w-xl">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">Something we're considering</p>
      <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">{page.headline}</h1>
      {page.subhead && <p className="mt-4 text-lg leading-8 text-slate-300">{page.subhead}</p>}
      {page.bullets.length > 0 && <ul className="mt-6 space-y-2 text-slate-200">{page.bullets.map((bullet, index) => <li key={index} className="flex gap-2"><span aria-hidden="true" className="text-violet-300">•</span>{bullet}</li>)}</ul>}
      <div className="mt-10 rounded-2xl border border-slate-700 bg-slate-900 p-5">
        <p className="font-semibold">{page.question}</p>
        <InterestButton slug={experiment.slug} label={page.cta} />
        <p className="mt-3 text-xs text-slate-500">This only counts the press. We don't collect your name, email or anything else.</p>
      </div>
      <p className="mt-10 text-xs text-slate-600">An early test by ArandMedia.</p>
    </div>
  </main>;
}
