import { describe, expect, it } from "vitest";
import { mapCatalogGroup } from "../usePermissionCatalog";

describe("permission catalog wording", () => {
  it("shows the name and description the server holds, not a copy kept in the screen", () => {
    const group = mapCatalogGroup({
      id: "training",
      name: "Training",
      description: "",
      permissions: [
        {
          code: "training.material.manage",
          module: "training",
          group: "training_admin",
          name: "Name from the server",
          description: "Description from the server",
        },
      ],
    } as unknown as Parameters<typeof mapCatalogGroup>[0]);

    expect(group.permissions[0].label).toBe("Name from the server");
    expect(group.permissions[0].description).toBe("Description from the server");
  });
});
