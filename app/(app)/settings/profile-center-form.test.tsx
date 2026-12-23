// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProfilePrefs } from "@/lib/profile";
import { saveProfileCenter } from "./actions";
import { ProfileCenterForm } from "./profile-center-form";

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("./actions", () => ({ saveProfileCenter: vi.fn() }));

function profile(overrides: Partial<ProfilePrefs> = {}): ProfilePrefs {
  return {
    user_id: "student-1",
    display_name: "Student",
    age_bracket: "13_to_17",
    school_year: 9,
    timezone: "UTC",
    learning_hurdle: null,
    study_schedule_preference: null,
    consent_ai: false,
    teen_guardian_permission_attested_at: null,
    teen_guardian_permission_policy_version: null,
    teen_guardian_permission_source: null,
    teen_guardian_permission_withdrawn_at: null,
    ...overrides,
  } as ProfilePrefs;
}

function submitForm(container: HTMLElement) {
  const form = container.querySelector("form");
  if (!form) throw new Error("Profile form missing");
  fireEvent.submit(form);
}

describe("ProfileCenterForm AI consent controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveProfileCenter).mockResolvedValue({ ok: true, message: "Settings saved." });
  });

  afterEach(cleanup);

  it("prevents a browser from submitting personal fields in a URL before hydration", () => {
    const html = renderToStaticMarkup(<ProfileCenterForm formId="profile" profile={profile()} />);
    const root = document.createElement("div");
    root.innerHTML = html;
    expect(root.querySelector("form")).toHaveAttribute("method", "post");
    expect(root.querySelector("form")).not.toHaveAttribute("id");
    expect(root.querySelector("fieldset")).toBeDisabled();
    const live = render(<ProfileCenterForm formId="profile" profile={profile()} />);
    expect(live.container.querySelector("form")).toHaveAttribute("id", "profile");
    expect(live.container.querySelector("fieldset")).toBeEnabled();
  });

  it("asks a teen for permission before enabling AI", async () => {
    const { container } = render(<ProfileCenterForm profile={profile()} />);
    const aiConsent = screen.getByRole("checkbox", {
      name: "Allow age-appropriate AI coaching",
    });

    expect(aiConsent).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /parent or guardian/ }));
    expect(aiConsent).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Save permission first");
    submitForm(container);

    await waitFor(() => expect(saveProfileCenter).toHaveBeenCalledTimes(1));
    const [payload] = vi.mocked(saveProfileCenter).mock.calls[0];
    expect(payload.guardianPermissionChange).toBe("attest");
    expect(payload).not.toHaveProperty("consent_ai");
  });

  it("does not reinstate permission or coaching when a withdrawal arrives during editing", async () => {
    const active = profile({
      consent_ai: true,
      teen_guardian_permission_attested_at: "2024-01-01T00:00:00Z",
      teen_guardian_permission_policy_version: "teen_openai_beta_v1",
      teen_guardian_permission_source: "signup_attestation",
    });
    const { container, rerender } = render(<ProfileCenterForm profile={active} />);
    const permission = screen.getByRole("checkbox", { name: /parent or guardian/ });
    const coaching = screen.getByRole("checkbox", { name: /AI coaching/ });
    expect(permission).toBeChecked();
    expect(coaching).toBeChecked();
    fireEvent.change(screen.getByRole("textbox", { name: "Display name" }), { target: { value: "New name" } });
    rerender(<ProfileCenterForm profile={{
      ...active,
      consent_ai: false,
      teen_guardian_permission_withdrawn_at: "2024-01-02T00:00:00Z",
    }} />);
    expect(permission).not.toBeChecked();
    expect(permission).toBeDisabled();
    expect(permission).toHaveAccessibleDescription(/organizer to review/);
    expect(coaching).toBeDisabled();
    expect(coaching).not.toBeChecked();
    submitForm(container);
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce());
    const [payload] = vi.mocked(saveProfileCenter).mock.calls[0];
    expect(payload.display_name).toBe("New name");
    expect(payload).not.toHaveProperty("consent_ai");
    expect(payload).not.toHaveProperty("guardianPermissionChange");
  });

  it("leaves adult AI consent independent from age", () => {
    render(<ProfileCenterForm profile={profile({ age_bracket: "adult" })} />);
    expect(screen.queryByText(/13\+ Tutoring Academy AI beta/i)).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Allow age-appropriate AI coaching" }))
      .toBeEnabled();
  });
});

it("keeps a read-only profile disabled and ignores a forced submit", () => {
  vi.clearAllMocks();
  const { container, unmount } = render(<ProfileCenterForm profile={profile()} readOnly />);
  expect(screen.getByRole("textbox", { name: "Display name" })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Allow age-appropriate AI coaching" })).toBeDisabled();
  submitForm(container);
  expect(saveProfileCenter).not.toHaveBeenCalled();
  expect(mocks.refresh).not.toHaveBeenCalled();
  unmount();
});
