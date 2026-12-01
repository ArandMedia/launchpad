"use client";

import Link from "@/app/components/StableLink";
import { usePathname } from "next/navigation";

const groups = [
  { label: "Today", links: [
    ["Schedule", "/lifeos/today"],
    ["Decision Matrix", "/lifeos/decision-matrix"],
    ["Reminders", "/lifeos/reminders"],
  ] },
  { label: "Plan", links: [
    ["Timeline", "/lifeos/timeline"],
    ["Operation OMNIS", "/lifeos/omnis"],
    ["ArandMedia", "/lifeos/arandmedia"],
  ] },
  { label: "Track", links: [
    ["Workouts", "/lifeos/workouts"],
    ["Daily Review", "/lifeos/reviews"],
    ["Health Log", "/lifeos/health-log"],
    ["Insights", "/lifeos/insights"],
    ["Journal & Notes", "/lifeos/journal"],
  ] },
  { label: "More", links: [
    ["Pillars", "/lifeos/pillars"],
    ["Pillar Resources", "/lifeos/pillar-resources"],
    ["Self & Purpose", "/lifeos/self"],
    ["Settings", "/settings"],
  ] },
] as const;

export default function ShellNav() {
  const pathname = usePathname();
  const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const activeGroup = groups.find(({ links }) => links.some(([, href]) => matches(href))) ?? groups[0];

  return <div className="lifeos-shell-nav">
    <nav className="lifeos-nav-groups" aria-label="Calendar workspaces">
      {groups.map((group) => (
        <Link key={group.label} href={group.links[0][1]} aria-current={group === activeGroup ? "true" : undefined} className="lifeos-view-link">
          {group.label}
        </Link>
      ))}
    </nav>
    <nav className="lifeos-nav-pages" aria-label={`${activeGroup.label} pages`}>
      {activeGroup.links.map(([label, href]) => (
        <Link key={href} href={href} aria-current={matches(href) ? "page" : undefined} className="lifeos-view-link">
          {label}
        </Link>
      ))}
    </nav>
  </div>;
}
