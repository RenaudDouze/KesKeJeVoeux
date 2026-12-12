// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openPreferencesModal, preferencesButtonHtml } from "./preferencesModal";
import { getAccessibilityPreference, setAccessibilityPreference } from "../lib/accessibilityPreference";
import { getThemePreference, setThemePreference } from "../lib/theme";

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const radio = (value: string) => $<HTMLInputElement>(`input[value="${value}"]`);
const box = (key: string) => $<HTMLInputElement>(`[data-key="${key}"]`);
function toggle(input: HTMLInputElement, checked: boolean) {
  input.checked = checked;
  input.dispatchEvent(new Event("change"));
}

describe("préférences", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
    for (const name of document.documentElement.getAttributeNames()) document.documentElement.removeAttribute(name);
  });

  it("offre un bouton nommé qui annonce un dialogue", () => {
    document.body.innerHTML = preferencesButtonHtml();
    const button = $("button[data-preferences]");
    expect(button.getAttribute("aria-label")).toBe("Apparence et accessibilité");
    expect(button.getAttribute("title")).toBe("Apparence et accessibilité");
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.className).toBe("icon-btn prefs-btn");
    expect(button.querySelector("svg")).not.toBeNull();
  });

  it("montre le thème et les trois réglages, par défaut", () => {
    openPreferencesModal();
    expect($('[role="dialog"]').getAttribute("aria-labelledby")).toBe("preferences-title");
    expect($("#preferences-title").textContent).toBe("Apparence et accessibilité");
    expect([...document.querySelectorAll(".theme-segment")].map((l) => l.textContent)).toEqual(["Auto", "Clair", "Sombre"]);
    expect([...document.querySelectorAll(".accessibility-option")].map((l) => l.textContent)).toEqual([
      "Texte plus grand",
      "Contraste élevé",
      "Réduire les animations",
    ]);
    expect(radio("system").checked).toBe(true);
    expect(document.querySelectorAll("input[type=checkbox]:checked")).toHaveLength(0);
    expect(document.activeElement).toBe($(".modal"));
  });

  it("reflète ce qui est déjà enregistré", () => {
    setThemePreference("dark");
    setAccessibilityPreference({ largeText: true, highContrast: false, reduceMotion: true });
    openPreferencesModal();
    expect(radio("dark").checked).toBe(true);
    expect(box("largeText").checked).toBe(true);
    expect(box("highContrast").checked).toBe(false);
    expect(box("reduceMotion").checked).toBe(true);
  });

  it("applique chaque choix immédiatement, sans toucher aux autres", () => {
    openPreferencesModal();
    toggle(radio("light"), true);
    expect(getThemePreference()).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    toggle(box("largeText"), true);
    toggle(box("highContrast"), true);
    toggle(box("largeText"), false);
    expect(getAccessibilityPreference()).toEqual({ largeText: false, highContrast: true, reduceMotion: false });
  });

  it("se ferme par la croix, Échap ou le fond, et rend le focus", () => {
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    openPreferencesModal();
    $(".modal-close").click();
    expect(document.querySelector(".modal-overlay")).toBeNull();
    expect(document.activeElement).toBe(outside);

    openPreferencesModal();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    $(".modal").click();
    expect(document.querySelector(".modal-overlay")).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.querySelector(".modal-overlay")).toBeNull();

    openPreferencesModal();
    $(".modal-overlay").click();
    expect(document.querySelector(".modal-overlay")).toBeNull();
  });

  it("ne glisse aucun texte parasite entre les choix", () => {
    openPreferencesModal();
    for (const sel of [".theme-segments", ".accessibility-options"]) {
      const stray = [...$(sel).childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "");
      expect(stray).toHaveLength(0);
    }
  });

  it("garde ses clics pour elle et retire son écouteur clavier en se fermant", () => {
    const behind = vi.fn();
    document.addEventListener("click", behind);
    const remove = vi.spyOn(document, "removeEventListener");
    openPreferencesModal();
    $(".modal").click();
    $(".modal-close").click();
    expect(behind).not.toHaveBeenCalled();
    expect(remove.mock.calls.map(([type]) => type)).toContain("keydown");
    document.removeEventListener("click", behind);
    remove.mockRestore();
  });
});
