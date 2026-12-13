import { introDone } from "./intro-ready";

type Draw = (progress: number) => void;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));

// Java-EDA / Codigos / AyudantiaPresolemne / BubblesortRondas.java
function sorting(root: HTMLElement, choice: number): Draw {
  const bars = [...root.querySelectorAll<HTMLElement>("[data-val]")];
  const counter = root.querySelector("[data-swaps]")!;
  const passes = root.querySelector("[data-rounds]")!;
  const order = bars.map((_, i) => i);
  const value = (id: number) => Number(bars[id].dataset.val);
  if (choice)
    order.sort((a, b) => (choice === 1 ? 1 : -1) * (value(a) - value(b)));
  root.querySelector("[data-values]")!.textContent = order
    .map(value)
    .join("  ");
  const frames = [{ ids: order.slice(), round: 0 }];
  for (let i = 0; i < order.length - 1; i++) {
    let changed = false;
    for (let j = 0; j < order.length - i - 1; j++) {
      if (value(order[j]) <= value(order[j + 1])) continue;
      [order[j], order[j + 1]] = [order[j + 1], order[j]];
      frames.push({ ids: order.slice(), round: i + 1 });
      changed = true;
    }
    if (!changed) {
      frames.at(-1)!.round = i + 1;
      break;
    }
  }
  return (t) => {
    const step = clamp(t * 1.05) * (frames.length - 1);
    const index = Math.floor(step);
    const current = frames[index];
    const next = frames[index + 1] || current;
    counter.textContent = String(index);
    passes.textContent = String(current.round);
    current.ids.forEach((id, x) => {
      const dx = next.ids.indexOf(id) - x;
      const k = smooth(step - index);
      bars[id].style.left = ((x + dx * k) * 100) / order.length + "%";
      bars[id].style.filter = dx ? "brightness(1.5)" : "";
      bars[id].style.transform =
        dx > 0 ? `translateY(${-9 * Math.sin(k * Math.PI)}px)` : "";
    });
  };
}

