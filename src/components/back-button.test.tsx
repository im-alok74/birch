import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }), usePathname: () => "/admin/hotel/desk/abc" }));

const { BackButton, AutoBackButton, backAction, parentPath } = await import("./back-button");

describe("parentPath", () => {
  it("goes one level up", () => {
    expect(parentPath("/admin/hotel/desk/abc")).toBe("/admin/hotel/desk");
    expect(parentPath("/admin/billing/company")).toBe("/admin/billing");
    expect(parentPath("/menu/paneer-tikka")).toBe("/menu");
    expect(parentPath("/rooms")).toBe("/");
    expect(parentPath("/account/orders/")).toBe("/account");
  });
  it("has no parent for the top-level screens", () => {
    expect(parentPath("/")).toBeUndefined();
    expect(parentPath("/admin")).toBeUndefined();
    expect(parentPath("/kitchen")).toBeUndefined();
  });
});

describe("backAction", () => {
  it("steps back when this app has an earlier page", () => expect(backAction(true, "/kitchen")).toEqual({ kind: "back" }));
  it("opens the fallback when the app was opened on this page", () => expect(backAction(false, "/kitchen")).toEqual({ kind: "push", href: "/kitchen" }));
  it("does nothing without either", () => expect(backAction(false)).toBeNull());
});

describe("BackButton on first paint (server render, no history yet)", () => {
  it("shows when there is a fallback", () => {
    const html = renderToStaticMarkup(<BackButton fallback="/kitchen" />);
    expect(html).toContain('aria-label="Go back"');
    expect(html).toContain("print:hidden");
  });
  it("is hidden on a top-level page with nowhere to go", () => expect(renderToStaticMarkup(<BackButton />)).toBe(""));
  it("keeps the label for screen readers when compact", () => expect(renderToStaticMarkup(<BackButton fallback="/" compact />)).toContain('class="sr-only"'));
  it("works out the parent from the address", () => expect(renderToStaticMarkup(<AutoBackButton />)).toContain("Back"));
});
