import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ClipboardList, Users } from "lucide-react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./CommandPalette";

const get = vi.fn();
vi.mock("../../lib/api", () => ({ get: (...a: unknown[]) => get(...a) }));

const pages = [{ to: "/check-ins", label: "Check-ins", icon: ClipboardList }, { to: "/team", label: "Team", icon: Users }];
const results = {
  query: "rahul",
  groups: [
    { kind: "check_in", label: "Check-ins", total: 1, hits: [{ id: "l1", title: "Rahul Patel", subtitle: "Moon & Baker · r@example.com", meta: "2026-12-06", ref: "r@example.com" }] },
    { kind: "person", label: "People", total: 1, hits: [{ id: "u1", title: "Rahul Sharma", subtitle: "rahul@ssa.com", meta: "Manager", ref: null }] },
  ],
};

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search}</p>; }
function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={qc}><MemoryRouter>
      <CommandPalette open onOpenChange={onOpenChange} pages={pages} /><Where />
    </MemoryRouter></QueryClientProvider>,
  );
  return { user: userEvent.setup(), onOpenChange };
}

describe("CommandPalette", () => {
  beforeEach(() => { get.mockReset(); get.mockResolvedValue(results); });

  it("lists the page shortcuts first and does not call the API for a short term", async () => {
    const { user } = setup();
    expect(screen.getByText("Team")).toBeInTheDocument();
    await user.type(screen.getByRole("combobox"), "t");
    expect(get).not.toHaveBeenCalled();
  });

  it("searches the API, groups the hits and opens a check-in filtered by its email", async () => {
    const { user, onOpenChange } = setup();
    await user.type(screen.getByRole("combobox"), "rahul");
    expect(await screen.findByText("Rahul Patel")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/search", { q: "rahul", limit: 6 });
    expect(screen.getByText("Rahul Sharma")).toBeInTheDocument();
    await user.click(screen.getByText("Rahul Patel"));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/check-ins?q=r%40example.com"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("falls back to a full check-in search for the typed text", async () => {
    const { user } = setup();
    await user.type(screen.getByRole("combobox"), "rahul");
    await user.click(await screen.findByText(/Search all check-ins for/));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/check-ins?q=rahul"));
  });

  it("shows an empty state when nothing matches", async () => {
    get.mockResolvedValue({ query: "zzzz", groups: [] });
    const { user } = setup();
    await user.type(screen.getByRole("combobox"), "zzzz");
    expect(await screen.findByText(/No results for/)).toBeInTheDocument();
  });
});
