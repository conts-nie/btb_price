import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SubmitPricePage } from "../SubmitPricePage";

const mockNavigate = vi.fn();
const mockSubmitPrice = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/api/catalog", () => ({
  getCategories: vi.fn(() =>
    Promise.resolve([{ id: 1, name_en: "Drinks", name_km: "ភេសជ្ជៈ" }])
  ),
  getAreas: vi.fn(() =>
    Promise.resolve([{ id: 10, name: "Battambang City" }])
  ),
  getLocations: vi.fn(() =>
    Promise.resolve([{ id: 17, name: "Forest Coffee and Bakery", area: 10 }])
  ),
  getItems: vi.fn(() =>
    Promise.resolve({
      results: [{ id: 7, name_en: "Latte", name_km: "ឡាតេ", category: 1, unit_name: "cup" }],
      next: null,
    })
  ),
}));

vi.mock("@/api/prices", () => ({
  submitPrice: (...args) => mockSubmitPrice(...args),
}));

vi.mock("@/components/LocationPickerMap", () => ({
  LocationPickerMap: () => <div data-testid="mock-location-picker" />,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ canSubmitPrices: true }),
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    pickName: (obj, enKey) => obj?.[enKey] || "",
  }),
}));

const mockT = (key, opts) => {
  if (key === "submit.descriptionCounter") return `${opts.count}/${opts.max}`;
  return opts ? `${key}:${JSON.stringify(opts)}` : key;
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

async function fillRequiredFields(user) {
  await screen.findByLabelText(/submit\.pricePaidLabel/);
  await user.selectOptions(screen.getByLabelText(/common\.category/), "1");
  await user.selectOptions(screen.getByLabelText(/submit\.itemLabel/), "7");
  await user.selectOptions(screen.getByLabelText(/submit\.placeMarketLabel/), "17");
  await user.type(screen.getByLabelText(/submit\.pricePaidLabel/), "8000");
}

describe("SubmitPricePage optional description", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSubmitPrice.mockResolvedValue({ id: 99 });
  });

  it("submits cleanly with an empty description and sends empty string in FormData", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/submit"]}>
        <SubmitPricePage />
      </MemoryRouter>
    );

    await fillRequiredFields(user);
    expect(screen.getByTestId("description-counter")).toHaveTextContent("0/300");

    await user.click(screen.getByRole("button", { name: /submit\.submitBtn/ }));

    await waitFor(() => expect(mockSubmitPrice).toHaveBeenCalledTimes(1));
    const formData = mockSubmitPrice.mock.calls[0][0];
    expect(formData).toBeInstanceOf(FormData);
    expect(formData.get("description")).toBe("");
    expect(mockNavigate).toHaveBeenCalledWith("/my-prices", { state: { submitted: true } });
  });

  it("updates live counter, enforces the 300-character limit, and submits description text", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/submit"]}>
        <SubmitPricePage />
      </MemoryRouter>
    );

    await fillRequiredFields(user);
    const textarea = screen.getByLabelText(/submit\.descriptionLabel/);
    expect(textarea).toHaveAttribute("maxlength", "300");

    // Attempt to enter 320 characters -> clamped at 300
    fireEvent.change(textarea, { target: { value: "a".repeat(320) } });
    expect(textarea.value).toHaveLength(300);
    expect(screen.getByTestId("description-counter")).toHaveTextContent("300/300");

    // Enter normal multiline text with outer whitespace (31 chars total)
    fireEvent.change(textarea, { target: { value: "  Large iced latte\nLess sugar  " } });
    expect(screen.getByTestId("description-counter")).toHaveTextContent("31/300");

    await user.click(screen.getByRole("button", { name: /submit\.submitBtn/ }));

    await waitFor(() => expect(mockSubmitPrice).toHaveBeenCalledTimes(1));
    const formData = mockSubmitPrice.mock.calls[0][0];
    expect(formData.get("description")).toBe("Large iced latte\nLess sugar");
    // Form state resets after successful submit
    expect(textarea.value).toBe("");
  });

  it("renders backend validation error under the description field", async () => {
    mockSubmitPrice.mockRejectedValueOnce({
      response: {
        data: {
          description: ["Description must be 300 characters or fewer."],
        },
      },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/submit"]}>
        <SubmitPricePage />
      </MemoryRouter>
    );

    await fillRequiredFields(user);
    const textarea = screen.getByLabelText(/submit\.descriptionLabel/);
    fireEvent.change(textarea, { target: { value: "Some note" } });

    await user.click(screen.getByRole("button", { name: /submit\.submitBtn/ }));

    await waitFor(() =>
      expect(
        textarea.parentElement.querySelector("p.text-destructive")
      ).toHaveTextContent("Description must be 300 characters or fewer.")
    );
    expect(textarea).toHaveValue("Some note");
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("shows inline field errors for missing required fields and preserves entered data", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/submit"]}>
        <SubmitPricePage />
      </MemoryRouter>
    );

    const priceInput = await screen.findByLabelText(/submit\.pricePaidLabel/);
    const descInput = screen.getByLabelText(/submit\.descriptionLabel/);
    await user.type(priceInput, "6000");
    await user.type(descInput, "Extra pork");

    // Live approximate USD conversion shows for KHR entries.
    expect(screen.getByText(/\$1\.50/)).toBeInTheDocument();

    // Submit with item and place missing.
    await user.click(screen.getByRole("button", { name: /submit\.submitBtn/ }));

    expect(await screen.findByText("submit.validation.itemRequired")).toBeInTheDocument();
    expect(screen.getByText("submit.validation.locationRequired")).toBeInTheDocument();
    expect(screen.getByLabelText(/submit\.itemLabel/)).toHaveAttribute("aria-invalid", "true");

    // Entered values are preserved after validation fails.
    expect(priceInput).toHaveValue(6000);
    expect(descInput).toHaveValue("Extra pork");
    expect(mockSubmitPrice).not.toHaveBeenCalled();
  });
});
