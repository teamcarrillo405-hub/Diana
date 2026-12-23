// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  clearDraft: vi.fn(),
  createClient: vi.fn(),
  push: vi.fn(),
  readDraft: vi.fn(),
  refresh: vi.fn(),
  signUp: vi.fn(),
  resend: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/onboarding/public-draft", () => ({
  clearPublicOnboardingDraft: mocks.clearDraft,
  readPublicOnboardingDraft: mocks.readDraft,
}));

import SignupPage from "./page";

function dateOfBirthYearsAgo(years: number): string {
  return `${new Date().getFullYear() - years}-01-01`;
}

function dateOfBirthTurningThirteenTomorrow(): string {
  const now = new Date();
  const date = new Date(Date.UTC(
    now.getUTCFullYear() - 13,
    now.getUTCMonth(),
    now.getUTCDate() + 1,
  ));
  return date.toISOString().slice(0, 10);
}

function fillSignup(dob: string) {
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "student@example.test" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "safe-password" },
  });
  fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: dob } });
}

function submitSignup() {
  const form = screen.getByRole("button", { name: "Create account" }).closest("form");
  if (!form) throw new Error("Signup form missing");
  fireEvent.submit(form);
}

describe("SignupPage age eligibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readDraft.mockReturnValue(null);
    mocks.signUp.mockResolvedValue({ data: { user: { id: "new-student" }, session: null }, error: null });
    mocks.createClient.mockReturnValue({ auth: { signUp: mocks.signUp, resend: mocks.resend } });
  });

  afterEach(cleanup);

  it("requires a deliberate teen permission statement and resets it if the student changes", async () => {
    render(<SignupPage />);
    fillSignup(dateOfBirthYearsAgo(15));
    const permission = screen.getByRole("checkbox", { name: /parent or guardian/ });
    expect(permission).not.toBeChecked();
    expect(permission).toHaveAccessibleDescription(/AI coaching stays off/);
    submitSignup();
    expect(mocks.signUp).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Ask a parent");
    fireEvent.click(permission);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "other@example.test" } });
    expect(permission).not.toBeChecked();
    fireEvent.click(permission);
    fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: dateOfBirthYearsAgo(16) } });
    expect(permission).not.toBeChecked();
    fireEvent.click(permission);
    submitSignup();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(mocks.signUp).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      options: expect.objectContaining({
        emailRedirectTo: window.location.origin + "/auth/callback",
        data: expect.objectContaining({
          teen_guardian_permission_attested: true,
          teen_guardian_permission_policy_version: "teen_openai_beta_v1",
          teen_guardian_permission_source: "signup_attestation",
        }),
      }),
    }));
    expect(mocks.signUp.mock.calls[0][0].options.data).not.toHaveProperty("consent_ai");
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("offers a safe next step when a reservation is unavailable", async () => {
    mocks.signUp.mockResolvedValue({ data: {}, error: { status: 403, message: "Open by invitation only. internal diagnostics" } });
    render(<SignupPage />);
    fillSignup(dateOfBirthYearsAgo(19));
    submitSignup();
    expect(await screen.findByRole("status")).toHaveTextContent("Use your invited email");
    expect(screen.getByRole("status")).not.toHaveTextContent("internal diagnostics");
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("keeps resend errors private and offers a retry instead of claiming delivery", async () => {
    mocks.resend.mockResolvedValue({ error: { status: 429, message: "private diagnostic" } });
    vi.useFakeTimers();
    try {
      render(<SignupPage />);
      fillSignup(dateOfBirthYearsAgo(20));
      await act(async () => submitSignup());
      for (let i = 0; i < 60; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Resend confirmation" })); });
      expect(mocks.resend).toHaveBeenCalledWith({
        type: "signup", email: "student@example.test",
        options: { emailRedirectTo: window.location.origin + "/auth/callback" },
      });
      expect(screen.getByRole("status")).toHaveTextContent(/confirm delivery/);
      expect(screen.getByRole("status")).not.toHaveTextContent("private diagnostic");
      expect(screen.getByRole("button", { name: /Resend available/ })).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects under-13 signup without offering the teen attestation", async () => {
    render(<SignupPage />);
    fillSignup(dateOfBirthYearsAgo(10));
    expect(screen.queryByRole("checkbox", { name: /parent or guardian/ })).not.toBeInTheDocument();

    submitSignup();

    expect(await screen.findByRole("status")).toHaveTextContent("Tutoring Academy is available to students age 13 and older.");
    expect(mocks.signUp).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: dateOfBirthYearsAgo(15) } });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /parent or guardian/ })).not.toBeChecked();
  });

  it("keeps the exact 13th-birthday boundary closed until the birthday", async () => {
    render(<SignupPage />);
    fillSignup(dateOfBirthTurningThirteenTomorrow());

    submitSignup();

    expect(await screen.findByRole("status")).toHaveTextContent("Tutoring Academy is available to students age 13 and older.");
    expect(mocks.signUp).not.toHaveBeenCalled();
  });

  it("does not collect guardian metadata for an adult", async () => {
    render(<SignupPage />);
    fillSignup(dateOfBirthYearsAgo(30));
    expect(screen.queryByRole("checkbox", { name: /parent or guardian/ })).not.toBeInTheDocument();

    submitSignup();

    await waitFor(() => expect(mocks.signUp).toHaveBeenCalledTimes(1));
    const metadata = mocks.signUp.mock.calls[0]?.[0]?.options?.data;
    expect(metadata).not.toHaveProperty("teen_guardian_permission_attested");
    expect(metadata).not.toHaveProperty("teen_guardian_permission_policy_version");
    expect(metadata).not.toHaveProperty("teen_guardian_permission_source");
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
  });

  it("opens the Lobby when signup returns an authenticated session", async () => {
    mocks.signUp.mockResolvedValue({ data: { user: { id: "new-student" }, session: { access_token: "test-session" } }, error: null });
    render(<SignupPage />);
    fillSignup(dateOfBirthYearsAgo(18));
    submitSignup();
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/dashboard"));
    expect(mocks.refresh).toHaveBeenCalled();
  });
});
