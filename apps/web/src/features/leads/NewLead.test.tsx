import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui";
import NewLead from "./NewLead";

const post = vi.fn();
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("../../lib/api", () => ({
  api: { post: (...a: unknown[]) => post(...a) },
  apiUrl: (p: string) => p,
  ApiError: class extends Error {},
  get: vi.fn(async (url: string) => {
    if (url === "/public/sub-brands") return [{ id: "sb1", name: "Moon & Baker", brand: { id: "b1", name: "SSA India" }, locations: [{ name: "Hyderabad", address: null }, { name: "Bangalore", address: null }] }];
    return { sub_brand: { id: "sb1", name: "Moon & Baker" }, brand: { id: "b1", name: "SSA India" }, assigned_manager: { id: "u1", full_name: "Rahul Sharma" } };
  }),
}));

const lead = {
  id: "0b7e73d2-6e39-41fc-ad55-e5fe1ffa2593", full_name: "Rahul Patel", reason: "Project discussion", has_photo: false, repeat_count: 0, already_checked_in: false, can_open: false,
  brand: { id: "b1", name: "SSA India" }, sub_brand: { id: "sb1", name: "Moon & Baker" },
  assigned_manager: { id: "u1", full_name: "Rahul Sharma" },
};

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider><MemoryRouter><NewLead /></MemoryRouter></ToastProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe("NewLead (public reception form)", () => {
  beforeEach(() => post.mockReset());

  it("shows inline validation and does not submit an empty form", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Check in" }));
    expect(await screen.findByText("Enter the visitor's full name")).toBeInTheDocument(); // inline, under the field
    expect(await screen.findByText(/details need attention/i)).toBeInTheDocument(); // and the toast
    expect(screen.getByText("Select a sub-brand")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("previews the desk, submits with an Idempotency-Key and shows the confirmation", async () => {
    post.mockResolvedValue({ data: { data: lead } });
    const user = setup();
    await user.type(screen.getByLabelText("Full name"), "Rahul Patel");
    await user.type(screen.getByLabelText("Email address (optional)"), "r@example.com");
    await user.type(screen.getByLabelText("Phone number"), "9876543210");
    await user.click(screen.getByRole("combobox", { name: "Why are you visiting?" }));
    await user.click(await screen.findByRole("option", { name: "Other" }));
    await user.type(screen.getByLabelText("Reason for visit"), "Project discussion");
    await user.click(await screen.findByRole("radio", { name: /Moon & Baker/ }));
    await user.click(screen.getByRole("radio", { name: "Bangalore" }));
    await user.type(screen.getByLabelText("Location"), "Surat");
    await user.click(screen.getByRole("combobox", { name: "How did you hear about us?" }));
    await user.click(await screen.findByRole("option", { name: "Referral" }));
    await user.click(screen.getByRole("radio", { name: "New customer" }));
    expect(await screen.findByText(/A manager from Moon & Baker will meet you/)).toBeInTheDocument(); // read-only preview (no fixed manager: check-ins rotate)

    await user.click(screen.getByRole("button", { name: "Check in" }));
    expect(await screen.findByRole("heading", { name: /checked in, Rahul/i })).toBeInTheDocument();
    expect(screen.getByText("Rahul Sharma")).toBeInTheDocument();

    const [url, body, cfg] = post.mock.calls[0];
    expect(url).toBe("/leads");
    expect(Object.keys(body).sort()).toEqual(["customer_type", "email", "full_name", "lead_source", "location", "phone", "reason", "store", "sub_brand_id"]); // blanks, channel and assignee are not sent
    expect(cfg.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);

    await user.click(screen.getByRole("button", { name: /check in another visitor/i }));
    await waitFor(() => expect(screen.getByLabelText("Full name")).toHaveValue(""));
  });
});
