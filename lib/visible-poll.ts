// Runs `refresh` every `ms` while this tab is in view, and once more when the tab comes back.
// A LaunchPAD tab left open in the background no longer queries the database, so the
// database can go to sleep while nobody is looking at the app.
export function pollWhileVisible(refresh: () => void, ms: number): () => void {
  const timer = window.setInterval(() => {
    if (document.visibilityState === "visible") refresh();
  }, ms);
  const onVisible = () => {
    if (document.visibilityState === "visible") refresh();
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
