import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Search, Trash2 } from "lucide-react";
import { extractApiError } from "../../api/client";
import { deleteManageComment, getManageComments } from "../../api/manage";
import { EmptyState, ErrorAlert, LoadingState } from "../../components/Feedback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Alert,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime, formatRiel } from "../../utils/format";

export function ManageCommentsPage() {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ count: 0, results: [], next: null, previous: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page };
      if (q.trim()) params.q = q.trim();
      setData(await getManageComments(params));
    } catch (err) {
      setError(extractApiError(err, t("errors.loadComments")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const handleDelete = async (comment) => {
    if (!window.confirm(t("manage.comments.confirmDelete"))) return;
    setError("");
    setFeedback("");
    try {
      await deleteManageComment(comment.id);
      setFeedback(t("manage.comments.removedMsg"));
      await load();
    } catch (err) {
      setError(extractApiError(err, t("errors.deleteComment")).message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t("manage.comments.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("manage.comments.subtitle")}</p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          load();
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <Input
          type="search"
          className="max-w-sm"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("manage.comments.searchPlaceholder")}
        />
        <Button type="submit" variant="outline" size="sm">
          <Search size={16} strokeWidth={2} /> {t("common.search")}
        </Button>
      </form>

      {feedback && <Alert variant="success">{feedback}</Alert>}
      {error && <ErrorAlert message={error} />}

      {loading ? (
        <LoadingState message={t("manage.comments.loading")} />
      ) : data.results.length === 0 ? (
        <EmptyState
          title={t("manage.comments.emptyTitle")}
          description={t("manage.comments.emptyDesc")}
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("manage.comments.columns.author")}</TableHead>
                <TableHead>{t("manage.comments.columns.comment")}</TableHead>
                <TableHead>{t("manage.comments.columns.priceReport")}</TableHead>
                <TableHead>{t("manage.comments.columns.posted")}</TableHead>
                <TableHead>{t("manage.comments.columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.results.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-semibold text-foreground">{c.author_name}</TableCell>
                  <TableCell className="max-w-md">{c.text}</TableCell>
                  <TableCell>
                    <div className="font-medium text-foreground">{c.item_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {c.location_name} · {formatRiel(c.price_riel)}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDateTime(c.created_at)}
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => handleDelete(c)}
                    >
                      <Trash2 size={15} strokeWidth={2} /> {t("common.remove")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {(data.previous || data.next) && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data.previous}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft size={16} strokeWidth={2} /> {t("common.previous")}
          </Button>
          <span className="text-xs text-muted-foreground">
            {t("manage.comments.pageMeta", { page, count: data.count })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data.next}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("common.next")} <ChevronRight size={16} strokeWidth={2} />
          </Button>
        </div>
      )}
    </div>
  );
}
