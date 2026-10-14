import { useEffect, useState } from 'react';

declare const __BUILD_ID__: string;

const CHECK_EVERY_MS = 5 * 60 * 1000;

/** Shows a reload prompt when a newer version of the app has been deployed. */
export default function UpdateBanner() {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let stopped = false;
    const check = async () => {
      try {
        const res = await fetch('/version.json', { cache: 'no-store' });
        const { buildId } = (await res.json()) as { buildId: string };
        if (!stopped && buildId !== __BUILD_ID__) setStale(true);
      } catch {
        // offline or mid-deploy: try again next time
      }
    };
    const onVisible = () => document.visibilityState === 'visible' && check();
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    check();
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
    };
  }, []);

  if (!stale) return null;
  return (
    <div className="update-banner" role="status">
      <span>A new version of BirrSplit is available.</span>
      <button className="btn btn-small btn-primary" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  );
}
