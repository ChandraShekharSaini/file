import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui";
import Events from "./Events";

let role = "sub_brand_admin";
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", role } }) }));
const event = { id: "ev1", name: "Home Expo", venue: "HITEX", starts_on: "2026-03-01", ends_on: "2026-03-03", is_active: true,
  brand: { id: "b1", name: "SSA India" }, sub_brand: { id: "sb1", name: "Moon & Baker" }, lead_count: 12, won_count: 3, created_at: "2026-01-01T00:00:00Z" };
vi.mock("../../lib/api", () => ({
  api: {}, ApiError: class extends Error {},
  get: vi.fn(async (url: string) => (url === "/events" ? [event] : {
    ...event, by_status: [{ key: "new", name: "New", count: 9 }, { key: "won", name: "Won", count: 3 }], by_source: [{ key: "Referral", name: "Referral", count: 12 }],
    by_manager: [{ key: "u2", name: "Priya Nair", count: 12 }], daily: [], quotation_total: "250000.00", order_total: "90000.00" })),
}));

const view = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ToastProvider><MemoryRouter><Events /></MemoryRouter></ToastProvider>
  </QueryClientProvider>,
);

describe("Events", () => {
  it("lists events with their lead counts and opens the numbers for one", async () => {
    role = "sub_brand_admin";
    view();
    expect(await screen.findByText("Home Expo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New event/ })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("row", { name: "View Home Expo" }));
    expect(await screen.findByText("By lead source")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument(); // 3 won of 12
    expect(screen.getByRole("link", { name: /View the 12 leads/ })).toHaveAttribute("href", "/check-ins?event=ev1");
    expect(screen.getByText("Priya Nair")).toBeInTheDocument();
  });

  it("is read-only for managers", async () => {
    role = "manager";
    view();
    expect(await screen.findByText("Home Expo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New event/ })).not.toBeInTheDocument();
  });
});
