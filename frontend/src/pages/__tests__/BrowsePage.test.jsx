import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BrowsePage } from "../BrowsePage";

const mockGetCategories = vi.fn();
const mockGetAreas = vi.fn();
const mockGetLocations = vi.fn();
const mockGetItems = vi.fn();

vi.mock("@/api/catalog", () => ({
  getCategories: (...args) => mockGetCategories(...args),
  getAreas: (...args) => mockGetAreas(...args),
  getLocations: (...args) => mockGetLocations(...args),
  getItems: (...args) => mockGetItems(...args),
  rateItem: vi.fn(),
  removeItemRating: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: false }),
}));

const mockT = (key, opts) => {
  if (opts?.count !== undefined) return `${key}:${opts.count}`;
  if (opts?.area !== undefined) return `${key}:${opts.area}`;
  return key;
};
const mockI18n = { language: "en" };

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: mockT,
    i18n: mockI18n,
  }),
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    pickName: (obj, enKey) => obj?.[enKey] || "",
  }),
}));

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeItem(id, name) {
  return {
    id,
    name_en: name,
    name_km: name,
    category: 1,
    category_name: "Food",
    category_name_km: "ម្ហូប",
    unit: 1,
    unit_name: "plate",
    unit_name_km: "ចាន",
    report_count: 3,
    min_price: 5000,
    max_price: 7000,
    average_price: 6000,
    reliable: true,
    latest_price_date: "2026-12-01",
    latest_photo: null,
  };
}

