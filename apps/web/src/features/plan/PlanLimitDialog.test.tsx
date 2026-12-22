import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { api } from "../../lib/api";
import { PlanLimitDialog } from "./PlanLimitDialog";

describe("PlanLimitDialog", () => {
  it("opens with a sales link when any request is refused for a full plan", async () => {
    render(<PlanLimitDialog />);
    const refused = api.post("/sub-brands", {}, {
      adapter: (config) => Promise.reject({ config, response: { status: 409, data: { error: {
        code: "plan_limit", message: "Acme's plan allows 2 sub-brands. Contact our sales team to add more.",
        details: { sales_email: "sales@example.com" } } } } }),
    });
    await act(async () => { await expect(refused).rejects.toThrow("plan allows 2"); });
    expect(await screen.findByRole("dialog")).toHaveTextContent("Acme's plan allows 2 sub-brands");
    expect(screen.getByRole("link", { name: "Contact sales" })).toHaveAttribute("href", expect.stringContaining("mailto:sales@example.com"));
  });
});
