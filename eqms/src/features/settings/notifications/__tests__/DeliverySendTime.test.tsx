import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { DeliverySettings, EMPTY_DELIVERY, deliveryChanges } from "@/features/settings/notifications/components/DeliverySettings";

const base = { ...EMPTY_DELIVERY, enabled: true, channels: ["IN_APP", "EMAIL"], rules: [{ type: "AUTHOR" }] };

describe("the time an e-mail is sent from (a notification produced by the day)", () => {
  it("sends only the change, and an empty time puts the e-mail back to at once", () => {
    expect(deliveryChanges(base, { ...base, sendFrom: "06:55" })).toEqual({ sendFromTime: "06:55" });
    expect(deliveryChanges({ ...base, sendFrom: "06:55" }, { ...base, sendFrom: "" })).toEqual({ sendFromTime: "" });
    expect(deliveryChanges(base, base)).toEqual({});
  });

  it("shows the field only on the e-mail screen of a notification that is produced by the day", () => {
    const props = { form: base, onChange: () => undefined, supportedChannels: ["IN_APP", "EMAIL"], kinds: [] };
    const { rerender } = render(<DeliverySettings channel="EMAIL" sendTimeConfigurable {...props} />);
    expect(screen.getByText("Send email from")).toBeTruthy();
    rerender(<DeliverySettings channel="EMAIL" {...props} />);
    expect(screen.queryByText("Send email from")).toBeNull();
    rerender(<DeliverySettings channel="IN_APP" sendTimeConfigurable {...props} />);
    expect(screen.queryByText("Send email from")).toBeNull();
  });
});
