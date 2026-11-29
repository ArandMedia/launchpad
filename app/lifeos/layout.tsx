import type { Viewport } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { TEAM_COOKIE, verifySession } from "@/lib/session";
import { isLifeOSOwner } from "@/lib/lifeos-auth";
import ShellNav from "./shell-nav";
import LaunchpadHeader from "../components/LaunchpadHeader";

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#020617",
  colorScheme: "dark",
};

export default async function LifeOSLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(TEAM_COOKIE)?.value;
  const session = await verifySession(token);
  if (!session || session.kind !== "team") redirect("/login");
  if (!isLifeOSOwner(session)) redirect("/");
  return <div className="lifeos-root min-h-screen bg-slate-950">
    <LaunchpadHeader showCalendar />
    <main className="lifeos-page text-slate-100">
      <div className="mx-auto max-w-[1440px]">
        <h1 className="sr-only">Calendar</h1>
        <div className="lifeos-shell-grid"><ShellNav /><div className="lifeos-shell-main min-w-0">{children}</div></div>
      </div>
    </main>
  </div>;
}
