/**
 * The "not saved" banners share one stack, so none can cover another or the phone tab bar.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SyncNotices } from "./sync-notices";

const seen = vi.hoisted(() => ({ problem: null as "offline" | "full" | null, notices: [] as { id: number; reason: string }[] }));
vi.mock("@/lib/db/repo", () => ({ repo: {}, useSyncNotices: () => seen.notices }));
vi.mock("@/lib/db/store", () => ({ useSaveProblem: () => seen.problem, dismissSaveProblem: () => {} }));

const render = () => renderToStaticMarkup(createElement(SyncNotices));

beforeEach(() => {
  seen.problem = null;
  seen.notices = [];
});

describe("the notice stack", () => {
  it("renders nothing with nothing to say", () => {
    expect(render()).toBe("");
  });

  it("holds a save problem even when no change was dropped, without floating on its own", () => {
    seen.problem = "full";
    const html = render();
    expect(html).toMatch(/^<div class="sync-notices">/);
    expect(html).toContain("storage is full");
    expect(html).not.toContain("fixed");
  });

  it("holds a dropped change and a save problem together", () => {
    seen.problem = "offline";
    seen.notices = [{ id: 1, reason: "The last seat was just taken." }];
    const html = render();
    expect(html.match(/class="sync-notices"/g)).toHaveLength(1);
    expect(html).toContain("The last seat was just taken.");
    expect(html).toContain("Not saved for others yet");
  });
});
