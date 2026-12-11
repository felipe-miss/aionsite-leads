import type { NextRequest } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { fail, ok } from "@/lib/api";
import { parseContactFormInput, recordContactFormSubmission } from "@/lib/contact-form-intake";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 12_000;

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

// Dedicated secret shared only with the AionSite site, so it cannot reach other APIs.
function isAuthorized(request: NextRequest, secret: string) {
  const received = request.headers.get("authorization") || "";
  return timingSafeEqual(digest(received), digest(`Bearer ${secret}`));
}

export async function POST(request: NextRequest) {
  const secret = process.env.CONTACT_FORM_SECRET?.trim();
  if (!secret) {
    return fail("CONTACT_FORM_SECRET_MISSING", "CONTACT_FORM_SECRET no está configurada.", 503);
  }
  if (!isAuthorized(request, secret)) {
    return fail("UNAUTHORIZED", "Authorization bearer invalido o ausente.", 401);
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
    return fail("BODY_TOO_LARGE", "Cuerpo demasiado grande.", 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("INVALID_BODY", "Cuerpo inválido.", 400);
  }

  const input = parseContactFormInput(body);
  if (typeof input === "string") {
    return fail("INVALID_BODY", input, 400);
  }

  const result = await recordContactFormSubmission(input);
  return ok(result);
}
