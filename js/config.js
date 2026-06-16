/**
 * Configurazione stazioni e parametri dell'app Train Monitor.
 * Se viene introdotto un proxy Cloudflare Worker, aggiornare baseUrl.
 */

export const STATIONS = {
  frosinone: {
    id: "S08662",
    name: "Frosinone"
  },
  romaTermini: {
    id: "S08409",
    name: "Roma Termini"
  }
};

export const APP_CONFIG = {
  // URL base API ViaggiaTreno.
  // Se CORS/mixed content bloccano le chiamate dirette, sostituire con:
  // "https://<cloudflare-worker-domain>/viaggiatreno"
  //  baseUrl: "http://www.viaggiatreno.it/infomobilita/resteasy/viaggiatreno",
  baseUrl: "https://train-monitor-proxy-31573326989.europe-west8.run.app",

  // Intervallo di refresh automatico in secondi
  refreshSeconds: 300,

  // Quanti minuti indietro guardare per intercettare treni in ritardo
  lookbackMinutes: 60,

  // Quanti minuti dopo la partenza un treno resta visibile nella lista
  keepAfterDepartureMinutes: 15,

  // Numero massimo di treni mostrati
  maxTrains: 8,

  // Direzione default all'avvio (sovrascritta da localStorage se presente)
  defaultRoute: {
    from: null, // viene impostato dopo l'inizializzazione di STATIONS
    to: null
  }
};

// Assegnazione post-dichiarazione per evitare riferimenti circolari
APP_CONFIG.defaultRoute = {
  from: STATIONS.frosinone,
  to: STATIONS.romaTermini
};
