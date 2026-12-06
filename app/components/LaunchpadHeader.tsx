import LaunchpadBrand from "./LaunchpadBrand";
import LogoutButton from "./LogoutButton";

const navLink = "inline-flex min-h-11 items-center rounded-lg px-2.5 text-sm font-semibold text-slate-600 transition hover:bg-violet-50 hover:text-violet-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600";

function MainLinks({ showCalendar }: { showCalendar: boolean }) {
  return <>
    {showCalendar && <><a href="/lifeos/progress" className={navLink}>Progress</a><a href="/lifeos/today" className={navLink}>Calendar</a></>}
    <a href="/?view=projects" className={navLink}>Projects</a>
    <a href="/clients" className={navLink}>Clients</a>
    <a href="/reference/creative-engineering" className={navLink}>Creative Engineering</a>
    <a href="/settings" className={navLink}>Settings</a>
  </>;
}

function AccountActions() {
  return <div className="flex flex-wrap items-center gap-2">
    <a href="/clients/new" className="lp-button-secondary">+ Client</a>
    <a href="/projects/new" className="lp-button-primary">+ Project</a>
    <LogoutButton />
  </div>;
}

export default function LaunchpadHeader({ showCalendar }: { showCalendar: boolean }) {
  return <header className="launchpad-header relative z-40 border-b border-slate-200 bg-white shadow-sm">
    <div className="mx-auto flex min-h-14 max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 lg:min-h-16">
      <a href="/" aria-label="LaunchPAD home" className="inline-flex min-h-11 items-center rounded-lg pr-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600">
        <LaunchpadBrand size={32} />
      </a>
      <nav className="launchpad-desktop-nav hidden flex-wrap items-center gap-1 lg:flex" aria-label="Main navigation">
        <MainLinks showCalendar={showCalendar} />
      </nav>
      <div className="launchpad-desktop-actions hidden lg:block"><AccountActions /></div>
      <details className="launchpad-mobile-menu lg:hidden">
        <summary className="launchpad-menu-toggle border border-slate-300">Menu</summary>
        <div className="launchpad-menu-content">
          <nav className="grid grid-cols-2 gap-1" aria-label="Main navigation">
            <MainLinks showCalendar={showCalendar} />
          </nav>
          <div className="mt-2 border-t border-slate-200 pt-2"><AccountActions /></div>
        </div>
      </details>
    </div>
  </header>;
}
