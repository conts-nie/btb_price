import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ShieldAlert } from "lucide-react";
import { LoadingState } from "@/components/Feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";

export function ApprovedDriverRoute() {
  const { isAuthenticated, isApprovedDriver, loading } = useAuth();
  const { t } = useTranslation();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl p-8">
        <LoadingState message={t("common.checkingPermissions")} />
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (!isApprovedDriver) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <Card className="text-center">
          <CardHeader>
            <div className="mx-auto mb-2 rounded-full bg-amber-50 p-3 text-amber-700">
              <ShieldAlert size={24} strokeWidth={2} />
            </div>
            <CardTitle>{t("errors.approvedDriverRequiredTitle")}</CardTitle>
            <CardDescription>{t("errors.approvedDriverRequiredDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/">{t("errors.backToHome")}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }
  return <Outlet />;
}
