/** The suite's interface theme (2026-11-28): what is decided without Foundry. */
import { describe, it, expect } from "vitest";
import { DEFAULT_THEME, THEME_IDS, resolveTheme, retheme, themeClasses, themedClasses } from "../module/scripts/core/support/theme.mjs";

describe("theme in force", () => {
  it("defaults to dnd5e auto, following Foundry's scheme", () => {
    expect(DEFAULT_THEME).toBe("dnd5e-auto");
    expect(resolveTheme({ scheme: "light" })).toEqual({ id: "dnd5e-auto", scheme: "light", interfaceScheme: "light" });
    expect(resolveTheme({ scheme: "dark", interfaceScheme: "light" })).toEqual({ id: "dnd5e-auto", scheme: "dark", interfaceScheme: "light" });
  });

  it("the user's choice wins over the table's; an empty or unknown one falls back on the table's", () => {
    expect(resolveTheme({ world: "bg3", user: "dnd5e-light" }).id).toBe("dnd5e-light");
    expect(resolveTheme({ world: "bg3", user: "" }).id).toBe("bg3");
    expect(resolveTheme({ world: "bg3", user: "gothic" }).id).toBe("bg3");
    expect(resolveTheme({ world: "nonsense" }).id).toBe(DEFAULT_THEME);
  });

  it("fixed themes ignore Foundry's scheme; BG3 is dark", () => {
    expect(resolveTheme({ world: "dnd5e-light", scheme: "dark" }).scheme).toBe("light");
    expect(resolveTheme({ world: "dnd5e-dark", scheme: "light" }).interfaceScheme).toBe("dark");
    expect(resolveTheme({ world: "bg3", scheme: "light" })).toEqual({ id: "bg3", scheme: "dark", interfaceScheme: "dark" });
  });

  it("an odd scheme value reads as dark", () => {
    expect(resolveTheme({ scheme: "sepia" }).scheme).toBe("dark");
  });
});

describe("theme classes", () => {
  it("give the scheme and the theme", () => {
    expect(themeClasses({ id: "dnd5e-auto", scheme: "light" })).toEqual(["theme-light", "das-theme-dnd5e-auto"]);
    expect(themeClasses({ id: "bg3", scheme: "dark" })).toEqual(["theme-dark", "das-theme-bg3"]);
  });

  it("on the map, stay dark in the light theme (user's rule)", () => {
    expect(themeClasses({ id: "dnd5e-light", scheme: "light" }, { onMap: true })).toEqual(["theme-dark", "das-theme-dnd5e-light"]);
  });

  it("a themed element wears dnd5e2 and themed; a window also titlebar (dnd5e2 hides a dialog's title without it)", () => {
    expect(themedClasses({ id: "dnd5e-dark", scheme: "dark" })).toEqual(["dnd5e2", "themed", "theme-dark", "das-theme-dnd5e-dark"]);
    expect(themedClasses({ id: "dnd5e-dark", scheme: "dark" }, { application: true }))
      .toEqual(["dnd5e2", "themed", "titlebar", "theme-dark", "das-theme-dnd5e-dark"]);
  });

  it("retheme swaps the Core's classes and keeps the others in order", () => {
    const before = ["application", "das-themed", "dnd5e2", "themed", "titlebar", "theme-light", "das-theme-dnd5e-auto", "my-window"];
    expect(retheme(before, { id: "bg3", scheme: "dark" }, { application: true }))
      .toEqual(["application", "das-themed", "dnd5e2", "themed", "titlebar", "my-window", "theme-dark", "das-theme-bg3"]);
    expect(retheme(["das-themed"], { id: "dnd5e-light", scheme: "light" }))
      .toEqual(["das-themed", "dnd5e2", "themed", "theme-light", "das-theme-dnd5e-light"]);
  });

  it("knows four themes", () => {
    expect(THEME_IDS).toEqual(["dnd5e-auto", "dnd5e-light", "dnd5e-dark", "bg3"]);
  });
});
