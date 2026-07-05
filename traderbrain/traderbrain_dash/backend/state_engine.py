"""
Teixiptla Hangar state calculation logic.

Loads ticker universe from config, uses data_loader for feeds, and maps raw metrics
into Teixiptla states. Structure supports later addition of reflexivity scores,
gamma walls, and other Hangar metrics.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple

from data_loader import OptionSnapshot, StockSnapshot, load_stock_and_options

TeixiptlaState = Literal[
    "rupture",
    "imminent_rupture",
    "pressure_building",
    "range_bound",
    "cooldown",
    "no_data",
]

# -----------------------------------------------------------------------------
# Placeholder thresholds – refine when wiring real gamma/reflexivity logic.
# TODO: Plug in Gamma walls, reflexivity scores, and domain-specific cutoffs.
# -----------------------------------------------------------------------------
IV_RANK_RUPTURE = 75.0
IV_PCT_RUPTURE = 75.0
IV_RANK_IMMINENT = 60.0
IV_PCT_IMMINENT = 60.0
IV_HV_SPREAD_PRESSURE = 0.08
WALL_PROXIMITY_PCT = 0.015
IV_HV_SPREAD_COOLDOWN = -0.03
WALL_WIDTH_RANGE_PCT = 0.03


@dataclass
class TickerState:
    """Per-ticker Teixiptla state and metrics."""

    symbol: str
    label: str
    state: TeixiptlaState
    spot: Optional[float]
    iv: Optional[float]
    hv: Optional[float]
    iv_rank: Optional[float]
    iv_percentile: Optional[float]
    put_wall: Optional[float]
    call_wall: Optional[float]
    meta: Dict[str, Any]


def _config_path() -> Path:
    """Path to root tickers.json."""
    backend_dir = Path(__file__).resolve().parent
    # backend -> traderbrain_dash -> traderbrain -> formula -> stock-monitor root (4 levels up)
    project_root = backend_dir.parent.parent.parent.parent
    return project_root / "tickers.json"


def load_ticker_universe() -> Tuple[str, List[Tuple[str, str]]]:
    """
    Read root tickers.json and return (universe_name, [(symbol, label), ...]).

    Supports both formats:
    - Root tickers.json: {"tickers": [["SYM", "type"]], "comments": {"SYM": "label"}}
    - Config tickers.json: {"universe_name": "...", "tickers": [{"symbol": "...", "label": "..."}]}

    Raises:
        FileNotFoundError: if tickers.json is missing.
    """
    path = _config_path()
    if not path.exists():
        # Fallback to local config
        fallback = Path(__file__).resolve().parent / "config" / "tickers.json"
        if fallback.exists():
            path = fallback
        else:
            raise FileNotFoundError(f"Ticker config not found: {path} or {fallback}")

    import json

    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)

    # Check if it's root format (has "tickers" array and "comments" dict)
    if "comments" in data and isinstance(data.get("tickers"), list):
        # Root format: use comments for labels
        name = "default_teixiptla_watchlist"
        raw = data.get("tickers", [])
        comments = data.get("comments", {})
        out: List[Tuple[str, str]] = []
        for t in raw:
            if isinstance(t, (list, tuple)) and len(t) >= 1:
                sym = str(t[0]).strip()
                # Use comment if available, otherwise use symbol
                lbl = comments.get(sym, sym)
            else:
                sym = str(t).strip()
                lbl = comments.get(sym, sym)
            if sym:
                out.append((sym, lbl))
        return name, out
    else:
        # Config format
        name = data.get("universe_name", "default_teixiptla_watchlist")
        raw = data.get("tickers", [])
        out: List[Tuple[str, str]] = []
        for t in raw:
            if isinstance(t, dict):
                sym = t.get("symbol", "").strip()
                lbl = t.get("label", sym)
            else:
                sym = str(t[0]).strip() if isinstance(t, (list, tuple)) else str(t)
                lbl = str(t[1]) if isinstance(t, (list, tuple)) and len(t) > 1 else sym
            if sym:
                out.append((sym, lbl))
        return name, out


def classify_teixiptla_state(
    stock: Optional[StockSnapshot],
    options: Optional[OptionSnapshot],
) -> TeixiptlaState:
    """
    Map raw metrics into a Teixiptla Hangar state.

    Placeholder heuristics; structure allows easy upgrade to gamma/reflexivity logic.
    """
    if not stock or not options:
        return "no_data"

    spot = stock.spot
    iv = stock.iv
    hv = stock.hv
    iv_rank = options.iv_rank
    iv_pct = options.iv_percentile
    put_wall = options.put_wall
    call_wall = options.call_wall

    # No usable data
    if spot is None or (iv is None and hv is None):
        return "no_data"

    iv = iv if iv is not None else 0.0
    hv = hv if hv is not None else 0.0
    iv_rank = iv_rank if iv_rank is not None else 0.0
    iv_pct = iv_pct if iv_pct is not None else 0.0

    def near_wall(w: Optional[float]) -> bool:
        if w is None or spot <= 0:
            return False
        return abs(spot - w) / spot <= WALL_PROXIMITY_PCT

    def walls_tight() -> bool:
        if put_wall is None or call_wall is None or spot <= 0:
            return False
        width = abs(call_wall - put_wall)
        return width / spot <= WALL_WIDTH_RANGE_PCT

    near_put = near_wall(put_wall)
    near_call = near_wall(call_wall)
    iv_hv_spread = iv - hv

    # Rupture: both IV rank and IV percentile very high, spot near a wall
    if (
        iv_rank >= IV_RANK_RUPTURE
        and iv_pct >= IV_PCT_RUPTURE
        and (near_put or near_call)
    ):
        return "rupture"

    # Imminent rupture: only one of IV rank/percentile elevated, near wall
    if (iv_rank >= IV_RANK_IMMINENT or iv_pct >= IV_PCT_IMMINENT) and (
        near_put or near_call
    ):
        return "imminent_rupture"

    # Pressure building: IV notably above HV
    if iv_hv_spread >= IV_HV_SPREAD_PRESSURE:
        return "pressure_building"

    # Range-bound: walls close together, moderate IV
    if walls_tight() and iv_rank < IV_RANK_IMMINENT:
        return "range_bound"

    # Cooldown: IV below HV, not near walls
    if iv_hv_spread <= IV_HV_SPREAD_COOLDOWN and not (near_put or near_call):
        return "cooldown"

    # Default: range-bound
    return "range_bound"


def compute_ticker_states(
    universe_name: str,
    tickers: List[Tuple[str, str]],
) -> List[TickerState]:
    """
    For each (symbol, label), load data, classify state, and return TickerState list.
    """
    result: List[TickerState] = []
    for symbol, label in tickers:
        try:
            stock, options = load_stock_and_options(symbol)
        except Exception:
            stock, options = None, None

        state = classify_teixiptla_state(stock, options)
        spot = stock.spot if stock else None
        iv = stock.iv if stock else None
        hv = stock.hv if stock else None
        iv_rank = options.iv_rank if options else None
        iv_pct = options.iv_percentile if options else None
        put_wall = options.put_wall if options else None
        call_wall = options.call_wall if options else None

        result.append(
            TickerState(
                symbol=symbol,
                label=label,
                state=state,
                spot=spot,
                iv=iv,
                hv=hv,
                iv_rank=iv_rank,
                iv_percentile=iv_pct,
                put_wall=put_wall,
                call_wall=call_wall,
                meta={},
            )
        )
    return result
