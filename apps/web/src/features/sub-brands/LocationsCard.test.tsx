import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui";
import type { AdminSubBrand } from "../../types/api";
import { LocationsCard } from "./LocationsCard";

const shown = vi.fn();
const get = vi.fn(async () => ({ limits: { sub_brands: 2, stores: 2, people_per_store: 5 }, sub_brands_used: 2, stores: [{ name: "Bangalore", people: 0 }, { name: "Hyderabad", people: 0 }], sales_email: null }));
vi.mock("../../lib/api", () => ({ api: {}, ApiError: class extends Error {}, get: () => get(), showPlanLimit: (d: unknown) => shown(d) }));

async function clickAdd(stores: string[]) {
  const sb = { id: "sb1", name: "Tentuff", is_active: true, brand: { id: "b1", name: "SSA India" },
    locations: stores.map((name) => ({ id: name, name, address: null, is_active: true })) } as unknown as AdminSubBrand;
  const qc = new QueryClient();
  render(<QueryClientProvider client={qc}><ToastProvider><LocationsCard sb={sb} /></ToastProvider></QueryClientProvider>);
  await waitFor(() => expect(qc.isFetching()).toBe(0));
  await userEvent.setup().click(screen.getByRole("button", { name: "Add location" }));
}

describe("LocationsCard", () => {
  it("shows the plan limit on the click, without opening the form", async () => {
    await clickAdd(["Hyderabad", "Bangalore"]);
    expect(shown).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining("allows 2 store locations") }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("still lets a sub-brand add a store the brand already has", async () => {
    shown.mockClear();
    await clickAdd(["Hyderabad"]);
    expect(shown).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveTextContent("You can add: Bangalore");
  });
});
