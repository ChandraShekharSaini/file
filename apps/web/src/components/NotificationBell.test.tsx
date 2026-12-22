import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dayBucket, timeAgo } from "../lib/utils";
import { NotificationBell } from "./NotificationBell";
import { ToastProvider } from "./ui";

vi.mock("../features/auth/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", role: "admin", full_name: "Brand Admin" } }) }));

const get = vi.fn();
const post = vi.fn();
vi.mock("../lib/api", () => ({ get: (...a: unknown[]) => get(...a), api: { post: (...a: unknown[]) => post(...a) } }));

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const feed = {
  unread: 2,
  items: [
    { id: "n1", kind: "check_in", title: "Rahul Patel is here to see you", body: "Moon & Baker: Showroom visit", url: "/check-ins", read_at: null, created_at: ago(5 * 60_000) },
    { id: "n2", kind: "check_in", title: "New check-in at Tentuff", body: "Neha Verma for Manager One: Quote", url: "/check-ins", read_at: null, created_at: ago(2 * 3_600_000) },
    { id: "n3", kind: "check_in", title: "New check-in at Tentuff", body: "Old visitor", url: "/check-ins", read_at: ago(1000), created_at: ago(5 * 86_400_000) },
  ],
};

function Where() { return <p data-testid="where">{useLocation().pathname}</p>; }
function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><ToastProvider><MemoryRouter><NotificationBell /><Where /></MemoryRouter></ToastProvider></QueryClientProvider>);
  return userEvent.setup();
}

describe("NotificationBell", () => {
  beforeEach(() => { get.mockReset(); post.mockReset(); get.mockResolvedValue(feed); post.mockResolvedValue({}); });

  it("shows the unread count on the bell", async () => {
    setup();
    expect(await screen.findByRole("button", { name: "Notifications, 2 unread" })).toBeInTheDocument();
  });

  it("groups the feed by day and filters to unread", async () => {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: /Notifications/ }));
    expect(await screen.findByRole("region", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Earlier" })).toBeInTheDocument();
    expect(screen.getByText("Old visitor")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /unread/i }));
    expect(screen.queryByText("Old visitor")).not.toBeInTheDocument();
    expect(screen.getByText("Rahul Patel is here to see you")).toBeInTheDocument();
  });

  it("marks one as read when opened, then goes to its page", async () => {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: /Notifications/ }));
    await user.click(await screen.findByText("Rahul Patel is here to see you"));
    expect(post).toHaveBeenCalledWith("/notifications/read", { ids: ["n1"] });
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/check-ins"));
  });

  it("marks everything read", async () => {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: /Notifications/ }));
    await user.click(await screen.findByRole("button", { name: /mark all read/i }));
    expect(post).toHaveBeenCalledWith("/notifications/read", { all: true });
  });

  it("shows friendly empty states", async () => {
    get.mockResolvedValue({ unread: 0, items: [] });
    const user = setup();
    await user.click(await screen.findByRole("button", { name: "Notifications" }));
    expect(await screen.findByText("No notifications yet")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /unread/i }));
    expect(within(screen.getByRole("dialog")).getByText("Nothing unread")).toBeInTheDocument();
  });
});

describe("time helpers", () => {
  const now = new Date(2026, 11, 7, 12, 0, 0);
  it("formats relative times", () => {
    expect(timeAgo(new Date(now.getTime() - 10_000).toISOString(), now.getTime())).toBe("just now");
    expect(timeAgo(new Date(now.getTime() - 5 * 60_000).toISOString(), now.getTime())).toBe("5 min ago");
    expect(timeAgo(new Date(now.getTime() - 3 * 3_600_000).toISOString(), now.getTime())).toBe("3 h ago");
    expect(timeAgo(new Date(now.getTime() - 30 * 3_600_000).toISOString(), now.getTime())).toBe("Yesterday");
  });
  it("buckets by local calendar day", () => {
    expect(dayBucket(new Date(2026, 11, 7, 0, 5).toISOString(), now)).toBe("Today");
    expect(dayBucket(new Date(2026, 11, 6, 23, 50).toISOString(), now)).toBe("Yesterday");
    expect(dayBucket(new Date(2026, 11, 1, 10, 0).toISOString(), now)).toBe("Earlier");
  });
});
