import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { extractApiError } from "../../api/client";
import {
  createCatalogResource,
  deleteCatalogResource,
  listCatalogResource,
  updateCatalogResource,
} from "../../api/manage";
import { EmptyState, ErrorAlert, LoadingState } from "../../components/Feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/table";

export function ManageBannersPage() {
  const { t } = useTranslation();
  const [banners, setBanners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    title: "",
    subtitle: "",
    link_url: "",
    button_text: "",
    is_active: true,
  });
  const [imageFile, setImageFile] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await listCatalogResource("banners");
      setBanners(res.results || res);
    } catch (err) {
      setError(extractApiError(err, t("errors.loadBanners")).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAdd = () => {
    setEditing(null);
    setImageFile(null);
    setForm({ title: "", subtitle: "", link_url: "", button_text: "", is_active: true });
    setModalOpen(true);
  };

  const openEdit = (banner) => {
    setEditing(banner);
    setImageFile(null);
    setForm({
      title: banner.title || "",
      subtitle: banner.subtitle || "",
      link_url: banner.link_url || "",
      button_text: banner.button_text || "",
      is_active: Boolean(banner.is_active),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setFeedback("");
    try {
      const fd = new FormData();
      fd.append("title", form.title.trim());
      fd.append("subtitle", form.subtitle.trim());
      fd.append("link_url", form.link_url.trim());
      fd.append("button_text", form.button_text.trim());
      fd.append("is_active", form.is_active ? "true" : "false");
      if (imageFile) fd.append("image", imageFile);

      if (editing) {
        await updateCatalogResource("banners", editing.id, fd);
        setFeedback(t("manage.banners.updatedMsg"));
      } else {
        await createCatalogResource("banners", fd);
        setFeedback(t("manage.banners.addedMsg"));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(extractApiError(err, t("errors.saveBanner")).message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (banner) => {
    setError("");
    setFeedback("");
    try {
      await updateCatalogResource("banners", banner.id, { is_active: !banner.is_active });
      await load();
    } catch (err) {
      setError(extractApiError(err, t("errors.toggleBanner")).message);
    }
  };

  const handleDelete = async (banner) => {
    if (!window.confirm(t("manage.banners.confirmDelete", { title: banner.title }))) return;
    setError("");
    setFeedback("");
    try {
      await deleteCatalogResource("banners", banner.id);
      setFeedback(t("manage.banners.deletedMsg"));
      await load();
    } catch (err) {
      setError(extractApiError(err, t("errors.deleteBanner")).message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t("manage.banners.title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("manage.banners.subtitle")}</p>
        </div>
        <Button type="button" variant="brand" size="sm" onClick={openAdd}>
          <Plus size={16} strokeWidth={2} /> {t("manage.banners.addBanner")}
        </Button>
      </div>

      {feedback && <Alert variant="success">{feedback}</Alert>}
      {error && <ErrorAlert message={error} />}

      {loading ? (
        <LoadingState message={t("manage.banners.loading")} />
      ) : banners.length === 0 ? (
        <EmptyState
          title={t("manage.banners.emptyTitle")}
          description={t("manage.banners.emptyDesc")}
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          {banners.map((banner) => (
            <Card key={banner.id} className="overflow-hidden">
              {banner.image_url && (
                <img
                  src={banner.image_url}
                  alt={banner.title}
                  className="h-40 w-full object-cover border-b border-border"
                />
              )}
              <CardContent className="pt-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-semibold text-foreground">{banner.title}</h2>
                  <Badge variant={banner.is_active ? "success" : "secondary"}>
                    {banner.is_active ? t("common.active") : t("common.hidden")}
                  </Badge>
                </div>
                {banner.subtitle && (
                  <p className="text-sm text-muted-foreground">{banner.subtitle}</p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggle(banner)}
                  >
                    {banner.is_active ? (
                      <EyeOff size={15} strokeWidth={2} />
                    ) : (
                      <Eye size={15} strokeWidth={2} />
                    )}
                    {banner.is_active ? t("manage.banners.hide") : t("manage.banners.show")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEdit(banner)}
                  >
                    <Pencil size={15} strokeWidth={2} /> {t("common.edit")}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => handleDelete(banner)}
                  >
                    <Trash2 size={15} strokeWidth={2} /> {t("common.delete")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? t("manage.banners.editBanner") : t("manage.banners.addBanner")}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t("manage.banners.titleField")} *</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>{t("manage.banners.subtitleField")}</Label>
              <Input
                value={form.subtitle}
                onChange={(e) => setForm((p) => ({ ...p, subtitle: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>
                {t("manage.banners.imageField")}{" "}
                {editing ? t("manage.banners.imageKeepHint") : "*"}
              </Label>
              <Input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                required={!editing}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t("manage.banners.linkUrl")}</Label>
                <Input
                  value={form.link_url}
                  onChange={(e) => setForm((p) => ({ ...p, link_url: e.target.value }))}
                  placeholder={t("manage.banners.linkPlaceholder")}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("manage.banners.buttonText")}</Label>
                <Input
                  value={form.button_text}
                  onChange={(e) => setForm((p) => ({ ...p, button_text: e.target.value }))}
                  placeholder={t("manage.banners.buttonPlaceholder")}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm font-medium text-foreground cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-input accent-zinc-900"
                checked={form.is_active}
                onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
              />
              {t("manage.banners.showOnHomepage")}
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                <X size={16} strokeWidth={2} /> {t("common.cancel")}
              </Button>
              <Button type="submit" variant="brand" size="sm" disabled={saving}>
                <Save size={16} strokeWidth={2} />{" "}
                {saving ? t("common.saving") : t("manage.banners.saveBanner")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
