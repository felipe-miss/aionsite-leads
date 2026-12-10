import { beforeEach, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
const mocks = vi.hoisted(() => ({ detail: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/prospects", () => ({ getProspectDetail: mocks.detail }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
import Page from "@/app/dashboard/prospects/[id]/page";
import { ProspectNotFoundError } from "@/lib/prospect-errors";
const context = () => ({ params: Promise.resolve({ id: "fixture" }) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.notFound.mockImplementation(() => { throw new Error("fixture-not-found-navigation"); });
});
it("uses not-found navigation only for an absent contact", async () => {
  mocks.detail.mockRejectedValue(new ProspectNotFoundError());
  await expect(Page(context())).rejects.toThrow("fixture-not-found-navigation");
  expect(mocks.notFound).toHaveBeenCalledTimes(1);
});
it("propagates persistence failures to the existing error boundary", async () => {
  const failure = new Error("synthetic persistence failure");
  mocks.detail.mockRejectedValue(failure);
  await expect(Page(context())).rejects.toBe(failure);
  expect(mocks.notFound).not.toHaveBeenCalled();
});
it("measures synthetic page failures without real persistence", async () => {
  mocks.detail.mockRejectedValue(new Error("synthetic persistence failure"));
  const start = performance.now();
  for (let i = 0; i < 100; i++) { try { await Page(context()); } catch {} }
  expect(mocks.detail).toHaveBeenCalledTimes(100);
  expect(mocks.notFound).not.toHaveBeenCalled();
  if (process.env.LEADS_PAGE_ERROR_EVIDENCE) writeFileSync(process.env.LEADS_PAGE_ERROR_EVIDENCE,
    JSON.stringify({ requests: 100, falseNotFound: mocks.notFound.mock.calls.length,
      simulatedReads: mocks.detail.mock.calls.length, realQueries: 0, elapsedMs: performance.now() - start }, null, 2));
});
