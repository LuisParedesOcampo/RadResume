import { ANALYTICS_HOST, ANALYTICS_ID } from "./config";

/**
 * Counts visits with Google Analytics, on the published site only: previews, forks and
 * local runs are not counted. Nothing the user enters or calculates is passed to it.
 */
export function startAnalytics() {
  if (!ANALYTICS_ID || location.hostname !== ANALYTICS_HOST) return;
  const dataLayer: unknown[] = ((window as { dataLayer?: unknown[] }).dataLayer ??= []);
  // gtag.js only reads `arguments` objects, not arrays
  const gtag: (...args: unknown[]) => void = function () {
    dataLayer.push(arguments);
  };
  gtag("js", new Date());
  gtag("config", ANALYTICS_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${ANALYTICS_ID}`;
  document.head.append(script);
}
