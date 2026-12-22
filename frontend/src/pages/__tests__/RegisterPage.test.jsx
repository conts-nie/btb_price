import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RegisterPage } from "../RegisterPage";

const mockStartRegistration = vi.fn();
const mockConfirmRegistration = vi.fn();
const mockGetRegistrationStatus = vi.fn();
const mockCancelRegistration = vi.fn();

let mockAuthState = {
  isAuthenticated: false,
  loading: false,
  startRegistration: (...args) => mockStartRegistration(...args),
  confirmRegistration: (...args) => mockConfirmRegistration(...args),
};

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockAuthState,
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({ lang: "en" }),
}));

vi.mock("@/api/auth", () => ({
  getRegistrationStatus: (...args) => mockGetRegistrationStatus(...args),
  cancelRegistration: (...args) => mockCancelRegistration(...args),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

function renderRegister(initialEntries = ["/register"]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/profile" element={<div data-testid="profile-route">Profile</div>} />
        <Route path="/submit" element={<div data-testid="submit-route">Submit</div>} />
        <Route path="/login" element={<div data-testid="login-route">Login</div>} />
      </Routes>
    </MemoryRouter>
  );
}

const makeVerifyPayload = (overrides = {}) => ({
  step: "verify",
  pending_phone: "+85512345678",
  bot_ready: true,
  bot_link: "https://t.me/btb_test_bot?start=abc123",
  has_active_verification: true,
  code_sent: false,
  expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  ttl_minutes: 10,
  dev_mode: true,
  ...overrides,
});

async function fillStep1(user, overrides = {}) {
  const values = {
    username: "  sokha  ",
    phone: " 012 345 678 ",
    email: " sokha@example.com ",
    password: "Str0ng-pass-123",
    confirmPassword: "Str0ng-pass-123",
    ...overrides,
  };
  await user.type(screen.getByLabelText("auth.username"), values.username);
  await user.type(screen.getByLabelText("auth.phone"), values.phone);
  if (values.email) {
    await user.type(screen.getByLabelText("auth.emailOptional"), values.email);
  }
  await user.type(screen.getByLabelText("auth.password"), values.password);
  await user.type(screen.getByLabelText("auth.confirmPassword"), values.confirmPassword);
}

describe("RegisterPage 2-step wizard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = {
      isAuthenticated: false,
      loading: false,
      startRegistration: (...args) => mockStartRegistration(...args),
      confirmRegistration: (...args) => mockConfirmRegistration(...args),
    };
    mockGetRegistrationStatus.mockResolvedValue({ step: "details" });
    mockCancelRegistration.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("submits trimmed values on step 1 and shows API field errors", async () => {
    mockStartRegistration.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          username: ["A user with that username already exists."],
          phone: ["This phone number is already linked to another account."],
        },
      },
    });

    const user = userEvent.setup();
    renderRegister();
    await fillStep1(user);
    await user.click(screen.getByRole("button", { name: /auth\.continueVerify/ }));

    await waitFor(() =>
      expect(mockStartRegistration).toHaveBeenCalledWith({
        username: "sokha",
        phone: "012 345 678",
        email: "sokha@example.com",
        language: "en",
        password: "Str0ng-pass-123",
      })
    );

    expect(
      await screen.findByText("This phone number is already linked to another account.")
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("A user with that username already exists.").length
    ).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("auth.verifyPhoneTitle")).not.toBeInTheDocument();
  });

  it("blocks submit when passwords do not match", async () => {
    const user = userEvent.setup();
    renderRegister();
    await fillStep1(user, { confirmPassword: "Different-Password1!" });
    await user.click(screen.getByRole("button", { name: /auth\.continueVerify/ }));

    expect(mockStartRegistration).not.toHaveBeenCalled();
    expect(screen.getByText("errors.passwordsMismatch")).toBeInTheDocument();
  });

  it("transitions to step 2 on start, shows bot link, masked phone, and dev note", async () => {
    mockStartRegistration.mockResolvedValueOnce(makeVerifyPayload());

    const user = userEvent.setup();
    renderRegister();
    await fillStep1(user);
    await user.click(screen.getByRole("button", { name: /auth\.continueVerify/ }));

    const heading = await screen.findByRole("heading", { name: "auth.verifyPhoneTitle" });
    expect(heading).toHaveFocus();
    expect(screen.getByText("+855 ••• ••5 678")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /profile\.openTelegramBot/ })).toHaveAttribute(
      "href",
      "https://t.me/btb_test_bot?start=abc123"
    );
    expect(screen.getByText("profile.devModeHint")).toBeInTheDocument();
  });

  it("blocks invalid code format client-side on step 2", async () => {
    mockGetRegistrationStatus.mockResolvedValueOnce(makeVerifyPayload({ code_sent: true }));

    const user = userEvent.setup();
    renderRegister();

    const codeInput = await screen.findByLabelText("profile.step2Title");
    await user.type(codeInput, "123");
    await user.click(screen.getByRole("button", { name: /profile\.verifyBtn/ }));

    expect(mockConfirmRegistration).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("profile.codeInvalidLength");
  });

  it("confirms code and navigates to /profile or location.state.from", async () => {
    mockGetRegistrationStatus.mockResolvedValueOnce(makeVerifyPayload({ code_sent: true }));
    mockConfirmRegistration.mockResolvedValueOnce({ id: 1, username: "sokha", phone_verified: true });

    const user = userEvent.setup();
    renderRegister([{ pathname: "/register", state: { from: "/submit" } }]);

    const codeInput = await screen.findByLabelText("profile.step2Title");
    await user.type(codeInput, "123456");
    await user.click(screen.getByRole("button", { name: /profile\.verifyBtn/ }));

    await waitFor(() => expect(mockConfirmRegistration).toHaveBeenCalledWith("123456"));
    expect(await screen.findByTestId("submit-route")).toBeInTheDocument();
  });

  it("navigates to /profile by default on confirm success", async () => {
    mockGetRegistrationStatus.mockResolvedValueOnce(makeVerifyPayload({ code_sent: true }));
    mockConfirmRegistration.mockResolvedValueOnce({ id: 1, username: "sokha", phone_verified: true });

    const user = userEvent.setup();
    renderRegister();

    const codeInput = await screen.findByLabelText("profile.step2Title");
    await user.type(codeInput, "654321");
    await user.click(screen.getByRole("button", { name: /profile\.verifyBtn/ }));

    expect(await screen.findByTestId("profile-route")).toBeInTheDocument();
  });

  it("shows error and stays on step 2 when confirm returns 400", async () => {
    mockGetRegistrationStatus.mockResolvedValueOnce(makeVerifyPayload({ code_sent: true }));
    mockConfirmRegistration.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { detail: "That code is not right. Check the message from the bot." },
      },
    });

    const user = userEvent.setup();
    renderRegister();

    const codeInput = await screen.findByLabelText("profile.step2Title");
    await user.type(codeInput, "000000");
    await user.click(screen.getByRole("button", { name: /profile\.verifyBtn/ }));

    expect(
      await screen.findByText("That code is not right. Check the message from the bot.")
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "auth.verifyPhoneTitle" })).toBeInTheDocument();
  });

  it("returns to step 1 with fields kept and passwords cleared on Edit details", async () => {
    mockStartRegistration.mockResolvedValueOnce(makeVerifyPayload({ code_sent: true }));

    const user = userEvent.setup();
    renderRegister();
    await fillStep1(user);
    await user.click(screen.getByRole("button", { name: /auth\.continueVerify/ }));

    await screen.findByRole("heading", { name: "auth.verifyPhoneTitle" });
    await user.click(screen.getByRole("button", { name: /auth\.editDetails/ }));

    await waitFor(() => expect(mockCancelRegistration).toHaveBeenCalledTimes(1));
    expect(await screen.findByLabelText("auth.username")).toHaveValue("  sokha  ");
    expect(screen.getByLabelText("auth.phone")).toHaveValue(" 012 345 678 ");
    expect(screen.getByLabelText("auth.emailOptional")).toHaveValue("sokha@example.com");
    expect(screen.getByLabelText("auth.password")).toHaveValue("");
    expect(screen.getByLabelText("auth.confirmPassword")).toHaveValue("");
  });

  it("resumes directly at step 2 when mount status reports a pending verification", async () => {
    mockGetRegistrationStatus.mockResolvedValueOnce(makeVerifyPayload({ code_sent: false }));

    renderRegister();

    expect(
      await screen.findByRole("heading", { name: "auth.verifyPhoneTitle" })
    ).toBeInTheDocument();
    expect(screen.getByText("auth.waitingForTelegram")).toBeInTheDocument();
  });

  it("polls status while code_sent is false and stops polling after unmount", async () => {
    vi.useFakeTimers();
    mockGetRegistrationStatus
      .mockResolvedValueOnce(makeVerifyPayload({ code_sent: false }))
      .mockResolvedValue(makeVerifyPayload({ code_sent: false }));

    const { unmount } = renderRegister();

    // Resolve initial mount status promise.
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockGetRegistrationStatus).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "auth.verifyPhoneTitle" })).toBeInTheDocument();

    // Advance one polling interval (4000ms).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(mockGetRegistrationStatus).toHaveBeenCalledTimes(2);

    // Unmount and advance timers further — no more polling calls should happen.
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(mockGetRegistrationStatus).toHaveBeenCalledTimes(2);
  });

  it("redirects away from /register if the user is already authenticated", () => {
    mockAuthState = {
      ...mockAuthState,
      isAuthenticated: true,
      loading: false,
    };
    renderRegister();
    expect(screen.getByTestId("profile-route")).toBeInTheDocument();
  });

  it("submits step 1 cleanly via fireEvent as well", async () => {
    mockStartRegistration.mockResolvedValueOnce(makeVerifyPayload({ code_sent: true }));
    renderRegister();
    fireEvent.change(screen.getByLabelText("auth.username"), { target: { value: "dara" } });
    fireEvent.change(screen.getByLabelText("auth.phone"), { target: { value: "011223344" } });
    fireEvent.change(screen.getByLabelText("auth.password"), { target: { value: "Str0ng-pass-123" } });
    fireEvent.change(screen.getByLabelText("auth.confirmPassword"), {
      target: { value: "Str0ng-pass-123" },
    });
    fireEvent.submit(screen.getByLabelText("auth.username").closest("form"));
    expect(await screen.findByRole("heading", { name: "auth.verifyPhoneTitle" })).toBeInTheDocument();
  });
});
