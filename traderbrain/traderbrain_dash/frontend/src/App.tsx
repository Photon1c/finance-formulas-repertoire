import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL, REFRESH_INTERVAL_MS } from "./config";
import type { TickerState, TickerUniverseResponse } from "./types";
import TradebrainGrid from "./components/TradebrainGrid";
import "./App.css";

async function fetchTickers(): Promise<TickerUniverseResponse> {
  const url = `${API_BASE_URL}/api/tickers`;
  console.log(`[fetchTickers] Attempting to fetch from: ${url}`);
  
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
      // Add credentials for CORS if needed
      mode: "cors",
    });
    
    console.log(`[fetchTickers] Response status: ${res.status} ${res.statusText}`);
    
    if (!res.ok) {
      const errorText = await res.text();
      console.error(`[fetchTickers] API error response:`, errorText);
      throw new Error(`API error: ${res.status} ${res.statusText}`);
    }
    
    const data = await res.json();
    console.log("API Response:", data);
    console.log("Tickers count:", data.tickers?.length || 0);
    return data;
  } catch (error) {
    console.error(`[fetchTickers] Fetch error:`, error);
    if (error instanceof TypeError && error.message.includes("Failed to fetch")) {
      throw new Error(
        `Failed to connect to backend at ${url}. ` +
        `Make sure the backend is running and accessible. ` +
        `If accessing from network, ensure the backend is bound to 0.0.0.0`
      );
    }
    throw error;
  }
}

export default function App() {
  const [data, setData] = useState<TickerUniverseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    try {
      const next = await fetchTickers();
      console.log("Setting data:", next);
      console.log("Tickers array:", next.tickers);
      if (next.tickers && next.tickers.length > 0) {
        console.log("First ticker:", next.tickers[0]);
      }
      setData(next);
    } catch (e) {
      console.error("Error loading tickers:", e);
      setError(e instanceof Error ? e.message : "Failed to load tickers");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!loading && !error && autoRefresh) {
      const id = setInterval(load, REFRESH_INTERVAL_MS);
      return () => clearInterval(id);
    }
  }, [load, loading, error, autoRefresh]);

  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">Teixiptla Hangar – Tradebrain States</h1>
        <div className="app-header-controls">
          <p className="app-subtitle">
            Per-ticker volatility and structure state.
          </p>
          <label className="app-toggle">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="app-toggle-input"
            />
            <span className="app-toggle-label">
              Auto-refresh {autoRefresh ? "ON" : "OFF"}
            </span>
            {autoRefresh && (
              <span className="app-toggle-interval">(every 1 min)</span>
            )}
          </label>
        </div>
      </header>

      {error && (
        <div className="app-error" role="alert">
          <span>{error}</span>
          <button type="button" className="app-retry" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {loading && !data && (
        <div className="app-loading" aria-live="polite">
          Loading…
        </div>
      )}

      {data && (
        <TradebrainGrid
          tickers={data.tickers}
          universeName={data.universe_name}
          updatedAt={data.updated_at}
        />
      )}
    </div>
  );
}
