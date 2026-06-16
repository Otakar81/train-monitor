/**
 * normalize.js — Normalizzazione dati ViaggiaTreno
 *
 * Trasforma le risposte grezze dell'API in strutture dati
 * pulite e uniformi per la UI. Contiene la logica di filtro
 * direzione, calcolo stato e rilevanza temporale.
 */

import { APP_CONFIG } from './config.js';

// ---------------------------------------------------------
// Stato treno
// ---------------------------------------------------------

/**
 * Normalizza lo stato di un treno in una stringa enum.
 * Fonte: campo tipoTreno e provvedimento dall'API.
 *
 * @param {Object} train - raw detail da /andamentoTreno
 * @returns {"cancelled"|"partial_or_rescheduled"|"rerouted"|"arrived"|"not_departed"|"running"|"unknown"}
 */
export function getTrainStatus(train) {
  // Soppresso
  if (train.tipoTreno === "ST" || train.provvedimento === 1) {
    return "cancelled";
  }

  // Parzialmente cancellato / riprogrammato
  if (["PP", "SI", "SF"].includes(train.tipoTreno) || train.provvedimento === 2) {
    return "partial_or_rescheduled";
  }

  // Deviato
  if (train.tipoTreno === "DV" || train.provvedimento === 3) {
    return "rerouted";
  }

  if (train.arrivato)   return "arrived";
  if (train.nonPartito) return "not_departed";
  if (train.circolante) return "running";

  return "unknown";
}

/**
 * Restituisce la label italiana per lo stato di un treno.
 *
 * @param {Object} train
 * @returns {string}
 */
export function getTrainStatusLabel(train) {
  switch (getTrainStatus(train)) {
    case "cancelled":              return "Cancellato";
    case "partial_or_rescheduled": return "Riprogrammato";
    case "rerouted":               return "Deviato";
    case "arrived":                return "Arrivato";
    case "not_departed":           return "Non partito";
    case "running":                return "In viaggio";
    default:                       return "Stato non disponibile";
  }
}

/**
 * Ricava uno stato approssimativo da un oggetto departure (senza detail).
 *
 * @param {Object} departure - raw da /partenze
 * @returns {string}
 */
export function getDepartureStatus(departure) {
  if (departure.provvedimento === 1) return "cancelled";
  if (departure.provvedimento === 2) return "partial_or_rescheduled";
  if (departure.provvedimento === 3) return "rerouted";
  return "unknown";
}

// ---------------------------------------------------------
// Filtro direzione (REGOLA FUNZIONALE CORE)
// ---------------------------------------------------------

/**
 * Verifica che un treno percorra la direzione selezionata.
 *
 * Regola: la stazione "from" deve comparire nelle fermate,
 * la stazione "to" deve comparire DOPO "from".
 *
 * Funziona sia per Frosinone→Roma che Roma→Frosinone.
 *
 * @param {Object} trainDetail  - raw da /andamentoTreno
 * @param {string} fromStationId
 * @param {string} toStationId
 * @returns {boolean}
 */
export function isTrainOnSelectedDirection(trainDetail, fromStationId, toStationId) {
  const stops = trainDetail.fermate ?? [];
  const fromIndex = stops.findIndex(s => s.id === fromStationId);
  const toIndex   = stops.findIndex(s => s.id === toStationId);

  return fromIndex !== -1 && toIndex !== -1 && toIndex > fromIndex;
}

// ---------------------------------------------------------
// Normalizzazione treno completo
// ---------------------------------------------------------

/**
 * Normalizza un treno completo (da /andamentoTreno) per la UI.
 * Estrae le informazioni relative alle fermate "from" e "to".
 *
 * @param {Object} train        - raw da /andamentoTreno
 * @param {string} fromStationId
 * @param {string} toStationId
 * @returns {Object|null} - null se la direzione non è valida
 */
