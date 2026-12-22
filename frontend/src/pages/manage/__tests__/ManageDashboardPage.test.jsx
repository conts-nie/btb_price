import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ManageDashboardPage } from "../ManageDashboardPage";

const mockGetManageDashboard = vi.fn();
const mockGetManagePriceHistory = vi.fn();
const mockListCatalogResource = vi.fn();
const mockReverifyPrice = vi.fn();

vi.mock("../../../api/manage", () => ({
  getManageDashboard: (...args) => mockGetManageDashboard(...args),
  getManagePriceHistory: (...args) => mockGetManagePriceHistory(...args),
  listCatalogResource: (...args) => mockListCatalogResource(...args),
  reverifyPrice: (...args) => mockReverifyPrice(...args),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

const BASE_DASH = {
  total_users: 10,
  new_users_today: 1,
  verified_users: 8,
  submissions_today: 2,
  submitters_today: 2,
  pending_count: 1,
  flagged_pending: 0,
  approved_total: 12,
  queue_counts: { all: 1, flagged: 0, item: 0, place: 0 },
  freshness_counts: {
    recently_verified: 5,
    getting_old: 3,
    needs_rechecking: 1,
    possibly_outdated: 1,
  },
  confirmations_total: 4,
  confirmations_7d: 2,
  needs_rechecking: [
    {
      id: 30,
      item: 1,
      item_name: "Iced Coffee",
      location: 10,
      location_name: "Old Market",
      price_riel: 5000,
      verified_at: "2026-08-10T08:00:00Z",
      verified_by: "boss",
      confirmation_count: 2,
      freshness: { status: "needs_rechecking", label: "Needs rechecking", days_since_verified: 128 },
    },
  ],
  possibly_outdated: [
    {
      id: 31,
      item: 2,
      item_name: "Green Tea",
      location: 11,
      location_name: "Riverside",
      price_riel: 3000,
      verified_at: "2026-04-01T08:00:00Z",
      verified_by: "boss",
      confirmation_count: 0,
      freshness: { status: "possibly_outdated", label: "Possibly outdated", days_since_verified: 259 },
    },
  ],
  recent_confirmations: [
    {
      id: 90,
      submission: 30,
      item_name: "Iced Coffee",
      location_name: "Old Market",
      price_riel: 5000,
      confirmed_by: "sokha",
      confirmed_at: "2026-12-15T10:00:00Z",
    },
  ],
  chart: [{ date: "2026-12-16", label: "16 Dec", count: 2 }],
  latest_pending: [],
};

describe("ManageDashboardPage freshness & history section", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetManageDashboard.mockResolvedValue(BASE_DASH);
    mockListCatalogResource.mockResolvedValue({
      results: [
        { id: 1, name_en: "Iced Coffee" },
        { id: 2, name_en: "Green Tea" },
      ],
      next: null,
    });
    mockGetManagePriceHistory.mockResolvedValue({
      results: [
        {
          id: 30,
          item_name: "Iced Coffee",
          location_name: "Old Market",
          price_riel: 5000,
          submitted_by: "dara",
          created_at: "2026-08-09T08:00:00Z",
          verified_by: "boss",
          verified_at: "2026-08-10T08:00:00Z",
          price_status: "current",
          freshness: { status: "needs_rechecking", label: "Needs rechecking", days_since_verified: 128 },
        },
      ],
    });
    mockReverifyPrice.mockResolvedValue({ id: 30 });
  });

  it("renders freshness tabs, re-verifies a stale price, and loads item history", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ManageDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByTestId("manage-freshness-section")).toBeInTheDocument();
    expect(screen.getByText("Iced Coffee")).toBeInTheDocument();

    // Re-verify button calls API and refreshes dashboard.
    await user.click(screen.getByRole("button", { name: /manage\.freshness\.markVerified/ }));
    await waitFor(() => expect(mockReverifyPrice).toHaveBeenCalledWith(30));
    expect(await screen.findByText(/manage\.freshness\.reverifiedMsg/)).toBeInTheDocument();

    // Switch to Possibly outdated tab.
    await user.click(screen.getByRole("tab", { name: /manage\.freshness\.tabOutdated/ }));
    expect(screen.getByText("Green Tea")).toBeInTheDocument();

    // Switch to Recent confirmations tab.
    await user.click(screen.getByRole("tab", { name: /manage\.freshness\.tabConfirmations/ }));
    expect(screen.getByText("sokha")).toBeInTheDocument();

    // Switch to Item price history tab and filter by item.
    await user.click(screen.getByRole("tab", { name: /manage\.freshness\.tabHistory/ }));
    await waitFor(() => expect(mockGetManagePriceHistory).toHaveBeenCalled());
    expect(await screen.findByText("dara")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("submit.itemLabel"), "1");
    await waitFor(() =>
      expect(mockGetManagePriceHistory).toHaveBeenLastCalledWith({ item: "1" })
    );
  });
});
