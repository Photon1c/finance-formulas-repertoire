"""
Flask API entrypoint for the Teixiptla Hangar tradebrain dashboard.

Endpoints:
  GET /api/ping   – Health check.
  GET /api/tickers – Ticker universe with Teixiptla state and metrics per symbol.

Run for localhost only:
  flask --app app run

Run for network access:
  flask --app app run --host=0.0.0.0

Or run directly:
  python app.py

CORS is enabled for all origins (development mode).
"""

from datetime import datetime, timezone
from flask import Flask, jsonify
from flask_cors import CORS

from models import TickerStateDTO, TickerUniverseResponse
from state_engine import (
    load_ticker_universe,
    compute_ticker_states,
    TickerState,
)

app = Flask(__name__)
# Allow CORS from localhost and local network
# In development, we allow all origins for easier network access
# In production, restrict this to specific domains
CORS(app, origins="*")  # Allow all origins for development


@app.route("/api/ping", methods=["GET"])
def ping():
    """
    Health check. Returns {"status": "ok"}.
    """
    return jsonify({"status": "ok"})


@app.route("/api/tickers", methods=["GET"])
def tickers():
    """
    Return the ticker universe with Teixiptla state and key metrics per symbol.

    Response shape:
      {
        "universe_name": str,
        "updated_at": "ISO8601",
        "tickers": [
          {
            "symbol", "label", "state",
            "spot", "iv", "hv", "iv_rank", "iv_percentile",
            "put_wall", "call_wall", "meta"
          },
          ...
        ]
      }
    """
    try:
        universe_name, ticker_list = load_ticker_universe()
        print(f"DEBUG: Loaded {len(ticker_list)} tickers: {[t[0] for t in ticker_list[:5]]}...")
        states: list[TickerState] = compute_ticker_states(universe_name, ticker_list)
        print(f"DEBUG: Computed {len(states)} states")
    except Exception as e:
        import traceback
        print(f"ERROR in /api/tickers: {e}")
        traceback.print_exc()
        return jsonify({"error": str(e), "universe_name": "error", "updated_at": datetime.now(timezone.utc).isoformat(), "tickers": []}), 500

    dtos = [
        TickerStateDTO(
            symbol=s.symbol,
            label=s.label,
            state=s.state,
            spot=s.spot,
            iv=s.iv,
            hv=s.hv,
            iv_rank=s.iv_rank,
            iv_percentile=s.iv_percentile,
            put_wall=s.put_wall,
            call_wall=s.call_wall,
            meta=s.meta,
        )
        for s in states
    ]

    resp = TickerUniverseResponse(
        universe_name=universe_name,
        updated_at=datetime.now(timezone.utc).isoformat(),
        tickers=dtos,
    )
    return jsonify(resp.to_dict())


if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)  # Allow access from network
