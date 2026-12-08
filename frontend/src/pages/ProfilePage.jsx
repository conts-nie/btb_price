import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Pencil,
  Phone,
  Save,
  Send,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import {
  changePassword,
  confirmPhoneVerification,
  getMe,
  getPhoneVerification,
  startPhoneVerification,
  updateMe,
} from "../api/auth";
import { extractApiError } from "../api/client";
import { ErrorAlert } from "../components/Feedback";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label, Select, Separator } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert } from "@/components/ui/table";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "../utils/format";

function getInitials(fullName = "", username = "") {
  const source = (fullName || username || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function ProfileSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <Card className="border-zinc-200">
            <CardContent className="pt-6 space-y-5">
              <div className="flex flex-col items-center gap-3">
                <Skeleton className="h-20 w-20 rounded-full" />
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-4 w-24" />
              </div>
              <Separator />
              <div className="space-y-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-2/3" />
              </div>
              <Skeleton className="h-9 w-full" />
            </CardContent>
          </Card>
        </div>
        <div className="space-y-6 lg:col-span-8">
          <Card className="border-zinc-200">
            <CardHeader>
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
              <Skeleton className="h-9 w-36" />
            </CardContent>
          </Card>
          <Card className="border-zinc-200">
            <CardHeader>
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { user, setUser, updateToken, isModerator } = useAuth();
  const { lang, setLang } = useLanguage();
  const { t } = useTranslation();

  const personalSectionRef = useRef(null);
  const fullNameInputRef = useRef(null);

  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Personal information form state
  const [isEditingPersonal, setIsEditingPersonal] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [email, setEmail] = useState(user?.email || "");
  const [language, setLanguage] = useState(user?.language || lang || "km");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileFieldErrors, setProfileFieldErrors] = useState({});
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

  // Telegram phone verification / phone change state
  const [verifyState, setVerifyState] = useState(null);
  const [changingPhone, setChangingPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState(user?.phone || "");
  const [codeInput, setCodeInput] = useState("");
  const [startingVerify, setStartingVerify] = useState(false);
  const [confirmingCode, setConfirmingCode] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [phoneFieldError, setPhoneFieldError] = useState("");
  const [codeFieldError, setCodeFieldError] = useState("");

  // Change password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordFieldErrors, setPasswordFieldErrors] = useState({});

  const syncPersonalFromUser = (profile) => {
    if (!profile) return;
    setFullName(profile.full_name || "");
    setUsername(profile.username || "");
    setEmail(profile.email || "");
    setLanguage(profile.language || lang || "km");
  };

  const loadProfileData = async () => {
    setInitialLoading(true);
    setLoadError("");
    try {
      const [meData, verData] = await Promise.all([
        getMe(),
        getPhoneVerification().catch(() => null),
      ]);
      setUser(meData);
      syncPersonalFromUser(meData);
      if (verData) {
        setVerifyState(verData);
        setPhoneInput(verData.pending_phone || verData.phone || meData.phone || "");
        if (verData.has_active_verification && meData.phone_verified) {
          setChangingPhone(true);
        }
      } else {
        setPhoneInput(meData.phone || "");
      }
    } catch (err) {
      setLoadError(extractApiError(err, t("errors.updateProfile")).message);
    } finally {
      setInitialLoading(false);
    }
  };

  useEffect(() => {
    loadProfileData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const baselineLanguage = user?.language || lang || "km";

  const isPersonalDirty = useMemo(() => {
    if (!user) return false;
    return (
      fullName.trim() !== (user.full_name || "").trim() ||
      username.trim() !== (user.username || "").trim() ||
      email.trim() !== (user.email || "").trim() ||
      language !== baselineLanguage
    );
  }, [user, fullName, username, email, language, baselineLanguage]);

  const dirtyFields = useMemo(() => {
    if (!user) return {};
    return {
      full_name: fullName.trim() !== (user.full_name || "").trim(),
      username: username.trim() !== (user.username || "").trim(),
      email: email.trim() !== (user.email || "").trim(),
      language: language !== baselineLanguage,
    };
  }, [user, fullName, username, email, language, baselineLanguage]);

  const handleEditProfileClick = () => {
    setIsEditingPersonal(true);
    personalSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => fullNameInputRef.current?.focus(), 200);
  };

  const handleCancelPersonal = () => {
    if (isPersonalDirty) {
      setDiscardDialogOpen(true);
    } else {
      setIsEditingPersonal(false);
      setProfileError("");
      setProfileFieldErrors({});
    }
  };

  const confirmDiscardPersonal = () => {
    syncPersonalFromUser(user);
    setProfileError("");
    setProfileFieldErrors({});
    setProfileMsg("");
    setIsEditingPersonal(false);
    setDiscardDialogOpen(false);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (savingProfile) return;
    setProfileError("");
    setProfileMsg("");
    setProfileFieldErrors({});

    const clientErrors = {};
    if (!username.trim()) {
      clientErrors.username = t("profile.usernameRequired");
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      clientErrors.email = t("profile.invalidEmail");
    }
    if (Object.keys(clientErrors).length > 0) {
      setProfileFieldErrors(clientErrors);
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateMe({
        full_name: fullName.trim(),
        username: username.trim(),
        email: email.trim(),
        language,
      });
      setUser(updated);
      syncPersonalFromUser(updated);
      setLang(updated.language);
      setIsEditingPersonal(false);
      setProfileMsg(t("profile.updatedSuccess"));
    } catch (err) {
      const parsed = extractApiError(err, t("errors.updateProfile"));
      setProfileFieldErrors(parsed.fields || {});
      setProfileError(Object.keys(parsed.fields || {}).length ? "" : parsed.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleStartVerification = async (e) => {
    e.preventDefault();
    if (startingVerify) return;
    setVerifyError("");
    setVerifyMsg("");
    setPhoneFieldError("");

    const cleanedPhone = phoneInput.trim();
    if (!cleanedPhone) {
      setPhoneFieldError(t("profile.phoneRequired"));
      return;
    }

    setStartingVerify(true);
    try {
      const data = await startPhoneVerification(cleanedPhone);
      setVerifyState(data);
      setVerifyMsg(t("profile.verifyStarted"));
    } catch (err) {
      const parsed = extractApiError(err, t("errors.startVerification"));
      if (parsed.fields?.phone) {
        setPhoneFieldError(parsed.fields.phone);
      } else {
        setVerifyError(parsed.message);
      }
    } finally {
      setStartingVerify(false);
    }
  };

  const handleConfirmCode = async (e) => {
    e.preventDefault();
    if (confirmingCode) return;
    setVerifyError("");
    setVerifyMsg("");
    setCodeFieldError("");

    const cleanedCode = codeInput.trim();
    if (!/^\d{6}$/.test(cleanedCode)) {
      setCodeFieldError(t("profile.codeInvalidLength"));
      return;
    }

    setConfirmingCode(true);
    try {
      const res = await confirmPhoneVerification(cleanedCode);
      setUser(res.user);
      setCodeInput("");
      setChangingPhone(false);
      setVerifyMsg(t("profile.phoneVerifiedSuccess"));
      const freshVer = await getPhoneVerification().catch(() => null);
      if (freshVer) {
        setVerifyState(freshVer);
        setPhoneInput(freshVer.phone || res.user.phone || "");
      }
    } catch (err) {
      const parsed = extractApiError(err, t("errors.invalidCode"));
      if (parsed.fields?.code) {
        setCodeFieldError(parsed.fields.code);
      } else {
        setVerifyError(parsed.message);
      }
    } finally {
      setConfirmingCode(false);
    }
  };

  const passwordChecks = useMemo(
    () => ({
      minLength: newPassword.length >= 8,
      notNumeric: newPassword.length > 0 && !/^\d+$/.test(newPassword),
      different: newPassword.length > 0 && newPassword !== currentPassword,
      matches: newPassword.length > 0 && newPassword === confirmPassword,
    }),
    [currentPassword, newPassword, confirmPassword]
  );

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (savingPassword) return;
    setPasswordError("");
    setPasswordMsg("");
    setPasswordFieldErrors({});

    const errs = {};
    if (!currentPassword) {
      errs.current_password = t("profile.currentPasswordRequired");
    }
    if (newPassword.length < 8) {
      errs.new_password = t("profile.newPasswordTooShort");
    } else if (/^\d+$/.test(newPassword)) {
      errs.new_password = t("profile.newPasswordNumeric");
    } else if (newPassword === currentPassword) {
      errs.new_password = t("profile.newPasswordSame");
    }
    if (newPassword !== confirmPassword) {
      errs.confirm_password = t("errors.passwordsMismatch");
    }

    if (Object.keys(errs).length > 0) {
      setPasswordFieldErrors(errs);
      return;
    }

    setSavingPassword(true);
    try {
      const res = await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      if (res?.token) {
        updateToken(res.token);
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrentPw(false);
      setShowNewPw(false);
      setShowConfirmPw(false);
      setPasswordMsg(t("profile.passwordChangedSuccess"));
    } catch (err) {
      const parsed = extractApiError(err, t("errors.changePassword"));
      setPasswordFieldErrors(parsed.fields || {});
      setPasswordError(Object.keys(parsed.fields || {}).length ? "" : parsed.message);
    } finally {
      setSavingPassword(false);
    }
  };

  if (initialLoading) {
    return <ProfileSkeleton />;
  }

  if (loadError && !user) {
    return <ErrorAlert message={loadError} onRetry={loadProfileData} />;
  }

  if (!user) return null;

  const roleLabel = user.is_superuser
    ? t("sidebar.roles.superuser")
    : isModerator
      ? t("sidebar.roles.moderator")
      : t("sidebar.roles.contributor");

  const isAccountActive = user.is_active !== false;
  const displayName = user.full_name?.trim() || user.username;
  const showPhoneVerificationForm = !user.phone_verified || changingPhone;

  const editedRing = (isDirty) =>
    isDirty ? "border-zinc-900 bg-zinc-50/70 ring-1 ring-zinc-900/10" : "";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
          {t("profile.pageTitle")}
        </h1>
        <p className="text-sm text-zinc-500">{t("profile.pageSubtitle")}</p>
      </div>

      {loadError && <ErrorAlert message={loadError} onRetry={loadProfileData} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column — Profile Overview */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20">
          <Card className="border-zinc-200 bg-white shadow-xs">
            <CardContent className="pt-6 space-y-5">
              <div className="flex flex-col items-center text-center space-y-3">
                <Avatar className="h-20 w-20 border-zinc-200">
                  <AvatarFallback className="bg-zinc-100 text-xl font-semibold text-zinc-800">
                    {getInitials(user.full_name, user.username)}
                  </AvatarFallback>
                </Avatar>

                <div className="space-y-1">
                  <h2 className="text-lg font-semibold tracking-tight text-zinc-950">
                    {displayName}
                  </h2>
                  <p className="text-sm text-zinc-500">@{user.username}</p>
                  {!user.full_name?.trim() && (
                    <p className="text-xs text-zinc-400">{t("profile.noFullName")}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Badge variant={isModerator ? "info" : "secondary"}>
                    <ShieldCheck size={12} strokeWidth={2} />
                    {roleLabel}
                  </Badge>
                  <Badge variant={isAccountActive ? "success" : "destructive"}>
                    {isAccountActive ? t("common.active") : t("common.inactive")}
                  </Badge>
                </div>
              </div>

              <Separator />

              <dl className="space-y-3 text-sm">
                <div className="flex items-start gap-2.5">
                  <Mail size={16} strokeWidth={2} className="mt-0.5 text-zinc-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <dt className="sr-only">{t("profile.emailLabel")}</dt>
                    <dd className="truncate text-zinc-700">
                      {user.email || (
                        <span className="text-zinc-400">{t("profile.noEmail")}</span>
                      )}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Phone size={16} strokeWidth={2} className="mt-0.5 text-zinc-400 shrink-0" />
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                    <dt className="sr-only">{t("profile.phoneLabel")}</dt>
                    <dd className="text-zinc-700">
                      {user.phone || (
                        <span className="text-zinc-400">{t("profile.noPhone")}</span>
                      )}
                    </dd>
                    {user.phone_verified ? (
                      <Badge variant="success" className="text-[11px]">
                        {t("common.verified")}
                      </Badge>
                    ) : (
                      <Badge variant="warning" className="text-[11px]">
                        {t("common.notVerified")}
                      </Badge>
                    )}
                  </div>
                </div>

                {user.date_joined && (
                  <div className="flex items-center gap-2.5">
                    <CalendarDays size={16} strokeWidth={2} className="text-zinc-400 shrink-0" />
                    <dt className="sr-only">{t("profile.dateJoinedLabel")}</dt>
                    <dd className="text-zinc-600">
                      {t("profile.memberSince", { date: formatDate(user.date_joined) })}
                    </dd>
                  </div>
                )}
              </dl>

              <Button
                type="button"
                variant={isEditingPersonal ? "secondary" : "outline"}
                className="w-full"
                onClick={handleEditProfileClick}
              >
                <Pencil size={16} strokeWidth={2} />
                {isEditingPersonal ? t("profile.editingProfile") : t("profile.editProfile")}
              </Button>

              <Separator />

              <div className="space-y-2">
                <div className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                  {t("profile.quickLinks")}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link to="/submit">{t("nav.submitPrice")}</Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link to="/my-prices">{t("nav.mySubmissions")}</Link>
                  </Button>
                  {isModerator && (
                    <Button asChild variant="outline" size="sm">
                      <Link to="/manage">{t("nav.moderatorPortal")}</Link>
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </aside>

        {/* Right Column — Profile Settings Cards */}
        <div className="space-y-6 lg:col-span-8">
          {/* Card A: Personal Information */}
          <Card ref={personalSectionRef} className="border-zinc-200 bg-white shadow-xs">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <CardTitle className="flex items-center gap-2 text-lg text-zinc-950">
                    <UserRound size={20} strokeWidth={2} className="text-zinc-700" />
                    {t("profile.personalTitle")}
                  </CardTitle>
                  <CardDescription>{t("profile.personalDesc")}</CardDescription>
                </div>
                {isPersonalDirty && (
                  <Badge variant="warning">{t("profile.unsavedChanges")}</Badge>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {profileMsg && (
                <Alert variant="success">
                  <CheckCircle2 size={18} strokeWidth={2} className="mt-0.5 shrink-0" />
                  <span>{profileMsg}</span>
                </Alert>
              )}
              {profileError && <ErrorAlert message={profileError} />}

              <form onSubmit={handleSaveProfile} className="space-y-4" noValidate>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="p-full-name">{t("profile.fullNameLabel")}</Label>
                    <Input
                      ref={fullNameInputRef}
                      id="p-full-name"
                      value={fullName}
                      onFocus={() => setIsEditingPersonal(true)}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        setProfileMsg("");
                        setProfileFieldErrors((prev) => ({ ...prev, full_name: "" }));
                      }}
                      placeholder={t("profile.fullNamePlaceholder")}
                      className={cn(editedRing(dirtyFields.full_name))}
                    />
                    {profileFieldErrors.full_name && (
                      <p className="text-xs font-medium text-destructive">
                        {profileFieldErrors.full_name}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="p-username">{t("profile.usernameLabel")} *</Label>
                    <Input
                      id="p-username"
                      value={username}
                      onFocus={() => setIsEditingPersonal(true)}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        setProfileMsg("");
                        setProfileFieldErrors((prev) => ({ ...prev, username: "" }));
                      }}
                      placeholder={t("profile.usernamePlaceholder")}
                      className={cn(editedRing(dirtyFields.username))}
                      required
                    />
                    {profileFieldErrors.username && (
                      <p className="text-xs font-medium text-destructive">
                        {profileFieldErrors.username}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="p-email">{t("profile.emailLabel")}</Label>
                    <Input
                      id="p-email"
                      type="email"
                      value={email}
                      onFocus={() => setIsEditingPersonal(true)}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setProfileMsg("");
                        setProfileFieldErrors((prev) => ({ ...prev, email: "" }));
                      }}
                      placeholder={t("profile.emailPlaceholder")}
                      className={cn(editedRing(dirtyFields.email))}
                    />
                    {profileFieldErrors.email && (
                      <p className="text-xs font-medium text-destructive">
                        {profileFieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="p-lang">{t("profile.preferredLanguage")}</Label>
                    <Select
                      id="p-lang"
                      value={language}
                      onFocus={() => setIsEditingPersonal(true)}
                      onChange={(e) => {
                        setLanguage(e.target.value);
                        setProfileMsg("");
                        setProfileFieldErrors((prev) => ({ ...prev, language: "" }));
                      }}
                      className={cn(editedRing(dirtyFields.language))}
                    >
                      <option value="km">ខ្មែរ (KM)</option>
                      <option value="en">English (EN)</option>
                    </Select>
                    {profileFieldErrors.language && (
                      <p className="text-xs font-medium text-destructive">
                        {profileFieldErrors.language}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="submit"
                    disabled={savingProfile || !isPersonalDirty}
                  >
                    <Save size={16} strokeWidth={2} />
                    {savingProfile ? t("common.saving") : t("common.saveChanges")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={savingProfile || (!isPersonalDirty && !isEditingPersonal)}
                    onClick={handleCancelPersonal}
                  >
                    <X size={16} strokeWidth={2} />
                    {t("common.cancel")}
                  </Button>
                </div>
              </form>

              <Separator />

              {/* Phone Number + Telegram 6-Digit Code Verification */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-950">
                      <Phone size={16} strokeWidth={2} className="text-zinc-600" />
                      {t("profile.phoneSectionTitle")}
                    </h3>
                    <p className="text-xs text-zinc-500">{t("profile.phoneSectionDesc")}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {user.phone_verified ? (
                      <Badge variant="success">
                        <CheckCircle2 size={12} strokeWidth={2} />
                        {t("common.verified")}
                      </Badge>
                    ) : (
                      <Badge variant="warning">{t("common.notVerified")}</Badge>
                    )}
                    {user.phone_verified && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setChangingPhone((prev) => !prev);
                          setVerifyError("");
                          setVerifyMsg("");
                          setPhoneFieldError("");
                          setCodeFieldError("");
                          setPhoneInput(changingPhone ? user.phone || "" : "");
                        }}
                      >
                        {changingPhone ? t("profile.cancelPhoneChange") : t("profile.changePhone")}
                      </Button>
                    )}
                  </div>
                </div>

                {verifyMsg && (
                  <Alert variant="success">
                    <CheckCircle2 size={18} strokeWidth={2} className="mt-0.5 shrink-0" />
                    <span>{verifyMsg}</span>
                  </Alert>
                )}
                {verifyError && <ErrorAlert message={verifyError} />}

                {!showPhoneVerificationForm ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50/70 px-4 py-3 text-sm">
                    <div>
                      <div className="font-medium text-zinc-900">
                        {t("profile.phoneVerifiedHeader", { phone: user.phone })}
                      </div>
                      <div className="text-xs text-zinc-500">
                        {t("profile.phoneVerifiedBody")}
                      </div>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <Link to="/submit">{t("profile.submitPriceNow")}</Link>
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-lg border border-zinc-200 bg-zinc-50/60 p-4">
                    <form onSubmit={handleStartVerification} className="space-y-1.5" noValidate>
                      <Label htmlFor="v-phone">{t("profile.phoneLabel")}</Label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          id="v-phone"
                          type="tel"
                          value={phoneInput}
                          onChange={(e) => {
                            setPhoneInput(e.target.value);
                            setPhoneFieldError("");
                          }}
                          placeholder="012 345 678"
                          className="bg-white"
                          required
                        />
                        <Button
                          type="submit"
                          variant="brand"
                          disabled={startingVerify}
                          className="shrink-0"
                        >
                          <Send size={16} strokeWidth={2} />
                          {startingVerify ? t("profile.sendingCode") : t("profile.getCode")}
                        </Button>
                      </div>
                      {phoneFieldError && (
                        <p className="text-xs font-medium text-destructive">{phoneFieldError}</p>
                      )}
                    </form>

                    {verifyState?.has_active_verification && (
                      <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-900">
                            {t("profile.step1Title")}
                          </span>
                          {verifyState.pending_phone && (
                            <Badge variant="info">
                              {t("profile.pendingPhoneNote", { phone: verifyState.pending_phone })}
                            </Badge>
                          )}
                        </div>
                        {verifyState.bot_link ? (
                          <Button asChild variant="outline" size="sm">
                            <a href={verifyState.bot_link} target="_blank" rel="noreferrer">
                              <ExternalLink size={15} strokeWidth={2} />
                              {t("profile.openTelegramBot")}
                            </a>
                          </Button>
                        ) : (
                          <p className="text-xs text-zinc-500">{t("profile.botNotConfigured")}</p>
                        )}
                        {verifyState.dev_mode && (
                          <p className="text-xs text-zinc-500">{t("profile.devModeHint")}</p>
                        )}
                      </div>
                    )}

                    <form onSubmit={handleConfirmCode} className="space-y-1.5" noValidate>
                      <Label htmlFor="v-code">{t("profile.step2Title")}</Label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          id="v-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={codeInput}
                          onChange={(e) => {
                            setCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6));
                            setCodeFieldError("");
                          }}
                          placeholder={t("profile.codePlaceholder")}
                          className="bg-white tracking-widest font-mono"
                          required
                        />
                        <Button
                          type="submit"
                          variant="default"
                          disabled={confirmingCode}
                          className="shrink-0"
                        >
                          <ShieldCheck size={16} strokeWidth={2} />
                          {confirmingCode ? t("profile.verifying") : t("profile.verifyBtn")}
                        </Button>
                      </div>
                      {codeFieldError && (
                        <p className="text-xs font-medium text-destructive">{codeFieldError}</p>
                      )}
                    </form>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Card B: Account Information (Read-Only) */}
          <Card className="border-zinc-200 bg-white shadow-xs">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg text-zinc-950">
                <ShieldCheck size={20} strokeWidth={2} className="text-zinc-700" />
                {t("profile.accountInfoTitle")}
              </CardTitle>
              <CardDescription>{t("profile.accountInfoDesc")}</CardDescription>
            </CardHeader>

            <CardContent>
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-4 py-3">
                  <dt className="text-xs font-medium text-zinc-500">{t("profile.userIdLabel")}</dt>
                  <dd className="mt-1 font-mono text-sm font-semibold text-zinc-900">
                    #{user.id}
                  </dd>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-4 py-3">
                  <dt className="text-xs font-medium text-zinc-500">
                    {t("profile.accountRoleLabel")}
                  </dt>
                  <dd className="mt-1 flex items-center gap-2">
                    <Badge variant={isModerator ? "info" : "secondary"}>{roleLabel}</Badge>
                  </dd>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-4 py-3">
                  <dt className="text-xs font-medium text-zinc-500">
                    {t("profile.accountStatusLabel")}
                  </dt>
                  <dd className="mt-1">
                    <Badge variant={isAccountActive ? "success" : "destructive"}>
                      {isAccountActive ? t("common.active") : t("common.inactive")}
                    </Badge>
                  </dd>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-4 py-3">
                  <dt className="text-xs font-medium text-zinc-500">{t("profile.pointsLabel")}</dt>
                  <dd className="mt-1 text-sm font-semibold text-zinc-900">
                    {user.points ?? 0}
                  </dd>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-4 py-3">
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
                    <CalendarDays size={14} strokeWidth={2} />
                    {t("profile.dateJoinedLabel")}
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-zinc-900">
                    {user.date_joined ? formatDate(user.date_joined) : "—"}
                  </dd>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-4 py-3">
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
                    <Clock size={14} strokeWidth={2} />
                    {t("profile.lastLoginLabel")}
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-zinc-900">
                    {user.last_login
                      ? formatDateTime(user.last_login)
                      : t("profile.neverLoggedIn")}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          {/* Card C: Change Password */}
          <Card className="border-zinc-200 bg-white shadow-xs">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg text-zinc-950">
                <LockKeyhole size={20} strokeWidth={2} className="text-zinc-700" />
                {t("profile.passwordTitle")}
              </CardTitle>
              <CardDescription>{t("profile.passwordDesc")}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              {passwordMsg && (
                <Alert variant="success">
                  <CheckCircle2 size={18} strokeWidth={2} className="mt-0.5 shrink-0" />
                  <span>{passwordMsg}</span>
                </Alert>
              )}
              {passwordError && <ErrorAlert message={passwordError} />}

              <form onSubmit={handleChangePassword} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="pw-current">{t("profile.currentPasswordLabel")} *</Label>
                  <div className="relative">
                    <Input
                      id="pw-current"
                      type={showCurrentPw ? "text" : "password"}
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => {
                        setCurrentPassword(e.target.value);
                        setPasswordMsg("");
                        setPasswordFieldErrors((prev) => ({ ...prev, current_password: "" }));
                      }}
                      placeholder={t("profile.currentPasswordPlaceholder")}
                      className="pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((v) => !v)}
                      aria-label={
                        showCurrentPw ? t("profile.hidePassword") : t("profile.showPassword")
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
                    >
                      {showCurrentPw ? (
                        <EyeOff size={16} strokeWidth={2} />
                      ) : (
                        <Eye size={16} strokeWidth={2} />
                      )}
                    </button>
                  </div>
                  {passwordFieldErrors.current_password && (
                    <p className="text-xs font-medium text-destructive">
                      {passwordFieldErrors.current_password}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-new">{t("profile.newPasswordLabel")} *</Label>
                    <div className="relative">
                      <Input
                        id="pw-new"
                        type={showNewPw ? "text" : "password"}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          setPasswordMsg("");
                          setPasswordFieldErrors((prev) => ({ ...prev, new_password: "" }));
                        }}
                        placeholder={t("profile.newPasswordPlaceholder")}
                        className="pr-10"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        aria-label={
                          showNewPw ? t("profile.hidePassword") : t("profile.showPassword")
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
                      >
                        {showNewPw ? (
                          <EyeOff size={16} strokeWidth={2} />
                        ) : (
                          <Eye size={16} strokeWidth={2} />
                        )}
                      </button>
                    </div>
                    {passwordFieldErrors.new_password && (
                      <p className="text-xs font-medium text-destructive">
                        {passwordFieldErrors.new_password}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="pw-confirm">{t("profile.confirmNewPasswordLabel")} *</Label>
                    <div className="relative">
                      <Input
                        id="pw-confirm"
                        type={showConfirmPw ? "text" : "password"}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setPasswordMsg("");
                          setPasswordFieldErrors((prev) => ({ ...prev, confirm_password: "" }));
                        }}
                        placeholder={t("profile.confirmNewPasswordPlaceholder")}
                        className="pr-10"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPw((v) => !v)}
                        aria-label={
                          showConfirmPw ? t("profile.hidePassword") : t("profile.showPassword")
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
                      >
                        {showConfirmPw ? (
                          <EyeOff size={16} strokeWidth={2} />
                        ) : (
                          <Eye size={16} strokeWidth={2} />
                        )}
                      </button>
                    </div>
                    {passwordFieldErrors.confirm_password && (
                      <p className="text-xs font-medium text-destructive">
                        {passwordFieldErrors.confirm_password}
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-zinc-700">
                    {t("profile.passwordReqTitle")}
                  </div>
                  <ul className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                    {[
                      { ok: passwordChecks.minLength, label: t("profile.passwordReqLength") },
                      { ok: passwordChecks.notNumeric, label: t("profile.passwordReqNotNumeric") },
                      { ok: passwordChecks.different, label: t("profile.passwordReqDifferent") },
                      { ok: passwordChecks.matches, label: t("profile.passwordReqMatch") },
                    ].map((req) => (
                      <li
                        key={req.label}
                        className={cn(
                          "flex items-center gap-1.5",
                          req.ok ? "text-emerald-700 font-medium" : "text-zinc-500"
                        )}
                      >
                        {req.ok ? (
                          <CheckCircle2 size={14} strokeWidth={2} className="shrink-0" />
                        ) : (
                          <Circle size={14} strokeWidth={2} className="shrink-0 text-zinc-300" />
                        )}
                        <span>{req.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button type="submit" disabled={savingPassword}>
                  <LockKeyhole size={16} strokeWidth={2} />
                  {savingPassword
                    ? t("profile.updatingPassword")
                    : t("profile.updatePasswordBtn")}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Discard unsaved changes confirmation dialog */}
      <Dialog open={discardDialogOpen} onOpenChange={setDiscardDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("profile.discardTitle")}</DialogTitle>
            <DialogDescription>{t("profile.discardDesc")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDiscardDialogOpen(false)}
            >
              {t("profile.keepEditing")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={confirmDiscardPersonal}
            >
              {t("profile.discardChanges")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
