import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  from: vi.fn(),
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
  revalidatePath: vi.fn(),
  select: vi.fn(),
  selectEq: vi.fn(),
  update: vi.fn(),
  updateEq: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));

import { saveProfileCenter } from "./actions";

const INPUT = {
  display_name: "Student",
  school_year: 9,
  timezone: "America/Los_Angeles",
  learning_hurdle: null,
  study_schedule_preference: null,
  consent_ai: false,
} as const;

function currentProfile(overrides: Record<string, unknown> = {}) {
  return {
    user_id: "student-1",
    age_bracket: "13_to_17",
    consent_ai: false,
    teen_guardian_permission_attested_at: null,
    teen_guardian_permission_policy_version: null,
    teen_guardian_permission_source: null,
    teen_guardian_permission_withdrawn_at: null,
    ...overrides,
  };
}

describe("saveProfileCenter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "student-1" } } });
    mocks.maybeSingle.mockResolvedValue({ data: currentProfile(), error: null });
    mocks.selectEq.mockReturnValue({ maybeSingle: mocks.maybeSingle });
    mocks.select.mockReturnValue({ eq: mocks.selectEq });
    mocks.updateEq.mockResolvedValue({ error: null });
    mocks.update.mockReturnValue({ eq: mocks.updateEq });
    mocks.from.mockReturnValue({ select: mocks.select, update: mocks.update });
    mocks.createClient.mockResolvedValue({
      auth: { getUser: mocks.getUser },
      from: mocks.from,
    });
  });

  it("leaves both choices untouched on an unrelated profile edit", async () => {
    const { consent_ai: _unchanged, ...profileEdit } = INPUT;
    expect(await saveProfileCenter(profileEdit)).toMatchObject({ ok: true });
    expect(mocks.update).toHaveBeenCalledWith(profileEdit);
  });

  it("does not silently authorize a teen from AI consent alone", async () => {
    expect(await saveProfileCenter({ ...INPUT, consent_ai: true })).toMatchObject({ ok: false });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("keeps a withdrawal in place until an organizer has reviewed renewal", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: currentProfile({
      teen_guardian_permission_attested_at: "2024-01-01T00:00:00Z",
      teen_guardian_permission_policy_version: "teen_openai_beta_v1",
      teen_guardian_permission_source: "signup_attestation",
      teen_guardian_permission_withdrawn_at: "2024-01-02T00:00:00Z",
    }), error: null });
    const result = await saveProfileCenter({ ...INPUT, guardianPermissionChange: "attest" });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("organizer");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("records an explicit permission change separately from AI consent", async () => {
    await saveProfileCenter({ ...INPUT, guardianPermissionChange: "attest" });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      consent_ai: false,
      teen_guardian_permission_attested_at: expect.any(String),
      teen_guardian_permission_policy_version: "teen_openai_beta_v1",
      teen_guardian_permission_source: "profile_center_attestation",
      teen_guardian_permission_withdrawn_at: null,
    }));
    expect(mocks.update.mock.calls[0][0]).not.toHaveProperty("guardianPermissionChange");
  });

  it("saves renewed permission separately from a fresh coaching opt-in", async () => {
    await saveProfileCenter({ ...INPUT, consent_ai: true, guardianPermissionChange: "attest" });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      consent_ai: false, teen_guardian_permission_withdrawn_at: null,
    }));
  });

  it("withdrawal disables coaching even when a stale client sends true", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: currentProfile({
      teen_guardian_permission_attested_at: "2024-01-01T00:00:00Z",
      teen_guardian_permission_policy_version: "teen_openai_beta_v1",
      teen_guardian_permission_source: "signup_attestation",
      teen_guardian_permission_withdrawn_at: null,
    }), error: null });
    await saveProfileCenter({ ...INPUT, consent_ai: true, guardianPermissionChange: "withdraw" });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      consent_ai: false, teen_guardian_permission_withdrawn_at: expect.any(String),
    }));
  });

  it("lets a teen with existing permission enable AI", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: currentProfile({
      teen_guardian_permission_attested_at: "2024-01-01T00:00:00Z",
      teen_guardian_permission_policy_version: "teen_openai_beta_v1",
      teen_guardian_permission_source: "signup_attestation",
      teen_guardian_permission_withdrawn_at: null,
    }), error: null });
    const result = await saveProfileCenter({
      ...INPUT,
      consent_ai: true,
    });

    expect(result).toEqual({ ok: true, message: "Settings saved." });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      consent_ai: true,
    }));
  });

  it("allows an adult to enable AI without guardian permission metadata", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: currentProfile({ age_bracket: "adult" }),
      error: null,
    });

    const result = await saveProfileCenter({ ...INPUT, consent_ai: true });

    expect(result).toEqual({ ok: true, message: "Settings saved." });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ consent_ai: true }));
    expect(mocks.update.mock.calls[0]?.[0]).not.toHaveProperty(
      "teen_guardian_permission_attested_at",
    );
  });

  it("keeps an under-13 profile blocked", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: currentProfile({ age_bracket: "under_13" }),
      error: null,
    });

    await expect(saveProfileCenter({
      ...INPUT,
      consent_ai: true,
    })).resolves.toEqual({
      ok: false,
      message: "Tutoring Academy accounts are not available for students under 13.",
    });
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
