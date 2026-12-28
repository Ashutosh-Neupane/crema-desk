"use client";

import { useState } from "react";

/**
 * An installed app's own logo (boot.app_data app_logo_url), with `fallback` in its place when the image does not
 * load: an app whose frontend assets were never built serves no logo, and a broken image is no mark.
 */
export default function AppLogo({ src, className, fallback }: { src: string; className: string; fallback: React.ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element -- the app's own logo, served by the site
  return <img src={src} alt="" className={className} onError={() => setFailed(src)} />;
}
