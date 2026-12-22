import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneVerificationPanel } from "../PhoneVerificationPanel";

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

const futureIso = (seconds = 300) => new Date(Date.now() + seconds * 1000).toISOString();

describe("PhoneVerificationPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders bot link, dev mode hint, countdown, and code status", () => {
    render(
      <PhoneVerificationPanel
        state={{
          has_active_verification: true,
          pending_phone: "+85512345678",
          bot_ready: true,
          bot_link: "https://t.me/btb_bot?start=tok123",
          code_sent: true,
          expires_at: futureIso(125),
          dev_mode: true,
        }}
        showCodeStatus
      />
    );

    const link = screen.getByRole("link", { name: /profile\.openTelegramBot/ });
    expect(link).toHaveAttribute("href", "https://t.me/btb_bot?start=tok123");
    expect(screen.getByText("profile.devModeHint")).toBeInTheDocument();
    expect(screen.getByText("auth.codeSentCheckTelegram")).toBeInTheDocument();
    expect(screen.getByText(/02:0[45]/)).toBeInTheDocument();
  });

  it("shows bot_ready=false warning instead of bot link", () => {
    render(
      <PhoneVerificationPanel
        state={{
          has_active_verification: true,
          pending_phone: "+85512345678",
          bot_ready: false,
          bot_link: "",
          code_sent: false,
          expires_at: futureIso(300),
          dev_mode: false,
        }}
        showCodeStatus
      />
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("profile.botNotConfigured")).toBeInTheDocument();
    expect(screen.getByText("auth.waitingForTelegram")).toBeInTheDocument();
  });

  it("blocks invalid code client-side and submits valid 6-digit code", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(true);

    render(
      <PhoneVerificationPanel
        state={{
          has_active_verification: true,
          bot_ready: true,
          bot_link: "https://t.me/btb_bot?start=tok123",
          expires_at: futureIso(300),
        }}
        onConfirm={onConfirm}
      />
    );

    const input = screen.getByLabelText("profile.step2Title");
    expect(input).toHaveAttribute("inputMode", "numeric");
    expect(input).toHaveAttribute("autocomplete", "one-time-code");

    await user.type(input, "123");
    await user.click(screen.getByRole("button", { name: /profile\.verifyBtn/ }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("profile.codeInvalidLength");

    await user.clear(input);
    await user.type(input, "654321");
    await user.click(screen.getByRole("button", { name: /profile\.verifyBtn/ }));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith("654321"));
    await waitFor(() => expect(input).toHaveValue(""));
  });

  it("invokes onRestart and onChangePhone and renders error/success alerts", async () => {
    const user = userEvent.setup();
    const onRestart = vi.fn();
    const onChangePhone = vi.fn();

    render(
      <PhoneVerificationPanel
        state={{
          has_active_verification: true,
          bot_ready: true,
          bot_link: "https://t.me/btb_bot?start=tok123",
          expires_at: futureIso(300),
        }}
        onRestart={onRestart}
        onChangePhone={onChangePhone}
        error="Wrong code"
        success="Code sent"
      />
    );

    expect(screen.getByText("Wrong code")).toBeInTheDocument();
    expect(screen.getByText("Code sent")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /auth\.startAgain/ }));
    await user.click(screen.getByRole("button", { name: /profile\.changePhone/ }));
    expect(onRestart).toHaveBeenCalledTimes(1);
    expect(onChangePhone).toHaveBeenCalledTimes(1);
  });

  it("shows expired notice, disables submit, and notifies onExpired when timer hits 0", () => {
    vi.useFakeTimers();
    const onExpired = vi.fn();
    const expiresAt = new Date(Date.now() + 2000).toISOString();

    render(
      <PhoneVerificationPanel
        state={{
          has_active_verification: true,
          bot_ready: true,
          bot_link: "https://t.me/btb_bot?start=tok123",
          expires_at: expiresAt,
        }}
        onExpired={onExpired}
      />
    );

    expect(screen.getByRole("button", { name: /profile\.verifyBtn/ })).not.toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(screen.getByText("auth.registrationExpired")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /profile\.verifyBtn/ })).toBeDisabled();

    // Form submit does nothing once expired.
    fireEvent.submit(screen.getByLabelText("profile.step2Title").closest("form"));
    expect(screen.queryByText("profile.codeInvalidLength")).not.toBeInTheDocument();
  });
});
