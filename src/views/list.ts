import type { Item, ListState } from "../../shared/types";
import { ListConnection } from "../lib/ws";
import { deleteItemImage, fetchListState, itemImageUrl, uploadItemImage } from "../lib/http";
import {
  cacheListState,
  forgetEditKey,
  forgetReservationToken,
  getCachedListState,
  getEditKey,
  getReservationTokens,
  saveReservationToken,
  touchRecentList,
} from "../lib/storage";
import { randomToken, uid } from "../lib/id";
import { escapeHtml } from "../lib/dom";
import { icons } from "../lib/icons";
import { wireConfirmClick } from "../lib/confirmClick";
import { enableDragReorder } from "../lib/dnd";
import { formatPrice } from "../lib/price";
import { sortItems, type SortMode } from "../lib/sortItems";
import { getSortPreference, setSortPreference } from "../lib/sortPreference";
import { uploadErrorMessage } from "../lib/imageSize";
import { openShareModal } from "../components/shareModal";
import { openItemModal, type ItemFormResult } from "../components/itemModal";
import { openPreferencesModal, preferencesButtonHtml } from "../components/preferencesModal";
import { installApp } from "../components/installModal";
import { canOfferInstall, onInstallAvailabilityChange } from "../lib/install";

const UNDO_TIMEOUT_MS = 5000;
/** Une erreur reste affichée plus longtemps, et se ferme à la main. */
const ERROR_TOAST_MS = 12000;

function presenceLabel(count: number): string {
  return count <= 1 ? `${count} personne connectée` : `${count} personnes connectées`;
}

/** Nom de domaine affiché pour un lien (plus lisible que l'URL complète). */
function linkLabel(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
}

/** Image en plein écran (clic sur une miniature), fermée au clic, sur
 * Échap ou sur le bouton fermer. */
function openImageLightbox(url: string, alt: string): void {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay image-lightbox-overlay";
  overlay.innerHTML = `
    <button type="button" class="icon-btn image-lightbox-close" aria-label="Fermer">${icons.close}</button>
    <img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" class="image-lightbox-img" />
  `;
  document.body.appendChild(overlay);
  const close = () => {
    overlay.remove();
    document.removeEventListener("keydown", onKeydown);
  };
  function onKeydown(e: KeyboardEvent): void {
    if (e.key === "Escape") close();
  }
  overlay.addEventListener("click", close);
  document.addEventListener("keydown", onKeydown);
}

