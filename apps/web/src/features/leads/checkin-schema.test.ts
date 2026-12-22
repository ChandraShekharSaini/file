import { describe, expect, it } from "vitest";
import { empty, schema, toBody } from "./checkin-schema";

const valid = { ...empty, full_name: "Asha Rao", phone: "9876543210", store: "Hyderabad", sub_brand_id: "sb1", reason: "Windows", location: "Surat", lead_source: "Referral", customer_type: "new" };

describe("check-in form data", () => {
  it("does not need an email", () => {
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({ ...valid, email: "  " }).success).toBe(true);
    expect(schema.safeParse({ ...valid, email: "nope" }).success).toBe(false);
  });

  it("allows up to four more numbers, and checks the ones filled in", () => {
    expect(schema.safeParse({ ...valid, extra_phones: ["9123456789", ""] }).success).toBe(true);
    expect(schema.safeParse({ ...valid, extra_phones: ["12"] }).success).toBe(false);
    expect(schema.safeParse({ ...valid, extra_phones: ["9111111111", "9222222222", "9333333333", "9444444444", "9555555555"] }).success).toBe(false);
  });

  it("sends only what was filled in", () => {
    const body = toBody({ ...valid, extra_phones: [" 9123456789 ", " "], notes: "Wants sliding doors", event_id: "ev1", attended_by_id: "u2" }, true);
    expect(body).toMatchObject({ extra_phones: ["9123456789"], notes: "Wants sliding doors", event_id: "ev1", attended_by_id: "u2", channel: "walk_in" });
    expect(body).not.toHaveProperty("email");
    // The public page cannot choose who attended, or the channel.
    const pub = toBody({ ...valid, attended_by_id: "u2", event_id: "ev1" }, false);
    expect(pub).not.toHaveProperty("attended_by_id");
    expect(pub).not.toHaveProperty("channel");
    expect(pub).toMatchObject({ event_id: "ev1" });
    expect(pub).not.toHaveProperty("extra_phones");
  });
});
