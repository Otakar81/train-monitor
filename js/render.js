/**
 * render.js — DOM rendering
 *
 * Tutte le operazioni sul DOM passano da qui.
 * Non ha dipendenze da config.js: riceve i dati già normalizzati
 * da normalize.js e li converte in HTML.
 */

// ---------------------------------------------------------
// Utilità
// ---------------------------------------------------------

/**
 * Escapes HTML special characters to prevent XSS.
 * @param {any} value
 * @returns {string}
 */
function esc(value) {
  if (value == null) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Formatta un timestamp (ms) come "HH:MM".
 * @param {number|null} timestamp
 * @returns {string}
 */
function fmtTime(timestamp) {
  if (timestamp == null || isNaN(Number(timestamp))) return "--:--";
  const d = new Date(Number(timestamp));
  return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

// ---------------------------------------------------------
// Badge delay / status
// ---------------------------------------------------------

/**
 * Restituisce la classe CSS e il testo del badge in base a stato e ritardo.
 * @param {Object} train - normalizedTrain
 * @returns {{ cls: string, text: string }}
 */
function getBadge(train) {
  const { status, delay } = train;

  switch (status) {
    case "cancelled":
      return { cls: "badge badge-cancelled", text: "Cancellato" };
    case "partial_or_rescheduled":
      return { cls: "badge badge-rescheduled", text: "Riprogrammato" };
    case "rerouted":
      return { cls: "badge badge-rescheduled", text: "Deviato" };
    case "arrived":
      return { cls: "badge badge-grey", text: "Arrivato" };
    case "not_departed":
      return { cls: "badge badge-ok", text: "Non partito" };
    default:
      // running / unknown / partial
      if (train.statusLabel === "Dettagli non disponibili") {
        return { cls: "badge badge-grey", text: "N/D" };
      }
      if (!delay || delay <= 0) return { cls: "badge badge-ok", text: "In orario" };
      if (delay <= 5)           return { cls: "badge badge-ok", text: `+${delay} min` };
      if (delay <= 15)          return { cls: "badge badge-warn", text: `+${delay} min` };
      return { cls: "badge badge-danger", text: `+${delay} min` };
  }
}

/**
 * Restituisce la classe CSS della card in base a stato e ritardo.
 * @param {Object} train
 * @returns {string}
 */
function getCardClass(train) {
  const { status, delay } = train;
  switch (status) {
    case "cancelled":              return "card-cancelled";
    case "partial_or_rescheduled": return "card-rescheduled";
    case "rerouted":               return "card-rerouted";
    case "arrived":
    case "not_departed":           return "card-unknown";
    default:
      if (train.statusLabel === "Dettagli non disponibili") return "card-unknown";
      if (!delay || delay <= 5) return "card-ok";
      if (delay <= 15)          return "card-warn";
      return "card-danger";
  }
}

// ---------------------------------------------------------
// Stops detail
// ---------------------------------------------------------

/**
 * Crea l'HTML per la lista delle fermate intermedie.
 * @param {Object} train - normalizedTrain
 * @returns {string}
 */
function createStopsHtml(train) {
  const stops = train.stops ?? [];
  if (stops.length === 0) return "";

  const fromId = train.from?.stationId;
  const toId   = train.to?.stationId;

  const stopsHtml = stops.map(stop => {
    const isFrom = stop.id === fromId;
    const isTo   = stop.id === toId;
    const cls    = isFrom ? "stop-from" : isTo ? "stop-to" : "";

    const arr = fmtTime(stop.arrivoReale   ?? stop.arrivo_teorico);
    const dep = fmtTime(stop.partenzaReale ?? stop.partenza_teorica ?? stop.programmata);
    const displayTime = isTo ? arr : (isFrom ? dep : (arr !== "--:--" ? arr : dep));

    const delay = stop.ritardoArrivo ?? stop.ritardoPartenza ?? stop.ritardo ?? null;
    const platform =
      stop.binarioEffettivoArrivoDescrizione     ??
      stop.binarioProgrammatoArrivoDescrizione   ??
      stop.binarioEffettivoPartenzaDescrizione   ??
      stop.binarioProgrammatoPartenzaDescrizione ?? null;

    const delayHtml = delay
      ? `<span class="stop-delay ${delay > 15 ? "big-delay" : ""}">+${esc(delay)}</span>`
      : `<span></span>`;

    const platformHtml = platform
      ? `<span class="stop-platform">${esc(platform)}</span>`
      : `<span></span>`;

    return `
      <div class="stop-item ${cls}" role="listitem">
        <span class="stop-name">${esc(stop.stazione)}</span>
        <span class="stop-times">${esc(displayTime)}</span>
        ${delayHtml}
        ${platformHtml}
      </div>`;
  }).join("");

  return `
    <div class="card-detail" role="region" aria-label="Fermate intermedie">
      <div class="detail-header">
        <span>Fermate</span>
        <span>${esc(train.origin)} → ${esc(train.destination)}</span>
      </div>
      <div class="stops-list" role="list">
        ${stopsHtml}
      </div>
    </div>`;
}

// ---------------------------------------------------------
// Train Card
// ---------------------------------------------------------

/**
 * Crea un elemento DOM per una card treno.
 * @param {Object} train - normalizedTrain
 * @returns {HTMLElement}
 */
function createTrainCard(train) {
  const article = document.createElement("article");
  article.className = `train-card ${getCardClass(train)}`;
  article.setAttribute("role", "listitem");
  article.setAttribute("aria-label", `Treno ${train.label}`);
  article.dataset.trainId = train.id;

  const { cls: badgeCls, text: badgeText } = getBadge(train);

  const fromDep = fmtTime(train.from?.actualDeparture ?? train.from?.scheduledDeparture);
  const toArr   = fmtTime(train.to?.actualArrival     ?? train.to?.scheduledArrival);
  const platform = train.from?.platformDeparture ?? null;

  // Last detection
  const lastStation = train.lastDetection?.station ?? null;
  const lastTime    = train.lastDetection?.time    ?? null;
  const lastHtml = (lastStation && lastTime)
    ? `<span class="last-detection">Rilevato: ${esc(lastStation)} ${fmtTime(lastTime)}</span>`
    : (lastStation
        ? `<span class="last-detection">Rilevato: ${esc(lastStation)}</span>`
        : "");

  // Platform chip
  const platformHtml = platform
    ? `<div class="platform-chip">Bin. ${esc(platform)}</div>`
    : "";

  // Stops section
  const hasStops = (train.stops?.length ?? 0) > 0;
  const detailHtml = hasStops ? createStopsHtml(train) : "";
  const expandHtml = hasStops
    ? `<div class="expand-hint" aria-hidden="true"><em class="expand-hint-icon">›</em> Fermate</div>`
    : "";

  // From/to station names
  const fromStation = train.from?.station ?? "";
  const toStation   = train.to?.station   ?? "";

  article.innerHTML = `
    <div class="card-main">
      <div class="card-header">
        <span class="train-label">${esc(train.label)}</span>
        <span class="${esc(badgeCls)}">${esc(badgeText)}</span>
      </div>

      <div class="card-times">
        <div class="time-block">
          <span class="time-value">${esc(fromDep)}</span>
          <span class="time-label">${esc(fromStation) || "Partenza"}</span>
        </div>
        <span class="times-arrow" aria-hidden="true">→</span>
        <div class="time-block">
          <span class="time-value">${esc(toArr)}</span>
          <span class="time-label">${esc(toStation) || "Arrivo"}</span>
        </div>
        ${platformHtml}
      </div>

      <div class="card-meta">
        <span class="route-label">${esc(train.origin ?? "")} → ${esc(train.destination ?? "")}</span>
        ${lastHtml}
      </div>

      ${expandHtml}
    </div>
    ${detailHtml}
  `;

  // Toggle expand on click
  if (hasStops) {
    article.addEventListener("click", () => {
      article.classList.toggle("expanded");
    });
  }

  return article;
}

// ---------------------------------------------------------
// Public render functions
// ---------------------------------------------------------

/**
 * Aggiorna il display della direzione corrente nell'header.
 * @param {{ from: {name: string}, to: {name: string} }} route
 */
export function renderRoute(route) {
  const fromEl = document.getElementById("station-from");
  const toEl   = document.getElementById("station-to");
  if (fromEl) fromEl.textContent = route.from.name;
  if (toEl)   toEl.textContent   = route.to.name;
  document.title = `${route.from.name} → ${route.to.name} — Train Monitor`;
}

/**
 * Mostra o nasconde il loading indicator.
 * @param {boolean} visible
 */
export function renderLoading(visible) {
  const el = document.getElementById("loading");
  if (el) el.classList.toggle("hidden", !visible);
}

/**
 * Mostra o nasconde il banner di errore.
 * @param {string|null} message - null per nascondere
 */
export function renderError(message) {
  const banner = document.getElementById("error-banner");
  const msgEl  = document.getElementById("error-message");
  if (!banner || !msgEl) return;
  if (message) {
    msgEl.textContent = message;
    banner.classList.remove("hidden");
  } else {
    banner.classList.add("hidden");
  }
}

/**
 * Aggiorna il timestamp di ultimo aggiornamento.
 * @param {Date} date
 */
export function renderUpdateTime(date) {
  const el = document.getElementById("update-time");
  if (!el) return;
  const time = date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  el.textContent = `Aggiornato alle ${time}`;
}

/**
 * Renderizza la lista treni nel DOM.
 * Non svuota la lista se trains è null (silent refresh in corso).
 *
 * @param {Array}  trains - array di normalizedTrain
 * @param {Object} route  - direzione corrente (for accessibility)
 */
export function renderTrainList(trains, route) {
  const container  = document.getElementById("train-list");
  const emptyState = document.getElementById("empty-state");
  if (!container) return;

  container.innerHTML = "";

  if (!trains || trains.length === 0) {
    if (emptyState) emptyState.classList.remove("hidden");
    return;
  }

  if (emptyState) emptyState.classList.add("hidden");

  const fragment = document.createDocumentFragment();
  const limit = Math.min(trains.length, 20); // sicurezza UI
  for (let i = 0; i < limit; i++) {
    fragment.appendChild(createTrainCard(trains[i]));
  }
  container.appendChild(fragment);
}

/**
 * Attiva l'animazione di spin sul pulsante refresh.
 * @param {boolean} active
 */
export function setRefreshSpinning(active) {
  const btn = document.getElementById("btn-refresh");
  if (!btn) return;
  btn.classList.toggle("spinning", active);
  // Rimuove la classe dopo l'animazione per poterla riattivare al prossimo click
  if (active) {
    btn.addEventListener("animationend", () => btn.classList.remove("spinning"), { once: true });
  }
}
