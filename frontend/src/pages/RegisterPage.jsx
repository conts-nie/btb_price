import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { UserPlus } from "lucide-react";
import { extractApiError } from "@/api/client";
import { ErrorAlert } from "@/components/Feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";

export function RegisterPage() {
  const { register } = useAuth();
  const { lang } = useLanguage();
  const { t } = useTranslation();
  const navigate = useNavigate();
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

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    if (form.password !== form.confirmPassword) {
      setFieldErrors({ confirmPassword: t("errors.passwordsMismatch") });
      return;
    }
    setSubmitting(true);
    try {
      await register({
        username: form.username.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        language: lang,
        password: form.password,
      });
      navigate("/profile", { replace: true });
    } catch (err) {
      const parsed = extractApiError(err, t("errors.registerFailed"));
      setError(parsed.message);
      setFieldErrors(parsed.fields);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{t("auth.registerTitle")}</CardTitle>
          <CardDescription>{t("auth.registerDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <ErrorAlert message={error} />}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="reg-username">{t("auth.username")}</Label>
              <Input id="reg-username" name="username" value={form.username} onChange={handleChange} required />
              {fieldErrors.username && <p className="text-xs font-medium text-destructive">{fieldErrors.username}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-phone">{t("auth.phone")}</Label>
              <Input id="reg-phone" name="phone" value={form.phone} onChange={handleChange} placeholder="012 345 678" required />
              {fieldErrors.phone && <p className="text-xs font-medium text-destructive">{fieldErrors.phone}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-email">{t("auth.emailOptional")}</Label>
              <Input id="reg-email" name="email" type="email" value={form.email} onChange={handleChange} />
              {fieldErrors.email && <p className="text-xs font-medium text-destructive">{fieldErrors.email}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-password">{t("auth.password")}</Label>
              <Input id="reg-password" name="password" type="password" value={form.password} onChange={handleChange} required />
              {fieldErrors.password && <p className="text-xs font-medium text-destructive">{fieldErrors.password}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-confirm">{t("auth.confirmPassword")}</Label>
              <Input id="reg-confirm" name="confirmPassword" type="password" value={form.confirmPassword} onChange={handleChange} required />
              {fieldErrors.confirmPassword && <p className="text-xs font-medium text-destructive">{fieldErrors.confirmPassword}</p>}
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              <UserPlus size={16} strokeWidth={2} />
              {submitting ? t("auth.creatingAccount") : t("auth.createAccountBtn")}
            </Button>
          </form>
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