export function normalizeTrainForRoute(train, fromStationId, toStationId) {
  const stops = train.fermate ?? [];

  const fromIndex = stops.findIndex(s => s.id === fromStationId);
  const toIndex   = stops.findIndex(s => s.id === toStationId);

  if (fromIndex === -1 || toIndex === -1 || toIndex <= fromIndex) {
    return null;
  }

  const fromStop = stops[fromIndex];
  const toStop   = stops[toIndex];

  return {
    id: `${train.dataPartenzaTreno}-${train.idOrigine ?? fromStop.codLocOrig ?? "X"}-${train.numeroTreno}`,
    number:      train.numeroTreno,
    label:       train.compNumeroTreno ?? `${train.categoria ?? ""} ${train.numeroTreno}`.trim(),
    origin:      train.origine      ?? null,
    destination: train.destinazione ?? null,
    delay:       train.ritardo      ?? 0,
    status:      getTrainStatus(train),
    statusLabel: getTrainStatusLabel(train),

    from: {
      station:           fromStop.stazione          ?? null,
      stationId:         fromStop.id                ?? null,
      scheduledArrival:  fromStop.arrivo_teorico     ?? null,
      scheduledDeparture:fromStop.partenza_teorica   ?? fromStop.programmata ?? null,
      actualArrival:     fromStop.arrivoReale        ?? null,
      actualDeparture:   fromStop.partenzaReale      ?? null,
      delayArrival:      fromStop.ritardoArrivo      ?? null,
      delayDeparture:    fromStop.ritardoPartenza    ?? fromStop.ritardo ?? null,
      platformArrival:
        fromStop.binarioEffettivoArrivoDescrizione   ??
        fromStop.binarioProgrammatoArrivoDescrizione ?? null,
      platformDeparture:
        fromStop.binarioEffettivoPartenzaDescrizione   ??
        fromStop.binarioProgrammatoPartenzaDescrizione ?? null,
      actualFermataType: fromStop.actualFermataType  ?? null
    },

    to: {
      station:           toStop.stazione            ?? null,
      stationId:         toStop.id                  ?? null,
      scheduledArrival:  toStop.arrivo_teorico       ?? toStop.programmata ?? null,
      scheduledDeparture:toStop.partenza_teorica     ?? null,
      actualArrival:     toStop.arrivoReale          ?? null,
      actualDeparture:   toStop.partenzaReale        ?? null,
      delayArrival:      toStop.ritardoArrivo        ?? toStop.ritardo ?? null,
      delayDeparture:    toStop.ritardoPartenza      ?? null,
      platformArrival:
        toStop.binarioEffettivoArrivoDescrizione     ??
        toStop.binarioProgrammatoArrivoDescrizione   ?? null,
      platformDeparture:
        toStop.binarioEffettivoPartenzaDescrizione   ??
        toStop.binarioProgrammatoPartenzaDescrizione ?? null,
      actualFermataType: toStop.actualFermataType    ?? null
    },

    lastDetection: {
      station: train.stazioneUltimoRilevamento ?? null,
      time:    train.oraUltimoRilevamento      ?? train.ultimoRilev ?? null,
      label:   train.compOraUltimoRilevamento  ?? null
    },

    // Fermate intermedie (incluse from e to)
    stops: stops.slice(fromIndex, toIndex + 1),
    // Dato grezzo per debug
    raw: train
  };
}

// ---------------------------------------------------------
// Normalizzazione treno parziale (fallback 204 / campi mancanti)
// ---------------------------------------------------------

/**
 * Crea un oggetto treno parziale a partire dai soli dati /partenze.
 * Usato quando /andamentoTreno non è disponibile (HTTP 204 o errore).
 * La card viene mostrata con "Dettagli non disponibili".
 *
 * @param {Object} departure - raw da /partenze
 * @returns {Object}
 */
export function normalizePartialDeparture(departure) {
  return {
    id: `${departure.dataPartenzaTreno}-${departure.codOrigine ?? "X"}-${departure.numeroTreno}`,
    number:      departure.numeroTreno,
    label:       departure.compNumeroTreno ?? `${departure.categoria ?? ""} ${departure.numeroTreno}`.trim(),
    origin:      departure.origine      ?? null,
    destination: departure.destinazione ?? null,
    delay:       departure.ritardo      ?? 0,
    status:      getDepartureStatus(departure),
    statusLabel: "Dettagli non disponibili",

    from: {
      station:            null,
      scheduledDeparture: departure.orarioPartenza ?? null,
      actualDeparture:    null,
      platformDeparture:
        departure.binarioEffettivoPartenzaDescrizione   ??
        departure.binarioProgrammatoPartenzaDescrizione ?? null
    },

    to: null,

    lastDetection: {
      station: null,
      time:    departure.ultimoRilev ?? null,
      label:   null
    },

    stops: [],
    raw: departure
  };
}

// ---------------------------------------------------------
// Rilevanza temporale
// ---------------------------------------------------------

/**
 * Determina se un treno normalizzato è ancora rilevante da mostrare.
 *
 * Mantiene:
 * - Treni non ancora partiti (o senza info di partenza)
 * - Treni partiti da meno di keepAfterDepartureMinutes
 * - Treni cancellati / riprogrammati / senza dettaglio (sempre visibili)
 *
 * @param {Object} normalizedTrain
 * @param {Date}   [now]
 * @returns {boolean}
 */
export function isStillRelevant(normalizedTrain, now = new Date()) {
  const { status } = normalizedTrain;

  // Cancellati, riprogrammati e unknown sempre mostrati
  if (["cancelled", "partial_or_rescheduled", "rerouted", "unknown"].includes(status)) {
    return true;
  }

  // Usa la partenza reale se disponibile, altrimenti quella teorica
  const departure =
    normalizedTrain.from?.actualDeparture ??
    normalizedTrain.from?.scheduledDeparture;

  // Senza timestamp non possiamo determinare la rilevanza: mostrare
  if (!departure) return true;

  const minutesSince = (now.getTime() - departure) / 60_000;
  return minutesSince <= APP_CONFIG.keepAfterDepartureMinutes;
}

// ---------------------------------------------------------
// Ordinamento
// ---------------------------------------------------------

/**
 * Comparatore per ordinare i treni per orario di partenza
 * dalla stazione selezionata (partenza reale se disponibile).
 *
 * @param {Object} a
 * @param {Object} b
 * @returns {number}
 */
export function sortByDepartureFromSelectedStation(a, b) {
  const aTime = a.from?.actualDeparture ?? a.from?.scheduledDeparture ?? Number.MAX_SAFE_INTEGER;
  const bTime = b.from?.actualDeparture ?? b.from?.scheduledDeparture ?? Number.MAX_SAFE_INTEGER;
  return aTime - bTime;
}
