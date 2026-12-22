import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ManageDriversPage } from "../ManageDriversPage";

const mockGetManageDrivers = vi.fn();
const mockApproveDriver = vi.fn();
const mockRejectDriver = vi.fn();
const mockSuspendDriver = vi.fn();
const mockGetManageBookings = vi.fn();

vi.mock("@/api/manage", () => ({
  getManageDrivers: (...args) => mockGetManageDrivers(...args),
  approveDriver: (...args) => mockApproveDriver(...args),
  rejectDriver: (...args) => mockRejectDriver(...args),
  suspendDriver: (...args) => mockSuspendDriver(...args),
  getManageBookings: (...args) => mockGetManageBookings(...args),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

const PENDING_DRIVER = {
  id: 12,
  username: "dara_tuk",
  phone: "+85512999000",
  phone_verified: true,
  display_name: "Dara",
  vehicle_type: "tuk_tuk",
  vehicle_plate: "BTB 1A-1234",
  max_passengers: 4,
  national_id_number: "090123456",
  license_number: "DL-7788",
  has_id_document: true,
  approval_status: "pending",
  is_accepting_bookings: true,
  destinations: [{ destination: 1, destination_name_en: "Bamboo Train", default_fare_riel: 40000 }],
  created_at: "2026-12-16T08:00:00Z",
};

describe("ManageDriversPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetManageDrivers.mockResolvedValue({ count: 1, results: [PENDING_DRIVER], next: null, previous: null });
    mockGetManageBookings.mockResolvedValue({
      count: 1,
      results: [
        {
          id: 55,
          destination_name_en: "Bamboo Train",
          pickup_location: "Classy Hotel",
          driver_name: "Dara",
          driver_phone: "+85512999000",
          visitor_name: "Sokha",
          visitor_phone: "+85512111000",
          travel_date: "2026-12-20",
          pickup_time: "09:00:00",
          duration_minutes: 120,
          passenger_count: 2,
          agreed_fare_riel: 45000,
          status: "confirmed",
        },
      ],
      next: null,
      previous: null,
    });
    mockApproveDriver.mockResolvedValue({ ...PENDING_DRIVER, approval_status: "approved" });
    mockRejectDriver.mockResolvedValue({ ...PENDING_DRIVER, approval_status: "rejected" });
  });

  it("reviews and approves a pending driver and inspects protected ID document path", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ManageDriversPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Dara")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /manage\.drivers\.reviewBtn/ }));

    expect(await screen.findByText("090123456")).toBeInTheDocument();
    const docImg = screen.getByAltText("manage.drivers.idDocument");
    expect(docImg).toHaveAttribute("src", "/api/bookings/drivers/12/document/");

    await user.click(screen.getByRole("button", { name: /manage\.drivers\.approveBtn/ }));
    await waitFor(() => expect(mockApproveDriver).toHaveBeenCalledWith(12));
    expect(await screen.findByText(/manage\.drivers\.approvedMsg/)).toBeInTheDocument();
  });

  it("rejects a driver with a reason and views bookings overview tab", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ManageDriversPage />
      </MemoryRouter>
    );

    await screen.findByText("Dara");
    await user.click(screen.getByRole("button", { name: /manage\.drivers\.reviewBtn/ }));
    await user.click(await screen.findByRole("button", { name: /manage\.drivers\.rejectBtn/ }));
    await user.type(screen.getByLabelText("manage.drivers.rejectReasonLabel"), "Blurry ID");
    await user.click(screen.getByRole("button", { name: /manage\.drivers\.confirmReject/ }));

    await waitFor(() => expect(mockRejectDriver).toHaveBeenCalledWith(12, "Blurry ID"));

    await user.click(screen.getByRole("tab", { name: /manage\.drivers\.tabBookings/ }));
    expect(await screen.findByText("Classy Hotel")).toBeInTheDocument();
    expect(screen.getByText("#55")).toBeInTheDocument();
  });
});
