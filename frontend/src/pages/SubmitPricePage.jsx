import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Camera, LocateFixed, Send, ShieldAlert } from "lucide-react";
import { getAreas, getCategories, getItems, getLocations } from "../api/catalog";
import { extractApiError } from "../api/client";
import { submitPrice } from "../api/prices";
import { ErrorAlert, LoadingState } from "../components/Feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Separator } from "@/components/ui/input";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import { DEFAULT_USD_RATE, formatRiel } from "../utils/format";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function todayIso() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function minDateIso() {
  const d = new Date();
  d.setDate(d.getDate() - 60);
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 10);
}

export function SubmitPricePage() {
  const { canSubmitPrices } = useAuth();
  const { pickName } = useLanguage();
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const preselectedItemId = searchParams.get("item") || "";

  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [areas, setAreas] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(true);

  const [itemMode, setItemMode] = useState("existing"); // existing | new
  const [placeMode, setPlaceMode] = useState("existing"); // existing | new

  const [category, setCategory] = useState("");
  const [itemId, setItemId] = useState(preselectedItemId);
  const [suggestedName, setSuggestedName] = useState("");

  const [filterArea, setFilterArea] = useState("");
  const [locationId, setLocationId] = useState("");
  const [newPlaceArea, setNewPlaceArea] = useState("");
  const [newPlaceName, setNewPlaceName] = useState("");
  const [newPlaceLat, setNewPlaceLat] = useState("");
  const [newPlaceLng, setNewPlaceLng] = useState("");

  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("KHR");
  const [priceDate, setPriceDate] = useState(todayIso());
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoType, setPhotoType] = useState("receipt");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    const loadAllItems = async () => {
      const collected = [];
      let page = 1;
      while (page <= 10) {
        const res = await getItems({ page });
        collected.push(...(res.results || []));
        if (!res.next) break;
        page += 1;
      }
      return collected;
    };

    Promise.all([getCategories(), getAreas(), getLocations(), loadAllItems()])
      .then(([cats, areaRows, locRows, itemRows]) => {
        setCategories(cats);
        setAreas(areaRows);
        setLocations(locRows);
        setItems(itemRows);
        if (preselectedItemId) {
          const found = itemRows.find((i) => String(i.id) === String(preselectedItemId));
          if (found) {
            setCategory(String(found.category));
            setItemId(String(found.id));
          }
        }
      })
      .catch((err) => setError(extractApiError(err, t("errors.loadCatalogOptions")).message))
      .finally(() => setLoadingOptions(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedItemId]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const filteredItems = category
    ? items.filter((i) => String(i.category) === String(category))
    : items;

  const filteredLocations = filterArea
    ? locations.filter((l) => String(l.area) === String(filterArea))
    : locations;

  const numericPrice = Number(price);
  const convertedRiel =
    numericPrice > 0
      ? Math.round(currency === "USD" ? numericPrice * DEFAULT_USD_RATE : numericPrice)
      : null;

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      setPhoto(null);
      setPhotoPreview("");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setFieldErrors((prev) => ({ ...prev, photo: t("errors.photoTooLarge") }));
      return;
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      setFieldErrors((prev) => ({ ...prev, photo: t("errors.photoInvalidType") }));
      return;
    }
    setFieldErrors((prev) => ({ ...prev, photo: "" }));
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setNewPlaceLat(pos.coords.latitude.toFixed(6));
        setNewPlaceLng(pos.coords.longitude.toFixed(6));
      },
      () => {}
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    setSubmitting(true);

    try {
      const formData = new FormData();
      if (itemMode === "existing") {
        if (itemId) formData.append("item", itemId);
        if (category) formData.append("category", category);
      } else {
        if (category) formData.append("category", category);
        formData.append("suggested_name", suggestedName.trim());
      }

      if (placeMode === "existing") {
        if (locationId) formData.append("location", locationId);
      } else {
        if (newPlaceArea) formData.append("new_place_area", newPlaceArea);
        formData.append("new_place_name", newPlaceName.trim());
        if (newPlaceLat.trim()) formData.append("new_place_latitude", newPlaceLat.trim());
        if (newPlaceLng.trim()) formData.append("new_place_longitude", newPlaceLng.trim());
      }

      formData.append("price", price);
      formData.append("currency", currency);
      formData.append("price_date", priceDate);
      if (photo) {
        formData.append("photo", photo);
        formData.append("photo_type", photoType);
      }

      await submitPrice(formData);
      navigate("/my-prices", { state: { submitted: true } });
    } catch (err) {
      const parsed = extractApiError(err, t("errors.submitPrice"));
      setError(parsed.message);
      setFieldErrors(parsed.fields);
    } finally {
      setSubmitting(false);
    }
  };

  if (!canSubmitPrices) {
    return (
      <Card className="mx-auto my-6 max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <ShieldAlert size={24} strokeWidth={2} className="text-amber-600" />
            {t("submit.verifyRequiredTitle")}
          </CardTitle>
          <CardDescription>{t("submit.verifyRequiredDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="brand">
            <Link to="/profile">{t("submit.verifyPhoneBtn")}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (loadingOptions) {
    return <LoadingState message={t("submit.loadingOptions")} />;
  }

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("submit.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("submit.subtitle")}</p>
      </div>

      {error && <ErrorAlert message={error} />}

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">{t("submit.step1Title")}</h2>
                <div className="inline-flex rounded-lg border border-border bg-muted p-0.5">
                  <button
                    type="button"
                    className={`rounded-md px-3 py-1 text-xs font-medium transition cursor-pointer ${
                      itemMode === "existing"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => setItemMode("existing")}
                  >
                    {t("submit.existingItem")}
                  </button>
                  <button
                    type="button"
                    className={`rounded-md px-3 py-1 text-xs font-medium transition cursor-pointer ${
                      itemMode === "new"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => {
                      setItemMode("new");
                      setItemId("");
                    }}
                  >
                    {t("submit.suggestNewItem")}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sub-cat">
                    {t("common.category")} {itemMode === "new" && "*"}
                  </Label>
                  <Select
                    id="sub-cat"
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setItemId("");
                    }}
                    required={itemMode === "new"}
                  >
                    <option value="">{t("submit.chooseCategory")}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{pickName(c, "name_en", "name_km")}</option>
                    ))}
                  </Select>
                  {fieldErrors.category && (
                    <p className="text-xs text-destructive">{fieldErrors.category}</p>
                  )}
                </div>

                {itemMode === "existing" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="sub-item">{t("submit.itemLabel")} *</Label>
                    <Select
                      id="sub-item"
                      value={itemId}
                      onChange={(e) => setItemId(e.target.value)}
                      required
                    >
                      <option value="">{t("submit.chooseItem")}</option>
                      {filteredItems.map((it) => (
                        <option key={it.id} value={it.id}>
                          {pickName(it, "name_en", "name_km")} ({pickName(it, "unit_name", "unit_name_km")})
                        </option>
                      ))}
                    </Select>
                    {fieldErrors.item && (
                      <p className="text-xs text-destructive">{fieldErrors.item}</p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="sub-sugg">{t("submit.newItemNameLabel")} *</Label>
                    <Input
                      id="sub-sugg"
                      type="text"
                      maxLength={150}
                      value={suggestedName}
                      onChange={(e) => setSuggestedName(e.target.value)}
                      placeholder={t("submit.newItemPlaceholder")}
                      required
                    />
                    {fieldErrors.suggested_name && (
                      <p className="text-xs text-destructive">{fieldErrors.suggested_name}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <Separator />

            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">{t("submit.step2Title")}</h2>
                <div className="inline-flex rounded-lg border border-border bg-muted p-0.5">
                  <button
                    type="button"
                    className={`rounded-md px-3 py-1 text-xs font-medium transition cursor-pointer ${
                      placeMode === "existing"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => setPlaceMode("existing")}
                  >
                    {t("submit.existingPlace")}
                  </button>
                  <button
                    type="button"
                    className={`rounded-md px-3 py-1 text-xs font-medium transition cursor-pointer ${
                      placeMode === "new"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => {
                      setPlaceMode("new");
                      setLocationId("");
                    }}
                  >
                    {t("submit.addNewPlace")}
                  </button>
                </div>
              </div>

              {placeMode === "existing" ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="sub-farea">{t("submit.filterAreaLabel")}</Label>
                    <Select
                      id="sub-farea"
                      value={filterArea}
                      onChange={(e) => {
                        setFilterArea(e.target.value);
                        setLocationId("");
                      }}
                    >
                      <option value="">{t("submit.allAreas")}</option>
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sub-loc">{t("submit.placeMarketLabel")} *</Label>
                    <Select
                      id="sub-loc"
                      value={locationId}
                      onChange={(e) => setLocationId(e.target.value)}
                      required
                    >
                      <option value="">{t("submit.choosePlace")}</option>
                      {filteredLocations.map((l) => (
                        <option key={l.id} value={l.id}>{l.name} ({l.area_name})</option>
                      ))}
                    </Select>
                    {fieldErrors.location && (
                      <p className="text-xs text-destructive">{fieldErrors.location}</p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="sub-narea">{t("common.area")} *</Label>
                      <Select
                        id="sub-narea"
                        value={newPlaceArea}
                        onChange={(e) => setNewPlaceArea(e.target.value)}
                        required
                      >
                        <option value="">{t("submit.chooseArea")}</option>
                        {areas.map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </Select>
                      {fieldErrors.new_place_area && (
                        <p className="text-xs text-destructive">{fieldErrors.new_place_area}</p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sub-nname">{t("submit.newPlaceNameLabel")} *</Label>
                      <Input
                        id="sub-nname"
                        type="text"
                        maxLength={150}
                        value={newPlaceName}
                        onChange={(e) => setNewPlaceName(e.target.value)}
                        placeholder={t("submit.newPlacePlaceholder")}
                        required
                      />
                      {fieldErrors.new_place_name && (
                        <p className="text-xs text-destructive">{fieldErrors.new_place_name}</p>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="sub-lat">{t("submit.latOptional")}</Label>
                      <Input
                        id="sub-lat"
                        type="number"
                        step="0.000001"
                        value={newPlaceLat}
                        onChange={(e) => setNewPlaceLat(e.target.value)}
                        placeholder="13.095700"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sub-lng">{t("submit.lngOptional")}</Label>
                      <div className="flex gap-2">
                        <Input
                          id="sub-lng"
                          type="number"
                          step="0.000001"
                          value={newPlaceLng}
                          onChange={(e) => setNewPlaceLng(e.target.value)}
                          placeholder="103.202200"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={handleLocateMe}
                          title={t("submit.useMyLocation")}
                          aria-label={t("submit.useMyLocation")}
                        >
                          <LocateFixed size={16} strokeWidth={2} />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <Separator />

            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-foreground">{t("submit.step3Title")}</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sub-price">{t("submit.pricePaidLabel")} *</Label>
                  <Input
                    id="sub-price"
                    type="number"
                    step="any"
                    min="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder={currency === "USD" ? "1.50" : "6000"}
                    required
                  />
                  {fieldErrors.price && (
                    <p className="text-xs text-destructive">{fieldErrors.price}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sub-cur">{t("itemDetail.currency")}</Label>
                  <Select
                    id="sub-cur"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    <option value="KHR">{t("itemDetail.khrOption")}</option>
                    <option value="USD">{t("itemDetail.usdOption")}</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sub-date">{t("submit.dateObservedLabel")} *</Label>
                  <Input
                    id="sub-date"
                    type="date"
                    min={minDateIso()}
                    max={todayIso()}
                    value={priceDate}
                    onChange={(e) => setPriceDate(e.target.value)}
                    required
                  />
                  {fieldErrors.price_date && (
                    <p className="text-xs text-destructive">{fieldErrors.price_date}</p>
                  )}
                </div>
              </div>

              {convertedRiel && currency === "USD" && (
                <p className="text-xs text-muted-foreground">
                  {t("submit.savedAs")}:{" "}
                  <strong className="text-foreground">{formatRiel(convertedRiel)}</strong> (1 USD ={" "}
                  {DEFAULT_USD_RATE.toLocaleString()}៛)
                </p>
              )}
            </div>

            <Separator />

            <div className="space-y-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Camera size={18} strokeWidth={2} className="text-amber-600" />
                {t("submit.step4Title")}
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sub-photo">{t("submit.photoUploadLabel")}</Label>
                  <Input
                    id="sub-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                  />
                  {fieldErrors.photo && (
                    <p className="text-xs text-destructive">{fieldErrors.photo}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sub-ptype">{t("submit.photoTypeLabel")}</Label>
                  <Select
                    id="sub-ptype"
                    value={photoType}
                    onChange={(e) => setPhotoType(e.target.value)}
                  >
                    <option value="receipt">{t("submit.photoReceipt")}</option>
                    <option value="menu">{t("submit.photoMenu")}</option>
                    <option value="other">{t("submit.photoOther")}</option>
                  </Select>
                </div>
              </div>
              {photoPreview && (
                <img
                  src={photoPreview}
                  alt={t("itemDetail.photoProofTitle")}
                  className="max-h-40 rounded-lg border border-border object-contain"
                />
              )}
            </div>

            <Button type="submit" variant="brand" disabled={submitting}>
              <Send size={18} strokeWidth={2} />
              {submitting ? t("submit.submittingBtn") : t("submit.submitBtn")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
