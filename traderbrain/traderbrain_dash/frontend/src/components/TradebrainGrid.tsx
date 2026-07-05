import { useMemo, useState } from "react";
import type { TickerState } from "../types";
import TradebrainCard from "./TradebrainCard";
import "./TradebrainGrid.css";

interface TradebrainGridProps {
  tickers: TickerState[];
  universeName: string;
  updatedAt: string;
}

export default function TradebrainGrid({
  tickers,
  universeName,
  updatedAt,
}: TradebrainGridProps) {
  const [filter, setFilter] = useState("");
  
  console.log("TradebrainGrid received:", { tickers, count: tickers?.length, universeName });
  if (tickers && tickers.length > 0) {
    console.log("First ticker in grid:", tickers[0]);
  }
  
  const filtered = useMemo(() => {
    if (!tickers || tickers.length === 0) {
      console.log("No tickers to filter");
      return [];
    }
    if (!filter.trim()) return tickers;
    const q = filter.toLowerCase();
    return tickers.filter(
      (t) =>
        t.symbol.toLowerCase().includes(q) || t.label.toLowerCase().includes(q)
    );
  }, [tickers, filter]);
  
  console.log("Filtered tickers:", filtered.length);

  return (
    <div className="tradebrain-grid-container">
      <div className="tradebrain-grid__filter">
        <input
          type="text"
          className="tradebrain-grid__filter-input"
          placeholder="Filter by symbol or label..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <div className="tradebrain-grid__info">
          <span>{filtered.length} / {tickers.length}</span>
          <span className="tradebrain-grid__updated">
            Updated: {new Date(updatedAt).toLocaleTimeString()}
          </span>
        </div>
      </div>

      <div className="tradebrain-grid">
        {!tickers || tickers.length === 0 ? (
          <div className="tradebrain-grid__empty">No tickers available.</div>
        ) : filtered.length === 0 ? (
          <div className="tradebrain-grid__empty">No tickers match filter.</div>
        ) : (
          filtered.map((ticker) => {
            console.log("Rendering card for:", ticker.symbol, ticker);
            return <TradebrainCard key={ticker.symbol} ticker={ticker} />;
          })
        )}
      </div>
    </div>
  );
}
