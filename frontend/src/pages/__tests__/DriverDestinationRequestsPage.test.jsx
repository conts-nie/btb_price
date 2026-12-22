import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApprovedDriverRoute } from "@/routes/ApprovedDriverRoute";
import { DriverDestinationRequestsPage } from "../DriverDestinationRequestsPage";

const mockGetRequests = vi.fn();
const mockCreateRequest = vi.fn();
const mockDeleteRequest = vi.fn();
const mockAuthState = {
  isAuthenticated: true,
  isApprovedDriver: true,
  loading: false,
};

vi.mock("@/api/bookings", () => ({
  getMyDestinationRequests: (...args) => mockGetRequests(...args),
  createDestinationRequest: (...args) => mockCreateRequest(...args),
  deleteDestinationRequest: (...args) => mockDeleteRequest(...args),
}));

vi.mock("@/api/catalog", () => ({
  getAreas: vi.fn(() =>
    Promise.resolve([
      { id: 1, name: "Battambang City" },
      { id: 2, name: "Banan" },
    ])
  ),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockAuthState,
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    pickName: (obj, enKey) => obj?.[enKey] || "",
  }),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

describe("DriverDestinationRequestsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.isAuthenticated = true;
    mockAuthState.isApprovedDriver = true;
    mockAuthState.loading = false;

    mockGetRequests.mockResolvedValue([
      {
        id: 10,
        name_en: "Wat Kor Cultural Village",
        name_km: "ភូមិវប្បធម៌វត្តគរ",
        area: 1,
        area_name: "Battambang City",
        address: "Wat Kor Commune",
        latitude: "13.077123",
        longitude: "103.195456",
        estimated_fare_riel: 40000,
        estimated_price_usd: "10.00",
        estimated_duration_minutes: 90,
        driver_note: "Historic wooden houses",
        status: "pending",
        review_note: "",
        created_at: "2026-12-22T07:00:00Z",
      },
      {
        id: 11,
        name_en: "Banan Vineyard",
        name_km: "",
        area: 2,
        area_name: "Banan",
        address: "Banan Road",
        latitude: null,
        longitude: null,
        estimated_fare_riel: 50000,
        estimated_price_usd: "12.50",
        estimated_duration_minutes: 150,
        driver_note: "",
        status: "approved",
        resolved_destination: 99,
        resolved_destination_name_en: "Banan Vineyard",
        review_note: "",
        created_at: "2026-12-21T07:00:00Z",
      },
      {
        id: 12,
        name_en: "Unknown Spot",
        name_km: "",
        area: 1,
        area_name: "Battambang City",
        address: "Somewhere",
        latitude: null,
        longitude: null,
        estimated_fare_riel: 20000,
        estimated_price_usd: "5.00",
        estimated_duration_minutes: 60,
        driver_note: "",
        status: "rejected",
        review_note: "Please include clearer location details.",
        created_at: "2026-12-20T07:00:00Z",
      },
    ]);
    mockCreateRequest.mockResolvedValue({
      id: 13,
      name_en: "Kamping Puoy Lake",
      status: "pending",
    });
    mockDeleteRequest.mockResolvedValue(undefined);
  });

  it("validates required fields and preserves typed inputs on error", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DriverDestinationRequestsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Wat Kor Cultural Village")).toBeInTheDocument();

    // Type only destination name and submit -> missing location & USD price flagged, name preserved
    await user.type(screen.getByLabelText(/driverRequests\.nameEnLabel/), "Kamping Puoy");
    await user.click(screen.getByRole("button", { name: /driverRequests\.submitBtn/ }));

    expect(await screen.findByText("driverRequests.locationRequired")).toBeInTheDocument();
    expect(screen.getByText("driverRequests.priceUsdInvalid")).toBeInTheDocument();
    expect(mockCreateRequest).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/driverRequests\.nameEnLabel/)).toHaveValue("Kamping Puoy");
  });

  it("submits USD price, duration, location address, and optional info without requiring GPS coordinates", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DriverDestinationRequestsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Wat Kor Cultural Village")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/driverRequests\.nameEnLabel/), "Kamping Puoy Lake");
    await user.type(screen.getByLabelText(/driverRequests\.locationLabel/), "Banan Reservoir Road");

    await user.type(screen.getByLabelText(/driverRequests\.priceUsdLabel/), "15.5");
    expect(screen.getByText(/priceKhrApprox/)).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/driverRequests\.descEnLabel/),
      "Scenic reservoir outside Battambang"
    );
    await user.type(
      screen.getByLabelText(/driverRequests\.additionalInfoLabel/),
      "Great sunset spot"
    );

    await user.click(screen.getByRole("button", { name: /driverRequests\.submitBtn/ }));

    await waitFor(() => expect(mockCreateRequest).toHaveBeenCalledTimes(1));
    const fd = mockCreateRequest.mock.calls[0][0];
    expect(fd.get("name_en")).toBe("Kamping Puoy Lake");
    expect(fd.get("address")).toBe("Banan Reservoir Road");
    expect(fd.get("latitude")).toBeNull();
    expect(fd.get("longitude")).toBeNull();
    expect(fd.get("estimated_duration_minutes")).toBe("120");
    expect(fd.get("estimated_price_usd")).toBe("15.50");
    expect(fd.get("description_en")).toBe("Scenic reservoir outside Battambang");
    expect(fd.get("driver_note")).toBe("Great sunset spot");

    expect(await screen.findByText(/submittedSuccess/)).toBeInTheDocument();
  });

  it("filters Pending/Approved/Rejected statuses, displays notes, and withdraws pending request", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DriverDestinationRequestsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Wat Kor Cultural Village")).toBeInTheDocument();
    expect(screen.getByText("Banan Vineyard")).toBeInTheDocument();
    expect(screen.getByText("Please include clearer location details.")).toBeInTheDocument();

    // Filter to Approved only
    await user.click(screen.getByRole("tab", { name: /status\.approved/ }));
    expect(screen.getByText("Banan Vineyard")).toBeInTheDocument();
    expect(screen.queryByText("Wat Kor Cultural Village")).not.toBeInTheDocument();

    // Filter to Pending and withdraw
    await user.click(screen.getByRole("tab", { name: /status\.pending/ }));
    expect(screen.getByText("Wat Kor Cultural Village")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /driverRequests\.withdrawBtn/ }));

    await waitFor(() => expect(mockDeleteRequest).toHaveBeenCalledWith(10));
  });

  it("ApprovedDriverRoute blocks non-approved users and redirects guests", () => {
    mockAuthState.isAuthenticated = true;
    mockAuthState.isApprovedDriver = false;

    const { rerender } = render(
      <MemoryRouter initialEntries={["/driver/destination-requests"]}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<ApprovedDriverRoute />}>
            <Route path="/driver/destination-requests" element={<div>Driver Form</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("errors.approvedDriverRequiredTitle")).toBeInTheDocument();
    expect(screen.queryByText("Driver Form")).not.toBeInTheDocument();

    mockAuthState.isAuthenticated = false;
    rerender(
      <MemoryRouter initialEntries={["/driver/destination-requests"]}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<ApprovedDriverRoute />}>
            <Route path="/driver/destination-requests" element={<div>Driver Form</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("Login Page")).toBeInTheDocument();
  });
});
