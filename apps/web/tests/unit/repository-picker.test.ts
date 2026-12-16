import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RepositoryPicker } from "@/components/repositories/repository-picker";
import type { RepositoryOption } from "@/types/repository";

vi.mock("@/actions/repositories", () => ({ connectSelectedRepositories: vi.fn() }));

function renderPicker(availability: RepositoryOption["availability"]) {
  return renderToStaticMarkup(createElement(RepositoryPicker, {
    bindingId: "binding",
    page: 2,
    options: [{
      githubId: "42", fullName: "org/demo", defaultBranch: "main",
      isPrivate: true, availability,
    }],
  }));
}

describe("repository picker", () => {
  it("labels the repository and requires selection before saving", () => {
    const html = renderPicker("available");
    expect(html).toContain("org/demo");
    expect(html).toContain("Private");
    expect(html).toContain("main");
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*value="42"/);
    expect(html).not.toMatch(/<input[^>]*type="checkbox"[^>]*\sdisabled/);
    expect(html).toMatch(/<button[^>]*\sdisabled[^>]*>Connect selected/);
  });

  it.each(["connected", "other-installation"] as const)("disables %s rows", (status) => {
    const html = renderPicker(status);
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*\sdisabled/);
    expect(html).toContain(status === "connected" ? "Connected" : "Linked elsewhere");
    expect(html).not.toContain("Connect selected");
  });
});
