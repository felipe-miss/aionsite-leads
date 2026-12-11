import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { record } = vi.hoisted(() => ({ record: vi.fn(async (_input: unknown) => ({ prospectId: "p1", created: true })) }));
vi.mock("@/lib/contact-form-intake", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/contact-form-intake")>()),
  recordContactFormSubmission: record,
}));
vi.mock("@/lib/db", () => ({ getPrismaClient: () => ({}) }));

import { POST } from "@/app/api/integrations/contact-form/route";

const body = JSON.stringify({ name: "Ana", email: "ana@example.com", message: "Hola" });
const req = (auth?: string, payload = body) =>
  new NextRequest("http://localhost/api/integrations/contact-form", {
    method: "POST",
    headers: auth ? { authorization: auth } : {},
    body: payload,
  });

describe("POST /api/integrations/contact-form", () => {
  beforeEach(() => {
    process.env.CONTACT_FORM_SECRET = "s3cret";
    record.mockClear();
  });
  afterEach(() => {
    delete process.env.CONTACT_FORM_SECRET;
  });

  it("returns 503 when the secret is not configured", async () => {
    delete process.env.CONTACT_FORM_SECRET;
    expect((await POST(req("Bearer s3cret"))).status).toBe(503);
  });

  it("rejects a missing or wrong bearer", async () => {
    expect((await POST(req())).status).toBe(401);
    expect((await POST(req("Bearer nope"))).status).toBe(401);
    expect(record).not.toHaveBeenCalled();
  });

  it("rejects invalid bodies", async () => {
    expect((await POST(req("Bearer s3cret", "{bad"))).status).toBe(400);
    expect((await POST(req("Bearer s3cret", JSON.stringify({ name: "A" })))).status).toBe(400);
    expect((await POST(req("Bearer s3cret", "x".repeat(13_000)))).status).toBe(413);
  });

  it("records a valid submission", async () => {
    const res = await POST(req("Bearer s3cret"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, prospectId: "p1", created: true });
    expect(record).toHaveBeenCalledWith({ name: "Ana", email: "ana@example.com", message: "Hola" });
  });
});
