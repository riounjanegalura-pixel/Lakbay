import { describe, expect, it } from "vitest";
import { createPackageDraft, duplicatePackage, savePackage } from "./actions";
import { createSeed } from "./seed";

const NOW = new Date("2026-11-03T09:00:00+08:00");
const ORG = "u_org1";

describe("drafts can't be deleted, so untouched ones are reused", () => {
  it("opens the blank draft again until something is saved in it", () => {
    const first = createPackageDraft(createSeed(NOW), { organizerId: ORG }, NOW);
    const again = createPackageDraft(first.state, { organizerId: ORG }, NOW);
    expect(again.packageId).toBe(first.packageId);
    expect(again.state.packages).toHaveLength(first.state.packages.length);

    const content = { ...again.state.packages.find((p) => p.id === first.packageId)!.content, name: "Sagada weekend" };
    const saved = savePackage(again.state, { packageId: first.packageId, organizerId: ORG, content }, NOW);
    expect(createPackageDraft(saved, { organizerId: ORG }, NOW).packageId).not.toBe(first.packageId);
  });

  it("opens the unused copy again instead of copying twice", () => {
    const first = duplicatePackage(createSeed(NOW), { packageId: "pk_siargao", organizerId: ORG }, NOW);
    const again = duplicatePackage(first.state, { packageId: "pk_siargao", organizerId: ORG }, NOW);
    expect(again.packageId).toBe(first.packageId);
    expect(again.state.packages).toHaveLength(first.state.packages.length);
  });
});
