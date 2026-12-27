import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
const reader = document.querySelector<HTMLDialogElement>("#resume-reader")!;
const pane = reader.querySelector<HTMLElement>(".reading-pane")!;
const paper = reader.querySelector<HTMLElement>(".paper")!;
const status = reader.querySelector<HTMLElement>(".reader-status")!;
const file = reader.dataset.file!;
const button = (key: string) =>
  reader.querySelector<HTMLButtonElement>("[data-" + key + "]")!;
const isEs = () => document.documentElement.lang === "es";

let doc: Promise<PDFDocumentProxy> | undefined;
let totalPages = 1;
let currentPage = 1;
let zoom = 1;
let generation = 0;
let lastWidth = 0;

function syncControls() {
  reader.querySelector("[data-page]")!.textContent =
    currentPage + " / " + totalPages;
  reader.querySelector("[data-zoom]")!.textContent =
    Math.round(zoom * 100) + "%";
  button("prev-page").disabled = currentPage <= 1;
  button("next-page").disabled = currentPage >= totalPages;
  button("zoom-out").disabled = zoom <= 0.75;
  button("zoom-in").disabled = zoom >= 2.5;
}

function updateCurrentPageFromScroll() {
  const sheets = Array.from(paper.querySelectorAll<HTMLElement>(".pdf-page"));
  if (!sheets.length) return;
  const pivot = pane.scrollTop + pane.clientHeight * 0.35;
  let active = 1;
  for (let i = 0; i < sheets.length; i++) {
    if (sheets[i].offsetTop <= pivot) active = i + 1;
  }
  if (active !== currentPage) {
    currentPage = active;
    syncControls();
  }
}

async function drawAllPages() {
  if (!reader.open) return;
  const version = ++generation;
  try {
    if (!doc) {
      status.textContent = isEs() ? "Abriendo PDF…" : "Opening PDF…";
      doc = import("pdfjs-dist").then((pdf) => {
        pdf.GlobalWorkerOptions.workerSrc = workerUrl;
        return pdf.getDocument({ url: file }).promise;
      });
    }
    const pdf = await doc;
    if (version !== generation) return;
    totalPages = pdf.numPages;

    const horizontalPad = window.innerWidth <= 640 ? 12 : 32;
    const available = Math.max(150, pane.clientWidth - horizontalPad);
    const ratio = Math.min(Math.max(devicePixelRatio || 1, 2), 3);

    const rendered: HTMLElement[] = [];
    for (let num = 1; num <= pdf.numPages; num++) {
      const page = await pdf.getPage(num);
      if (version !== generation) return;
      const original = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: (available / original.width) * zoom,
      });

      const sheet = document.createElement("div");
      sheet.className = "pdf-page";
      sheet.dataset.pageNum = String(num);

      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width * ratio);
      canvas.height = Math.ceil(viewport.height * ratio);
      canvas.style.width = viewport.width + "px";
      canvas.style.height = viewport.height + "px";

      await page.render({
        canvas,
        viewport,
        transform: [ratio, 0, 0, ratio, 0, 0],
      }).promise;
      if (version !== generation) return;

      const [text, annotations] = await Promise.all([
        page.getTextContent(),
        page.getAnnotations(),
      ]);
      if (version !== generation) return;

      canvas.setAttribute("role", "img");
      canvas.setAttribute(
        "aria-label",
        text.items.map((item) => ("str" in item ? item.str : "")).join(" "),
      );
      sheet.append(canvas);

      for (const a of annotations) {
        if (!a.url || !/^(https?:|mailto:|tel:)/i.test(a.url)) continue;
        const [x, y] = viewport.convertToViewportPoint(a.rect[0], a.rect[1]);
        const [x2, y2] = viewport.convertToViewportPoint(a.rect[2], a.rect[3]);
        const link = document.createElement("a");
        link.href = a.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("aria-label", a.url);
        Object.assign(link.style, {
          left: Math.min(x, x2) + "px",
          top: Math.min(y, y2) + "px",
          width: Math.abs(x2 - x) + "px",
          height: Math.abs(y2 - y) + "px",
        });
        sheet.append(link);
      }
      rendered.push(sheet);
    }

    if (version !== generation) return;
    paper.replaceChildren(...rendered);
    status.textContent = "";
    syncControls();
    updateCurrentPageFromScroll();
  } catch {
    if (version !== generation) return;
    doc = undefined;
    status.textContent = isEs()
      ? "No se pudo cargar la vista. "
      : "The preview could not load. ";
    const a = document.createElement("a");
    a.href = file;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = isEs() ? "Abrir PDF" : "Open PDF";
    status.append(a);
  }
}

function scrollToPage(target: number) {
  const clamped = Math.max(1, Math.min(totalPages, target));
  const sheet = paper.querySelector<HTMLElement>(`.pdf-page[data-page-num="${clamped}"]`);
  if (!sheet) return;
  currentPage = clamped;
  syncControls();
  sheet.scrollIntoView({ behavior: "smooth", block: "start" });
}

button("prev-page").onclick = () => scrollToPage(currentPage - 1);
button("next-page").onclick = () => scrollToPage(currentPage + 1);

for (const [key, delta] of [
  ["zoom-out", -0.25],
  ["zoom-in", 0.25],
] as const) {
  button(key).onclick = () => {
    zoom = Math.max(0.75, Math.min(2.5, zoom + delta));
    void drawAllPages();
  };
}

button("zoom-reset").onclick = () => {
  if (zoom === 1) return;
  zoom = 1;
  pane.scrollTo(0, 0);
  void drawAllPages();
};

pane.addEventListener("scroll", updateCurrentPageFromScroll, { passive: true });

document
  .querySelectorAll<HTMLAnchorElement>("[data-open-resume]")
  .forEach((a) =>
    a.addEventListener("click", (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      reader.showModal();
      currentPage = 1;
      zoom = 1;
      pane.scrollTo(0, 0);
      void drawAllPages();
    }),
  );

reader.addEventListener("close", () => {
  generation++;
});

reader.addEventListener("click", (e) => {
  if (e.target === reader) reader.close();
});

new ResizeObserver(() => {
  if (reader.open && lastWidth !== pane.clientWidth) {
    lastWidth = pane.clientWidth;
    void drawAllPages();
  }
}).observe(pane);
