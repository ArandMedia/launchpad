"use client";

import Link from "@/app/components/StableLink";
import { usePathname } from "next/navigation";

const groups = [
  { label: "Progress", links: [
    ["Progress", "/lifeos/progress"],
    ["Check-in", "/lifeos/check-in"],
    ["Sprint", "/lifeos/sprint"],
  ] },
  { label: "Activity", links: [
    ["Overview", "/lifeos/activity"],
    ["Schedule", "/lifeos/today"],
    ["Reminders", "/lifeos/reminders"],
    ["Timeline", "/lifeos/timeline"],
  ] },
  { label: "Work", links: [
    ["Work", "/lifeos/work"],
    ["Exaptation", "/lifeos/exaptation"],
    ["Garden", "/lifeos/garden"],
    ["Departments", "/lifeos/departments"],
  ] },
  { label: "Review", links: [
    ["Weekly review", "/lifeos/weekly-review"],
    ["Daily Review", "/lifeos/reviews"],
    ["Insights", "/lifeos/insights"],
  ] },
  { label: "More", links: [
    ["More", "/lifeos/more"],
  ] },
] as const;

export default function ShellNav() {
  const pathname = usePathname();
  const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const activeGroup = groups.find(({ links }) => links.some(([, href]) => matches(href))) ?? groups[groups.length - 1];

  return <div className="lifeos-shell-nav">
    <nav className="lifeos-nav-groups" aria-label="LaunchPAD workspaces">
      {groups.map((group) => (
        <Link key={group.label} href={group.links[0][1]} aria-current={group === activeGroup ? "true" : undefined} className="lifeos-view-link">
          {group.label}
        </Link>
      ))}
    </nav>
    {activeGroup.links.length > 1 && <nav className="lifeos-nav-pages" aria-label={`${activeGroup.label} pages`}>
      {activeGroup.links.map(([label, href]) => (
        <Link key={href} href={href} aria-current={matches(href) ? "page" : undefined} className="lifeos-view-link">
          {label}
        </Link>
      ))}
    </nav>}
  </div>;
}
