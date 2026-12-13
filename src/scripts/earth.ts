import earthlight from "./earth.frag?raw";
import { linkProgram } from "./link-program";

const vertex =
  "attribute vec2 point;void main(){gl_Position=vec4(point,0.,1.);}";

const MAP_SPECS: ReadonlyArray<readonly [string, string]> = [
  ["earth/day", "dayMap"],
  ["earth/night", "nightMap"],
  ["earth/clouds", "cloudsMap"],
  ["earth/specular", "specMap"],
];

type DecodedMap = ImageBitmap | HTMLImageElement;

const preloadedBlobs = new Map<string, Promise<Blob>[]>();

async function fetchBlob(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  return response.blob();
}

async function decodeBlob(blobPromise: Promise<Blob>, fallbackUrl: string): Promise<DecodedMap> {
  if (typeof createImageBitmap === "function") {
    try {
      const blob = await blobPromise;
      return await createImageBitmap(blob);
    } catch {
      // Some browsers support WebP in <img> but not in createImageBitmap.
    }
  }
  const img = new Image();
  img.src = fallbackUrl;
  await img.decode();
  return img;
}

/**
 * Download all four Earth texture blobs in parallel (pure network, zero CPU/GPU decode spike).
 * Safe to invoke while the intro loader is running.
 */
export function preloadEarthMaps(assetsBase: string): Promise<Blob>[] {
  let pending = preloadedBlobs.get(assetsBase);
  if (!pending) {
    pending = MAP_SPECS.map(([name]) =>
      fetchBlob(assetsBase + name + ".webp").catch((err) => {
        preloadedBlobs.delete(assetsBase);
        throw err;
      }),
    );
    preloadedBlobs.set(assetsBase, pending);
  }
  return pending;
}

export interface EarthController {
  /** Initialize WebGL and paint an initial frame. When `animate` is false, stay paused until `observe()`. */
  boot(animate?: boolean): void;
  /** Attach visibility observers and enable live animation whenever visible. */
  observe(): void;
}

