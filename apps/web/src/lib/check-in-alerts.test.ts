import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useCheckInAlerts, type AlertItem } from "./check-in-alerts";

const item = (id: string, read = false): AlertItem => ({ id, title: `Visitor ${id}`, body: "Quote", url: "/check-ins", read_at: read ? "x" : null });

describe("useCheckInAlerts", () => {
  it("stays quiet for what already exists, then alerts once per new unread check-in", () => {
    const onNew = vi.fn(); const refetch = vi.fn();
    const { rerender } = renderHook(({ items }) => useCheckInAlerts(items, { refetch, onNew }), { initialProps: { items: undefined as AlertItem[] | undefined } });
    rerender({ items: [item("a"), item("b")] });         // first data: remembered, not announced
    expect(onNew).not.toHaveBeenCalled();
    rerender({ items: [item("c"), item("a"), item("b")] }); // a new one arrives
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(onNew).toHaveBeenCalledWith(expect.objectContaining({ id: "c" }));
    rerender({ items: [item("c"), item("a"), item("b")] }); // same data again
    expect(onNew).toHaveBeenCalledTimes(1);
    rerender({ items: [item("d", true), item("c"), item("a"), item("b")] }); // already read elsewhere: no alert
    expect(onNew).toHaveBeenCalledTimes(1);
  });
});
