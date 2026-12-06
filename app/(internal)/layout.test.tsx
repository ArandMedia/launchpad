import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: false }));

vi.mock("@/lib/current-session", () => ({
  getTeamSession: vi.fn(async () => ({ kind: "team", userId: "user-1", role: "ADMIN" })),
}));

vi.mock("@/lib/lifeos-auth", () => ({
  isLifeOSOwner: vi.fn(() => state.owner),
}));

vi.mock("../components/LogoutButton", () => ({ default: () => <button>Sign out</button> }));

import InternalLayout from "./layout";

describe("internal navigation", () => {
  beforeEach(() => { state.owner = false; });

  it("shows Progress first for the owner and keeps Calendar directly accessible", async () => {
    state.owner = true;
    const html = renderToStaticMarkup(await InternalLayout({ children: <main>Dashboard</main> }));
    expect(html).toContain('href="/lifeos/progress"');
    expect(html).toContain('href="/lifeos/today"');
    expect(html).toContain(">Calendar<");
    expect(html.indexOf(">Progress<")).toBeLessThan(html.indexOf(">Calendar<"));
  });

  it("does not reveal the Calendar entry to another team user", async () => {
    const html = renderToStaticMarkup(await InternalLayout({ children: <main>Dashboard</main> }));
    expect(html).not.toContain('href="/lifeos/progress"');
    expect(html).not.toContain('href="/lifeos/today"');
    expect(html).not.toContain(">Calendar<");
  });
});
