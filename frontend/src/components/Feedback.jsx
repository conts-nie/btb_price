import { useTranslation } from "react-i18next";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/table";

export function LoadingState({ message }) {
  const { t } = useTranslation();
  return (
    <Card className="flex flex-col items-center justify-center gap-3 p-10 text-center text-muted-foreground" role="status" aria-live="polite">
      <Loader2 size={24} strokeWidth={2} className="animate-spin text-foreground" aria-hidden="true" />
      <p className="text-sm">{message || t("common.loading")}</p>
    </Card>
  );
}

export function ErrorAlert({ message, onRetry }) {
  const { t } = useTranslation();
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertCircle size={18} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="font-medium break-words">{message}</p>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry} className="bg-background">
            {t("common.tryAgain")}
          </Button>
        )}
      </div>
    </Alert>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <Card className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 rounded-full bg-muted p-3 text-muted-foreground" aria-hidden="true">
        <Inbox size={24} strokeWidth={2} />
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>}
      {action && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {action}
        </div>
      )}
    </Card>
  );
}
