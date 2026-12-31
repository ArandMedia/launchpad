import { notFound } from "next/navigation";
import { summarize } from "@/lib/capacity";
import { loadCapacity } from "@/lib/capacity-store";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { nowInChicago } from "@/lib/lifeos-time";
import CapacityControls from "./capacity-controls";
import CapacityView from "./capacity-view";

export const dynamic = "force-dynamic";

export default async function CapacityPage() {
  if (!await lifeOSOwner()) notFound();
  const doc = await loadCapacity().catch(() => null);
  if (!doc) return <div className="max-w-3xl space-y-3">
    <h2 className="text-3xl font-bold tracking-tight">Capacity</h2>
    <p role="alert" className="text-slate-300">Your saved readings can&apos;t be reached right now. Nothing is lost. Try again in a minute.</p>
  </div>;

  const reading = doc.readings.at(-1);
  if (!reading) return <div className="max-w-3xl space-y-5">
    <header>
      <h2 className="text-3xl font-bold tracking-tight">Capacity</h2>
      <p className="mt-1 max-w-xl text-sm leading-6 text-slate-400">How much of your own time is waiting, against the hours you have. Load a reading to see it.</p>
    </header>
    <CapacityControls hoursPerWeek={doc.hoursPerWeek} hasReading={false} />
  </div>;

  const history = doc.readings.map((item) => ({ readOn: item.readOn, hours: summarize(item, doc.hoursPerWeek).hours }));
  return <div className="max-w-3xl space-y-5">
    <CapacityView reading={reading} hoursPerWeek={doc.hoursPerWeek} history={history} today={nowInChicago().slice(0, 10)} />
    <CapacityControls hoursPerWeek={doc.hoursPerWeek} hasReading />
  </div>;
}