export function mountListView(
  root: HTMLElement,
  code: string,
  opts: { preview: boolean },
  navigate: (path: string) => void,
): () => void {
  // Clé d'édition connue de cet appareil. En aperçu (?lecture), on ne
  // l'envoie pas du tout : le serveur nous traite exactement comme un invité.
  const storedKey = getEditKey(code);
  const editKey = opts.preview ? null : storedKey;
  let canEdit = editKey !== null;
  let state: ListState | null = getCachedListState(code);
  let connected = false;
  let presence = 0;
  let notFound = false;
  let loadError = false;
  let dragging = false;
  let renderPending = false;
  // Tri d'affichage choisi sur cet appareil, propriétaire comme invités
  // (voir src/lib/sortItems.ts) : ne change jamais l'ordre défini.
  let sortMode: SortMode = getSortPreference();
  let disposeDnd: (() => void) | null = null;
  // Photos choisies pour un souhait tout juste ajouté : envoyées dès que le
  // souhait existe côté serveur (l'upload échouerait silencieusement avant).
  const pendingUploads = new Map<string, Blob>();

  // Aperçu du propriétaire : la clé est envoyée avec ?preview=1 pour que le
  // serveur lui cache les réservations (voir worker/reservations.ts).
  const ownerPreview = opts.preview && storedKey !== null;
  const conn = new ListConnection(code, ownerPreview ? storedKey : editKey, ownerPreview);
  // Les invités voient et font les réservations ; jamais le propriétaire.
  const showReservations = () => !canEdit && !ownerPreview;
  const pendingReservations = new Map<string, string>();

  root.innerHTML = `
    <div class="list-view">
      <header class="list-header">
        <button type="button" class="icon-btn" id="btn-back" aria-label="Accueil" title="Accueil">${icons.back}</button>
        <div class="list-title-wrap">
          <h1 class="list-title" id="list-title"></h1>
          <span class="conn-dot" id="conn-dot" aria-hidden="true"></span>
        </div>
        <span class="presence" id="presence" role="status" title="Personnes connectées">${icons.users}<span id="presence-count">0</span></span>
        <button type="button" class="icon-btn" id="btn-share" aria-label="Partager" title="Partager">${icons.share}</button>
        ${preferencesButtonHtml()}
        <div class="menu-wrap">
          <button type="button" class="icon-btn" id="btn-menu" aria-label="Menu" aria-haspopup="true" aria-expanded="false">${icons.more}</button>
          <div class="menu" id="menu" role="menu" hidden></div>
        </div>
      </header>
      <div class="mode-banner" id="mode-banner" hidden></div>
      <main class="list-main">
        <div class="sort-bar" id="sort-bar" role="group" aria-label="Trier les souhaits" hidden>
          <span class="sort-label">Trier :</span>
          <button type="button" class="sort-btn" data-sort="order">Ordre défini</button>
          <button type="button" class="sort-btn" data-sort="price-asc" aria-label="Prix croissant">Prix ↑</button>
          <button type="button" class="sort-btn" data-sort="price-desc" aria-label="Prix décroissant">Prix ↓</button>
        </div>
        <p class="state-message" id="state-message" hidden></p>
        <ul class="wishes" id="wishes"></ul>
        <p class="total" id="total" hidden></p>
      </main>
      <button type="button" class="btn primary add-wish" id="btn-add" hidden>${icons.plus} Ajouter un souhait</button>
    </div>
  `;

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const wishesEl = $<HTMLUListElement>("#wishes");

  // ---------- Rendu ----------

  function imageSrc(item: Item): string | null {
    if (item.hasImage) return itemImageUrl(code, item.id, item.imageVersion);
    return item.imageUrl || null;
  }

  function wishHtml(item: Item): string {
    const src = imageSrc(item);
    const name = escapeHtml(item.name);
    return `
      <li class="wish${showReservations() && item.reserved && !isMine(item) ? " wish-reserved" : ""}" data-id="${escapeHtml(item.id)}">
        <div class="wish-media">
          ${
            src
              ? `<button type="button" class="wish-image-btn" aria-label="Agrandir l'image de « ${name} »"><img class="wish-image" src="${escapeHtml(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" /></button>`
              : `<span class="wish-placeholder" aria-hidden="true">${icons.gift}</span>`
          }
        </div>
        <div class="wish-body">
          <div class="wish-heading">
            <h3 class="wish-name">${name}</h3>
            ${item.price !== undefined ? `<span class="wish-price">${formatPrice(item.price)}</span>` : ""}
          </div>
          ${item.description ? `<p class="wish-description">${escapeHtml(item.description)}</p>` : ""}
          ${
            item.link
              ? `<a class="wish-link" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">${icons.externalLink}<span>${escapeHtml(linkLabel(item.link))}</span></a>`
              : ""
          }
          ${showReservations() ? reservationHtml(item, name) : ""}
        </div>
        ${
          canEdit
            ? `<div class="wish-actions">
                <button type="button" class="icon-btn wish-edit" aria-label="Modifier « ${name} »" title="Modifier">${icons.edit}</button>
                <button type="button" class="icon-btn wish-delete" aria-label="Supprimer « ${name} »" title="Supprimer">${icons.trash}</button>
                ${
                  // Réorganiser n'a de sens que dans l'ordre défini : masquée
                  // pendant un tri par prix.
                  sortMode === "order"
                    ? `<button type="button" class="icon-btn wish-handle" aria-label="Déplacer « ${name} »" title="Glisser pour déplacer">${icons.gripVertical}</button>`
                    : ""
                }
              </div>`
            : ""
        }
      </li>`;
  }

  function isMine(item: Item): boolean {
    return getReservationTokens(code)[item.id] !== undefined;
  }

  function reservationHtml(item: Item, name: string): string {
    if (!item.reserved) {
      return `<button type="button" class="btn small reserve-btn" aria-label="Réserver « ${name} »">${icons.bookmark} Je le réserve</button>`;
    }
    if (isMine(item)) {
      return `<div class="reservation reservation-mine">
          <span class="reservation-badge">${icons.bookmarkFilled} Réservé par toi</span>
          <button type="button" class="btn small unreserve-btn" aria-label="Annuler ma réservation de « ${name} »">Annuler</button>
        </div>`;
    }
    return `<div class="reservation"><span class="reservation-badge">${icons.bookmarkFilled} Déjà réservé</span></div>`;
  }

  function reserve(id: string): void {
    const token = randomToken();
    // Gardé en attente jusqu'à la confirmation du serveur
    // (reservationResult) : si quelqu'un a réservé juste avant, ce jeton ne
    // doit pas faire croire que la réservation est à nous.
    pendingReservations.set(id, token);
    conn.send({ type: "reserveItem", id, token });
  }

  function unreserve(id: string): void {
    const token = getReservationTokens(code)[id];
    if (token) conn.send({ type: "unreserveItem", id, token });
  }

  function onReservationResult(result: { id: string; reserved: boolean; ok: boolean }): void {
    if (result.reserved) {
      const token = pendingReservations.get(result.id);
      pendingReservations.delete(result.id);
      if (result.ok && token) {
        saveReservationToken(code, result.id, token);
        showToast("Réservé ! La personne qui a fait la liste ne le verra pas.", () => unreserve(result.id));
      }
    } else if (result.ok) {
      forgetReservationToken(code, result.id);
    }
    renderItems();
  }

  /** Oublie les jetons locaux devenus inutiles (souhait supprimé, ou
   * réservation retirée entre-temps). */
  function pruneReservationTokens(next: ListState): void {
    for (const id of Object.keys(getReservationTokens(code))) {
      const item = next.items.find((i) => i.id === id);
      if (!item || !item.reserved) forgetReservationToken(code, id);
    }
  }

  function renderHeader(): void {
    const title = $<HTMLElement>("#list-title");
    title.textContent = state?.name ?? (notFound ? "Liste introuvable" : "Chargement…");
    title.classList.toggle("editable", canEdit);
    title.tabIndex = canEdit ? 0 : -1;
    title.title = canEdit ? "Cliquer pour renommer" : "";
    $<HTMLElement>("#conn-dot").classList.toggle("online", connected);
    $<HTMLElement>("#conn-dot").title = connected ? "Connecté" : "Hors ligne";
    $<HTMLElement>("#presence-count").textContent = String(presence);
    $<HTMLElement>("#presence").setAttribute("aria-label", presenceLabel(presence));
    $<HTMLElement>("#presence").hidden = !connected;
    $<HTMLElement>("#btn-share").hidden = !state;
    $<HTMLElement>("#btn-add").hidden = !canEdit || !state;
    // Sans rien à proposer (invité, appli non installable), pas de menu vide.
    $<HTMLElement>("#btn-menu").hidden = !canEdit && !(opts.preview && storedKey) && !canOfferInstall();

    const banner = $<HTMLElement>("#mode-banner");
    banner.hidden = canEdit || !state;
    if (!canEdit && state) {
      banner.innerHTML = `
        <span class="mode-banner-text">${icons.eye} <strong>Mode lecture</strong></span>
        <span class="mode-banner-presence" id="banner-presence">${connected ? presenceLabel(presence) : "Hors ligne"}</span>
        <p class="mode-banner-hint">${
          ownerPreview
            ? "Aperçu : les réservations des invités restent cachées pour toi."
            : "Réserve un cadeau pour éviter les doublons : la personne qui a fait la liste ne voit pas les réservations."
        }</p>
        ${opts.preview && storedKey ? '<button type="button" class="btn small" id="btn-exit-preview">Revenir à l\'édition</button>' : ""}
      `;
      banner.querySelector("#btn-exit-preview")?.addEventListener("click", () => navigate(`/l/${code}`));
    }
  }

  function renderItems(): void {
    if (dragging) {
      renderPending = true;
      return;
    }
    const message = $<HTMLElement>("#state-message");
    const totalEl = $<HTMLElement>("#total");
    if (!state) {
      wishesEl.innerHTML = "";
      totalEl.hidden = true;
      message.hidden = false;
      message.textContent = notFound
        ? "Aucune liste ne correspond à ce code."
        : loadError
          ? "Impossible de charger la liste. Vérifie ta connexion."
          : "Chargement…";
      return;
    }
    const items = sortItems(state.items, sortMode);
    renderSortBar(items.length);
    message.hidden = items.length > 0;
    message.textContent = canEdit ? "Ta liste est vide. Ajoute ton premier souhait !" : "Cette liste est vide pour l'instant.";
    wishesEl.innerHTML = items.map(wishHtml).join("");
    // Le total vient du serveur (ListState.total) : jamais recalculé ici.
    const total = state.total ?? null;
    totalEl.hidden = total === null;
    totalEl.textContent = total === null ? "" : `Total : ${formatPrice(total)}`;
    wireItemActions();
  }

  function renderSortBar(count: number): void {
    const bar = $<HTMLElement>("#sort-bar");
    bar.hidden = count < 2;
    bar.querySelectorAll<HTMLButtonElement>(".sort-btn").forEach((btn) => {
      const active = btn.dataset.sort === sortMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function render(): void {
    renderHeader();
    renderItems();
  }

  // ---------- Actions sur les souhaits ----------

  function findItem(id: string): Item | undefined {
    return state!.items.find((i) => i.id === id);
  }

  function wireItemActions(): void {
    wishesEl.querySelectorAll<HTMLElement>(".wish").forEach((li) => {
      const id = li.dataset.id!;
      li.querySelector(".wish-image-btn")?.addEventListener("click", () => {
        // Le bouton n'existe que pour un souhait qui a une image.
        const item = findItem(id)!;
        openImageLightbox(imageSrc(item)!, item.name);
      });
      li.querySelector(".reserve-btn")?.addEventListener("click", () => reserve(id));
      li.querySelector(".unreserve-btn")?.addEventListener("click", () => unreserve(id));
      if (!canEdit) return;
      li.querySelector(".wish-edit")!.addEventListener("click", () => editItem(id));
      wireConfirmClick(li.querySelector<HTMLButtonElement>(".wish-delete")!, { armedLabel: "Confirmer la suppression", onConfirm: () => deleteItem(id) });
    });
  }

  function addItem(): void {
    openItemModal({
      onSubmit: (result) => {
        const id = uid();
        conn.send({
          type: "addItem",
          id,
          name: result.name,
          description: result.description,
          link: result.link,
          imageUrl: result.imageUrl,
          price: result.price ?? undefined,
        });
        if (result.file) {
          // Envoyée dès que le souhait apparaît dans l'état (voir onState).
          pendingUploads.set(id, result.file);
          showToast("Envoi de la photo…", undefined, 0);
        }
      },
    });
  }

  function editItem(id: string): void {
    const item = findItem(id);
    if (!item) return;
    openItemModal({
      item,
      uploadedImageSrc: item.hasImage ? itemImageUrl(code, item.id, item.imageVersion) : null,
      onSubmit: (result: ItemFormResult) => {
        conn.send({
          type: "updateItem",
          id,
          name: result.name,
          description: result.description,
          link: result.link,
          imageUrl: result.imageUrl,
          price: result.price,
        });
        if (!editKey) return;
        if (result.file) {
          sendImage(id, result.file);
        } else if (result.removeUploadedImage) {
          deleteItemImage(code, id, editKey).catch((err: unknown) =>
            showToast(err instanceof Error ? err.message : "Impossible de retirer la photo.", undefined, ERROR_TOAST_MS),
          );
        }
      },
    });
  }

  function deleteItem(id: string): void {
    const item = findItem(id);
    if (!item) return;
    const snapshot = structuredClone(item);
    conn.send({ type: "deleteItem", id });
    showToast(`« ${item.name} » supprimé`, () => conn.send({ type: "restoreItem", item: snapshot }));
  }

  function flushPendingUploads(): void {
    if (!state || !editKey) return;
    for (const [id, file] of pendingUploads) {
      if (!findItem(id)) continue;
      pendingUploads.delete(id);
      sendImage(id, file);
    }
  }

  /** Envoie une photo en signalant toujours le résultat : un échec ne doit
   * jamais passer inaperçu (sinon le souhait reste simplement sans photo). */
  function sendImage(id: string, blob: Blob): void {
    // Appelée seulement après avoir vérifié editKey (voir editItem et
    // flushPendingUploads).
    showToast("Envoi de la photo…", undefined, 0);
    uploadItemImage(code, id, blob, editKey!)
      .then(() => showToast("Photo enregistrée"))
      .catch((err: unknown) => showToast(uploadErrorMessage(err), undefined, ERROR_TOAST_MS));
  }

  // ---------- Toast (erreurs, annulation) ----------

  /** `durationMs` : 0 = reste affiché jusqu'au prochain message (ex : envoi
   * en cours). Les erreurs (ERROR_TOAST_MS) ont un bouton de fermeture. */
  function showToast(text: string, undo?: () => void, durationMs: number = UNDO_TIMEOUT_MS): void {
    document.getElementById("toast")?.remove();
    const isError = durationMs === ERROR_TOAST_MS;
    const toast = document.createElement("div");
    toast.id = "toast";
    toast.className = isError ? "toast toast-error" : "toast";
    toast.setAttribute("role", isError ? "alert" : "status");
    toast.innerHTML = `<span>${escapeHtml(text)}</span>${undo ? '<button type="button" class="btn small" id="toast-undo">Annuler</button>' : ""}${
      isError ? `<button type="button" class="icon-btn" id="toast-close" aria-label="Fermer">${icons.close}</button>` : ""
    }`;
    document.body.appendChild(toast);
    toast.querySelector("#toast-undo")?.addEventListener("click", () => {
      // Le bouton n'existe que si une annulation est fournie.
      undo!();
      toast.remove();
    });
    toast.querySelector("#toast-close")?.addEventListener("click", () => toast.remove());
    // Le minuteur d'un ancien message ne retire que l'ancien élément (déjà
    // remplacé ci-dessus) : inutile de l'annuler.
    if (durationMs > 0) setTimeout(() => toast.remove(), durationMs);
  }

  // ---------- Renommage de la liste ----------

  function startRename(): void {
    if (!canEdit || !state) return;
    const title = $<HTMLElement>("#list-title");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "inline-edit list-title-input";
    input.maxLength = 200;
    input.value = state.name;
    input.setAttribute("aria-label", "Nom de la liste");
    title.replaceWith(input);
    input.focus();
    input.select();
    // Retirer le champ du document déclenche un blur dans les navigateurs :
    // sans ce verrou, Échap validerait quand même la saisie.
    let done = false;
    const finish = (commit: boolean) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      input.replaceWith(title);
      if (commit && name && name !== state!.name) {
        state!.name = name;
        conn.send({ type: "renameList", name });
      }
      renderHeader();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") finish(true);
      if (e.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
  }

  // ---------- Menu ----------

  function renderMenu(): void {
    const menu = $<HTMLElement>("#menu");
    menu.innerHTML = `
      ${canEdit ? `<button type="button" role="menuitem" data-action="preview">${icons.eye} Voir comme un invité</button>` : ""}
      ${opts.preview && storedKey ? `<button type="button" role="menuitem" data-action="edit">${icons.edit} Revenir à l'édition</button>` : ""}
      ${canOfferInstall() ? `<button type="button" role="menuitem" data-action="install">${icons.install} Installer l'app</button>` : ""}
    `;
  }

  function closeMenu(): void {
    $<HTMLElement>("#menu").hidden = true;
    $<HTMLElement>("#btn-menu").setAttribute("aria-expanded", "false");
  }

  function onDocumentClick(e: MouseEvent): void {
    if (!(e.target as HTMLElement).closest(".menu-wrap")) closeMenu();
  }

  $("#btn-menu").addEventListener("click", () => {
    const menu = $<HTMLElement>("#menu");
    if (!menu.hidden) return closeMenu();
    renderMenu();
    menu.hidden = false;
    $<HTMLElement>("#btn-menu").setAttribute("aria-expanded", "true");
  });
  $("#menu").addEventListener("click", (e) => {
    const action = (e.target as HTMLElement).closest<HTMLElement>("[data-action]")?.dataset.action;
    if (!action) return;
    closeMenu();
    if (action === "preview") navigate(`/l/${code}?lecture`);
    else if (action === "edit") navigate(`/l/${code}`);
    else installApp();
  });
  document.addEventListener("click", onDocumentClick);

  $("[data-preferences]").addEventListener("click", openPreferencesModal);
  $("#btn-back").addEventListener("click", () => navigate("/"));
  $("#btn-share").addEventListener("click", () => {
    // Le bouton est masqué tant que la liste n'est pas chargée (voir renderHeader).
    openShareModal(code, state!.name, canEdit ? editKey : null);
  });
  $("#btn-add").addEventListener("click", addItem);
  $("#sort-bar").addEventListener("click", (e) => {
    const mode = (e.target as HTMLElement).closest<HTMLElement>("[data-sort]")?.dataset.sort as SortMode | undefined;
    if (!mode || mode === sortMode) return;
    sortMode = mode;
    setSortPreference(mode);
    renderItems();
  });
  root.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("#list-title")) startRename();
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.target as HTMLElement).id === "list-title") startRename();
  });

  function setupDnd(): void {
    disposeDnd?.();
    disposeDnd = null;
    if (!canEdit) return;
    disposeDnd = enableDragReorder(wishesEl, {
      containerSelector: ".wishes",
      itemSelector: ".wish",
      handleSelector: ".wish-handle",
      onDrop: () => {
        dragging = false;
        const orderedIds = Array.from(wishesEl.querySelectorAll<HTMLElement>(".wish")).map((el) => el.dataset.id!);
        for (const item of state!.items) {
          // Un souhait arrivé pendant le glisser n'est pas encore dans le
          // DOM : il garde son ordre (sinon indexOf le placerait en tête).
          const index = orderedIds.indexOf(item.id);
          if (index !== -1) item.order = index;
        }
        conn.send({ type: "reorderItems", orderedIds });
        if (renderPending) {
          renderPending = false;
          renderItems();
        }
      },
    });
  }
  wishesEl.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest(".wish-handle")) dragging = true;
  });

  // ---------- Synchronisation ----------

  const unsubs = [
    conn.onState((next) => {
      state = next;
      cacheListState(next);
      touchRecentList(next.code, next.name);
      if (showReservations()) pruneReservationTokens(next);
      flushPendingUploads();
      render();
    }),
    conn.onWelcome((serverCanEdit) => {
      // Clé refusée par le serveur (liste recréée, clé erronée…) : on
      // repasse en lecture seule et on oublie la clé, inutile désormais.
      if (editKey && !serverCanEdit) {
        forgetEditKey(code);
        showToast("Ta clé d'édition n'est pas valide : liste ouverte en lecture seule.");
      }
      if (canEdit !== serverCanEdit) {
        canEdit = serverCanEdit;
        setupDnd();
        render();
      }
    }),
    conn.onReservationResult(onReservationResult),
    conn.onPresence((count) => {
      presence = count;
      renderHeader();
    }),
    conn.onConnectionChange((isConnected) => {
      connected = isConnected;
      renderHeader();
    }),
    conn.onError((message) => showToast(message)),
  ];

  render();
  setupDnd();

  // Vérifie d'abord que la liste existe (une connexion WebSocket vers un
  // code inconnu échouerait en boucle) avant d'ouvrir la connexion.
  fetchListState(code)
    .then((initial) => {
      if (!initial) {
        notFound = true;
        state = null;
        render();
        return;
      }
      state = state ?? initial;
      render();
      conn.connect();
    })
    .catch(() => {
      // Sans effet si une liste en cache est déjà affichée (voir renderItems).
      loadError = true;
      render();
      // Hors ligne : on tente quand même la connexion (reconnexion auto).
      conn.connect();
    });

  const unsubInstall = onInstallAvailabilityChange(() => renderHeader());

  return () => {
    unsubInstall();
    for (const unsub of unsubs) unsub();
    conn.disconnect();
    disposeDnd?.();
    document.removeEventListener("click", onDocumentClick);
    document.getElementById("toast")?.remove();
  };
}
