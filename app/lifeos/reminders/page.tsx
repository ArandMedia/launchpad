import Link from "@/app/components/StableLink";
import RemindersWorkspace from "./reminders-workspace";

export default function RemindersPage() {
  return <>
    <header className="flex flex-wrap items-center justify-between gap-3 px-1 py-1 sm:py-2">
      <h2 className="text-2xl font-bold sm:text-3xl">Reminders</h2>
      <Link href="/lifeos/today" className="inline-flex min-h-11 items-center rounded-lg border border-slate-700 px-3 text-sm font-semibold hover:bg-slate-800">Back to Calendar</Link>
    </header>
    <RemindersWorkspace />
  </>;
}
