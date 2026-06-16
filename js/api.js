/**
 * api.js — HTTP layer per ViaggiaTreno
 *
 * Tutte le chiamate API passano da qui.
 * Se il base URL viene aggiornato in config.js (es. Cloudflare Worker),
 * il resto del codice non cambia.
 */

import { APP_CONFIG } from './config.js';

// ---------------------------------------------------------
// Formattazione data
// ---------------------------------------------------------

/**
 * Formatta una Date nel formato atteso dall'API ViaggiaTreno.
 * Rimuove la timezone descrittiva fra parentesi che JS aggiunge.
 * Esempio output: "Mon Jun 15 2026 12:25:30 GMT+0200"
 *
 * @param {Date} date
 * @returns {string}
 */
function formatViaggiaTrenoDate(date) {
  return date.toString().replace(/\s*\(.+\)$/, "");
}

// ---------------------------------------------------------
// Fetch base
// ---------------------------------------------------------

/**
 * Fetch wrapper con gestione errori.
 * - HTTP 204: lancia errore con .status = 204 (dato non disponibile)
 * - HTTP non OK: lancia errore con .status = <codice>
 *
 * @param {string} url
 * @returns {Promise<any>}
 */
async function fetchJson(url) {
  const response = await fetch(url, {
    method: "GET",
    headers: { "Accept": "application/json" }
  });

  if (response.status === 204) {
    const err = new Error("No content (HTTP 204)");
    err.status = 204;
    throw err;
  }

  if (!response.ok) {
    const err = new Error(`HTTP error ${response.status}`);
    err.status = response.status;
    throw err;
  }

  return response.json();
}

/**
 * Costruisce l'URL completo aggiungendo il path al baseUrl di configurazione.
 *
 * @param {string} path
 * @returns {string}
 */
function buildUrl(path) {
  return `${APP_CONFIG.baseUrl}${path}`;
}

// ---------------------------------------------------------
// Endpoint: /partenze
// ---------------------------------------------------------

/**
 * Recupera le partenze da una stazione a un determinato orario.
 * L'API accetta orari diversi da "adesso", ma può restituire
 * risultati parziali fuori dall'orario corrente.
 *
 * @param {string} stationId  - es. "S08662"
 * @param {Date}   date       - data/ora di riferimento
 * @returns {Promise<Array>}
 */
export async function fetchDepartures(stationId, date) {
  const encoded = encodeURIComponent(formatViaggiaTrenoDate(date));
  return fetchJson(buildUrl(`/partenze/${stationId}/${encoded}`));
}

// ---------------------------------------------------------
// Endpoint: /andamentoTreno
// ---------------------------------------------------------

/**
 * Recupera il dettaglio completo di un treno (fermate, ritardi, stato).
 * I parametri si ricavano dalla risposta di /partenze:
 *   - departure.codOrigine       → originStationId
 *   - departure.numeroTreno      → trainNumber
 *   - departure.dataPartenzaTreno → departureMidnight (timestamp ms)
 *
 * @param {string} originStationId    - stazione di origine del treno (NON la stazione corrente)
 * @param {string|number} trainNumber
 * @param {number} departureMidnight  - timestamp ms della mezzanotte del giorno di partenza
 * @returns {Promise<Object>}
 */
export async function fetchTrainDetails(originStationId, trainNumber, departureMidnight) {
  return fetchJson(
    buildUrl(`/andamentoTreno/${originStationId}/${trainNumber}/${departureMidnight}`)
  );
}

// ---------------------------------------------------------
// Deduplica
// ---------------------------------------------------------

/**
 * Chiave univoca per identificare un treno tra più chiamate a /partenze.
 *
 * @param {Object} departure
 * @returns {string}
 */
function getDepartureTrainKey(departure) {
  return `${departure.dataPartenzaTreno}-${departure.codOrigine}-${departure.numeroTreno}`;
}

/**
 * Rimuove i duplicati da un array di departure objects.
 * Necessario perché facciamo due chiamate (now e now-1h) e alcuni treni
 * potrebbero comparire in entrambe.
 *
 * @param {Array} departures
 * @returns {Array}
 */
function uniqueByTrainIdentity(departures) {
  const map = new Map();
  for (const d of departures) {
    const key = getDepartureTrainKey(d);
    // In caso di duplicato, manteniamo il primo (tipicamente quello più recente)
    if (!map.has(key)) {
      map.set(key, d);
    }
  }
  return [...map.values()];
}

// ---------------------------------------------------------
// Caricamento candidati
// ---------------------------------------------------------

/**
 * Carica i treni candidati da una stazione.
 * Fa due chiamate in parallelo: ora corrente e ora - lookbackMinutes,
 * poi deduplicata per intercettare treni in ritardo.
 *
 * @param {string} fromStationId
 * @returns {Promise<Array>}
 */
export async function loadDepartureCandidates(fromStationId) {
  const now = new Date();
  const lookback = new Date(now.getTime() - APP_CONFIG.lookbackMinutes * 60 * 1000);

  const results = await Promise.allSettled([
    fetchDepartures(fromStationId, lookback),
    fetchDepartures(fromStationId, now)
  ]);

  const departures = results
    .filter(r => r.status === "fulfilled")
    .flatMap(r => Array.isArray(r.value) ? r.value : []);

  return uniqueByTrainIdentity(departures);
}

// ---------------------------------------------------------
// Fetch dettaglio singolo treno (con fallback parziale)
// ---------------------------------------------------------

/**
 * Recupera i dettagli di un treno a partire da un oggetto departure.
 * Non lancia mai eccezioni: in caso di errore restituisce un oggetto
 * di tipo "partial" con i dati della partenza e l'errore.
 *
 * @param {Object} departure - oggetto dalla risposta /partenze
 * @returns {Promise<{type: "detail"|"partial", departure: Object, detail?: Object, error?: any}>}
 */
export async function fetchTrainDetailsFromDeparture(departure) {
  // Campi minimi necessari per chiamare /andamentoTreno
  if (!departure.codOrigine || !departure.numeroTreno || !departure.dataPartenzaTreno) {
    return {
      type: "partial",
      departure,
      error: "Missing required fields for /andamentoTreno"
    };
  }

  try {
    const detail = await fetchTrainDetails(
      departure.codOrigine,
      departure.numeroTreno,
      departure.dataPartenzaTreno
    );

    return { type: "detail", departure, detail };

  } catch (error) {
    return { type: "partial", departure, error };
  }
}
