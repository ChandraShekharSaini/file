import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui";
import { ImportLeads } from "./ImportLeads";

const post = vi.fn();
vi.mock("../../lib/api", () => ({
  api: { post: (...a: unknown[]) => post(...a) },
  ApiError: class extends Error {},
  get: vi.fn(async (url: string) => (url === "/sub-brands"
    ? [{ id: "sb1", name: "Moon & Baker", usable: true, brand: { id: "b1", name: "SSA India" }, locations: [] }]
    : [{ id: "ev1", name: "Home Expo", sub_brand: { id: "sb1", name: "Moon & Baker" } }])),
}));

const result = (dry: boolean) => ({ dry_run: dry, total: 3, created: 2, skipped: 1, failed: 0,
  problems: [{ row: 4, name: "Asha Rao", outcome: "skipped", message: "Already a customer of this sub-brand (same phone or email)" }] });

describe("ImportLeads", () => {
  beforeEach(() => { post.mockReset(); post.mockImplementation(async (_u: string, _b: unknown, cfg: { params: { dry_run: boolean } }) => ({ data: { data: result(cfg.params.dry_run) } })); });

  it("checks the file first and saves only after the user confirms", async () => {
    const user = userEvent.setup();
    render(<QueryClientProvider client={new QueryClient()}><ToastProvider><ImportLeads /></ToastProvider></QueryClientProvider>);
    await user.click(screen.getByRole("button", { name: "Import" }));
    const check = screen.getByRole("button", { name: "Check file" });
    expect(check).toBeDisabled(); // no file yet
    await user.upload(screen.getByLabelText("File"), new File(["Name,Phone\nAsha,9876543210"], "leads.csv", { type: "text/csv" }));
    await user.click(await screen.findByRole("combobox", { name: "Event (optional)" }));
    await user.click(await screen.findByRole("option", { name: "Home Expo" }));
    await user.click(screen.getByRole("button", { name: "Check file" }));

    expect(await screen.findByText("Will be added")).toBeInTheDocument();
    expect(screen.getByText(/Already a customer of this sub-brand/)).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][2].params).toMatchObject({ sub_brand_id: "sb1", event_id: "ev1", dry_run: true });

    await user.click(screen.getByRole("button", { name: "Import 2 customers" }));
    expect(await screen.findByText("Added")).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1][2].params).toMatchObject({ dry_run: false });
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  });

  it("refuses a file over 2 MB without sending it", async () => {
    const user = userEvent.setup();
    render(<QueryClientProvider client={new QueryClient()}><ToastProvider><ImportLeads /></ToastProvider></QueryClientProvider>);
    await user.click(screen.getByRole("button", { name: "Import" }));
    await user.upload(screen.getByLabelText("File"), new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.csv", { type: "text/csv" }));
    expect(await screen.findByText(/over 2 MB/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check file" })).toBeDisabled();
    expect(post).not.toHaveBeenCalled();
  });
});
