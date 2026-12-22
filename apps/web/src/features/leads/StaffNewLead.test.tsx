import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui";
import StaffNewLead from "./StaffNewLead";

const post = vi.fn();
let unavailable = false;
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", role: "manager", store: "Hyderabad" } }) }));
vi.mock("../../lib/api", () => ({
  api: { post: (...a: unknown[]) => post(...a) },
  apiUrl: (p: string) => p,
  ApiError: class extends Error {},
  get: vi.fn(async (url: string) => {
    if (url === "/sub-brands") return [{ id: "sb1", name: "Moon & Baker", usable: true, locations: [{ id: "x1", name: "Hyderabad", is_active: true }, { id: "x2", name: "Bangalore", is_active: true }], brand: { id: "b1", name: "SSA India" } }];
    if (url === "/public/sub-brands" || url === "/events") return [];
    return [{ id: "u2", full_name: "Priya Nair", store: "Hyderabad", active_leads: 3 }, { id: "u3", full_name: "Kiran Rao", store: "Bangalore", active_leads: 1 }];
  }),
}));

const created = {
  id: "l1", full_name: "Rahul Patel", reason: "Windows", has_photo: false, repeat_count: 0, already_checked_in: false, can_open: false,
  brand: { id: "b1", name: "SSA India" }, sub_brand: { id: "sb1", name: "Moon & Baker" }, assigned_manager: { id: "u2", full_name: "Priya Nair" },
};
const preview = () => ({
  suggested: unavailable ? null : { id: "u2", full_name: "Priya Nair" }, method: unavailable ? "previous_unavailable" : "previous",
  previous: { id: "u2", full_name: unavailable ? "Arjun Rao" : "Priya Nair", store: "Hyderabad" }, previous_unavailable: unavailable, existing_customer: true,
});

async function fill() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider><MemoryRouter><StaffNewLead /></MemoryRouter></ToastProvider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("radio", { name: "Phone enquiry" }));
  await user.type(screen.getByLabelText("Full name"), "Rahul Patel");
  await user.type(screen.getByLabelText("Email address (optional)"), "r@example.com");
  await user.type(screen.getByLabelText("Phone number"), "9876543210");
  await user.type(screen.getByLabelText("Location"), "Surat");
  await user.click(screen.getByRole("combobox", { name: "How did they hear about us?" }));
    await user.click(await screen.findByRole("option", { name: "Referral" }));
  await user.type(screen.getByLabelText("Enquiry notes"), "Windows");
  return user;
}

describe("StaffNewLead", () => {
  beforeEach(() => {
    unavailable = false;
    post.mockReset();
    post.mockImplementation(async (url: string) => ({ data: { data: url === "/leads/assignment-preview" ? preview() : created } }));
  });

  it("marks a returning customer and lets the server assign automatically", async () => {
    const user = await fill();
    expect(await screen.findByText(/previously with Priya Nair/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save check-in" }));
    expect(await screen.findByRole("heading", { name: /Rahul/ })).toBeInTheDocument();
    const [, body] = post.mock.calls.find(([url]) => url === "/leads/staff")!;
    expect(body).toMatchObject({ channel: "phone", customer_type: "existing", sub_brand_id: "sb1" });
    expect(body).not.toHaveProperty("assigned_user_id");
  });

  it("lets staff choose a manager from the other store", async () => {
    const user = await fill();
    await screen.findByText(/previously with Priya Nair \(Hyderabad store\)/);
    await user.click(screen.getByRole("combobox", { name: "Manager" }));
    await user.click(await screen.findByRole("option", { name: /Kiran Rao/ }));
    await user.click(screen.getByRole("button", { name: "Save check-in" }));
    expect(await screen.findByRole("heading", { name: /Rahul/ })).toBeInTheDocument();
    const [, body] = post.mock.calls.find(([url]) => url === "/leads/staff")!;
    expect(body).toMatchObject({ store: "Hyderabad", assigned_user_id: "u3" }); // own store preselected
  });

  it("saves without an email and keeps every phone number and the notes", async () => {
    const user = await fill();
    await screen.findByText(/previously with Priya Nair/); // the lookup also fills in "existing customer"
    await user.clear(screen.getByLabelText("Email address (optional)"));
    await user.click(screen.getByRole("button", { name: "Add another phone number" }));
    await user.type(screen.getByLabelText("Phone number 2"), "9123456789");
    await user.click(screen.getByRole("button", { name: "Add another phone number" })); // left blank on purpose
    await user.type(screen.getByLabelText("Requirements and notes (optional)"), "Site visit first Saturday");
    await user.click(screen.getByRole("button", { name: "Save check-in" }));
    expect(await screen.findByRole("heading", { name: /Rahul/ })).toBeInTheDocument();
    const [, body] = post.mock.calls.find(([url]) => url === "/leads/staff")!;
    expect(body).toMatchObject({ extra_phones: ["9123456789"], notes: "Site visit first Saturday" });
    expect(body).not.toHaveProperty("email");
    expect(body).not.toHaveProperty("attended_by_id");
  });

  it("refuses a malformed email but not an empty one", async () => {
    const user = await fill();
    await user.type(screen.getByLabelText("Email address (optional)"), "x");
    await user.clear(screen.getByLabelText("Email address (optional)"));
    await user.type(screen.getByLabelText("Email address (optional)"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Save check-in" }));
    expect(await screen.findAllByText("Enter a valid email address")).not.toHaveLength(0);
    expect(post.mock.calls.some(([url]) => url === "/leads/staff")).toBe(false);
  });

  it("requires a manual choice when the earlier manager is unavailable", async () => {
    unavailable = true;
    const user = await fill();
    expect(await screen.findByText(/Arjun Rao dealt with this customer before/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save check-in" }));
    expect(await screen.findAllByText(/Choose a manager/)).not.toHaveLength(0);
    expect(post.mock.calls.some(([url]) => url === "/leads/staff")).toBe(false);
    await user.click(screen.getByRole("combobox", { name: "Manager" }));
    await user.click(await screen.findByRole("option", { name: /Priya Nair/ }));
    await user.click(screen.getByRole("button", { name: "Save check-in" }));
    expect(await screen.findByRole("heading", { name: /Rahul/ })).toBeInTheDocument();
    const [, body] = post.mock.calls.find(([url]) => url === "/leads/staff")!;
    expect(body).toMatchObject({ assigned_user_id: "u2" });
  });
});
