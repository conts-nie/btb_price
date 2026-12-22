import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { StarRating } from "../StarRating";

const mockT = (key, opts) => {
  if (!opts) return key;
  return `${key}:${JSON.stringify(opts)}`;
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

describe("StarRating", () => {
  it("renders average, count, and partial-fill widths", () => {
    render(<StarRating value={4.3} count={12} />);

    expect(screen.getByText("4.3")).toBeInTheDocument();
    expect(screen.getByText("(12)")).toBeInTheDocument();

    const fills = screen.getAllByTestId("star-fill");
    expect(fills).toHaveLength(5);
    expect(fills.map((el) => el.style.width)).toEqual([
      "100%",
      "100%",
      "100%",
      "100%",
      "30%",
    ]);
  });

  it("shows noRatings message and empty stars when count is 0", () => {
    render(<StarRating value={null} count={0} />);

    expect(screen.getByText("rating.noRatings")).toBeInTheDocument();
    const fills = screen.getAllByTestId("star-fill");
    expect(fills.every((el) => el.style.width === "0%")).toBe(true);
  });

  it("previews stars on hover and restores average on mouse leave", async () => {
    const user = userEvent.setup();
    render(<StarRating value={4.3} count={12} />);

    const radios = screen.getAllByRole("radio");
    await user.hover(radios[1]);
    expect(screen.getAllByTestId("star-fill").map((el) => el.style.width)).toEqual([
      "100%",
      "100%",
      "0%",
      "0%",
      "0%",
    ]);

    await user.unhover(radios[1]);
    expect(screen.getAllByTestId("star-fill").map((el) => el.style.width)).toEqual([
      "100%",
      "100%",
      "100%",
      "100%",
      "30%",
    ]);
  });

  it("calls onRate(n) on click and onClear() when clicking the same star or Remove", async () => {
    const user = userEvent.setup();
    const onRate = vi.fn();
    const onClear = vi.fn();

    const { rerender } = render(
      <StarRating value={4.0} count={3} myRating={null} onRate={onRate} onClear={onClear} />
    );

    const radios = screen.getAllByRole("radio");
    await user.click(radios[3]);
    expect(onRate).toHaveBeenCalledWith(4);
    expect(onClear).not.toHaveBeenCalled();

    rerender(
      <StarRating value={4.0} count={3} myRating={4} onRate={onRate} onClear={onClear} />
    );
    expect(screen.getByText(/rating\.yourRating/)).toBeInTheDocument();
    expect(screen.getAllByRole("radio")[3]).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getAllByRole("radio")[3]);
    expect(onClear).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "rating.remove" }));
    expect(onClear).toHaveBeenCalledTimes(2);
  });

  it("supports arrow keys to change value and Enter/Space to confirm", async () => {
    const user = userEvent.setup();
    const onRate = vi.fn();
    render(<StarRating value={3.0} count={2} onRate={onRate} />);

    const radios = screen.getAllByRole("radio");
    radios[0].focus();
    expect(radios[0]).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(radios[1]).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(onRate).toHaveBeenCalledWith(2);

    await user.keyboard("{ArrowRight}{ }");
    expect(radios[2]).toHaveFocus();
    expect(onRate).toHaveBeenCalledWith(3);
  });

  it("ignores clicks in readOnly mode", () => {
    const onRate = vi.fn();
    const onClear = vi.fn();
    render(
      <StarRating value={4.0} count={5} myRating={4} onRate={onRate} onClear={onClear} readOnly />
    );

    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("star-3"));
    expect(onRate).not.toHaveBeenCalled();
    expect(onClear).not.toHaveBeenCalled();
  });
});
