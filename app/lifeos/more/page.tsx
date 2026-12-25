import Link from "@/app/components/StableLink";
import LogoutButton from "@/app/components/LogoutButton";

const sections = [
  { title: "Personal", links: [
    ["Pillars", "/lifeos/pillars"], ["Self & Purpose", "/lifeos/self"], ["Journal & Notes", "/lifeos/journal"],
    ["Workouts", "/lifeos/workouts"], ["Health Log", "/lifeos/health-log"], ["Pillar Resources", "/lifeos/pillar-resources"],
  ] },
  { title: "Work & legacy", links: [
    ["Projects", "/?view=projects"], ["Clients", "/clients"], ["ArandMedia", "/lifeos/arandmedia"],
    ["Operation OMNIS", "/lifeos/omnis"], ["Decision Matrix", "/lifeos/decision-matrix"], ["Exaptation Engine", "/lifeos/exaptation"], ["Garden", "/lifeos/garden"], ["Departments", "/lifeos/departments"], ["Creative Engineering", "/reference/creative-engineering"],
  ] },
  { title: "Account", links: [
    ["Settings", "/settings"], ["Integrations", "/settings?tab=integrations"],
  ] },
] as const;

export default function MorePage() {
  return <div className="space-y-4">
    <h2 className="text-3xl font-bold tracking-tight">More</h2>
    <div className="grid gap-3 md:grid-cols-3">
      {sections.map(({ title, links }) => <section key={title} className="min-w-0 rounded-2xl border border-slate-700 bg-slate-900 p-4">
        <h3 className="mb-2 text-lg font-semibold">{title}</h3>
        <ul className="divide-y divide-slate-800">
          {links.map(([label, href]) => <li key={href}><Link href={href} className="flex min-h-11 items-center rounded-md px-1.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-slate-100">{label}</Link></li>)}
        </ul>
        {title === "Account" && <LogoutButton />}
      </section>)}
    </div>
  </div>;
}
