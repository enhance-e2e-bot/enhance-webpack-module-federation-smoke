import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { hostCopy } from "./copy";

const RemotePanel = lazy(() => import("remoteFederation/RemotePanel"));

function createInitialStatus() {
  return {
    active: false,
    cycle: 0,
    hiddenTransitions: 0,
    visible: true,
    visibleTransitions: 0,
  };
}

export default function LazyFederationRoute({ backend, backendOrigin }) {
  const [mounted, setMounted] = useState(true);
  const [status, setStatus] = useState(createInitialStatus);
  const intervalRef = useRef(null);
  const timeoutRef = useRef(null);
  const statusRef = useRef(status);

  useEffect(() => {
    statusRef.current = status;
    window.__mfLazyRouteStatus = status;
  }, [status]);

  const clearTimers = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const stopChurn = useCallback(() => {
    clearTimers();
    setMounted(true);
    setStatus((current) => ({ ...current, active: false, visible: true }));
  }, [clearTimers]);

  const startChurn = useCallback(
    ({ durationMs = 30000, intervalMs = 160 } = {}) => {
      clearTimers();
      setMounted(true);
      setStatus({
        active: true,
        cycle: 0,
        hiddenTransitions: 0,
        visible: true,
        visibleTransitions: 1,
      });

      intervalRef.current = setInterval(() => {
        setMounted((currentMounted) => {
          const nextMounted = !currentMounted;
          setStatus((current) => ({
            active: true,
            cycle: current.cycle + 1,
            hiddenTransitions: current.hiddenTransitions + (nextMounted ? 0 : 1),
            visible: nextMounted,
            visibleTransitions: current.visibleTransitions + (nextMounted ? 1 : 0),
          }));
          return nextMounted;
        });
      }, intervalMs);

      timeoutRef.current = setTimeout(stopChurn, durationMs);
      return true;
    },
    [clearTimers, stopChurn]
  );

  useEffect(() => {
    window.__mfLazyRouteStartChurn = startChurn;
    window.__mfLazyRouteStopChurn = stopChurn;
    window.__mfLazyRouteForceMounted = () => {
      setMounted(true);
      setStatus((current) => ({ ...current, visible: true, visibleTransitions: current.visibleTransitions + 1 }));
      return true;
    };
    return () => {
      clearTimers();
      delete window.__mfLazyRouteStartChurn;
      delete window.__mfLazyRouteStopChurn;
      delete window.__mfLazyRouteForceMounted;
      delete window.__mfLazyRouteStatus;
    };
  }, [clearTimers, startChurn, stopChurn]);

  return (
    <section className="host-panel lazy-route-panel" id="mf-lazy-route-panel">
      <h2 id="mf-lazy-route-heading">{hostCopy.routeHeading}</h2>
      <button className="action" id="mf-lazy-route-action" data-testid="mf-lazy-route-action">
        {hostCopy.routeAction}
      </button>
      <section className="rows" aria-label="lazy route backend rows">
        <p className="data-row" id="mf-lazy-route-backend-profile">
          {backend.profile}
        </p>
        <p className="data-row" id="mf-lazy-route-backend-socket">
          {backend.socket}
        </p>
      </section>
      <section className="rows" aria-label="lazy route controls">
        <button className="action secondary" id="mf-lazy-route-start" onClick={() => startChurn()}>
          Start route churn
        </button>
        <button className="action secondary" id="mf-lazy-route-stop" onClick={stopChurn}>
          Stop route churn
        </button>
        <p className="data-row" id="mf-lazy-route-cycle">
          cycle={status.cycle}; visible={String(status.visible)}; active={String(status.active)}
        </p>
        <p className="data-row" id="mf-lazy-route-transitions">
          visible={status.visibleTransitions}; hidden={status.hiddenTransitions}
        </p>
      </section>
      <div id="mf-lazy-route-remote-slot" data-mounted={String(mounted)}>
        {mounted ? (
          <Suspense fallback={<p id="mf-lazy-route-remote-fallback">loading route remote federation panel</p>}>
            <RemotePanel backendOrigin={backendOrigin} />
          </Suspense>
        ) : (
          <p className="data-row" id="mf-lazy-route-hidden">
            route remote subtree unmounted
          </p>
        )}
      </div>
    </section>
  );
}
