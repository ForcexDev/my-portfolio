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
  const sentAt = new Intl.DateTimeFormat("es-CL", {
    timeZone: "America/Santiago",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date());
  const initial = (name.trim().charAt(0) || "?").toUpperCase();
  const replyMailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Re: ${subject}`)}`;

  const textBody = [
    `Nuevo mensaje desde forcex.dev (${sentAt} CL)`,
    ``,
    `De: ${name} <${email}>`,
    `Asunto: ${subject}`,
    ``,
    `Mensaje:`,
    message,
  ].join("\n");

  const htmlBody = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
  </head>
  <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#ffffff;border:1px solid #dbe4f0;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="background-color:#071122;padding:20px 28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="font-size:19px;font-weight:700;letter-spacing:-0.03em;color:#f4f9ff;">
                      Forcex<span style="color:#94cdff;">Dev</span>
                    </td>
                    <td align="right">
                      <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#132542;border:1px solid #26436d;color:#bfe3ff;font-size:11px;font-family:ui-monospace,Consolas,monospace;letter-spacing:0.04em;">
                        contacto@forcex.dev
                      </span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 28px 24px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:14px;">
                  <tr>
                    <td style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#2c5fbf;">
                      Nuevo mensaje
                    </td>
                    <td align="right" style="font-size:12px;color:#64748b;">
                      ${escapeHtml(sentAt)} (CL)
                    </td>
                  </tr>
                </table>
                <h1 style="margin:0 0 20px;font-size:21px;line-height:1.3;font-weight:700;color:#0f172a;letter-spacing:-0.02em;">
                  ${escapeHtml(subject)}
                </h1>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:22px;">
                  <tr>
                    <td width="44" valign="middle" style="padding:14px 0 14px 14px;">
                      <div style="width:36px;height:36px;border-radius:50%;background-color:#1e3a5f;color:#ffffff;font-size:15px;font-weight:700;line-height:36px;text-align:center;">
                        ${escapeHtml(initial)}
                      </div>
                    </td>
                    <td valign="middle" style="padding:14px 16px 14px 10px;">
                      <div style="font-size:14.5px;font-weight:600;color:#0f172a;line-height:1.3;">
                        ${escapeHtml(name)}
                      </div>
                      <div style="font-size:13px;line-height:1.4;margin-top:2px;">
                        <a href="mailto:${escapeHtml(email)}" style="color:#1a57c7;text-decoration:none;">${escapeHtml(email)}</a>
                      </div>
                    </td>
                  </tr>
                </table>
                <div style="font-size:15px;line-height:1.68;color:#1e293b;white-space:pre-wrap;padding:0 2px 24px;">${escapeHtml(message)}</div>
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="border-radius:8px;background-color:#1e3a5f;">
                      <a href="${escapeHtml(replyMailto)}" style="display:inline-block;padding:11px 20px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">
                        Responder a ${escapeHtml(name)} &rarr;
                      </a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.5;color:#64748b;">
                Enviado desde el formulario de <a href="https://forcex.dev/" style="color:#1e3a5f;text-decoration:none;font-weight:600;">forcex.dev</a> &middot; Reply-To configurado para responder directo.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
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
