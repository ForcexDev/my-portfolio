interface EmailAddress {
  email: string;
  name?: string;
}

interface EmailSendPayload {
  from: string | EmailAddress;
  to: string | EmailAddress | Array<string | EmailAddress>;
  replyTo?: string | EmailAddress;
  subject: string;
  text: string;
  html?: string;
}

interface SendEmailBinding {
  send(message: EmailSendPayload): Promise<{ messageId?: string }>;
}

interface AssetsBinding {
  fetch(input: Request | URL | string, init?: RequestInit): Promise<Response>;
}

interface Env {
  ASSETS: AssetsBinding;
  EMAIL?: SendEmailBinding;
  CONTACT_TO?: string;
  CONTACT_FROM?: string;
}

const ALLOWED_ORIGINS = new Set([
  "https://forcex.dev",
  "https://www.forcex.dev",
  "http://localhost:4321",
  "http://127.0.0.1:4321",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHeaderLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

async function handleMediaRange(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  const assetUrl = new URL(request.url);
  const rangeHeader = request.headers.get("Range");

  // No Range requested (or HEAD probe): serve directly with Accept-Ranges advertised
  if (!rangeHeader || request.method === "HEAD") {
    const assetRes = await env.ASSETS.fetch(
      new Request(assetUrl.toString(), { method: request.method }),
    );
    if (!assetRes.ok) return assetRes;
    const headers = new Headers(assetRes.headers);
    headers.set("Accept-Ranges", "bytes");
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(request.method === "HEAD" ? null : assetRes.body, {
      status: assetRes.status,
      headers,
    });
  }

  const assetRes = await env.ASSETS.fetch(
    new Request(assetUrl.toString(), { method: "GET" }),
  );
  if (!assetRes.ok) return assetRes;

  const buf = await assetRes.arrayBuffer();
  const total = buf.byteLength;

  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match || (match[1] === "" && match[2] === "")) {
    return new Response(null, {
      status: 416,
      headers: {
        "Content-Range": `bytes */${total}`,
        "Accept-Ranges": "bytes",
      },
    });
  }

  let start: number;
  let end: number;
  if (match[1] === "") {
    const suffix = Number(match[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${total}`, "Accept-Ranges": "bytes" },
      });
    }
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? total - 1 : Math.min(Number(match[2]), total - 1);
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= total ||
    start > end
  ) {
    return new Response(null, {
      status: 416,
      headers: {
        "Content-Range": `bytes */${total}`,
        "Accept-Ranges": "bytes",
      },
    });
  }

  const chunk = new Uint8Array(buf, start, end - start + 1);
  const headers = new Headers(assetRes.headers);
  headers.delete("Content-Encoding");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Range", `bytes ${start}-${end}/${total}`);
  headers.set("Content-Length", String(chunk.byteLength));
  headers.set("X-Content-Type-Options", "nosniff");

  return new Response(chunk, { status: 206, headers });
}

async function handleContact(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  const origin = request.headers.get("Origin");
  if (origin && !ALLOWED_ORIGINS.has(origin) && !origin.endsWith(".workers.dev")) {
    return json({ ok: false, error: "Forbidden origin" }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Invalid JSON payload" }, 400);
  }

  // Silent honeypot drop for simple spam bots
  const honeypot = typeof body.website === "string" ? body.website.trim() : "";
  if (honeypot.length > 0) {
    return json({ ok: true });
  }

  const name = sanitizeHeaderLine(String(body.from_name ?? "")).slice(0, 120);
  const email = sanitizeHeaderLine(String(body.from_email ?? "")).slice(0, 180);
  const subject = sanitizeHeaderLine(String(body.subject ?? "")).slice(0, 160);
  const message = String(body.message ?? "").trim().slice(0, 4000);

  if (!name || !EMAIL_RE.test(email) || !subject || message.length < 3) {
    return json({ ok: false, error: "Invalid fields" }, 400);
  }

  if (!env.EMAIL || !env.CONTACT_TO) {
    return json({ ok: false, error: "Email service not configured" }, 503);
  }

  const fromEmail = env.CONTACT_FROM || "contacto@forcex.dev";
  const textBody = [
    `Nuevo mensaje desde forcex.dev`,
    ``,
    `Nombre: ${name}`,
    `Correo: ${email}`,
    `Asunto: ${subject}`,
    ``,
    `Mensaje:`,
    message,
  ].join("\n");

  const htmlBody = `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#071122;color:#eaf4ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
    <div style="max-width:600px;margin:0 auto;background:#0d1a2e;border:1px solid #233c5d;border-radius:12px;padding:24px;">
      <p style="margin:0 0 12px;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#94cdff;">forcex.dev · Nuevo contacto</p>
      <h2 style="margin:0 0 16px;font-size:20px;color:#ffffff;">${escapeHtml(subject)}</h2>
      <p style="margin:0 0 6px;font-size:14px;color:#cfe2f7;"><strong>De:</strong> ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;</p>
      <hr style="border:0;border-top:1px solid #233c5d;margin:16px 0;" />
      <p style="margin:0;font-size:15px;line-height:1.6;white-space:pre-wrap;color:#eaf4ff;">${escapeHtml(message)}</p>
    </div>
  </body>
</html>`;

  try {
    await env.EMAIL.send({
      from: { email: fromEmail, name: "Portafolio ForcexDev" },
      to: env.CONTACT_TO,
      replyTo: { email, name },
      subject: `[forcex.dev] ${subject}`,
      text: textBody,
      html: htmlBody,
    });
    return json({ ok: true });
  } catch (err) {
    console.error("Email send failed:", err);
    return json({ ok: false, error: "Delivery failed" }, 502);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/contact") {
      return handleContact(request, env);
    }

    if (
      (pathname.startsWith("/media/") && pathname.endsWith(".mp4")) ||
      pathname.startsWith("/assets/audio/")
    ) {
      return handleMediaRange(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};
