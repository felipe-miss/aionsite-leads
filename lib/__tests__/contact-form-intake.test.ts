import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ getPrismaClient: () => ({}) }));

import {
  CONTACT_FORM_EVENT,
  parseContactFormInput,
  recordContactFormSubmission,
} from "@/lib/contact-form-intake";

const now = new Date("2026-12-11T18:00:00Z");
const input = { name: "  Ana   López ", email: " Ana@Example.com ", message: " Quiero una página ", page: "/servicios" };

function fakeDb(existing: { id: string; status: string } | null) {
  return {
    prospect: {
      findFirst: vi.fn(async () => existing),
      update: vi.fn(async () => ({ id: existing?.id ?? "" })),
      create: vi.fn(async () => ({ id: "new-1" })),
    },
  };
}

describe("parseContactFormInput", () => {
  it("normalizes valid input", () => {
    expect(parseContactFormInput(input)).toEqual({
      name: "Ana López",
      email: "Ana@Example.com",
      message: "Quiero una página",
      page: "/servicios",
    });
  });

  it("rejects bad email, empty message and long page", () => {
    expect(parseContactFormInput({ ...input, email: "nope" })).toBe("Correo inválido.");
    expect(parseContactFormInput({ ...input, message: "  " })).toBe("Mensaje inválido.");
    expect(parseContactFormInput({ ...input, page: "x".repeat(301) })).toBe("Página inválida.");
    expect(parseContactFormInput(null)).toBe("Cuerpo inválido.");
  });
});

describe("recordContactFormSubmission", () => {
  const parsed = parseContactFormInput(input) as Exclude<ReturnType<typeof parseContactFormInput>, string>;

  it("creates an inbound prospect that no automated flow will pick up", async () => {
    const db = fakeDb(null);
    await expect(recordContactFormSubmission(parsed, now, db)).resolves.toEqual({ prospectId: "new-1", created: true });
    const args = (db.prospect.create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0];
    expect(args.data).toMatchObject({
      normalizedEmail: "ana@example.com",
      status: "replied",
      source: "aionsite-contact-form",
      hotLead: true,
    });
    expect(args.data.contactEvents).toEqual({
      create: { eventType: CONTACT_FORM_EVENT, metadata: { name: "Ana López", message: "Quiero una página", page: "/servicios" }, createdAt: now },
    });
  });

  it("marks an existing prospect as replied and cancels any scheduled send", async () => {
    const db = fakeDb({ id: "p1", status: "ready" });
    await expect(recordContactFormSubmission(parsed, now, db)).resolves.toEqual({ prospectId: "p1", created: false });
    expect(db.prospect.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { normalizedEmail: "ana@example.com" } }));
    const args = (db.prospect.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0];
    expect(args.data).toMatchObject({ status: "replied", hotLead: true, scheduledSendAt: null });
    expect(db.prospect.create).not.toHaveBeenCalled();
  });

  it("keeps a closed client closed", async () => {
    const db = fakeDb({ id: "p2", status: "closed" });
    await recordContactFormSubmission(parsed, now, db);
    const args = (db.prospect.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0];
    expect(args.data.status).toBeUndefined();
    expect(args.data.hotLead).toBe(true);
  });
});
