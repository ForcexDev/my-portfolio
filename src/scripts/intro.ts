const TAU = Math.PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const phase = (t: number, start: number, end: number) =>
  ease(clamp((t - start) / (end - start)));

// Angles are reused by every strand of the light ring.
function polar(angle: number) {
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

export async function startIntro(loader: HTMLElement) {
  const root = document.documentElement;
  const canvas = loader.querySelector("canvas")!;
  const signature = loader.querySelector<HTMLElement>(".loader-signature")!;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  const events = new AbortController();
  const { signal } = events;

  function finish() {
    events.abort();
    cancelAnimationFrame(frame);
    root.dataset.boot = "ready";
    loader.remove();
  }
  if (motion.matches) return finish();
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" || event.key === "Tab") finish();
    },
    { signal },
  );
  window.addEventListener("pagehide", finish, { signal });
  motion.addEventListener("change", finish, { signal });

  // Measure initial layout before choosing the canvas backend. On cold GPU
  // starts Chrome can spend several frames compiling new 2D drawing paths.
  const first = await new Promise<number>(requestAnimationFrame);
  let last = first;
  let preferSoftware = false;
  for (let i = 0; i < 3 && loader.isConnected; i++) {
    const now = await new Promise<number>(requestAnimationFrame);
    if (now - last > 60) preferSoftware = true;
    last = now;
  }
  if (!loader.isConnected) return;
  let light = false;
  const qualityKey = "orbital-intro-light";
  function useLightMode() {
    light = true;
    try {
      sessionStorage.setItem(qualityKey, "1");
    } catch { /* Keep adapting even when storage is disabled. */ }
  }
  try {
    light = sessionStorage.getItem(qualityKey) === "1";
    // A fast reload can still be the GPU's first run of the ring shaders
    // when the first visit took the software path. Keep the backend per tab.
    const backendKey = "orbital-intro-software";
    if (preferSoftware) sessionStorage.setItem(backendKey, "1");
    else preferSoftware = sessionStorage.getItem(backendKey) === "1";
  } catch { /* Use the startup measurement. */ }
  const ctx = canvas.getContext(
    "2d",
    preferSoftware || light ? { willReadFrequently: true } : {},
  );
  if (!ctx) return finish();

  let width = 0,
    height = 0,
    ratio = 1,
    size = 0,
    edge = 0;
  function resize() {
    width = loader.clientWidth;
    height = loader.clientHeight;
    const longest = Math.max(width, height, 1);
    ratio = light
      ? Math.min((devicePixelRatio || 1) * 0.8, 1.25, 1280 / longest)
      : Math.min(devicePixelRatio || 1, 2, (preferSoftware ? 1440 : 1920) / longest);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    size = Math.min(185, width * 0.31, height * 0.24);
    edge = Math.hypot(width, height) / 2;
  }
  resize();
  window.addEventListener("resize", resize, { signal });

  const compact = width < 700;
  // Split sin(n * angle + phase) into its fixed and moving parts so the
  // inner loop only needs multiply-adds, even on high refresh rate screens.
  const samples = compact ? 128 : 176;
  const points = Array.from({ length: samples }, (_, i) => {
    const angle = (TAU * i) / samples;
    return {
      ...polar(angle),
      c2: Math.cos(2 * angle), s2: Math.sin(2 * angle),
      c3: Math.cos(3 * angle), s3: Math.sin(3 * angle),
      c5: Math.cos(5 * angle), s5: Math.sin(5 * angle),
      c9: Math.cos(9 * angle), s9: Math.sin(9 * angle),
    };
  });
  // Stars of similar brightness share one stroke instead of hundreds.
  const dust = Array.from({ length: 10 }, (_, i) => ({
    strength: 0.15 + (i / 9) * 0.85,
    stars: [] as { x: number; y: number; depth: number; speed: number }[],
  }));
  for (let i = 0; i < (compact ? 340 : 780); i++) {
    dust[Math.round(Math.random() ** 3 * 9)].stars.push({
      ...polar(Math.random() * TAU),
      depth: Math.random(),
      speed: 0.5 + Math.random(),
    });
  }

  function glow(x: number, y: number, r: number, alpha: number, hot = false) {
    if (r < 0.1 || alpha <= 0) return;
    const gradient = ctx!.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, hot ? "#f2fcff" : "#347bfa");
    gradient.addColorStop(0.1, hot ? "#85deffbb" : "#1e6bffbb");
    gradient.addColorStop(0.42, "#0c6bff42");
    gradient.addColorStop(1, "#003dee00");
    ctx!.fillStyle = gradient;
    ctx!.globalAlpha = alpha;
    ctx!.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Interference between slow and fast waves folds the strands into ribbons.
  function ribbon(t: number, radius: number, spread: number, energy: number) {
    const pen = ctx!;
    const count = light ? 24 : compact ? 32 : 48;
    const rotation = t * 1.38;
    const angleScale = 1 + spread * 0.07;
    pen.save();
    pen.rotate(rotation);
    pen.scale(1, angleScale);
    for (let i = 0; i < count; i++) {
      const u = i / count;
      const offset = (u - 0.5) * 2;
      const wave = TAU * u;
      const a2 = t + offset, a3 = wave - t * 2.1;
      const a5 = -wave * 0.48 + t * 2.4, a9 = wave - t * 4;
      const c2 = Math.cos(a2) * 0.084, s2 = -Math.sin(a2) * 0.084;
      const c3 = Math.sin(a3) * 0.064, s3 = Math.cos(a3) * 0.064;
      const c5 = Math.sin(a5) * 0.041, s5 = Math.cos(a5) * 0.041;
      const c9 = Math.sin(a9) * 0.009, s9 = Math.cos(a9) * 0.009;
      pen.beginPath();
      for (const p of points) {
        const twist =
          p.c2 * c2 + p.s2 * s2 + p.c3 * c3 + p.s3 * s3 +
          p.c5 * c5 + p.s5 * s5 + p.c9 * c9 + p.s9 * s9;
        const r = radius * (1 + spread * (twist + offset * 0.095));
        pen.lineTo(p.x * r, p.y * r);
      }
      pen.closePath();
      pen.strokeStyle =
        i % 6 === 0 ? "#95ebff" : u < 0.5 ? "#3176fb" : "#419aff";
      const intensity = 0.09 + 0.22 * (1 - Math.abs(offset));
      pen.globalAlpha = intensity * energy * (light ? (compact ? 1.3 : 1.8) : 1);
      pen.lineWidth = i % 6 === 0 ? 1.1 : 0.7;
      pen.stroke();
    }
    pen.restore();
  }

  const render = (ms: number) => {
    const t = ms / 1000;
    const ignition = phase(t, 0, 0.48);
    const form = 1 - (1 - clamp((t - 0.34) / 0.94)) ** 3;
    const focus = phase(t, 1.88, 2.4);
    const open = clamp((t - 2.38) / 0.86);
    const burst = phase(t, 2.34, 2.66);
    const flare =
      Math.sin(Math.PI * phase(t, 0.06, 0.93)) +
      0.88 * Math.sin(Math.PI * phase(t, 2.03, 2.77));
    const radius = size * form * (1 - 0.48 * focus) + open ** 2.2 * edge * 1.38;
    const energy = phase(t, 0.32, 0.7) * (1 - phase(t, 2.98, 3.24));
    const spread =
      (1.35 - 0.64 * form + 0.18 * Math.sin(4 * t)) * (1 - 0.9 * burst);

    ctx.setTransform(ratio, 0, 0, ratio, canvas.width / 2, canvas.height / 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#020510";
    ctx.fillRect(-width, -height, width * 2, height * 2);
    ctx.globalCompositeOperation = "lighter";
    glow(0, 0, size * 3.1, 0.24 * ignition);
    // Star trails lengthen as the aperture accelerates toward the viewer.
    ctx.save();
    ctx.rotate(t * 0.085);
    ctx.strokeStyle = "#86cfff";
    const travel = form * size * 0.72 + open ** 2 * edge * 0.55;
    const streak = flare * 6 + open ** 2 * edge * 0.28;
    for (const { strength, stars } of dust) {
      ctx.globalAlpha = strength * ignition;
      ctx.lineWidth = strength + 0.35;
      ctx.beginPath();
      for (const star of stars) {
        const dist = star.depth * edge + star.speed * travel;
        if (dist > edge || dist < radius * 0.76) continue;
        const end = dist + 1 + star.speed * streak;
        ctx.moveTo(star.x * dist, star.y * dist);
        ctx.lineTo(star.x * end, star.y * end);
      }
      ctx.stroke();
    }
    ctx.restore();

    if (radius > 2) {
      const halo = ctx.createRadialGradient(
        0,
        0,
        radius * 0.45,
        0,
        0,
        radius * 1.65,
      );
      halo.addColorStop(0, "#001d5600");
      halo.addColorStop(0.34, "#095bfc2b");
      halo.addColorStop(0.46, "#178eff70");
      halo.addColorStop(0.59, "#1258fc24");
      halo.addColorStop(1, "#00102b00");
      ctx.globalAlpha = energy;
      ctx.fillStyle = halo;
      ctx.fillRect(-radius * 1.65, -radius * 1.65, radius * 3.3, radius * 3.3);
      ribbon(t, radius, spread, energy);
      for (let i = 0; i < 3; i++) {
        const angle = t * 2.36 + (TAU * i) / 3;
        const { x, y } = polar(angle);
        const r = radius * (1 + spread * 0.045 * Math.cos(t * 3 + i));
        ctx.beginPath();
        ctx.arc(0, 0, r, angle - 1.12, angle);
        ctx.strokeStyle = "#9beaff";
        ctx.lineWidth = 1;
        ctx.globalAlpha = energy * 0.62;
        ctx.stroke();
        glow(x * r, y * r, Math.min(size * 0.48, r * 0.5), energy * 0.8, true);
        glow(x * r, y * r, 6, energy, true);
      }
    }
    // A thin horizontal diffraction spike links the initial spark and final burst.
    if (flare > 0) {
      ctx.save();
      ctx.scale(1, 0.014);
      glow(0, 0, size * 3.3, flare, true);
      ctx.restore();
    }
    glow(0, 0, size * (0.22 + 1.42 * flare), flare, true);
    glow(0, 0, 10 + flare * 20, 1 - phase(t, 0.52, 0.95), true);

    const reveal = phase(t, 0.62, 1.23);
    const collapse = phase(t, 2.04, 2.41);
    signature.style.opacity = String(reveal * (1 - collapse));
    signature.style.transform = `scale(${0.62 + reveal * 0.32 + 0.03 * t - 0.64 * collapse})`;
    if (open > 0) {
      // Cut the centre out of the canvas. The real page animates underneath.
      if (root.dataset.boot === "loading") root.dataset.boot = "ready";
      const aperture = radius * 0.97 * burst;
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 1;
      const cut = ctx.createRadialGradient(
        0,
        0,
        aperture * 0.91,
        0,
        0,
        aperture,
      );
      cut.addColorStop(0, "black");
      cut.addColorStop(1, "transparent");
      ctx.fillStyle = cut;
      ctx.fillRect(-aperture, -aperture, 2 * aperture, 2 * aperture);
    }
  };
  // Exercise the ring, flares and logo before starting the visible timeline.
  // An empty canvas misses the GPU's first use of these paths on a cold load.
  let steady = 0;
  try {
    for (const time of [480, 1340]) {
      if (!loader.isConnected) return;
      render(time);
      last = await new Promise<number>(requestAnimationFrame);
    }
    while (steady < 5 && last - first < 1450 && loader.isConnected) {
      const now = await new Promise<number>(requestAnimationFrame);
      steady = now > last && now - last < 32 ? steady + 1 : 0;
      last = now;
    }
    if (!loader.isConnected) return;
  } catch {
    return finish();
  }
  // Ignore isolated stalls. On sustained slow frames, lower only the canvas
  // resolution and strand count once, keeping the DOM logo at native resolution.
  let slowFrames = 0;
  let smoothStreak = 0;
  let elapsed = 0;
  let previous: number | undefined;
  let warmed = false;
  const tick = (now: number) => {
    const dt = now - (previous ?? now);
    elapsed += Math.min(elapsed < 1280 ? 33 : 60, dt);
    previous = now;
    if (!loader.isConnected || elapsed >= 3240) return finish();
    try {
      if (!light && elapsed < 2380) {
        slowFrames = dt > 24 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
        if (slowFrames >= 4) {
          useLightMode();
          resize();
        }
      }
      if (elapsed > 0) {
        smoothStreak = dt <= 24 ? smoothStreak + 1 : dt > 28 ? 0 : smoothStreak;
      }
      render(elapsed);
      if (elapsed === 0) {
        loader.classList.add("running");
        loader.dataset.stage = "running";
      } else if (!warmed && smoothStreak >= 6 && elapsed >= 1280 && elapsed < 2150) {
        warmed = true;
        loader.dataset.stage = "warm";
      }
      frame = requestAnimationFrame(tick);
    } catch {
      finish();
    }
  };
  frame = requestAnimationFrame(tick);
}
