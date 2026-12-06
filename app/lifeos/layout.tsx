import type { Viewport } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { TEAM_COOKIE, verifySession } from "@/lib/session";
import { isLifeOSOwner } from "@/lib/lifeos-auth";
import ShellNav from "./shell-nav";
import LaunchpadBrand from "../components/LaunchpadBrand";
import Link from "../components/StableLink";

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
    <header className="border-b border-slate-800 bg-slate-950">
      <div className="mx-auto flex min-h-14 max-w-[1440px] items-center px-4 sm:px-6">
        <Link href="/lifeos/progress" aria-label="LaunchPAD Progress" className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300">
          <LaunchpadBrand size={30} wordmarkClassName="text-slate-100" />
        </Link>
      </div>
    </header>
    <main className="lifeos-page text-slate-100">
      <div className="mx-auto max-w-[1440px]">
        <h1 className="sr-only">LaunchPAD</h1>
        <div className="lifeos-shell-grid"><ShellNav /><div className="lifeos-shell-main min-w-0">{children}</div></div>
      </div>
    </main>
  </div>;
}
