# Train Monitor — Frosinone ↔ Roma Termini

Web app statica per monitorare i treni sulla linea Frosinone / Roma Termini in tempo reale.
Hostabile su **GitHub Pages** senza backend.

## Struttura

```
site/
├── index.html              # Entry point app
├── spike/
│   └── index.html          # Test CORS/mixed content (da usare PRIMA di tutto)
└── src/
    ├── config.js           # Stazioni e parametri
    ├── api.js              # HTTP layer (ViaggiaTreno API)
    ├── normalize.js        # Normalizzazione e filtro direzione
    ├── render.js           # DOM / UI rendering
    ├── main.js             # Orchestratore principale
    └── styles.css          # Design system
```

## Prerequisiti tecnici — esegui prima lo spike

Apri `site/spike/index.html` nel browser e clicca i bottoni di test.

Se ricevi **JSON** → le API sono raggiungibili direttamente. Tutto funziona.

Se ricevi errore **CORS o Mixed Content** → serve un proxy Cloudflare Worker:
1. Crea un Worker che inoltra a `http://www.viaggiatreno.it/infomobilita/resteasy/viaggiatreno`
2. Aggiorna `APP_CONFIG.baseUrl` in `src/config.js` con l'URL del tuo Worker

## Test in locale

Usa un server HTTP locale (non aprire `index.html` direttamente dal filesystem,
perché le chiamate API potrebbero essere bloccate per sicurezza):

```bash
# Python 3
python -m http.server 8080 --directory site

# Node.js (npx serve)
npx serve site
```

Poi apri `http://localhost:8080`.

## Deploy su GitHub Pages

Il progetto è configurato per il deploy automatico via **GitHub Actions**.

1. Fai push su GitHub
2. Vai in **Settings → Pages**
3. Imposta Source: **GitHub Actions**
4. Il workflow `.github/workflows/deploy.yml` pubblicherà automaticamente la cartella `site/`

## Configurazione

Modifica `src/config.js` per cambiare:

| Parametro | Default | Descrizione |
|-----------|---------|-------------|
| `baseUrl` | URL diretto ViaggiaTreno | Sostituire con URL proxy se necessario |
| `refreshSeconds` | 60 | Intervallo refresh automatico |
| `lookbackMinutes` | 60 | Finestra temporale indietro per treni in ritardo |
| `keepAfterDepartureMinutes` | 15 | Minuti dopo la partenza per cui un treno resta visibile |
| `maxTrains` | 8 | Numero massimo di card mostrate |

## Note tecniche

- App **vanilla JS** con ES Modules nativi (nessun bundler)
- **Zero dipendenze** npm
- Compatibile con tutti i browser moderni (Chrome, Firefox, Safari, Edge)
- **Mobile-first**, ottimizzata per uso da smartphone in stazione
- La direzione preferita viene salvata in `localStorage` e ripristinata al riavvio
- Il refresh si mette in pausa quando la tab è in background (risparmio risorse)
