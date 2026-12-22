import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Camera, Send, ShieldAlert, X } from "lucide-react";
import { getAreas, getCategories, getItems, getLocations } from "../api/catalog";
import { extractApiError } from "../api/client";
import { submitPrice } from "../api/prices";
import { ErrorAlert, LoadingState } from "../components/Feedback";
import { LocationPickerMap } from "../components/LocationPickerMap";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Separator, Textarea } from "@/components/ui/input";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import { DEFAULT_USD_RATE, formatRiel, formatUsdApprox } from "../utils/format";
import { formatCoordForBackend } from "../utils/locationSearch";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_DESCRIPTION_LENGTH = 300;

const FIELD_ELEMENT_IDS = {
  category: "sub-cat",
  item: "sub-item",
  suggested_name: "sub-sugg",
  location: "sub-loc",
  new_place_area: "sub-narea",
  new_place_name: "sub-nname",
  price: "sub-price",
  price_date: "sub-date",
  photo: "sub-photo",
  description: "sub-description",
};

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
  const preselectedAreaId = searchParams.get("area") || "";
  const preselectedLocationId = searchParams.get("location") || "";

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

  const [filterArea, setFilterArea] = useState(preselectedAreaId);
  const [locationId, setLocationId] = useState(preselectedLocationId);
  const [newPlaceArea, setNewPlaceArea] = useState("");
  const [newPlaceName, setNewPlaceName] = useState("");
  const [newPlaceLat, setNewPlaceLat] = useState("");
  const [newPlaceLng, setNewPlaceLng] = useState("");
  const [newPlaceAddress, setNewPlaceAddress] = useState("");
  const [mapAreaCheck, setMapAreaCheck] = useState({ outsideArea: false, confirmed: false });

  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("KHR");
  const [priceDate, setPriceDate] = useState(todayIso());
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const mapSectionRef = useRef(null);
  const photoInputRef = useRef(null);

  const clearFieldError = useCallback((...keys) => {
    setFieldErrors((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const k of keys) {
        if (next[k]) {
          delete next[k];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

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
        if (preselectedLocationId) {
          const foundLoc = locRows.find((l) => String(l.id) === String(preselectedLocationId));
          if (foundLoc) {
            setFilterArea(String(foundLoc.area));
            setLocationId(String(foundLoc.id));
          }
        } else if (preselectedAreaId) {
          const foundArea = areaRows.find((a) => String(a.id) === String(preselectedAreaId));
          if (foundArea) {
            setFilterArea(String(foundArea.id));
          }
        }
      })
      .catch((err) => setError(extractApiError(err, t("errors.loadCatalogOptions")).message))
      .finally(() => setLoadingOptions(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedItemId, preselectedAreaId, preselectedLocationId]);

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

  const selectedNewPlaceAreaName =
    areas.find((a) => String(a.id) === String(newPlaceArea))?.name || "";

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
      clearFieldError("photo");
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
    clearFieldError("photo");
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleRemovePhoto = () => {
    setPhoto(null);
    setPhotoPreview("");
    clearFieldError("photo");
    if (photoInputRef.current) {
      photoInputRef.current.value = "";
    }
  };

  const handleMapLocationChange = useCallback(
    ({ latitude, longitude, address }) => {
      setNewPlaceLat(latitude);
      setNewPlaceLng(longitude);
      setNewPlaceAddress(address);
      if (latitude && longitude) {
        clearFieldError("new_place_latitude", "new_place_longitude");
      }
    },
    [clearFieldError]
  );

  const focusFirstError = (errors) => {
    const firstKey = Object.keys(errors)[0];
    if (!firstKey) return;
    if (firstKey === "new_place_latitude" || firstKey === "new_place_longitude") {
      mapSectionRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
    const targetId = FIELD_ELEMENT_IDS[firstKey];
    if (!targetId) return;
    const el = document.getElementById(targetId);
    el?.focus?.();
    el?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});

    const nextErrors = {};
    if (itemMode === "existing") {
      if (!itemId) nextErrors.item = t("submit.validation.itemRequired");
    } else {
      if (!category) nextErrors.category = t("submit.validation.categoryRequired");
      if (!suggestedName.trim()) {
        nextErrors.suggested_name = t("submit.validation.suggestedNameRequired");
      }
    }

    if (placeMode === "existing") {
      if (!locationId) nextErrors.location = t("submit.validation.locationRequired");
    } else {
      if (!newPlaceArea) nextErrors.new_place_area = t("submit.validation.areaRequired");
      if (!newPlaceName.trim()) {
        nextErrors.new_place_name = t("submit.validation.placeNameRequired");
      }
      if (!newPlaceLat.trim() || !newPlaceLng.trim()) {
        nextErrors.new_place_latitude = t("submit.mapRequiredError");
      } else if (mapAreaCheck.outsideArea && !mapAreaCheck.confirmed) {
        nextErrors.new_place_latitude = t("submit.mapOutsideConfirmRequired", {
          area: selectedNewPlaceAreaName || "Battambang",
        });
      }
    }

    const parsedPrice = Number(price);
    if (!String(price).trim() || Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      nextErrors.price = t("submit.validation.priceRequired");
    }

    const minDate = minDateIso();
    const maxDate = todayIso();
    if (!priceDate) {
      nextErrors.price_date = t("submit.validation.dateRequired");
    } else if (priceDate < minDate || priceDate > maxDate) {
      nextErrors.price_date = t("submit.validation.dateRange");
    }

    if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
      nextErrors.description = t("submit.descriptionTooLong", { max: MAX_DESCRIPTION_LENGTH });
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError(t("submit.validation.summary"));
      focusFirstError(nextErrors);
      return;
    }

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
        formData.append("new_place_latitude", formatCoordForBackend(newPlaceLat));
        formData.append("new_place_longitude", formatCoordForBackend(newPlaceLng));
        if (newPlaceAddress.trim()) {
          formData.append("new_place_address", newPlaceAddress.trim().slice(0, 255));
        }
      }

      formData.append("price", price);
      formData.append("currency", currency);
      formData.append("price_date", priceDate);
      formData.append("description", description.trim());
      if (photo) {
        formData.append("photo", photo);
      }

      await submitPrice(formData);
      setSuggestedName("");
      setNewPlaceName("");
      setNewPlaceLat("");
      setNewPlaceLng("");
      setNewPlaceAddress("");
      setPrice("");
      setDescription("");
      setPhoto(null);
      setPhotoPreview("");
      navigate("/my-prices", { state: { submitted: true } });
    } catch (err) {
      const parsed = extractApiError(err, t("errors.submitPrice"));
      setError(parsed.message);
      setFieldErrors(parsed.fields);
      focusFirstError(parsed.fields);
    } finally {
      setSubmitting(false);
    }
  };

  if (!canSubmitPrices) {
    return (
      <Card className="mx-auto my-6 max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <ShieldAlert size={24} strokeWidth={2} className="text-amber-600" aria-hidden="true" />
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

  const invalidClass = "border-destructive focus-visible:ring-destructive";

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("submit.title")}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{t("submit.subtitle")}</p>
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-destructive" aria-hidden="true">*</span>{" "}
          {t("submit.requiredLegend")}
        </p>
      </div>

      {error && <ErrorAlert message={error} />}

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} noValidate className="space-y-6">
            <section className="space-y-4" aria-labelledby="submit-step-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="submit-step-1" className="text-sm font-semibold text-foreground">
                    {t("submit.step1Title")}
                  </h2>
                  <p className="text-xs text-muted-foreground">{t("submit.step1Hint")}</p>
                </div>
                <div
                  role="group"
                  aria-label={t("submit.step1Title")}
                  className="inline-flex rounded-lg border border-border bg-muted p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={itemMode === "existing"}
                    className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      itemMode === "existing"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => {
                      setItemMode("existing");
                      clearFieldError("suggested_name", "category");
                    }}
                  >
                    {t("submit.existingItem")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={itemMode === "new"}
                    className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      itemMode === "new"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => {
                      setItemMode("new");
                      setItemId("");
                      clearFieldError("item");
                    }}
                  >
                    {t("submit.suggestNewItem")}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="sub-cat">
                    {t("common.category")}{" "}
                    {itemMode === "new" ? (
                      <span className="text-destructive" aria-hidden="true">*</span>
                    ) : (
                      <span className="font-normal text-muted-foreground">
                        ({t("submit.optionalTag")})
                      </span>
                    )}
                  </Label>
                  <Select
                    id="sub-cat"
                    className={`h-10 min-w-0 ${fieldErrors.category ? invalidClass : ""}`}
                    value={category}
                    aria-invalid={Boolean(fieldErrors.category)}
                    aria-describedby={fieldErrors.category ? "sub-cat-error" : undefined}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setItemId("");
                      clearFieldError("category");
                    }}
                    required={itemMode === "new"}
                  >
                    <option value="">{t("submit.chooseCategory")}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {pickName(c, "name_en", "name_km")}
                      </option>
                    ))}
                  </Select>
                  {fieldErrors.category && (
                    <p id="sub-cat-error" role="alert" className="text-xs text-destructive">
                      {fieldErrors.category}
                    </p>
                  )}
                </div>

                {itemMode === "existing" ? (
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="sub-item">
                      {t("submit.itemLabel")} <span className="text-destructive" aria-hidden="true">*</span>
                    </Label>
                    <Select
                      id="sub-item"
                      className={`h-10 min-w-0 ${fieldErrors.item ? invalidClass : ""}`}
                      value={itemId}
                      aria-invalid={Boolean(fieldErrors.item)}
                      aria-describedby={fieldErrors.item ? "sub-item-error" : undefined}
                      onChange={(e) => {
                        setItemId(e.target.value);
                        clearFieldError("item");
                      }}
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
                      <p id="sub-item-error" role="alert" className="text-xs text-destructive">
                        {fieldErrors.item}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="sub-sugg">
                      {t("submit.newItemNameLabel")} <span className="text-destructive" aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id="sub-sugg"
                      type="text"
                      maxLength={150}
                      className={`h-10 ${fieldErrors.suggested_name ? invalidClass : ""}`}
                      value={suggestedName}
                      aria-invalid={Boolean(fieldErrors.suggested_name)}
                      aria-describedby={fieldErrors.suggested_name ? "sub-sugg-error" : undefined}
                      onChange={(e) => {
                        setSuggestedName(e.target.value);
                        clearFieldError("suggested_name");
                      }}
                      placeholder={t("submit.newItemPlaceholder")}
                      required
                    />
                    {fieldErrors.suggested_name && (
                      <p id="sub-sugg-error" role="alert" className="text-xs text-destructive">
                        {fieldErrors.suggested_name}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </section>

            <Separator />

            <section className="space-y-4" aria-labelledby="submit-step-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="submit-step-2" className="text-sm font-semibold text-foreground">
                    {t("submit.step2Title")}
                  </h2>
                  <p className="text-xs text-muted-foreground">{t("submit.step2Hint")}</p>
                </div>
                <div
                  role="group"
                  aria-label={t("submit.step2Title")}
                  className="inline-flex rounded-lg border border-border bg-muted p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={placeMode === "existing"}
                    className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      placeMode === "existing"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => {
                      setPlaceMode("existing");
                      clearFieldError("new_place_area", "new_place_name", "new_place_latitude", "new_place_longitude");
                    }}
                  >
                    {t("submit.existingPlace")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={placeMode === "new"}
                    className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      placeMode === "new"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => {
                      setPlaceMode("new");
                      setLocationId("");
                      clearFieldError("location");
                    }}
                  >
                    {t("submit.addNewPlace")}
                  </button>
                </div>
              </div>

              {placeMode === "existing" ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="sub-farea">
                      {t("submit.filterAreaLabel")}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({t("submit.optionalTag")})
                      </span>
                    </Label>
                    <Select
                      id="sub-farea"
                      className="h-10 min-w-0"
                      value={filterArea}
                      onChange={(e) => {
                        setFilterArea(e.target.value);
                        setLocationId("");
                        clearFieldError("location");
                      }}
                    >
                      <option value="">{t("submit.allAreas")}</option>
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="sub-loc">
                      {t("submit.placeMarketLabel")} <span className="text-destructive" aria-hidden="true">*</span>
                    </Label>
                    <Select
                      id="sub-loc"
                      className={`h-10 min-w-0 ${fieldErrors.location ? invalidClass : ""}`}
                      value={locationId}
                      aria-invalid={Boolean(fieldErrors.location)}
                      aria-describedby={fieldErrors.location ? "sub-loc-error" : undefined}
                      onChange={(e) => {
                        setLocationId(e.target.value);
                        clearFieldError("location");
                      }}
                      required
                    >
                      <option value="">{t("submit.choosePlace")}</option>
                      {filteredLocations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.area_name ? `${l.name} (${l.area_name})` : l.name}
                        </option>
                      ))}
                    </Select>
                    {fieldErrors.location && (
                      <p id="sub-loc-error" role="alert" className="text-xs text-destructive">
                        {fieldErrors.location}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="min-w-0 space-y-1.5">
                      <Label htmlFor="sub-narea">
                        {t("common.area")} <span className="text-destructive" aria-hidden="true">*</span>
                      </Label>
                      <Select
                        id="sub-narea"
                        className={`h-10 min-w-0 ${fieldErrors.new_place_area ? invalidClass : ""}`}
                        value={newPlaceArea}
                        aria-invalid={Boolean(fieldErrors.new_place_area)}
                        aria-describedby={fieldErrors.new_place_area ? "sub-narea-error" : undefined}
                        onChange={(e) => {
                          setNewPlaceArea(e.target.value);
                          clearFieldError("new_place_area");
                        }}
                        required
                      >
                        <option value="">{t("submit.chooseArea")}</option>
                        {areas.map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </Select>
                      {fieldErrors.new_place_area && (
                        <p id="sub-narea-error" role="alert" className="text-xs text-destructive">
                          {fieldErrors.new_place_area}
                        </p>
                      )}
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <Label htmlFor="sub-nname">
                        {t("submit.newPlaceNameLabel")} <span className="text-destructive" aria-hidden="true">*</span>
                      </Label>
                      <Input
                        id="sub-nname"
                        type="text"
                        maxLength={150}
                        className={`h-10 ${fieldErrors.new_place_name ? invalidClass : ""}`}
                        value={newPlaceName}
                        aria-invalid={Boolean(fieldErrors.new_place_name)}
                        aria-describedby={fieldErrors.new_place_name ? "sub-nname-error" : undefined}
                        onChange={(e) => {
                          setNewPlaceName(e.target.value);
                          clearFieldError("new_place_name");
                        }}
                        placeholder={t("submit.newPlacePlaceholder")}
                        required
                      />
                      {fieldErrors.new_place_name && (
                        <p id="sub-nname-error" role="alert" className="text-xs text-destructive">
                          {fieldErrors.new_place_name}
                        </p>
                      )}
                    </div>
                  </div>
                  <div ref={mapSectionRef}>
                    <LocationPickerMap
                      latitude={newPlaceLat}
                      longitude={newPlaceLng}
                      address={newPlaceAddress}
                      selectedAreaName={selectedNewPlaceAreaName}
                      onChange={handleMapLocationChange}
                      onAreaValidationChange={setMapAreaCheck}
                      error={fieldErrors.new_place_latitude || fieldErrors.new_place_longitude}
                    />
                  </div>
                </div>
              )}
            </section>

            <Separator />

            <section className="space-y-4" aria-labelledby="submit-step-3">
              <div>
                <h2 id="submit-step-3" className="text-sm font-semibold text-foreground">
                  {t("submit.step3Title")}
                </h2>
                <p className="text-xs text-muted-foreground">{t("submit.step3Hint")}</p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="sub-price">
                    {t("submit.pricePaidLabel")} <span className="text-destructive" aria-hidden="true">*</span>
                  </Label>
                  <Input
                    id="sub-price"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.01"
                    className={`h-10 tabular-nums ${fieldErrors.price ? invalidClass : ""}`}
                    value={price}
                    aria-invalid={Boolean(fieldErrors.price)}
                    aria-describedby={fieldErrors.price ? "sub-price-error" : "sub-price-hint"}
                    onChange={(e) => {
                      setPrice(e.target.value);
                      clearFieldError("price");
                    }}
                    placeholder={currency === "USD" ? "1.50" : "6000"}
                    required
                  />
                  {fieldErrors.price ? (
                    <p id="sub-price-error" role="alert" className="text-xs text-destructive">
                      {fieldErrors.price}
                    </p>
                  ) : (
                    <p id="sub-price-hint" className="text-xs text-muted-foreground">
                      {currency === "USD" ? t("submit.priceExampleUsd") : t("submit.priceExampleKhr")}
                    </p>
                  )}
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="sub-cur">{t("itemDetail.currency")}</Label>
                  <Select
                    id="sub-cur"
                    className="h-10 min-w-0"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    <option value="KHR">{t("itemDetail.khrOption")}</option>
                    <option value="USD">{t("itemDetail.usdOption")}</option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="sub-date">
                    {t("submit.dateObservedLabel")} <span className="text-destructive" aria-hidden="true">*</span>
                  </Label>
                  <Input
                    id="sub-date"
                    type="date"
                    min={minDateIso()}
                    max={todayIso()}
                    className={`h-10 ${fieldErrors.price_date ? invalidClass : ""}`}
                    value={priceDate}
                    aria-invalid={Boolean(fieldErrors.price_date)}
                    aria-describedby={fieldErrors.price_date ? "sub-date-error" : "sub-date-hint"}
                    onChange={(e) => {
                      setPriceDate(e.target.value);
                      clearFieldError("price_date");
                    }}
                    required
                  />
                  {fieldErrors.price_date ? (
                    <p id="sub-date-error" role="alert" className="text-xs text-destructive">
                      {fieldErrors.price_date}
                    </p>
                  ) : (
                    <p id="sub-date-hint" className="text-xs text-muted-foreground">
                      {t("submit.dateWindowHint")}
                    </p>
                  )}
                </div>
              </div>

              {convertedRiel && (
                <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
                  {currency === "USD" ? (
                    <>
                      {t("submit.savedAs")}:{" "}
                      <strong className="text-foreground">{formatRiel(convertedRiel)}</strong>{" "}
                      (1 USD = {DEFAULT_USD_RATE.toLocaleString()}៛)
                    </>
                  ) : (
                    <>
                      {t("submit.approxUsdLabel")}:{" "}
                      <strong className="text-foreground">{formatUsdApprox(convertedRiel)}</strong>{" "}
                      (1 USD = {DEFAULT_USD_RATE.toLocaleString()}៛)
                    </>
                  )}
                </p>
              )}
            </section>

            <Separator />

            <section className="space-y-4" aria-labelledby="submit-step-4">
              <div>
                <h2 id="submit-step-4" className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Camera size={18} strokeWidth={2} className="text-amber-600" aria-hidden="true" />
                  {t("submit.step4Title")}
                </h2>
                <p className="text-xs text-muted-foreground">{t("submit.step4Hint")}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sub-photo">
                  {t("submit.photoUploadLabel")}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({t("submit.optionalTag")})
                  </span>
                </Label>
                <Input
                  ref={photoInputRef}
                  id="sub-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className={`h-10 py-2 ${fieldErrors.photo ? invalidClass : ""}`}
                  aria-invalid={Boolean(fieldErrors.photo)}
                  aria-describedby={fieldErrors.photo ? "sub-photo-error" : undefined}
                  onChange={handlePhotoChange}
                />
                {fieldErrors.photo && (
                  <p id="sub-photo-error" role="alert" className="text-xs text-destructive">
                    {fieldErrors.photo}
                  </p>
                )}
              </div>
              {photoPreview && (
                <div className="flex flex-wrap items-start gap-3">
                  <img
                    src={photoPreview}
                    alt={t("itemDetail.photoProofTitle")}
                    className="max-h-40 rounded-lg border border-border object-contain"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRemovePhoto}
                  >
                    <X size={14} strokeWidth={2} /> {t("submit.removePhoto")}
                  </Button>
                </div>
              )}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="sub-description">
                    {t("submit.descriptionLabel")}{" "}
                    <span className="font-normal text-muted-foreground">
                      ({t("submit.optionalTag")})
                    </span>
                  </Label>
                  <span
                    className="text-xs tabular-nums text-muted-foreground"
                    aria-live="polite"
                    data-testid="description-counter"
                  >
                    {t("submit.descriptionCounter", {
                      count: description.length,
                      max: MAX_DESCRIPTION_LENGTH,
                    })}
                  </span>
                </div>
                <Textarea
                  id="sub-description"
                  rows={3}
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  className={fieldErrors.description ? invalidClass : ""}
                  value={description}
                  aria-invalid={Boolean(fieldErrors.description)}
                  aria-describedby={fieldErrors.description ? "sub-description-error" : undefined}
                  onChange={(e) => {
                    const next = e.target.value.slice(0, MAX_DESCRIPTION_LENGTH);
                    setDescription(next);
                    clearFieldError("description");
                  }}
                  placeholder={t("submit.descriptionPlaceholder")}
                />
                {fieldErrors.description && (
                  <p id="sub-description-error" role="alert" className="text-xs text-destructive">
                    {fieldErrors.description}
                  </p>
                )}
              </div>
            </section>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button type="submit" variant="brand" className="h-10 w-full sm:w-auto" disabled={submitting}>
                <Send size={18} strokeWidth={2} />
                {submitting ? t("submit.submittingBtn") : t("submit.submitBtn")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
