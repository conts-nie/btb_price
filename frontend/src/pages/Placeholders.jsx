import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-md py-12">
      <Card className="text-center">
        <CardHeader>
          <CardTitle className="text-2xl">{t("errors.notFoundTitle")}</CardTitle>
          <CardDescription>{t("errors.notFoundDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link to="/">
              <ArrowLeft size={16} strokeWidth={2} /> {t("errors.backToHome")}
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
