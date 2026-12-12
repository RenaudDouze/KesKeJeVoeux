import { icons } from "../lib/icons";
import { trapFocus } from "../lib/focusTrap";
import { getAccessibilityPreference, setAccessibilityPreference, type AccessibilityPreference } from "../lib/accessibilityPreference";
import { getThemePreference, setThemePreference, type ThemePreference } from "../lib/theme";

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "Auto" },
  { value: "light", label: "Clair" },
  { value: "dark", label: "Sombre" },
];

const OPTIONS: { key: keyof AccessibilityPreference; label: string }[] = [
  { key: "largeText", label: "Texte plus grand" },
  { key: "highContrast", label: "Contraste élevé" },
  { key: "reduceMotion", label: "Réduire les animations" },
];

/** Le bouton des réglages, en haut à droite de chaque écran. */
export function preferencesButtonHtml(): string {
  return `<button type="button" class="icon-btn prefs-btn" data-preferences aria-label="Apparence et accessibilité" aria-haspopup="dialog" title="Apparence et accessibilité">${icons.themeAuto}</button>`;
}

/** Thème et réglages d'accessibilité, propres à l'appareil : chaque choix
 * s'applique immédiatement. Le même panneau dans toute la famille. */
export function openPreferencesModal(): void {
  const theme = getThemePreference();
  const pref = getAccessibilityPreference();
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal preferences-modal" role="dialog" aria-modal="true" aria-labelledby="preferences-title" tabindex="-1">
      <button type="button" class="icon-btn modal-close" aria-label="Fermer">${icons.close}</button>
      <h2 id="preferences-title">Apparence et accessibilité</h2>
      <fieldset class="theme-segments">
        <legend class="sr-only">Thème</legend>
        ${THEMES.map((t) => `<label class="theme-segment"><input type="radio" name="theme" value="${t.value}" /><span>${t.label}</span></label>`).join("")}
      </fieldset>
      <ul class="accessibility-options">
        ${OPTIONS.map((opt) => `<li><label class="accessibility-option"><input type="checkbox" data-key="${opt.key}" /><span><strong>${opt.label}</strong></span></label></li>`).join("")}
      </ul>
    </div>
  `;
  document.body.appendChild(overlay);

  const modal = overlay.querySelector(".modal") as HTMLElement;
  const releaseFocusTrap = trapFocus(modal);

  function close() {
    overlay.remove();
    document.removeEventListener("keydown", onKeydown);
    releaseFocusTrap();
  }
  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") close();
  }
  document.addEventListener("keydown", onKeydown);
  overlay.addEventListener("click", (e) => {
    // Le clic ne doit pas remonter jusqu'aux menus de l'écran derrière.
    e.stopPropagation();
    if (e.target === overlay) close();
  });
  overlay.querySelector(".modal-close")!.addEventListener("click", close);

  overlay.querySelectorAll<HTMLInputElement>("input[type=radio]").forEach((input) => {
    input.checked = input.value === theme;
    input.addEventListener("change", () => setThemePreference(input.value as ThemePreference));
  });
  overlay.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach((input) => {
    const key = input.dataset.key as keyof AccessibilityPreference;
    input.checked = pref[key];
    input.addEventListener("change", () => {
      setAccessibilityPreference({ ...getAccessibilityPreference(), [key]: input.checked });
    });
  });
}