function bicycle(root: HTMLElement, manual: boolean): Draw {
  const part = (name: string) =>
    root.querySelector<SVGElement>("[data-" + name + "]")!;
  const [
    car,
    road,
    crank,
    leg,
    back,
    shorts,
    shoe,
    signal,
    alarm,
    torso,
    head,
    arm,
  ] = [
    "car",
    "road",
    "crank",
    "leg",
    "leg-back",
    "shorts",
    "shoe",
    "signal",
    "alert",
    "torso",
    "head",
    "arm",
  ].map(part);
  const wheels = [...root.querySelectorAll("[data-spokes]")];
  const rims = [...root.querySelectorAll("[data-rim]")];
  const distance = root.querySelector<HTMLInputElement>("[data-distance]")!;
  const meters = root.querySelector("[data-meters]")!;
  const level = root.querySelector("[data-level]")!;
  const pedal = (angle: number, front: boolean) => {
    const x = 298 + 14 * Math.cos(angle),
      y = 154 + 14 * Math.sin(angle);
    const dx = x - 274,
      dy = y - 91;
    const length = Math.hypot(dx, dy);
    const bend = Math.sqrt(41 ** 2 - length ** 2 / 4) / length;
    const knee = `${274 + dx / 2 + dy * bend} ${91 + dy / 2 - dx * bend}`;
    (front ? leg : back).setAttribute("d", `M274 91L${knee}L${x} ${y}`);
    if (front) {
      shorts.setAttribute("d", `M274 91L${knee}`);
      shoe.setAttribute("d", `M${x - 4} ${y}l13 2`);
    }
  };
  return (t) => {
    const cm = manual ? Number(distance.value) : 380 - 290 * smooth(t / 0.88);
    if (!manual) distance.value = String(Math.round(cm / 10) * 10);
    // Same distance bands as firmware/ultraSensor.ino, in centimetres.
    const displayed = Number(distance.value);
    const strength =
      displayed <= 50
        ? 5
        : displayed <= 100
          ? 4
          : displayed <= 200
            ? 3
            : displayed <= 300
              ? 2
              : 1;
    meters.textContent =
      (displayed / 100).toLocaleString(document.documentElement.lang, {
        minimumFractionDigits: 1,
      }) + " m";
    level.textContent = String(strength);
    const angle = t * 8 * Math.PI;
    pedal(angle, true);
    pedal(angle + Math.PI, false);
    crank.setAttribute("transform", `rotate(${1440 * t} 298 154)`);
    wheels.forEach((w) => w.setAttribute("transform", `rotate(${2880 * t})`));
    rims.forEach((w) => w.setAttribute("transform", `rotate(${3370 * t})`));
    road.setAttribute("stroke-dashoffset", String(1920 * t));
    // Sensor at x=572, bumper at x=419. One SVG unit represents a centimetre.
    car.setAttribute("transform", `translate(${153 - cm} 0)`);
    const danger = smooth((300 - cm) / 180);
    const flash = 0.76 + 0.24 * Math.cos(12 * Math.PI * t);
    signal.style.opacity = String(0.3 + 0.7 * flash);
    alarm.style.opacity = String(smooth((310 - cm) / 40) * flash);
    alarm.style.filter = `drop-shadow(0 0 ${danger * 8}px #ff862e)`;
    const reaction = -11 * danger;
    torso.setAttribute("transform", `rotate(${reaction} 274 91)`);
    head.setAttribute(
      "transform",
      `rotate(${reaction} 274 91) rotate(${-9 * danger} 321 48)`,
    );
    alarm.setAttribute(
      "transform",
      `rotate(${reaction} 274 91) translate(${danger * Math.sin(t * 90)} 0)`,
    );
    arm.setAttribute(
      "d",
      `M${314 - 6 * danger} ${65 - 7 * danger}L327 ${85 - 7 * danger}L353 86`,
    );
  };
}

function network(root: HTMLElement, choice: number): Draw {
  const route = root.querySelector<SVGPathElement>("[data-route]")!;
  const tag = root.querySelector("[data-path]")!;
  const packets = [...root.querySelectorAll<SVGElement>("[data-packet]")];
  const visible = (part: string, on: boolean) =>
    (root.querySelector<SVGElement>("[data-" + part + "]")!.style.opacity = on
      ? "1"
      : "0");
  visible("break", choice !== 0);
  visible("blocked", choice !== 2);
  visible("link", choice === 0);
  visible("standby", choice === 2);
  route.setAttribute(
    "d",
    [
      "M74 99H161L302 32L444 99H509",
      "M74 99H161L302 32L357 58",
      "M74 99H161L302 165L444 99H509",
    ][choice],
  );
  route.setAttribute("stroke", choice === 1 ? "#ff9275" : "#78deff");
  tag.textContent = ["2 → 1 → 3", "2 → 1 × 3", "2 → 4 → 3"][choice];
  const length = route.getTotalLength();
  return (t) => {
    route.style.strokeDasharray = `${length * clamp(t * 1.5)} ${length}`;
    packets.forEach((packet, i) => {
      const k = clamp(t * 1.35 - i * 0.15);
      const pos = route.getPointAtLength(length * k);
      packet.setAttribute("transform", `translate(${pos.x} ${pos.y})`);
      packet.style.opacity = String(k === 1 || k === 0 ? 0 : 1);
    });
  };
}

