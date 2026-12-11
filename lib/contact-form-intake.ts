import { getPrismaClient } from "@/lib/db";
import { normalizeEmail, normalizeName, normalizeWhitespace } from "@/lib/normalizers";

// Inbound messages from the aionsite.com.mx contact form. Marking the prospect as
// "replied" takes it out of every automated email/WhatsApp flow (they only pick
// "ready", "contacted" or "followup"), so nobody cold-pitches someone who wrote first.
export const CONTACT_FORM_SOURCE = "aionsite-contact-form";
export const CONTACT_FORM_EVENT = "contact_form_received";

const MAX_NAME = 100;
const MAX_EMAIL = 254;
const MAX_MESSAGE = 5000;
const MAX_PAGE = 300;
const KEEP_STATUSES = new Set(["closed"]);

export type ContactFormInput = { name: string; email: string; message: string; page?: string };

export function parseContactFormInput(body: unknown): ContactFormInput | string {
  if (!body || typeof body !== "object") return "Cuerpo inválido.";
  const { name, email, message, page } = body as Record<string, unknown>;

  if (typeof name !== "string" || !name.trim() || name.length > MAX_NAME) return "Nombre inválido.";
  if (
    typeof email !== "string" ||
    email.length > MAX_EMAIL ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ) {
    return "Correo inválido.";
  }
  if (typeof message !== "string" || !message.trim() || message.length > MAX_MESSAGE) return "Mensaje inválido.";
  if (page !== undefined && (typeof page !== "string" || page.length > MAX_PAGE)) return "Página inválida.";

  return {
    name: normalizeWhitespace(name),
    email: email.trim(),
    message: message.trim(),
    ...(page ? { page: page.trim() } : {}),
  };
}

type IntakeDb = {
  prospect: {
    findFirst(args: unknown): Promise<{ id: string; status: string } | null>;
    update(args: unknown): Promise<{ id: string }>;
    create(args: unknown): Promise<{ id: string }>;
  };
};

export async function recordContactFormSubmission(
  input: ContactFormInput,
  now: Date = new Date(),
  db: IntakeDb = getPrismaClient() as unknown as IntakeDb
): Promise<{ prospectId: string; created: boolean }> {
  const normalizedEmail = normalizeEmail(input.email);
  const event = {
    eventType: CONTACT_FORM_EVENT,
    metadata: { name: input.name, message: input.message, page: input.page ?? null },
    createdAt: now,
  };

  const existing = await db.prospect.findFirst({
    where: { normalizedEmail },
    orderBy: { updatedAt: "desc" },
    select: { id: true, status: true },
  });

  if (existing) {
    const keepStatus = KEEP_STATUSES.has(existing.status);
    await db.prospect.update({
      where: { id: existing.id },
      data: {
        ...(keepStatus ? {} : { status: "replied" }),
        hotLead: true,
        responseCategory: "contact_form",
        nextAction: "Responder mensaje del formulario de contacto",
        scheduledSendAt: null,
        lastCheckedAt: now,
        contactEvents: { create: event },
      },
      select: { id: true },
    });
    return { prospectId: existing.id, created: false };
  }

  const created = await db.prospect.create({
    data: {
      name: input.name,
      normalizedName: normalizeName(input.name),
      contactName: input.name,
      city: "",
      email: input.email,
      normalizedEmail,
      type: "inbound",
      status: "replied",
      source: CONTACT_FORM_SOURCE,
      hotLead: true,
      responseCategory: "contact_form",
      nextAction: "Responder mensaje del formulario de contacto",
      createdAt: now,
      lastCheckedAt: now,
      contactEvents: { create: event },
    },
    select: { id: true },
  });
  return { prospectId: created.id, created: true };
}
