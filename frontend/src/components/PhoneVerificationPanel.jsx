import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { ErrorAlert } from "@/components/Feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/table";

function computeSecondsLeft(expiresAt) {
  if (!expiresAt) return null;
  const target = new Date(expiresAt).getTime();
  if (Number.isNaN(target)) return null;
  return Math.max(0, Math.ceil((target - Date.now()) / 1000));
}

function formatCountdown(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function PhoneVerificationPanel({
  state,
  onConfirm,
  onRestart,
  onChangePhone,
  confirming = false,
  restarting = false,
  error = "",
  success = "",
  codeError = "",
  onClearCodeError,
  changePhoneLabel,
  restartLabel,
  showPendingPhoneBadge = true,
  showCodeStatus = false,
  codeInputRef,
  onExpired,
}) {
  const { t } = useTranslation();
  const codeInputId = useId();
  const [code, setCode] = useState("");
  const [localCodeError, setLocalCodeError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(() => computeSecondsLeft(state?.expires_at));
  const expiredNotifiedRef = useRef(false);

  const expiresAt = state?.expires_at || "";

  useEffect(() => {
    expiredNotifiedRef.current = false;
    const initial = computeSecondsLeft(expiresAt);
    setSecondsLeft(initial);
    if (initial === null) return undefined;
    if (initial === 0) {
      expiredNotifiedRef.current = true;
      onExpired?.();
      return undefined;
    }

    const timer = setInterval(() => {
      const next = computeSecondsLeft(expiresAt);
      setSecondsLeft(next);
      if (next === 0) {
        clearInterval(timer);
        if (!expiredNotifiedRef.current) {
          expiredNotifiedRef.current = true;
          onExpired?.();
        }
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [expiresAt, onExpired]);

  const hasActive = Boolean(
    state &&
      (state.has_active_verification ||
        state.step === "verify" ||
        state.bot_link ||
        state.expires_at ||
        state.pending_phone)
  );
  const isExpired = Boolean(expiresAt && secondsLeft === 0);
  const displayedCodeError = localCodeError || codeError;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (confirming || isExpired) return;
    setLocalCodeError("");

    const cleaned = code.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setLocalCodeError(t("profile.codeInvalidLength"));
      return;
    }

    const result = await onConfirm?.(cleaned);
    if (result === true) {
      setCode("");
    }
  };

  return (
    <div className="space-y-4">
      {success && (
        <Alert variant="success">
          <CheckCircle2 size={18} strokeWidth={2} className="mt-0.5 shrink-0" />
          <span>{success}</span>
        </Alert>
      )}
      {error && <ErrorAlert message={error} />}

      {hasActive && (
        <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-900">
              {t("profile.step1Title")}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {showPendingPhoneBadge && state?.pending_phone && (
                <Badge variant="info">
                  {t("profile.pendingPhoneNote", { phone: state.pending_phone })}
                </Badge>
              )}
              {secondsLeft !== null && (
                <Badge variant={isExpired ? "destructive" : "secondary"}>
                  <Clock size={12} strokeWidth={2} />
                  {formatCountdown(secondsLeft)}
                </Badge>
              )}
            </div>
          </div>

          {state?.bot_ready === false || !state?.bot_link ? (
            <Alert variant="warning">
              <AlertTriangle size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
              <span className="text-xs">{t("profile.botNotConfigured")}</span>
            </Alert>
          ) : (
            <Button asChild variant="outline" size="sm">
              <a href={state.bot_link} target="_blank" rel="noreferrer">
                <ExternalLink size={15} strokeWidth={2} />
                {t("profile.openTelegramBot")}
              </a>
            </Button>
          )}

          {state?.dev_mode && (
            <p className="text-xs text-zinc-500">{t("profile.devModeHint")}</p>
          )}

          {showCodeStatus && !isExpired && (
            state?.code_sent ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700" role="status">
                <CheckCircle2 size={14} strokeWidth={2} />
                {t("auth.codeSentCheckTelegram")}
              </p>
            ) : (
              <p className="text-xs text-zinc-500" role="status">
                {t("auth.waitingForTelegram")}
              </p>
            )
          )}
        </div>
      )}

      {isExpired && (
        <Alert variant="warning">
          <AlertTriangle size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
          <span className="text-xs font-medium">{t("auth.registrationExpired")}</span>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-1.5" noValidate>
        <Label htmlFor={codeInputId}>{t("profile.step2Title")}</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id={codeInputId}
            ref={codeInputRef}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
              if (localCodeError) setLocalCodeError("");
              onClearCodeError?.();
            }}
            placeholder={t("profile.codePlaceholder")}
            className="bg-white tracking-widest font-mono"
            disabled={confirming || isExpired}
            required
          />
          <Button
            type="submit"
            variant="default"
            disabled={confirming || isExpired}
            className="shrink-0"
          >
            <ShieldCheck size={16} strokeWidth={2} />
            {confirming ? t("profile.verifying") : t("profile.verifyBtn")}
          </Button>
        </div>
        {displayedCodeError && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {displayedCodeError}
          </p>
        )}
      </form>

      {(onRestart || onChangePhone) && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {onRestart && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRestart}
              disabled={restarting || confirming}
            >
              <RefreshCw size={14} strokeWidth={2} />
              {restartLabel || t("auth.startAgain")}
            </Button>
          )}
          {onChangePhone && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onChangePhone}
              disabled={confirming || restarting}
            >
              {changePhoneLabel || t("profile.changePhone")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
