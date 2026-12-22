import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui";
import { PlanCard } from "./PlanCard";

const patch = vi.fn(async (..._: unknown[]) => ({}));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: { role: "super_admin" } }) }));
vi.mock("../../lib/api", () => ({
  api: { patch: (...a: unknown[]) => patch(...a) },
  ApiError: class extends Error {},
  get: vi.fn(async () => ({ limits: { sub_brands: 2, stores: 2, people_per_store: 5 }, sub_brands_used: 2, stores: [{ name: "Hyderabad", people: 3 }], sales_email: "sales@example.com" })),
}));

describe("PlanCard", () => {
  it("shows usage and lets a super admin change the limits", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider><PlanCard brand={{ id: "b1", name: "Acme", description: null, logo_url: null, logo_bg: null, is_active: true, admins: [] }} /></ToastProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("meter", { name: "Managers in Hyderabad" })).toHaveAttribute("aria-valuenow", "3");
    expect(screen.getByText("2 of 2 (full)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact sales" })).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Change limits" }));
    const people = screen.getByLabelText("Managers per store");
    await user.clear(people);
    await user.type(people, "6");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(patch).toHaveBeenCalledWith("/brands/b1/limits", { sub_brands: 2, stores: 2, people_per_store: 6 });
  });
});