export function createEarthScene(host: HTMLElement): EarthController {
  const modeValue = Number(host.dataset.mode || "0");
  const assetsBase = host.dataset.assets || "";
  const canvas = host.querySelector("canvas")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  let visible = false;
  let animateAllowed = false;
  let observing = false;
  let frame = 0;
  let phase = 0;
  let last = 0;
  let render: ((t: number) => void) | undefined;
  let initializing = false;
  let revealed = false;

  const target = [0, 0];
  const camera = [0, 0];

  function draw(now: number) {
    frame = 0;
    if (!animateAllowed || !visible || document.hidden || !render) return;
    if (last && now - last < 33 && !still.matches) {
      frame = requestAnimationFrame(draw);
      return;
    }
    if (last && !still.matches) phase += Math.min(now - last, 100) / 1000;
    last = now;
    camera.forEach(
      (v, i) => (camera[i] = still.matches ? 0 : v + (target[i] - v) * 0.1),
    );
    render(phase);
    if (!still.matches) frame = requestAnimationFrame(draw);
  }

  function wake() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!render || document.hidden) return;
    if (!animateAllowed || !visible) {
      if (!revealed) render(phase);
      return;
    }
    last = 0;
    frame = requestAnimationFrame(draw);
  }

  function revealCanvas() {
    if (revealed) return;
    revealed = true;
    // If painted while still hidden behind the opaque intro curtain, skip the
    // 400ms fade so the crisp 4K WebGL frame is already at opacity 1 when the ring opens.
    if (document.documentElement.dataset.boot === "loading") {
      canvas.style.transition = "none";
      canvas.style.opacity = "1";
      requestAnimationFrame(() => {
        canvas.style.transition = "";
      });
    } else {
      canvas.style.opacity = "1";
    }
  }

  async function init() {
    if (initializing) return;
    initializing = true;

    const blobPromises = preloadEarthMaps(assetsBase);

    try {
      const gl = canvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        depth: false,
        powerPreference: "high-performance",
      });
      if (!gl) return;

      const compile = (kind: number, source: string) => {
        const shader = gl.createShader(kind)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        return shader;
      };

      const program = gl.createProgram()!;
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, earthlight));
      if (!(await linkProgram(gl, program)) || gl.isContextLost()) return;

      gl.useProgram(program);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      const point = gl.getAttribLocation(program, "point");
      gl.enableVertexAttribArray(point);
      gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);

      const aniso =
        gl.getExtension("EXT_texture_filter_anisotropic") ||
        gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
      const maxAniso = aniso
        ? Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT))
        : 0;

      // Decode and upload one pre-fetched map per frame (only 1 decoded 4K bitmap in RAM at a time).
      for (let i = 0; i < MAP_SPECS.length; i++) {
        const [name, uniform] = MAP_SPECS[i];
        const map = await decodeBlob(
          blobPromises[i],
          assetsBase + name + ".webp",
        );
        await new Promise(requestAnimationFrame);
        const pow2 =
          (map.width & (map.width - 1)) === 0 &&
          (map.height & (map.height - 1)) === 0;
        try {
          if (gl.isContextLost()) return;
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, map);
        } finally {
          if ("close" in map) map.close();
        }
        if (pow2) {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(
            gl.TEXTURE_2D,
            gl.TEXTURE_MIN_FILTER,
            gl.LINEAR_MIPMAP_LINEAR,
          );
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          if (aniso && maxAniso) {
            gl.texParameterf(
              gl.TEXTURE_2D,
              aniso.TEXTURE_MAX_ANISOTROPY_EXT,
              maxAniso,
            );
          }
        } else {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        }
        gl.uniform1i(gl.getUniformLocation(program, uniform), i);
      }

      const res = gl.getUniformLocation(program, "resolution"),
        pointer = gl.getUniformLocation(program, "pointer"),
        time = gl.getUniformLocation(program, "time"),
        mode = gl.getUniformLocation(program, "mode");

      render = (t) => {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(res, canvas.width, canvas.height);
        gl.uniform2f(pointer, camera[0], camera[1]);
        gl.uniform1f(time, t);
        gl.uniform1f(mode, modeValue);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        revealCanvas();
      };

      const resize = () => {
        const box = host.getBoundingClientRect();
        const scale = Math.min(
          devicePixelRatio || 1,
          2,
          2560 / Math.max(1, box.width),
        );
        const nextW = Math.max(1, Math.round(box.width * scale));
        const nextH = Math.max(1, Math.round(box.height * scale));
        if (canvas.width !== nextW || canvas.height !== nextH) {
          canvas.width = nextW;
          canvas.height = nextH;
        }
        if (animateAllowed && visible) wake();
        else render?.(phase);
      };

      new ResizeObserver(resize).observe(host);
      resize();

      host.parentElement?.addEventListener("pointermove", (e) => {
        if (still.matches) return;
        const r = host.getBoundingClientRect();
        target[0] = ((e.clientX - r.left) / r.width) * 2 - 1;
        target[1] = 1 - ((e.clientY - r.top) / r.height) * 2;
      });
      canvas.addEventListener("webglcontextlost", () => {
        render = undefined;
        revealed = false;
        canvas.style.opacity = "0";
        cancelAnimationFrame(frame);
      });
      still.addEventListener("change", wake);
      document.addEventListener("visibilitychange", wake);
    } catch {
      // Keep static fallback cleanly on network or WebGL errors.
    }
  }

  function boot(animate = true) {
    if (animate) animateAllowed = true;
    void init().catch(() => {});
  }

  function observe() {
    animateAllowed = true;
    if (observing) {
      if (visible) wake();
      return;
    }
    observing = true;

    // Preload ahead of viewport when scrolling back toward the Hero.
    const preloadObserver = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        preloadObserver.disconnect();
        void init().catch(() => {});
      },
      { rootMargin: "900px 0px" },
    );
    preloadObserver.observe(host);

    // Run the animation loop strictly while visible (plus a small buffer).
    new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) {
          void init().catch(() => {});
          wake();
        } else {
          cancelAnimationFrame(frame);
          frame = 0;
        }
      },
      { rootMargin: "120px 0px" },
    ).observe(host);
  }

  return { boot, observe };
}
