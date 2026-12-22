import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ManageDestinationsPage } from "../ManageDestinationsPage";

const mockGetDestinations = vi.fn();
const mockCreateDestination = vi.fn();
const mockUpdateDestination = vi.fn();
const mockDeleteDestination = vi.fn();
const mockGetDestinationRequests = vi.fn();
const mockApproveDestinationRequest = vi.fn();
const mockRejectDestinationRequest = vi.fn();

vi.mock("@/api/manage", () => ({
  getManageDestinations: (...args) => mockGetDestinations(...args),
  createManageDestination: (...args) => mockCreateDestination(...args),
  updateManageDestination: (...args) => mockUpdateDestination(...args),
  deleteManageDestination: (...args) => mockDeleteDestination(...args),
  getManageDestinationRequests: (...args) => mockGetDestinationRequests(...args),
  approveManageDestinationRequest: (...args) => mockApproveDestinationRequest(...args),
  rejectManageDestinationRequest: (...args) => mockRejectDestinationRequest(...args),
}));

vi.mock("@/components/LocationPickerMap", () => ({
  LocationPickerMap: ({ latitude, longitude, selectedAreaName, onChange }) => (
    <div data-testid="mock-location-picker-map">
      <span data-testid="map-area">{selectedAreaName || ""}</span>
      <span data-testid="map-coords">{latitude && longitude ? `${latitude},${longitude}` : ""}</span>
      <button
        type="button"
        onClick={() =>
          onChange({
            latitude: "13.095700",
            longitude: "103.202200",
            address: "Psar Nath, Battambang",
          })
        }
      >
        Pin test location
      </button>
      <button
        type="button"
        onClick={() => onChange({ latitude: "", longitude: "", address: "" })}
      >
        Clear test pin
      </button>
    </div>
  ),
}));