function prepare(
  root: HTMLElement,
  choice: number,
  manual: boolean,
): [number, Draw] {
  switch (root.dataset.experiment) {
    case "memory": {
      const cells = [...root.querySelectorAll<HTMLElement>("[data-block]")];
      cells.forEach((cell) => {
        cell.classList.toggle("selected", Number(cell.dataset.gap) === choice);
        cell.classList.toggle("active", Number(cell.dataset.block) === choice);
      });
      const selected = cells.filter((c) => c.classList.contains("active"));
      cells.forEach((cell) => cell.style.removeProperty("transform"));
      return [
        520,
        (t) =>
          selected.forEach((cell, i) => {
            cell.style.transform = `scaleY(${0.84 + 0.16 * smooth((t - 0.09 * i) / 0.7)})`;
          }),
      ];
    }
    case "bike":
      return [3600, bicycle(root, manual)];
    case "sort":
      return [2800, sorting(root, choice)];
    case "network":
      return [1400, network(root, choice)];
    case "fleet": {
      const buses = [...root.querySelectorAll<SVGElement>("[data-bus]")];
      return [
        1250,
        (t) =>
          buses.forEach((bus, i) => {
            const k = 1 - (1 - clamp((t - 0.12 * i) / 0.76)) ** 3;
            bus.setAttribute(
              "transform",
              `translate(${(manual ? 20 : 190) * (k - 1)} 0)`,
            );
            bus.style.opacity = String(
              (0.25 + 0.75 * k) * (choice === i ? 1 : 0.55),
            );
          }),
      ];
    }
    default: {
      const dots = [
        ...root.querySelectorAll<SVGCircleElement>(
          `[data-panel="${choice}"] circle`,
        ),
      ];
      return [
        1100,
        (t) =>
          dots.forEach((dot, i) => {
            const k = smooth((t - (0.62 * i) / dots.length) / 0.38);
            dot.style.opacity = String(0.8 * k);
            dot.setAttribute("transform", `translate(0 ${(1 - k) * 16})`);
          }),
      ];
    }
  }
}

function mount(root: HTMLElement) {
  let frame = 0,
    seen = false,
    manual = false;
  const options = [
    ...root.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
  ];
  const kind = root.dataset.experiment;
  let draw: Draw | undefined;
  let timer = 0;
  function show(choice: number, instant = false) {
    cancelAnimationFrame(frame);
    if (options[choice]) options[choice].checked = true;
    const [duration, render] = prepare(root, choice, manual);
    draw = render;
    if (instant || reduce.matches) {
      frame = 0;
      render(1);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const t = clamp((now - start) / duration);
      render(t);
      frame = t < 1 ? requestAnimationFrame(tick) : 0;
    };
    tick(start);
  }
  function settle() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (!manual && kind === "memory") show(0, true);
    else draw?.(1);
    frame = 0;
  }
  function intro() {
    seen = true;
    const sequence =
      kind === "memory" ? [0, 1, 2, 0] : kind === "network" ? [0, 1, 2] : [0];
    let index = 0;
    const advance = () => {
      show(sequence[index++]);
      if (index < sequence.length && !reduce.matches)
        timer = window.setTimeout(advance, kind === "memory" ? 1250 : 1470);
    };
    advance();
  }
  function takeControl() {
    seen = manual = true;
    clearTimeout(timer);
  }
  root
    .querySelectorAll("input")
    .forEach((input) => input.addEventListener("pointerdown", takeControl));
  root
    .querySelectorAll("input")
    .forEach((input) => input.addEventListener("focus", takeControl));
  root.addEventListener("input", (e) => {
    takeControl();
    const input = e.target as HTMLInputElement;
    show(
      input.type === "range" ? 0 : Number(input.value),
      input.type === "range",
    );
  });
  reduce.addEventListener("change", settle);
  window.addEventListener("orbital:lang", () => {
    clearTimeout(timer);
    show(
      Math.max(
        0,
        options.findIndex((o) => o.checked),
      ),
      true,
    );
  });
  if (!("IntersectionObserver" in window)) {
    show(0, true);
    return;
  }
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.6 && !seen)
        intro();
      if (!entry.isIntersecting && seen) settle();
    },
    { threshold: [0, 0.6] },
  );
  introDone.then(() => observer.observe(root.querySelector("fieldset")!));
}
document.querySelectorAll<HTMLElement>("[data-experiment]").forEach(mount);
