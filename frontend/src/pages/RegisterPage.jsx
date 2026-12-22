import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Phone, UserPlus } from "lucide-react";
import { cancelRegistration, getRegistrationStatus } from "@/api/auth";
import { extractApiError } from "@/api/client";
import { ErrorAlert } from "@/components/Feedback";
import { PhoneVerificationPanel } from "@/components/PhoneVerificationPanel";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";

const POLL_INTERVAL_MS = 4000;

function maskPhone(phone) {
  const cleaned = (phone || "").trim();
  if (!cleaned) return "";
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length <= 4) return cleaned;
  const last4 = digits.slice(-4);
  const tail = `${last4[0]} ${last4.slice(1)}`;
  if (cleaned.startsWith("+855") && digits.length >= 7) {
    return `+855 ••• ••${tail}`;
  }
  const prefix = cleaned.startsWith("+")
    ? `+${digits.slice(0, Math.min(3, digits.length - 4))} `
    : "";
  return `${prefix}••• ••${tail}`;
}

export function RegisterPage() {
  const {
    isAuthenticated,
    loading: authLoading,
    startRegistration,
    confirmRegistration,
  } = useAuth();
  const { lang } = useLanguage();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const verifyHeadingRef = useRef(null);

  const [step, setStep] = useState("details");
  const [form, setForm] = useState({
    username: "",
    phone: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [verifyState, setVerifyState] = useState(null);
  const [verifyError, setVerifyError] = useState("");
  const [verifyExpired, setVerifyExpired] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const redirectTarget = location.state?.from || "/profile";

  // Resume an active server-side pending registration across page reloads.
  useEffect(() => {
    if (authLoading || isAuthenticated) return undefined;
    let active = true;
    getRegistrationStatus()
      .then((data) => {
        if (!active) return;
        if (data?.step === "verify") {
          setVerifyState(data);
          setVerifyExpired(false);
          setStep("verify");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authLoading, isAuthenticated]);

  // Move focus to the step 2 heading when entering verification.
  useEffect(() => {
    if (step === "verify") {
      verifyHeadingRef.current?.focus();
    }
  }, [step]);

  const hasVerifyState = Boolean(verifyState);
  const codeSent = Boolean(verifyState?.code_sent);
  const expiresAt = verifyState?.expires_at || "";

  // Poll registration status while waiting for the Telegram bot to issue a code.
  useEffect(() => {
    if (step !== "verify" || !hasVerifyState || codeSent || verifyExpired) {
      return undefined;
    }

    let cancelled = false;
    let timerId = null;

    const stopPolling = () => {
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    };

    const poll = async () => {
      if (cancelled || document.visibilityState === "hidden") return;
      try {
        const status = await getRegistrationStatus();
        if (cancelled) return;
        if (status?.step === "verify") {
          setVerifyState(status);
          if (status.code_sent) {
            stopPolling();
          }
        } else {
          setVerifyExpired(true);
          stopPolling();
        }
      } catch {
        // Ignore transient network glitches during background polling.
      }
    };

    const startPolling = () => {
      if (timerId !== null || document.visibilityState === "hidden") return;
      timerId = setInterval(poll, POLL_INTERVAL_MS);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        stopPolling();
      } else {
        poll();
        startPolling();
      }
    };

    startPolling();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [step, hasVerifyState, codeSent, expiresAt, verifyExpired]);

  const handleExpired = useCallback(() => {
    setVerifyExpired(true);
  }, []);

  if (!authLoading && isAuthenticated) {
    return <Navigate to={redirectTarget} replace />;
  }

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleStartSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    if (form.password !== form.confirmPassword) {
      setFieldErrors({ confirmPassword: t("errors.passwordsMismatch") });
      return;
    }
    setSubmitting(true);
    try {
      const data = await startRegistration({
        username: form.username.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        language: lang,
        password: form.password,
      });
      setVerifyState(data);
      setVerifyError("");
      setVerifyExpired(false);
      setStep("verify");
    } catch (err) {
      const parsed = extractApiError(err, t("errors.registerFailed"));
      setError(parsed.message);
      setFieldErrors(parsed.fields);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async (code) => {
    setVerifyError("");
    setConfirming(true);
    try {
      await confirmRegistration(code);
      navigate(redirectTarget, { replace: true });
      return true;
    } catch (err) {
      const parsed = extractApiError(err, t("errors.invalidCode"));
      setVerifyError(parsed.message);
      return false;
    } finally {
      setConfirming(false);
    }
  };

  const handleEditDetails = async () => {
    setVerifyError("");
    try {
      await cancelRegistration();
    } catch {
      // Return to step 1 even if the pending registration already expired.
    }
    setVerifyState(null);
    setVerifyExpired(false);
    setForm((prev) => ({ ...prev, password: "", confirmPassword: "" }));
    setStep("details");
  };

  const handleRestart = async () => {
    if (!form.username.trim() || !form.phone.trim() || !form.password) {
      await handleEditDetails();
      return;
    }
    setVerifyError("");
    setSubmitting(true);
    try {
      const data = await startRegistration({
        username: form.username.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        language: lang,
        password: form.password,
      });
      setVerifyState(data);
      setVerifyExpired(false);
    } catch (err) {
      const parsed = extractApiError(err, t("errors.startVerification"));
      setVerifyError(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  const maskedPhone = maskPhone(verifyState?.pending_phone || form.phone);

  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader className="space-y-3">
          <div>
            <CardTitle className="text-2xl">{t("auth.registerTitle")}</CardTitle>
            <CardDescription>{t("auth.registerDesc")}</CardDescription>
          </div>

          <ol
            aria-label="Registration steps"
            className="flex items-center gap-2 text-xs font-medium"
          >
            <li
              aria-current={step === "details" ? "step" : undefined}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1",
                step === "details"
                  ? "bg-zinc-900 text-white"
                  : "bg-emerald-50 text-emerald-800"
              )}
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-[11px] font-bold">
                {step === "verify" ? <Check size={11} strokeWidth={2.5} /> : "1"}
              </span>
              <span>{t("auth.stepDetails")}</span>
            </li>
            <span aria-hidden="true" className="text-muted-foreground">
              →
            </span>
            <li
              aria-current={step === "verify" ? "step" : undefined}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1",
                step === "verify"
                  ? "bg-zinc-900 text-white"
                  : "bg-muted text-muted-foreground"
              )}
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-[11px] font-bold">
                2
              </span>
              <span>{t("auth.stepVerify")}</span>
            </li>
          </ol>
        </CardHeader>

        <CardContent className="space-y-4">
          {step === "details" ? (
            <>
              {error && <ErrorAlert message={error} />}
              <form onSubmit={handleStartSubmit} className="space-y-3.5" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-username">{t("auth.username")}</Label>
                  <Input
                    id="reg-username"
                    name="username"
                    value={form.username}
                    onChange={handleChange}
                    required
                  />
                  {fieldErrors.username && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {fieldErrors.username}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reg-phone">{t("auth.phone")}</Label>
                  <Input
                    id="reg-phone"
                    name="phone"
                    type="tel"
                    value={form.phone}
                    onChange={handleChange}
                    placeholder="012 345 678"
                    required
                  />
                  {fieldErrors.phone && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reg-email">{t("auth.emailOptional")}</Label>
                  <Input
                    id="reg-email"
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={handleChange}
                  />
                  {fieldErrors.email && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reg-password">{t("auth.password")}</Label>
                  <Input
                    id="reg-password"
                    name="password"
                    type="password"
                    value={form.password}
                    onChange={handleChange}
                    required
                  />
                  {fieldErrors.password && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reg-confirm">{t("auth.confirmPassword")}</Label>
                  <Input
                    id="reg-confirm"
                    name="confirmPassword"
                    type="password"
                    value={form.confirmPassword}
                    onChange={handleChange}
                    required
                  />
                  {fieldErrors.confirmPassword && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {fieldErrors.confirmPassword}
                    </p>
                  )}
                </div>

                <Button type="submit" className="w-full" disabled={submitting}>
                  <UserPlus size={16} strokeWidth={2} />
                  {submitting ? t("auth.creatingAccount") : t("auth.continueVerify")}
                </Button>
              </form>
            </>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2
                  ref={verifyHeadingRef}
                  tabIndex={-1}
                  className="text-lg font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  {t("auth.verifyPhoneTitle")}
                </h2>
                <p className="text-sm text-muted-foreground">{t("auth.verifyPhoneDesc")}</p>
                {maskedPhone && (
                  <p className="flex items-center gap-1.5 pt-1 text-sm font-medium text-foreground">
                    <Phone size={14} strokeWidth={2} className="text-muted-foreground" />
                    <span className="font-mono">{maskedPhone}</span>
                  </p>
                )}
              </div>

              <PhoneVerificationPanel
                state={verifyState}
                onConfirm={handleConfirm}
                onRestart={handleRestart}
                onChangePhone={handleEditDetails}
                changePhoneLabel={t("auth.editDetails")}
                confirming={confirming}
                restarting={submitting}
                error={verifyError}
                showPendingPhoneBadge={false}
                showCodeStatus
                onExpired={handleExpired}
              />
            </div>
          )}
        </CardContent>

        <CardFooter className="justify-center border-t border-border pt-4 text-sm text-muted-foreground">
          <span>
            {t("auth.haveAccount")}{" "}
            <Link to="/login" className="font-semibold text-foreground underline underline-offset-4">
              {t("auth.loginLink")}
            </Link>
          </span>
        </CardFooter>
      </Card>
    </div>
  );
}
