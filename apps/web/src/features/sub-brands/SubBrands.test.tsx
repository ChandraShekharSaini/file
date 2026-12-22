import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui";
import SubBrands from "./SubBrands";

const shown = vi.fn();
let used = 2;
const get = vi.fn(async (url: string) => {
  if (url === "/brands") return [{ id: "b1", name: "SSA", is_active: true, admins: [] }];
  if (url === "/brands/b1/plan") return { limits: { sub_brands: 2, stores: 2, people_per_store: 5 }, sub_brands_used: used, stores: [], sales_email: null };
  return [];
});
vi.mock("../../lib/api", () => ({ api: {}, ApiError: class extends Error {}, get: (url: string) => get(url), showPlanLimit: (d: unknown) => shown(d) }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));

const open = async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ToastProvider><SubBrands /></ToastProvider></MemoryRouter></QueryClientProvider>);
  await waitFor(() => expect(get).toHaveBeenCalledWith("/brands/b1/plan"));
  await userEvent.click(screen.getByRole("button", { name: /new sub-brand/i }));
};

describe("New sub-brand", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("shows the plan limit on the click, without opening the form", async () => {
    used = 2;
    await open();
    expect(shown).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the form while there is room", async () => {
    used = 1;
    await open();
    expect(shown).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
