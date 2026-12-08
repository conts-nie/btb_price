import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LogIn } from "lucide-react";
import { extractApiError } from "@/api/client";
import { ErrorAlert } from "@/components/Feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";

export function LoginPage() {
  const { login } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user = await login({ username: username.trim(), password });
      const from = location.state?.from;
      if (from) navigate(from, { replace: true });
      else if (user?.is_moderator) navigate("/manage", { replace: true });
      else navigate("/", { replace: true });
    } catch (err) {
      setError(extractApiError(err, t("errors.invalidLogin")).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{t("auth.loginTitle")}</CardTitle>
          <CardDescription>{t("auth.loginDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <ErrorAlert message={error} />}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-username">{t("auth.phoneOrUsername")}</Label>
              <Input
                id="login-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="012 345 678"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="login-password">{t("auth.password")}</Label>
              <Input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              <LogIn size={16} strokeWidth={2} />
              {submitting ? t("auth.signingIn") : t("auth.loginBtn")}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-center border-t border-border pt-4 text-sm text-muted-foreground">
          <span>
            {t("auth.noAccount")}{" "}
            <Link to="/register" className="font-semibold text-foreground underline underline-offset-4">
              {t("auth.registerLink")}
            </Link>
          </span>
        </CardFooter>
      </Card>
    </div>
  );
}
