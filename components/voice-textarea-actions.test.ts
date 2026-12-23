import { expect, it, vi } from "vitest";
import { transcribeVoiceBlob } from "./voice-textarea-actions";

const mocks = vi.hoisted(() => ({
  eligibility: vi.fn(),
  upload: vi.fn(),
  invoke: vi.fn(),
}));
vi.mock("@/lib/assignment-help/study-buddy-eligibility", () => ({ studyBuddyEligibility: mocks.eligibility }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    storage: { from: () => ({ upload: mocks.upload }) },
    functions: { invoke: mocks.invoke },
  }),
}));

it("rechecks coaching permission before uploading even if the recording began while allowed", async () => {
  mocks.eligibility.mockResolvedValue({ ok: false, status: 403, error: "Coaching is off." });
  const data = new FormData();
  data.set("assignmentId", "task");
  data.set("audio", new Blob(["synthetic"]), "audio.webm");
  expect(await transcribeVoiceBlob(data)).toEqual({ ok: false, error: "Coaching is off." });
  expect(mocks.eligibility).toHaveBeenCalledWith(expect.anything(), { ownerId: "owner", assignmentId: "task", classId: null });
  expect(mocks.upload).not.toHaveBeenCalled();
  expect(mocks.invoke).not.toHaveBeenCalled();
});
