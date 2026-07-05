import { useState } from "react";
import type { TeixiptlaState, TickerState } from "../types";
import BrainIcon from "./BrainIcon";
import "./TradebrainCard.css";

const STATE_STYLES: Record<
  TeixiptlaState,
  { label: string; description: string; color: string; glowColor: string }
> = {
  rupture: {
    label: "Rupture",
    description: "High tension / high reflexivity zone; watch for violent moves.",
    color: "#ff4466",
    glowColor: "rgba(255, 68, 102, 0.4)",
  },
  imminent_rupture: {
    label: "Imminent Rupture",
    description: "Pressure building; structure looks close to breaking.",
    color: "#ff8844",
    glowColor: "rgba(255, 136, 68, 0.3)",
  },
  pressure_building: {
    label: "Pressure Building",
    description: "Volatility premium and structural pressure are rising.",
    color: "#ffaa44",
    glowColor: "rgba(255, 170, 68, 0.25)",
  },
  range_bound: {
    label: "Range-Bound",
    description: "Dealer mill, premium grind, pinned between walls.",
    color: "#4d9fff",
    glowColor: "rgba(77, 159, 255, 0.2)",
  },
  cooldown: {
    label: "Cooldown",
    description: "Energy dissipating; reflexive feedback calming down.",
    color: "#44cc88",
    glowColor: "rgba(68, 204, 136, 0.2)",
  },
  no_data: {
    label: "No Data",
    description: "Missing feeds; waiting for telemetry.",
    color: "#606876",
    glowColor: "rgba(96, 104, 118, 0.15)",
  },
};

interface TradebrainCardProps {
  ticker: TickerState;
}

export default function TradebrainCard({ ticker }: TradebrainCardProps) {
  const [expanded, setExpanded] = useState(false);
  
  console.log("TradebrainCard rendering:", ticker.symbol, ticker.state, ticker);
  
  if (!ticker || !ticker.state) {
    console.error("Invalid ticker:", ticker);
    return <div>Invalid ticker data</div>;
  }
  
  const style = STATE_STYLES[ticker.state];
  const isRupture = ticker.state === "rupture";

  return (
    <div
      className={`tradebrain-card tradebrain-card--${ticker.state}`}
      style={{
        "--state-color": style.color,
        "--state-glow": style.glowColor,
      } as React.CSSProperties}
      onClick={() => setExpanded(!expanded)}
    >
      <div className="tradebrain-card__header">
        <div className="tradebrain-card__symbol">{ticker.symbol}</div>
        <div className="tradebrain-card__label">{ticker.label}</div>
      </div>

      <div className="tradebrain-card__state-row">
        <div className="tradebrain-card__state">
          <span className="tradebrain-card__state-chip">{style.label}</span>
        </div>
        <div className="tradebrain-card__icon" aria-hidden="true">
          <BrainIcon state={ticker.state} size={0.6} />
        </div>
      </div>

      <div className="tradebrain-card__metrics">
        {ticker.spot !== null && (
          <div className="tradebrain-card__metric">
            <span className="tradebrain-card__metric-label">Spot:</span>
            <span className="tradebrain-card__metric-value">
              ${ticker.spot.toFixed(2)}
            </span>
          </div>
        )}

        {ticker.iv !== null && ticker.hv !== null && (
          <div className="tradebrain-card__metric">
            <span className="tradebrain-card__metric-label">IV/HV:</span>
            <span className="tradebrain-card__metric-value">
              {(ticker.iv * 100).toFixed(1)}% / {(ticker.hv * 100).toFixed(1)}%
            </span>
          </div>
        )}

        {ticker.put_wall !== null && ticker.call_wall !== null && (
          <div className="tradebrain-card__metric">
            <span className="tradebrain-card__metric-label">Walls:</span>
            <span className="tradebrain-card__metric-value">
              {ticker.call_wall.toFixed(1)}C / {ticker.put_wall.toFixed(1)}P
            </span>
          </div>
        )}
      </div>

      {expanded && (
        <div className="tradebrain-card__expanded">
          <p className="tradebrain-card__description">{style.description}</p>
          {ticker.iv_rank !== null && (
            <div className="tradebrain-card__meta">
              IV Rank: {ticker.iv_rank.toFixed(1)} | IV %ile:{" "}
              {ticker.iv_percentile !== null
                ? ticker.iv_percentile.toFixed(0)
                : "N/A"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
