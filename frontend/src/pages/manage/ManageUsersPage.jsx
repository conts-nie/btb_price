import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Search, UserCheck, UserX } from "lucide-react";
import { extractApiError } from "../../api/client";
import { getManageUsers, toggleManageUserActive } from "../../api/manage";
import { ErrorAlert, LoadingState } from "../../components/Feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "../../hooks/useAuth";
import { formatDate } from "../../utils/format";

const FILTER_KEYS = ["all", "verified", "unverified", "moderators"];

export function ManageUsersPage() {
  const { user: currentUser } = useAuth();
  const { t } = useTranslation();
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ count: 0, results: [], next: null, previous: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const params = { filter, page };
      if (q.trim()) params.q = q.trim();
      setData(await getManageUsers(params));
    } catch (err) {
      setError(extractApiError(err, t("errors.loadUsers")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, page]);

  const handleToggle = async (person) => {
    setError("");
    try {
      await toggleManageUserActive(person.id);
      await load();
    } catch (err) {
      setError(extractApiError(err, t("errors.updateUserStatus")).message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t("manage.users.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("manage.users.subtitle")}</p>
      </div>

      <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted p-1 gap-1">
        {FILTER_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              filter === key
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => {
              setFilter(key);
              setPage(1);
            }}
          >
            {t(`manage.users.filters.${key}`)}
          </button>
        ))}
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
          placeholder={t("manage.users.searchPlaceholder")}
        />
        <Button type="submit" variant="outline" size="sm">
          <Search size={16} strokeWidth={2} /> {t("common.search")}
        </Button>
      </form>

      {error && <ErrorAlert message={error} />}

      {loading ? (
        <LoadingState message={t("manage.users.loading")} />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("manage.users.columns.username")}</TableHead>
                <TableHead>{t("manage.users.columns.phone")}</TableHead>
                <TableHead>{t("manage.users.columns.role")}</TableHead>
                <TableHead>{t("manage.users.columns.reports")}</TableHead>
                <TableHead>{t("manage.users.columns.joined")}</TableHead>
                <TableHead>{t("manage.users.columns.status")}</TableHead>
                <TableHead>{t("manage.users.columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.results.map((person) => {
                const canToggle =
                  person.id !== currentUser?.id &&
                  !person.is_superuser &&
                  (!person.is_moderator || currentUser?.is_superuser);
                return (
                  <TableRow key={person.id}>
                    <TableCell>
                      <div className="font-semibold text-foreground">{person.username}</div>
                      {person.email && (
                        <div className="text-xs text-muted-foreground">{person.email}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">{person.phone || "—"}</div>
                      <Badge
                        variant={person.phone_verified ? "success" : "secondary"}
                        className="mt-1"
                      >
                        {person.phone_verified ? t("common.verified") : t("common.unverified")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {person.is_superuser
                        ? t("sidebar.roles.superuser")
                        : person.is_moderator
                        ? t("sidebar.roles.moderator")
                        : t("sidebar.roles.contributor")}
                    </TableCell>
                    <TableCell>
                      {person.approved_total} / {person.submission_total}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(person.date_joined)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={person.is_active ? "success" : "destructive"}>
                        {person.is_active ? t("common.active") : t("common.inactive")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {canToggle ? (
                        <Button
                          type="button"
                          variant={person.is_active ? "destructive" : "outline"}
                          size="sm"
                          onClick={() => handleToggle(person)}
                        >
                          {person.is_active ? (
                            <>
                              <UserX size={15} strokeWidth={2} /> {t("manage.users.deactivate")}
                            </>
                          ) : (
                            <>
                              <UserCheck size={15} strokeWidth={2} /> {t("manage.users.activate")}
                            </>
                          )}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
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
            {t("manage.users.pageMeta", { page, count: data.count })}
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