vi.mock("@/api/catalog", () => ({
  getAreas: vi.fn(() =>
    Promise.resolve([
      { id: 1, name: "Battambang City" },
      { id: 2, name: "Banan" },
    ])
  ),
  getLocations: vi.fn(() =>
    Promise.resolve([
      { id: 5, name: "City Center", area: 1 },
      { id: 6, name: "Banan Hill", area: 2 },
    ])
  ),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

describe("ManageDestinationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDestinations.mockResolvedValue([
      {
        id: 1,
        name_en: "Bamboo Train",
        name_km: "ឡូរីឬស្សី",
        area: 1,
        area_name: "Battambang City",
        location: 5,
        location_name: "City Center",
        address: "O Dambong",
        latitude: "13.081234",
        longitude: "103.229876",
        directions_url: "https://www.google.com/maps/dir/?api=1&destination=13.081234,103.229876",
        photo_url: "http://localhost:8000/media/destinations/bamboo.jpg",
        estimated_duration_minutes: 120,
        suggested_fare_riel: 40000,
        driver_count: 2,
        booking_count: 0,
        is_active: true,
      },
      {
        id: 2,
        name_en: "Wat Banan",
        name_km: "វត្តបាណន់",
        area: 2,
        area_name: "Banan",
        location: null,
        location_name: "",
        photo_url: null,
        estimated_duration_minutes: 180,
        suggested_fare_riel: 70000,
        driver_count: 1,
        booking_count: 3,
        is_active: true,
      },
    ]);
    mockCreateDestination.mockResolvedValue({ id: 3, name_en: "Phnom Sampeau" });
    mockUpdateDestination.mockResolvedValue({ id: 1, name_en: "Bamboo Train" });
    mockDeleteDestination.mockResolvedValue(undefined);
    mockGetDestinationRequests.mockResolvedValue({
      counts: { pending: 2, approved: 0, rejected: 0, all: 2 },
      results: [
        {
          id: 10,
          name_en: "Banan Grape Farm",
          name_km: "ចំការទំពាំងបាយជូរ",
          description_en: "Scenic local vineyard near Banan.",
          description_km: "",
          area: 2,
          area_name: "Banan",
          location: null,
          location_name: "",
          address: "Banan Road km 14",
          latitude: "12.990123",
          longitude: "103.160456",
          photo_url: null,
          estimated_fare_riel: 50000,
          estimated_price_usd: "12.50",
          estimated_duration_minutes: 150,
          driver_note: "Best in late afternoon.",
          status: "pending",
          resolution_type: "",
          resolved_destination: null,
          resolved_destination_name_en: "",
          resolved_destination_name_km: "",
          review_note: "",
          reviewed_at: null,
          reviewed_by_username: "",
          approved_overrides: {},
          created_at: "2026-12-22T08:00:00Z",
          driver: 7,
          driver_name: "Driver Sokha",
          driver_username: "sokha_tuk",
          driver_phone: "+85512345678",
          driver_vehicle_type: "tuk_tuk",
          driver_vehicle_plate: "BTB 1A-2222",
          driver_approval_status: "approved",
          potential_duplicates: [],
        },
        {
          id: 11,
          name_en: "Wat Banan Hill",
          name_km: "",
          description_en: "Ancient temple on the hill.",
          description_km: "",
          area: 2,
          area_name: "Banan",
          location: null,
          location_name: "",
          address: "Banan Hill",
          latitude: null,
          longitude: null,
          photo_url: null,
          estimated_fare_riel: 65000,
          estimated_price_usd: "16.25",
          estimated_duration_minutes: 180,
          driver_note: "",
          status: "pending",
          resolution_type: "",
          resolved_destination: null,
          resolved_destination_name_en: "",
          resolved_destination_name_km: "",
          review_note: "",
          reviewed_at: null,
          reviewed_by_username: "",
          approved_overrides: {},
          created_at: "2026-12-22T09:00:00Z",
          driver: 8,
          driver_name: "Driver Dara",
          driver_username: "dara_tuk",
          driver_phone: "+85512999888",
          driver_vehicle_type: "passapp",
          driver_vehicle_plate: "BTB 2B-3333",
          driver_approval_status: "approved",
          potential_duplicates: [
            {
              id: 2,
              name_en: "Wat Banan",
              name_km: "វត្តបាណន់",
              area: 2,
              area_name: "Banan",
              is_active: true,
              match_reasons: ["similar_name"],
              distance_meters: null,
            },
          ],
        },
      ],
    });
    mockApproveDestinationRequest.mockResolvedValue({
      id: 10,
      name_en: "Banan Grape Farm",
      resolved_destination_name_en: "Battambang Vineyard",
      driver_name: "Driver Sokha",
      status: "approved",
      resolution_type: "created_new",
    });
    mockRejectDestinationRequest.mockResolvedValue({
      id: 10,
      name_en: "Banan Grape Farm",
      driver_name: "Driver Sokha",
      status: "rejected",
      review_note: "Incomplete location details.",
    });
  });

  it("lists, creates, and deletes destinations via confirmation dialog", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ManageDestinationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Bamboo Train")).toBeInTheDocument();
    expect(screen.getByText("Wat Banan")).toBeInTheDocument();

    // Create destination with interactive map picker
    await user.click(screen.getByRole("button", { name: /manage\.destinations\.addBtn/ }));
    await user.type(await screen.findByLabelText("manage.destinations.nameEn"), "Phnom Sampeau");
    await user.click(screen.getByRole("button", { name: "Pin test location" }));
    expect(screen.getByLabelText("manage.destinations.addressLabel")).toHaveValue(
      "Psar Nath, Battambang"
    );
    await user.click(screen.getByRole("button", { name: /common\.saveChanges/ }));

    await waitFor(() => expect(mockCreateDestination).toHaveBeenCalledTimes(1));
    const fd = mockCreateDestination.mock.calls[0][0];
    expect(fd.get("name_en")).toBe("Phnom Sampeau");
    expect(fd.get("area")).toBe("1");
    expect(fd.get("address")).toBe("Psar Nath, Battambang");
    expect(fd.get("latitude")).toBe("13.095700");
    expect(fd.get("longitude")).toBe("103.202200");

    // Delete destination with 0 bookings -> opens confirm modal with driver warning
    const deleteButtons = screen.getAllByRole("button", { name: "manage.destinations.deleteBtn" });
    await user.click(deleteButtons[0]);
    expect(await screen.findByText(/deleteDriversWarning/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "manage.destinations.confirmDeleteBtn" }));
    await waitFor(() => expect(mockDeleteDestination).toHaveBeenCalledWith(1));
  });

  it("blocks permanent delete when bookings exist and allows deactivate instead", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ManageDestinationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Wat Banan")).toBeInTheDocument();

    const deleteButtons = screen.getAllByRole("button", { name: "manage.destinations.deleteBtn" });
    await user.click(deleteButtons[1]);

    expect(await screen.findByText(/deleteBookingsBlocked/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "manage.destinations.confirmDeleteBtn" })
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "manage.destinations.deactivateInsteadBtn" })
    );
    await waitFor(() => expect(mockUpdateDestination).toHaveBeenCalledTimes(1));
    expect(mockUpdateDestination.mock.calls[0][0]).toBe(2);
    expect(mockUpdateDestination.mock.calls[0][1].get("is_active")).toBe("false");
  });

  it("filters destinations by search, area, and active status", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ManageDestinationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Bamboo Train")).toBeInTheDocument();

    await user.type(
      screen.getByLabelText("manage.destinations.searchPlaceholder"),
      "Banan"
    );
    await user.selectOptions(screen.getByLabelText("manage.destinations.colArea"), "2");
    await user.selectOptions(screen.getByLabelText("common.status"), "inactive");

    await waitFor(() => {
      const lastCall = mockGetDestinations.mock.calls.at(-1)?.[0];
      expect(lastCall).toEqual({ search: "Banan", area: "2", is_active: "false" });
    });
  });

  it("filters locations by selected area and sends clearable optional fields on edit", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ManageDestinationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Bamboo Train")).toBeInTheDocument();

    const editButtons = screen.getAllByRole("button", { name: "manage.destinations.editBtn" });
    await user.click(editButtons[0]);

    // Existing coordinates and area load into LocationPickerMap
    expect(await screen.findByTestId("map-coords")).toHaveTextContent("13.081234,103.229876");
    expect(screen.getByTestId("map-area")).toHaveTextContent("Battambang City");

    // Area 1 is selected -> City Center is available, Banan Hill is filtered out
    const locSelect = await screen.findByLabelText("manage.destinations.linkedLocation");
    expect(locSelect).toHaveValue("5");
    expect(screen.queryByRole("option", { name: "Banan Hill" })).not.toBeInTheDocument();

    // Switching to Area 2 resets location and shows Banan Hill
    const areaSelect = screen.getByLabelText("manage.destinations.colArea", {
      selector: "#dest-area",
    });
    await user.selectOptions(areaSelect, "2");
    expect(locSelect).toHaveValue("");
    expect(screen.getByRole("option", { name: "Banan Hill" })).toBeInTheDocument();

    // Clear suggested fare and mark remove photo
    const fareInput = screen.getByLabelText("manage.destinations.suggestedFareRiel");
    await user.clear(fareInput);
    await user.click(screen.getByLabelText("manage.destinations.removePhoto"));

    await user.click(screen.getByRole("button", { name: /common\.saveChanges/ }));
    await waitFor(() => expect(mockUpdateDestination).toHaveBeenCalledTimes(1));

    const fd = mockUpdateDestination.mock.calls[0][1];
    expect(fd.get("location")).toBe("");
    expect(fd.get("suggested_fare_riel")).toBe("");
    expect(fd.get("clear_photo")).toBe("true");
  });

  it("displays pending driver destination requests, lets moderator edit details, and approves", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/manage/destinations?tab=requests"]}>
        <ManageDestinationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Banan Grape Farm")).toBeInTheDocument();
    expect(screen.getByText("Driver Sokha")).toBeInTheDocument();
    expect(screen.getByText("$12.50")).toBeInTheDocument();
    expect(screen.getByText("150 min")).toBeInTheDocument();
    expect(screen.getByText(/possibleDuplicateBadge/)).toBeInTheDocument();

    // Open review modal for first request
    const reviewBtns = screen.getAllByRole("button", { name: /manage\.destRequests\.reviewBtn/ });
    await user.click(reviewBtns[0]);

    // Inspect driver info & original note inside modal
    expect(await screen.findByText("+85512345678")).toBeInTheDocument();
    expect(screen.getByText("Best in late afternoon.")).toBeInTheDocument();

    // Edit destination English name and pin coordinates via map picker before approval
    expect(screen.getByTestId("map-area")).toHaveTextContent("Banan");
    await user.click(screen.getByRole("button", { name: "Pin test location" }));
    const nameInput = screen.getByLabelText(/manage\.destinations\.nameEn/);
    await user.clear(nameInput);
    await user.type(nameInput, "Battambang Vineyard");

    await user.click(
      screen.getByRole("button", { name: /manage\.destRequests\.approveCreateBtn/ })
    );

    await waitFor(() => expect(mockApproveDestinationRequest).toHaveBeenCalledTimes(1));
    expect(mockApproveDestinationRequest).toHaveBeenCalledWith(
      10,
      expect.objectContaining({
        mode: "create_new",
        name_en: "Battambang Vineyard",
        area: 2,
        address: "Psar Nath, Battambang",
        latitude: "13.095700",
        longitude: "103.202200",
        estimated_duration_minutes: 150,
        suggested_fare_riel: 50000,
      })
    );
    expect(await screen.findByText(/approvedCreatedMsg/)).toBeInTheDocument();
  });

  it("supports linking a near-duplicate driver suggestion to an existing destination", async () => {
    const user = userEvent.setup();
    mockApproveDestinationRequest.mockResolvedValueOnce({
      id: 11,
      name_en: "Wat Banan Hill",
      resolved_destination_name_en: "Wat Banan",
      driver_name: "Driver Dara",
      status: "approved",
      resolution_type: "linked_existing",
    });

    render(
      <MemoryRouter initialEntries={["/manage/destinations?tab=requests"]}>
        <ManageDestinationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Wat Banan Hill")).toBeInTheDocument();
    const reviewBtns = screen.getAllByRole("button", { name: /manage\.destRequests\.reviewBtn/ });
    await user.click(reviewBtns[1]);

    // Duplicate warning shown with quick-link button
    expect(await screen.findByText("manage.destRequests.duplicateWarningTitle")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /manage\.destRequests\.useExistingBtn/ })
    );

    // Confirm approve & link existing
    await user.click(
      screen.getByRole("button", { name: /manage\.destRequests\.approveLinkBtn/ })
    );

    await waitFor(() => expect(mockApproveDestinationRequest).toHaveBeenCalledTimes(1));
    expect(mockApproveDestinationRequest).toHaveBeenCalledWith(11, {
      mode: "link_existing",
      existing_destination: 2,
      review_note: "",
    });
    expect(await screen.findByText(/approvedLinkedMsg/)).toBeInTheDocument();
  });

  it("allows moderator to reject a pending request with an optional reason", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/manage/destinations?tab=requests"]}>
        <ManageDestinationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Banan Grape Farm")).toBeInTheDocument();
    const reviewBtns = screen.getAllByRole("button", { name: /manage\.destRequests\.reviewBtn/ });
    await user.click(reviewBtns[0]);

    await user.click(screen.getByRole("tab", { name: /manage\.destRequests\.modeReject/ }));
    const reasonBox = await screen.findByLabelText("manage.destRequests.rejectReasonLabel");
    await user.type(reasonBox, "Incomplete location details.");
    await user.click(
      screen.getByRole("button", { name: /manage\.destRequests\.confirmRejectBtn/ })
    );

    await waitFor(() =>
      expect(mockRejectDestinationRequest).toHaveBeenCalledWith(
        10,
        "Incomplete location details."
      )
    );
    expect(await screen.findByText(/rejectedMsg/)).toBeInTheDocument();
  });
});
