import { notFound } from "next/navigation";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { loadCheckIn } from "@/lib/lifeos-scorecard-data";
import CheckInForm from "./check-in-form";

export const dynamic = "force-dynamic";

const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });

export default async function CheckInPage() {
  const ownerId = await lifeOSOwner();
  if (!ownerId) notFound();
  const data = await loadCheckIn(ownerId);
  return <div className="max-w-3xl space-y-5">
    <header>
      <h2 className="text-3xl font-bold tracking-tight">Check-in</h2>
      <p className="mt-1 text-sm text-slate-400">{dayLabel.format(new Date(`${data.today}T00:00:00Z`))}</p>
    </header>
    <CheckInForm data={data} />
  </div>;
}