describe("BrowsePage filtering, layout, and race-condition handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCategories.mockResolvedValue([
      { id: 1, name_en: "Food", name_km: "ម្ហូប" },
      { id: 2, name_en: "Drinks", name_km: "ភេសជ្ជៈ" },
    ]);
    mockGetAreas.mockResolvedValue([{ id: 1, name: "Battambang City", type: "city" }]);
    mockGetLocations.mockResolvedValue([
      { id: 10, name: "Old Market", area: 1, area_name: "Battambang City" },
    ]);
  });

  it("cancels outdated filter requests and prevents stale responses from overwriting newer results", async () => {
    const firstRequest = createDeferred();
    const secondRequest = createDeferred();
    const receivedSignals = [];

    mockGetItems.mockImplementation((params, config) => {
      receivedSignals.push(config?.signal);
      if (params.category === "2") {
        return secondRequest.promise;
      }
      return firstRequest.promise;
    });

    render(
      <MemoryRouter initialEntries={["/browse"]}>
        <BrowsePage />
      </MemoryRouter>
    );

    await waitFor(() => expect(mockGetItems).toHaveBeenCalledTimes(1));
    expect(receivedSignals[0]?.aborted).toBe(false);

    // Wait for categories to populate, then change category filter while first request is still pending.
    await screen.findByRole("option", { name: "Drinks" });
    fireEvent.change(screen.getByLabelText("browse.categoryLabel"), {
      target: { value: "2" },
    });

    await waitFor(() => expect(mockGetItems).toHaveBeenCalledTimes(2));
    // The earlier request's AbortSignal must be aborted when filters change.
    expect(receivedSignals[0]?.aborted).toBe(true);
    expect(receivedSignals[1]?.aborted).toBe(false);

    // Resolve the NEWER request first.
    await act(async () => {
      secondRequest.resolve({
        count: 1,
        next: null,
        previous: null,
        results: [makeItem(2, "Iced Coffee")],
      });
    });

    expect(await screen.findByText("Iced Coffee")).toBeInTheDocument();

    // Now resolve the STALE first request late (simulating out-of-order network delivery).
    await act(async () => {
      firstRequest.resolve({
        count: 1,
        next: null,
        previous: null,
        results: [makeItem(1, "Stale Fried Rice")],
      });
    });

    // Newer results remain displayed; stale results must never overwrite them.
    expect(screen.getByText("Iced Coffee")).toBeInTheDocument();
    expect(screen.queryByText("Stale Fried Rice")).not.toBeInTheDocument();
  });

  it("ignores stale area location responses when changing area quickly", async () => {
    const area1Locs = createDeferred();
    const area2Locs = createDeferred();
    const locationSignals = [];

    mockGetAreas.mockResolvedValue([
      { id: 1, name: "Area One", type: "district" },
      { id: 2, name: "Area Two", type: "district" },
    ]);
    mockGetItems.mockResolvedValue({ count: 0, next: null, previous: null, results: [] });
    mockGetLocations.mockImplementation((params, config) => {
      locationSignals.push(config?.signal);
      if (params.area === "1") return area1Locs.promise;
      if (params.area === "2") return area2Locs.promise;
      return Promise.resolve([]);
    });

    render(
      <MemoryRouter initialEntries={["/browse"]}>
        <BrowsePage />
      </MemoryRouter>
    );

    await screen.findByRole("option", { name: "Area Two" });
    fireEvent.click(screen.getByRole("button", { name: /browse\.moreFilters/ }));
    const areaSelect = screen.getByLabelText("browse.areaLabel");

    fireEvent.change(areaSelect, { target: { value: "1" } });
    await waitFor(() => expect(mockGetLocations).toHaveBeenCalledWith({ area: "1" }, expect.any(Object)));

    fireEvent.change(areaSelect, { target: { value: "2" } });
    await waitFor(() => expect(mockGetLocations).toHaveBeenCalledWith({ area: "2" }, expect.any(Object)));

    // Area 1 request must have been aborted when switching to Area 2.
    expect(locationSignals[1]?.aborted).toBe(true);

    await act(async () => {
      area2Locs.resolve([{ id: 20, name: "Area Two Market", area: 2 }]);
    });
    expect(await screen.findByRole("option", { name: "Area Two Market" })).toBeInTheDocument();

    // Late resolution of Area 1 must not replace Area 2 locations.
    await act(async () => {
      area1Locs.resolve([{ id: 10, name: "Stale Area One Market", area: 1 }]);
    });
    expect(screen.getByRole("option", { name: "Area Two Market" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Stale Area One Market" })).not.toBeInTheDocument();
  });

  it("shows only Search, Category, and Area by default, toggles More Filters, and supports sort & rating", async () => {
    mockGetItems.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [{ ...makeItem(1, "Fried Rice"), rating_avg: 4.5, rating_count: 4, is_top_rated: true }],
    });

    render(
      <MemoryRouter initialEntries={["/browse"]}>
        <BrowsePage />
      </MemoryRouter>
    );

    await waitFor(() => expect(mockGetItems).toHaveBeenCalledTimes(1));

    // Primary filters and Sort By (outside filter card) are visible; Location and Rating are collapsed.
    expect(screen.getByLabelText("browse.searchLabel")).toBeInTheDocument();
    expect(screen.getByLabelText("browse.categoryLabel")).toBeInTheDocument();
    expect(screen.getByLabelText("browse.areaLabel")).toBeInTheDocument();
    expect(screen.getByLabelText("browse.sortLabel")).toBeInTheDocument();
    expect(screen.queryByLabelText("browse.locationLabel")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("browse.ratingLabel")).not.toBeInTheDocument();

    const moreFiltersBtn = screen.getByRole("button", { name: /browse\.moreFilters/ });
    expect(moreFiltersBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(moreFiltersBtn);
    expect(moreFiltersBtn).toHaveAttribute("aria-expanded", "true");

    fireEvent.change(screen.getByLabelText("browse.ratingLabel"), { target: { value: "4" } });
    await waitFor(() =>
      expect(mockGetItems).toHaveBeenLastCalledWith({ page: 1, min_rating: "4" }, expect.any(Object))
    );

    fireEvent.change(screen.getByLabelText("browse.sortLabel"), { target: { value: "top_rated" } });
    await waitFor(() =>
      expect(mockGetItems).toHaveBeenLastCalledWith(
        { page: 1, min_rating: "4", sort: "top_rated" },
        expect.any(Object)
      )
    );

    fireEvent.click(screen.getByRole("button", { name: /common\.resetFilters/ }));
    await waitFor(() => expect(mockGetItems).toHaveBeenLastCalledWith({ page: 1 }, expect.any(Object)));
  });

  it("enforces Area -> Location hierarchy, excludes market_area rows from Area, and resets incompatible locations", async () => {
    mockGetAreas.mockResolvedValue([
      { id: 1, name: "Battambang City", type: "city" },
      { id: 2, name: "Banan District", type: "district" },
      { id: 3, name: "Psar Nath area", type: "market_area" },
    ]);
    mockGetLocations.mockImplementation((params) => {
      if (params.area === "1") {
        return Promise.resolve([
          { id: 11, name: "Boeung Chhouk Market", area: 1, area_name: "Battambang City" },
        ]);
      }
      if (params.area === "2") {
        return Promise.resolve([
          { id: 21, name: "Banan Market", area: 2, area_name: "Banan District" },
        ]);
      }
      return Promise.resolve([
        { id: 11, name: "Boeung Chhouk Market", area: 1, area_name: "Battambang City" },
        { id: 21, name: "Banan Market", area: 2, area_name: "Banan District" },
        { id: 31, name: "Psar Nath (central market)", area: 3, area_name: "Psar Nath area" },
      ]);
    });
    mockGetItems.mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: [makeItem(1, "Fried Rice"), makeItem(2, "Iced Coffee")],
    });

    render(
      <MemoryRouter initialEntries={["/browse"]}>
        <BrowsePage />
      </MemoryRouter>
    );

    await screen.findByRole("option", { name: "Banan District" });

    // Area dropdown shows City and District entries, not individual market_area records.
    const areaSelect = screen.getByLabelText("browse.areaLabel");
    const areaOptionTexts = Array.from(areaSelect.options).map((o) => o.textContent);
    expect(areaOptionTexts).toEqual(["browse.allAreas", "Battambang City", "Banan District"]);

    // Open More Filters and pick a location while "All areas" is selected.
    fireEvent.click(screen.getByRole("button", { name: /browse\.moreFilters/ }));
    await screen.findByRole("option", { name: "Boeung Chhouk Market" });
    fireEvent.change(screen.getByLabelText("browse.locationLabel"), { target: { value: "11" } });

    await waitFor(() =>
      expect(mockGetItems).toHaveBeenLastCalledWith({ page: 1, location: "11" }, expect.any(Object))
    );

    // Selecting the location's own area (Battambang City) keeps the selected location.
    fireEvent.change(areaSelect, { target: { value: "1" } });
    await waitFor(() =>
      expect(mockGetItems).toHaveBeenLastCalledWith(
        { page: 1, area: "1", location: "11" },
        expect.any(Object)
      )
    );

    // Switching to Banan District resets the incompatible Battambang City location.
    fireEvent.change(areaSelect, { target: { value: "2" } });
    await waitFor(() =>
      expect(mockGetItems).toHaveBeenLastCalledWith({ page: 1, area: "2" }, expect.any(Object))
    );
    expect(screen.getByLabelText("browse.locationLabel")).toHaveValue("");
    expect(await screen.findByRole("option", { name: "Banan Market" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Boeung Chhouk Market" })).not.toBeInTheDocument();

    // Selecting Banan Market then returning to "All areas" resets location so all areas can be browsed.
    fireEvent.change(screen.getByLabelText("browse.locationLabel"), { target: { value: "21" } });
    await waitFor(() =>
      expect(mockGetItems).toHaveBeenLastCalledWith(
        { page: 1, area: "2", location: "21" },
        expect.any(Object)
      )
    );
    fireEvent.change(areaSelect, { target: { value: "" } });
    await waitFor(() => expect(mockGetItems).toHaveBeenLastCalledWith({ page: 1 }, expect.any(Object)));
  });

  it("auto-expands More Filters when arriving with min_rating or location in the URL", async () => {
    mockGetItems.mockResolvedValue({ count: 0, next: null, previous: null, results: [] });

    render(
      <MemoryRouter initialEntries={["/browse?sort=top_rated&min_rating=4"]}>
        <BrowsePage />
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(mockGetItems).toHaveBeenCalledWith(
        { page: 1, min_rating: "4", sort: "top_rated" },
        expect.any(Object)
      )
    );
    expect(screen.getByLabelText("browse.ratingLabel")).toHaveValue("4");
    expect(screen.getByLabelText("browse.locationLabel")).toBeInTheDocument();
  });

  it("shows removable active filter chips and a helpful notice when results have no reliable prices", async () => {
    mockGetItems.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [{ ...makeItem(9, "Sugarcane Juice"), report_count: 1, reliable: false }],
    });

    render(
      <MemoryRouter initialEntries={["/browse?category=1"]}>
        <BrowsePage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Sugarcane Juice")).toBeInTheDocument();
    expect(screen.getByText("browse.noReliablePricesBanner")).toBeInTheDocument();

    const chip = screen.getByRole("button", { name: /browse\.removeFilterAria/ });
    fireEvent.click(chip);

    await waitFor(() =>
      expect(mockGetItems).toHaveBeenLastCalledWith({ page: 1 }, expect.any(Object))
    );
  });
});
