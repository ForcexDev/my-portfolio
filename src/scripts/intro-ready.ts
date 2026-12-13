// Lifecycle milestones for the orbital intro so heavy graphics can prefetch
// network resources in parallel and pre-warm one static frame behind the
// opaque curtain on smooth devices, while slow devices keep full priority
// for the 2D intro until it finishes.

export interface IntroReady {
  /** Resolves once the intro has stabilized its first frames (safe for network/off-thread decoding). */
  introStable: Promise<void>;
  /**
   * Resolves with `true` once the intro is running smoothly and the curtain is still opaque
   * (safe to pre-warm one static GPU frame for the currently visible viewport),
   * or with `false` once the loader is removed (slow device / Escape / timeout).
   */
  introWarmup: Promise<boolean>;
  /** Resolves the moment the aperture begins opening (`html[data-boot="ready"]`) or loader is removed. */
  introOpening: Promise<void>;
  /** Resolves when `#orbital-loader` is completely removed from the DOM. */
  introDone: Promise<void>;
}

const loader = document.getElementById("orbital-loader");

function createSignals(): IntroReady {
  if (!loader) {
    return {
      introStable: Promise.resolve(),
      introWarmup: Promise.resolve(true),
      introOpening: Promise.resolve(),
      introDone: Promise.resolve(),
    };
  }

  let resolveStable!: () => void;
  let resolveWarmup!: (prewarmedDuringIntro: boolean) => void;
  let resolveOpening!: () => void;
  let resolveDone!: () => void;

  let stableSettled = false;
  let warmupSettled = false;
  let openingSettled = false;
  let doneSettled = false;

  const introStable = new Promise<void>((r) => (resolveStable = r));
  const introWarmup = new Promise<boolean>((r) => (resolveWarmup = r));
  const introOpening = new Promise<void>((r) => (resolveOpening = r));
  const introDone = new Promise<void>((r) => (resolveDone = r));

  const settleStable = () => {
    if (stableSettled) return;
    stableSettled = true;
    resolveStable();
  };
  const settleWarmup = (smooth: boolean) => {
    if (warmupSettled) return;
    warmupSettled = true;
    resolveWarmup(smooth);
  };
  const settleOpening = () => {
    if (openingSettled) return;
    openingSettled = true;
    resolveOpening();
  };
  const settleDone = () => {
    if (doneSettled) return;
    doneSettled = true;
    settleStable();
    settleWarmup(false);
    settleOpening();
    resolveDone();
    bodyObserver.disconnect();
    loaderObserver.disconnect();
    rootObserver.disconnect();
  };

  const syncStage = () => {
    if (!loader.isConnected) {
      settleDone();
      return;
    }
    const stage = loader.dataset.stage;
    if (stage === "running" || stage === "warm" || loader.classList.contains("running")) {
      settleStable();
    }
    if (stage === "warm") {
      settleWarmup(true);
    }
    if (document.documentElement.dataset.boot === "ready") {
      settleOpening();
    }
  };

  const bodyObserver = new MutationObserver(() => {
    if (!loader.isConnected) settleDone();
  });
  bodyObserver.observe(document.body, { childList: true });

  const loaderObserver = new MutationObserver(syncStage);
  loaderObserver.observe(loader, {
    attributes: true,
    attributeFilter: ["class", "data-stage"],
  });

  const rootObserver = new MutationObserver(syncStage);
  rootObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-boot"],
  });

  syncStage();

  return { introStable, introWarmup, introOpening, introDone };
}

export const { introStable, introWarmup, introOpening, introDone } =
  createSignals();

/** True when `el` is currently in or within `margin` px of the active viewport. */
export function isNearViewport(el: Element, margin = 300): boolean {
  const rect = el.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom >= -margin &&
    rect.top <= window.innerHeight + margin
  );
}
