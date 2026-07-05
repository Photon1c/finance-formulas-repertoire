# Teixiptla Hangar – Tradebrain Dashboard

A full-stack dashboard for visualizing per-ticker Teixiptla Hangar states (rupture, pressure building, range-bound, etc.) with real-time metrics.

## Project Structure

```
traderbrain_dash/
├── backend/          # Flask API
│   ├── app.py       # Flask entrypoint
│   ├── state_engine.py  # Teixiptla state classification
│   ├── data_loader.py   # Thin wrapper (TODO: wire to real loader)
│   ├── models.py    # API response models
│   ├── config/
│   │   └── tickers.json
│   └── requirements.txt
└── frontend/        # Vite + React + TypeScript
    ├── src/
    │   ├── App.tsx
    │   ├── main.tsx
    │   ├── config.ts
    │   ├── types.ts
    │   └── components/
    │       ├── TradebrainGrid.tsx
    │       └── TradebrainCard.tsx
    └── package.json
```

## Backend Setup

1. Install dependencies:
   ```bash
   cd backend
   pip install -r requirements.txt
   ```

2. Configure tickers in `backend/config/tickers.json`:
   ```json
   {
     "universe_name": "default_teixiptla_watchlist",
     "tickers": [
       { "symbol": "SPY", "label": "SPY Index" },
       { "symbol": "QQQ", "label": "QQQ Index" }
     ]
   }
   ```

3. Start the Flask server:
   ```bash
   flask --app app run --host=0.0.0.0
   ```
   Or if running directly:
   ```bash
   python app.py
   ```
   The API will be available at `http://localhost:5000` and on your local network.

## Frontend Setup

1. Install dependencies:
   ```bash
   cd frontend
   npm install
   ```

2. Start the dev server:
   ```bash
   npm run dev
   ```
   The frontend will be available at `http://localhost:5173` and on your local network.

## Accessing from Other Devices on Your Network

Both the frontend and backend are configured to accept connections from other devices on your local network.

### Finding Your Local IP Address

**Windows:**
```bash
ipconfig
```
Look for "IPv4 Address" under your active network adapter (usually `192.168.x.x` or `10.x.x.x`).

**Mac/Linux:**
```bash
ifconfig
# or
ip addr
```
Look for `inet` address on your active network interface.

### Accessing from Another Device

1. **Start both servers:**
   - Backend: `flask --app app run --host=0.0.0.0` (or `python app.py`)
   - Frontend: `npm run dev` (already configured for network access)

2. **On the other device, open:**
   ```
   http://YOUR_LOCAL_IP:5173
   ```
   Example: `http://192.168.1.100:5173`

3. **The frontend will automatically detect the network IP and connect to the backend on the same machine.**

### Troubleshooting Network Access

- **Firewall:** Make sure Windows Firewall (or your firewall) allows connections on ports 5000 (backend) and 5173 (frontend)
- **Same Network:** Both devices must be on the same WiFi/network
- **Backend CORS:** The backend is configured to accept requests from local network IPs automatically
- **API URL:** The frontend automatically uses the same hostname when accessed from network (no manual config needed)

## Wiring the Data Loader

**Important:** `backend/data_loader.py` currently returns stubbed data. To use real feeds:

1. Replace `load_stock_and_options()` in `backend/data_loader.py` with calls to your actual data loader (e.g., `formula/fineagle/data_loader.py`).
2. Ensure it returns `(StockSnapshot, OptionSnapshot)` with:
   - Stock: `spot`, `iv`, `hv`
   - Options: `iv_rank`, `iv_percentile`, `put_wall`, `call_wall`
3. Update file paths or database connections as needed.

## API Endpoints

- `GET /api/ping` → `{ "status": "ok" }`
- `GET /api/tickers` → Returns ticker universe with Teixiptla states and metrics

## Teixiptla States

- **rupture**: High IV rank/percentile, spot near wall
- **imminent_rupture**: Elevated IV metrics, near wall
- **pressure_building**: IV > HV by threshold
- **range_bound**: Walls tight, moderate IV
- **cooldown**: IV < HV, not near walls
- **no_data**: Missing feeds

State thresholds are defined in `backend/state_engine.py` and can be refined when adding gamma walls, reflexivity scores, or other Hangar metrics.

## WebGL Testing

If 3D brain models aren't loading, you can diagnose WebGL issues using the test script:

1. Start the frontend dev server (`npm run dev`)
2. Open `http://localhost:5173/webgl-test.html` in your browser
3. The test page will check:
   - WebGL context creation
   - WebGL2 support
   - Context attributes
   - Available extensions
   - Renderer information
   - Simple rendering test
   - Browser information

This will help identify why WebGL might be disabled or unavailable in your browser/environment.

## Development Notes

- Backend uses Python 3.11+ and Flask with CORS enabled for localhost and local network IPs.
- Frontend uses Vite + React + TypeScript with auto-refresh every 15s.
- Both servers are configured to accept connections from other devices on your local network.
- Styling uses minimal CSS (can be swapped for Three.js/neon effects later).
- Fonts: Syne (titles), JetBrains Mono (data/metrics).
- 3D brain models require WebGL support; the dashboard automatically falls back to 2D SVG icons if WebGL is unavailable.
