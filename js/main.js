/**
 * main.js — Orchestrazione e stato dell'applicazione
 *
 * Responsabilità:
 * - Gestire la route corrente (from/to) con persistenza in localStorage
 * - Orchestrare il flusso: candidati → dettagli → filtro → render
 * - Gestire refresh manuale e automatico
 * - Collegare i bottoni della UI
 */

import { STATIONS, APP_CONFIG } from './config.js';
import {
  loadDepartureCandidates,
  fetchTrainDetailsFromDeparture
} from './api.js';
import {
  isTrainOnSelectedDirection,
  normalizeTrainForRoute,
  normalizePartialDeparture,
  isStillRelevant,
  sortByDepartureFromSelectedStation
} from './normalize.js';
import {
  renderRoute,
  renderLoading,
  renderError,
  renderUpdateTime,
  renderTrainList,
  setRefreshSpinning
} from './render.js';

// ---------------------------------------------------------
// Costanti
// ---------------------------------------------------------
const STORAGE_KEY = "train-monitor-route";

// ---------------------------------------------------------
// Stato applicazione
// ---------------------------------------------------------
let currentRoute = loadRouteFromStorage() ?? APP_CONFIG.defaultRoute;
let refreshTimer = null;
let isLoading    = false;

// ---------------------------------------------------------
// Persistenza localStorage
// ---------------------------------------------------------

/**
 * Carica la route salvata da localStorage.
 * Restituisce null se non esiste o i dati sono corrotti.
 *
 * @returns {{ from: Object, to: Object }|null}
 */
function loadRouteFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const { fromId, toId } = JSON.parse(raw);
    const from = Object.values(STATIONS).find(s => s.id === fromId);
    const to   = Object.values(STATIONS).find(s => s.id === toId);

    if (from && to && from.id !== to.id) return { from, to };
  } catch {
    // JSON malformato o localStorage non disponibile
  }
  return null;
}

/**
 * Salva la route corrente in localStorage.
 */
function saveRouteToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      fromId: currentRoute.from.id,
      toId:   currentRoute.to.id
    }));
  } catch {
    // localStorage non disponibile (es. Safari private mode)
  }
}

// ---------------------------------------------------------
// Caricamento treni
// ---------------------------------------------------------

/**
 * Flusso principale di caricamento:
 * 1. Recupera candidati da /partenze (now e now−1h)
 * 2. Per ogni candidato chiama /andamentoTreno
 * 3. Filtra per direzione
 * 4. Normalizza, filtra rilevanza, ordina
 * 5. Renderizza
 *
 * @param {{ silent?: boolean }} options
 *   - silent: se true, non mostra il loading indicator (per refresh automatico)
 */
async function loadTrains({ silent = false } = {}) {
  if (isLoading) return;
  isLoading = true;

  if (!silent) {
    renderLoading(true);
  }
  setRefreshSpinning(true);

  try {
    // Step 1: candidati da /partenze (now + now−1h, deduplicati)
    const candidates = await loadDepartureCandidates(currentRoute.from.id);

    if (candidates.length === 0) {
      renderTrainList([], currentRoute);
      renderUpdateTime(new Date());
      renderError(null);
      return;
    }

    // Step 2: dettagli in parallelo per ogni candidato
    const detailResults = await Promise.allSettled(
      candidates.map(d => fetchTrainDetailsFromDeparture(d))
    );

    const now = new Date();
    const trains = [];

    for (const result of detailResults) {
      // Promise.allSettled: result.status è sempre "fulfilled" perché
      // fetchTrainDetailsFromDeparture non lancia mai (gestisce internamente)
      if (result.status !== "fulfilled") continue;

      const r = result.value;

      if (r.type === "detail" && r.detail) {
        // Step 3: filtro direzione (regola core)
        if (!isTrainOnSelectedDirection(r.detail, currentRoute.from.id, currentRoute.to.id)) {
          continue;
        }

        // Step 4: normalizza
        const normalized = normalizeTrainForRoute(
          r.detail,
          currentRoute.from.id,
          currentRoute.to.id
        );

        if (normalized && isStillRelevant(normalized, now)) {
          trains.push(normalized);
        }

      } else if (r.type === "partial") {
        // Treno parziale: lo mostriamo se sembra rilevante per la direzione
        // (non possiamo filtrare per direzione senza le fermate, ma è
        //  già un treno dalla stazione FROM per come funziona /partenze)
        const normalized = normalizePartialDeparture(r.departure);
        if (normalized && isStillRelevant(normalized, now)) {
          trains.push(normalized);
        }
      }
    }

    // Step 5: ordina per partenza dalla stazione selezionata
    trains.sort(sortByDepartureFromSelectedStation);

    // Limita al massimo configurato
    const limited = trains.slice(0, APP_CONFIG.maxTrains);

    renderTrainList(limited, currentRoute);
    renderUpdateTime(new Date());
    renderError(null);

  } catch (err) {
    // Errore globale (es. loadDepartureCandidates non ha ricevuto nessuna risposta OK)
    console.error("[TrainMonitor] Errore caricamento:", err);
    renderError(
      "Impossibile caricare i treni. Verifica la connessione o riprova tra qualche secondo."
    );
  } finally {
    isLoading = false;
    renderLoading(false);
    setRefreshSpinning(false);
  }
}

// ---------------------------------------------------------
// Switch direzione
// ---------------------------------------------------------

/**
 * Inverte la direzione corrente (from ↔ to),
 * salva in localStorage e ricarica i treni.
 */
function switchRoute() {
  currentRoute = {
    from: currentRoute.to,
    to:   currentRoute.from
  };
  saveRouteToStorage();
  renderRoute(currentRoute);
  loadTrains();
}

// ---------------------------------------------------------
// Refresh automatico
// ---------------------------------------------------------

/**
 * Avvia il timer di refresh automatico.
 * Resetta il timer precedente se presente.
 */
function startAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);

  refreshTimer = setInterval(() => {
    loadTrains({ silent: true });
  }, APP_CONFIG.refreshSeconds * 1_000);
}

// ---------------------------------------------------------
// Visibilità pagina (pausa quando tab in background)
// ---------------------------------------------------------
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    // Torna in foreground: aggiorna subito e riavvia il timer
    loadTrains({ silent: true });
    startAutoRefresh();
  } else {
    // Va in background: ferma il timer per non sprecare risorse
    if (refreshTimer) clearInterval(refreshTimer);
  }
});

// ---------------------------------------------------------
// Init
// ---------------------------------------------------------

// Collegamento bottoni
document.getElementById("btn-switch")
  ?.addEventListener("click", switchRoute);

document.getElementById("btn-refresh")
  ?.addEventListener("click", () => loadTrains());

// Render iniziale della direzione
renderRoute(currentRoute);

// Prima chiamata
loadTrains();

// Avvia refresh automatico
startAutoRefresh();
