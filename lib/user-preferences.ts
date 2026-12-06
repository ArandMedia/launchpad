export const landingPages = ["PROGRESS", "CALENDAR", "PROJECTS", "CLIENTS"] as const;

export type LandingPage = (typeof landingPages)[number];

export type UserPreferences = {
  defaultLanding: LandingPage;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function parseUserPreferences(value: unknown, canUseCalendar: boolean): UserPreferences {
  const requested = isRecord(value) && landingPages.includes(value.defaultLanding as LandingPage)
    ? value.defaultLanding as LandingPage
    : canUseCalendar ? "PROGRESS" : "PROJECTS";

  return {
    defaultLanding: (requested === "PROGRESS" || requested === "CALENDAR") && !canUseCalendar ? "PROJECTS" : requested,
  };
}

export function landingHref(value: LandingPage) {
  if (value === "PROGRESS") return "/lifeos/progress";
  if (value === "CALENDAR") return "/lifeos/today";
  if (value === "CLIENTS") return "/clients";
  return "/?view=projects";
}
