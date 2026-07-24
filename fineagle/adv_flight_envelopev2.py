"""
Option Flight Envelope Generator 2

Generates a chart mapping stock tickers' load factor in relation to their structural airspeed

"""

from __future__ import annotations

import argparse
import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

# Optional: adjustText for label positioning
try:
    from adjustText import adjust_text
    HAS_ADJUST_TEXT = True
except ImportError:
    HAS_ADJUST_TEXT = False

try:
    import plotly.graph_objects as go
    HAS_PLOTLY = True
except ImportError:
    HAS_PLOTLY = False

import data_loader  # <- your attached module :contentReference[oaicite:2]{index=2}

# -----------------------------
# Config (can be overridden via CLI args)
# -----------------------------
DEALER_PRESSURE_PATH: Optional[Path] = None
LABEL_TOP_N: int = 8
DPS_LOAD_THRESHOLD: float = 1.2
MAX_STATIC_LABELS: int = 18
RRE_ZWIN: int = 60
ATR_N: int = 14
MARKER_BASE_SIZE: int = 100
MARKER_SIZE_MIN: int = 35
MARKER_SIZE_MAX: int = 320
# Envelope zone boundaries (structural airspeed x, load factor y)
ZONE_X_STALL = 0.8
ZONE_X_CLEAR = 1.5
ZONE_Y_CRUISE = 1.2
ZONE_Y_OVERLOAD = 2.0
HIGHLIGHT_TICKERS: List[str] = []  # e.g., ["AMD"]


@dataclass
class WallResult:
    put_wall: Optional[float]
    call_wall: Optional[float]
    band_pct_used: Optional[float]
    method: str


def _get_close_series(stock_df: pd.DataFrame) -> pd.Series:
    if "Close/Last" in stock_df.columns:
        s = stock_df["Close/Last"]
    elif "Close" in stock_df.columns:
        s = stock_df["Close"]
    else:
        raise ValueError(f"Stock DF missing Close column. Columns: {stock_df.columns.tolist()}")
    return pd.to_numeric(s, errors="coerce").dropna()


def compute_hv20(stock_df: pd.DataFrame) -> float:
    """Compute 20-day historical volatility, annualized, as percentage."""
    close = _get_close_series(stock_df)
    rets = close.pct_change().dropna()
    if len(rets) < 25:
        return float("nan")
    # Annualize and convert to percentage (multiply by 100)
    hv_ann_pct = float(rets.tail(20).std(ddof=1) * math.sqrt(252) * 100)
    return hv_ann_pct


def compute_atr14_close_to_close(stock_df: pd.DataFrame) -> float:
    # If you later have High/Low, swap this for true ATR.
    close = _get_close_series(stock_df)
    tr = close.diff().abs().dropna()
    if len(tr) < 20:
        return float("nan")
    return float(tr.tail(14).mean())


# -----------------------------
# NEW: RRE (Realized Range Expansion) helpers
# -----------------------------
def compute_true_range(df: pd.DataFrame) -> pd.Series:
    """Compute True Range from OHLCV data. Falls back to abs(close.diff()) if High/Low missing."""
    close = _get_close_series(df)
    
    # Try to get High and Low
    high = None
    low = None
    if "High" in df.columns:
        high = pd.to_numeric(df["High"], errors="coerce")
    elif "High/Last" in df.columns:
        high = pd.to_numeric(df["High/Last"], errors="coerce")
    
    if "Low" in df.columns:
        low = pd.to_numeric(df["Low"], errors="coerce")
    elif "Low/Last" in df.columns:
        low = pd.to_numeric(df["Low/Last"], errors="coerce")
    
    if high is not None and low is not None and high.notna().any() and low.notna().any():
        # True Range: max(High-Low, abs(High-prevClose), abs(Low-prevClose))
        prev_close = close.shift(1)
        tr1 = high - low
        tr2 = (high - prev_close).abs()
        tr3 = (low - prev_close).abs()
        tr = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
    else:
        # Fallback: use abs(close.diff())
        tr = close.diff().abs()
    
    return tr


def compute_atr(df: pd.DataFrame, n: int = 14) -> pd.Series:
    """Compute ATR (Average True Range) with window n."""
    tr = compute_true_range(df)
    if len(tr) < n:
        return pd.Series(dtype=float)
    return tr.rolling(window=n, min_periods=1).mean()


def compute_rre_metrics(df: pd.DataFrame, atr_n: int = 14, zwin: int = 60) -> Tuple[float, float]:
    """
    Compute RRE (Realized Range Expansion) metrics.
    Returns: (rre_raw_latest, rre_z_latest)
    """
    tr = compute_true_range(df)
    atr = compute_atr(df, n=atr_n)
    
    if len(tr) < atr_n or len(atr) < atr_n:
        return float(np.nan), float(np.nan)
    
    # RRE_raw: TR_today / ATR_14
    rre_raw = tr / (atr + 1e-9)
    
    if len(rre_raw) < zwin:
        # Not enough data for z-score
        rre_raw_latest = float(rre_raw.iloc[-1]) if len(rre_raw) > 0 and np.isfinite(rre_raw.iloc[-1]) else float(np.nan)
        return rre_raw_latest, float(np.nan)
    
    # Compute z-score over rolling window
    rolling_mean = rre_raw.rolling(window=zwin, min_periods=zwin).mean()
    rolling_std = rre_raw.rolling(window=zwin, min_periods=zwin).std(ddof=0)
    
    rre_z = (rre_raw - rolling_mean) / (rolling_std + 1e-9)
    
    rre_raw_latest = float(rre_raw.iloc[-1]) if np.isfinite(rre_raw.iloc[-1]) else float(np.nan)
    rre_z_latest = float(rre_z.iloc[-1]) if np.isfinite(rre_z.iloc[-1]) else float(np.nan)
    
    return rre_raw_latest, rre_z_latest


# -----------------------------
# NEW: Dealer Pressure Sign helpers
# -----------------------------
def load_dealer_pressure(path: Optional[Path]) -> Dict[str, float]:
    """Load dealer pressure data from JSON or CSV file. Returns dict[ticker] -> net_gamma_at_spot."""
    if path is None or not path.exists():
        return {}
    
    result = {}
    try:
        if path.suffix.lower() == '.json':
            with open(path, 'r', encoding='utf-8') as f:
                data = json.load(f)
                # Handle both {ticker: value} and {ticker: {net_gamma_at_spot: value}} formats
                for ticker, val in data.items():
                    if isinstance(val, dict):
                        result[ticker.upper()] = float(val.get('net_gamma_at_spot', 0))
                    else:
                        result[ticker.upper()] = float(val)
        else:
            # Assume CSV with columns: ticker, net_gamma_at_spot
            df = pd.read_csv(path)
            if 'ticker' in df.columns and 'net_gamma_at_spot' in df.columns:
                for _, row in df.iterrows():
                    result[row['ticker'].upper()] = float(row['net_gamma_at_spot'])
    except Exception as e:
        print(f"WARNING: Failed to load dealer pressure from {path}: {e}")
    
    return result


def dealer_pressure_sign(net_gamma_at_spot: Optional[float]) -> str:
    """Return dealer pressure sign: '+' if > 0, '-' if < 0, '?' if missing."""
    if net_gamma_at_spot is None or not np.isfinite(net_gamma_at_spot):
        return "?"
    if net_gamma_at_spot > 0:
        return "+"
    if net_gamma_at_spot < 0:
        return "-"
    return "?"


def _coerce_numeric(df: pd.DataFrame, col: str) -> pd.Series:
    return pd.to_numeric(df[col], errors="coerce") if col in df.columns else pd.Series(dtype=float)


def find_near_spot_walls(
    chain_df: pd.DataFrame,
    spot: float,
    strike_col: str = "Strike",
    call_oi_col: str = "Open Interest",
    put_oi_col: str = "Open Interest.1",
    # Many chain dumps duplicate column names; if yours are different,
    # update these two columns once and keep everything else unchanged.
    band_pcts: Tuple[float, ...] = (0.03, 0.05, 0.08, 0.12),
) -> WallResult:
    if strike_col not in chain_df.columns:
        return WallResult(None, None, None, "missing_strike_col")

    strikes = pd.to_numeric(chain_df[strike_col], errors="coerce")
    calls_oi = _coerce_numeric(chain_df, call_oi_col)
    puts_oi = _coerce_numeric(chain_df, put_oi_col)

    df = chain_df.copy()
    df["_strike"] = strikes
    df["_call_oi"] = calls_oi
    df["_put_oi"] = puts_oi
    df = df.dropna(subset=["_strike"])

    # Guard: if OI cols are missing or all NaN, fail gracefully
    if df["_call_oi"].notna().sum() == 0 and df["_put_oi"].notna().sum() == 0:
        return WallResult(None, None, None, "missing_or_empty_OI_cols")

    for band_pct in band_pcts:
        lo, hi = spot * (1 - band_pct), spot * (1 + band_pct)
        w = df[(df["_strike"] >= lo) & (df["_strike"] <= hi)].copy()
        if len(w) == 0:
            continue

        call_wall = None
        put_wall = None

        if w["_call_oi"].notna().any():
            i = w["_call_oi"].fillna(-1).idxmax()
            call_wall = float(w.loc[i, "_strike"]) if i in w.index else None

        if w["_put_oi"].notna().any():
            i = w["_put_oi"].fillna(-1).idxmax()
            put_wall = float(w.loc[i, "_strike"]) if i in w.index else None

        if call_wall is not None or put_wall is not None:
            return WallResult(put_wall, call_wall, float(band_pct), "max_OI_within_dynamic_band")

    return WallResult(None, None, None, "no_walls_found")


def expected_move_from_hv(spot: float, hv_ann: float, days: int) -> float:
    if not np.isfinite(hv_ann):
        return float("nan")
    return float(spot * hv_ann * math.sqrt(days / 252))


def _to_float(s):
    """Helper to convert to float (matches flight_envelope.py)."""
    return pd.to_numeric(s, errors="coerce")


def _normalize_chain(df: pd.DataFrame) -> pd.DataFrame:
    """
    Normalize option chain columns (matches flight_envelope.py exactly).
    Expects your quotedata shape: call columns then put columns.
    We only need: Strike, Call/Put OI, Call/Put Gamma, Call/Put IV.
    """
    x = df.copy()
    x["Strike"] = _to_float(x["Strike"])
    
    # Call side - use direct column access like flight_envelope.py
    x["call_oi"] = _to_float(x["Open Interest"])
    x["call_gamma"] = _to_float(x["Gamma"])
    x["call_iv"] = _to_float(x["IV"])
    
    # Put side - check for duplicate column names (pandas adds .1, .2, etc.)
    # Many chain dumps duplicate column names; pandas will name them with .1, .2 depending on read
    for cand in ["Open Interest.1", "Open Interest_1", "Open Interest.2"]:
        if cand in x.columns:
            x["put_oi"] = _to_float(x[cand])
            break
    else:
        x["put_oi"] = pd.Series(dtype=float)
    
    for cand in ["Gamma.1", "Gamma_1", "Gamma.2"]:
        if cand in x.columns:
            x["put_gamma"] = _to_float(x[cand])
            break
    else:
        x["put_gamma"] = pd.Series(dtype=float)
    
    for cand in ["IV.1", "IV_1", "IV.2"]:
        if cand in x.columns:
            x["put_iv"] = _to_float(x[cand])
            break
    else:
        x["put_iv"] = pd.Series(dtype=float)
    
    # If any are missing, create them as NaN (like flight_envelope.py)
    for col in ["put_oi", "put_gamma", "put_iv"]:
        if col not in x.columns:
            x[col] = np.nan
    
    return x.dropna(subset=["Strike"])


def _compute_net_gamma_at_spot(chain: pd.DataFrame, spot: float) -> float:
    """
    Compute net gamma exposure at spot price from option chain.
    Net gamma = sum of (call_gamma * call_oi) - (put_gamma * put_oi) across all strikes.
    This represents dealer's net gamma position which affects price stability.
    """
    c = chain.copy()
    c["net_g"] = (c.get("call_gamma", pd.Series()).fillna(0) * c.get("call_oi", pd.Series()).fillna(0)) - \
                 (c.get("put_gamma", pd.Series()).fillna(0) * c.get("put_oi", pd.Series()).fillna(0))
    
    # Sum net gamma across all strikes
    net_gamma_total = float(c["net_g"].sum())
    
    return net_gamma_total


def _compute_flip(chain: pd.DataFrame, spot: float) -> float:
    """Compute flip point from option chain (gamma flip)."""
    c = chain.copy()
    c["net_g"] = (c.get("call_gamma", pd.Series()).fillna(0) * c.get("call_oi", pd.Series()).fillna(0)) - \
                 (c.get("put_gamma", pd.Series()).fillna(0) * c.get("put_oi", pd.Series()).fillna(0))
    
    g = c.groupby("Strike", as_index=False)["net_g"].sum().sort_values("Strike")
    strikes = g["Strike"].values
    net = g["net_g"].values
    
    s = np.sign(net)
    change = np.where(np.diff(s) != 0)[0]
    if len(change):
        mids = (strikes[change] + strikes[change + 1]) / 2.0
        return float(mids[int(np.argmin(np.abs(mids - spot)))])
    
    return float(strikes[int(np.argmin(np.abs(net)))])


def _current_iv(chain: pd.DataFrame, spot: float) -> float:
    """
    ATM IV proxy: take strikes nearest spot; average call/put IV.
    IV values in CSV are stored as decimals (e.g. 0.1369 = 13.69%); convert to percentage.
    """
    c = chain.copy()
    c["dist"] = np.abs(c["Strike"] - spot)
    atm = c.nsmallest(3, "dist")
    
    # Get call_iv and put_iv values (they should exist after normalization)
    call_ivs = atm["call_iv"].dropna() if "call_iv" in atm.columns else pd.Series(dtype=float)
    put_ivs = atm["put_iv"].dropna() if "put_iv" in atm.columns else pd.Series(dtype=float)
    
    # Combine and average
    vals = pd.concat([call_ivs, put_ivs], ignore_index=True).dropna()
    
    if len(vals) == 0:
        print(f"WARNING: No IV values found for spot={spot:.2f}")
        return float(np.nan)
    
    # IV values are in decimal format (0.1369), convert to percentage (13.69)
    iv_mean_decimal = float(vals.mean())
    iv_mean_percent = iv_mean_decimal * 100.0
    
    print(f"DEBUG IV: spot={spot:.2f}, found {len(vals)} IV values")
    print(f"  Raw decimal mean: {iv_mean_decimal:.4f}, converted to percent: {iv_mean_percent:.2f}%")
    print(f"  call_iv samples (decimal): {call_ivs.head(3).tolist() if len(call_ivs) > 0 else 'none'}")
    print(f"  put_iv samples (decimal): {put_ivs.head(3).tolist() if len(put_ivs) > 0 else 'none'}")
    
    return iv_mean_percent


def compute_envelope_for_ticker(
    ticker: str,
    out_dir: Path,
    make_charts: bool = False,
) -> Dict:
    stock_df = data_loader.load_stock_data(ticker)  # :contentReference[oaicite:3]{index=3}
    spot = float(data_loader.get_latest_price(ticker))  # :contentReference[oaicite:4]{index=4}

    hv20 = compute_hv20(stock_df)
    atr14 = compute_atr14_close_to_close(stock_df)
    
    # Compute RRE metrics
    rre_raw, rre_z = compute_rre_metrics(stock_df, atr_n=ATR_N, zwin=RRE_ZWIN)

    chain_date = data_loader.get_most_recent_option_date(ticker)  # :contentReference[oaicite:5]{index=5}
    chain_df = data_loader.load_option_chain_data(ticker)  # :contentReference[oaicite:6]{index=6}

    walls = find_near_spot_walls(chain_df, spot)
    
    # Debug: check raw chain columns before normalization
    print(f"DEBUG {ticker}: Raw chain columns: {chain_df.columns.tolist()[:10]}...")
    if "IV" in chain_df.columns:
        sample_raw_iv = chain_df["IV"].dropna().head(3)
        print(f"DEBUG {ticker}: Raw IV column sample: {sample_raw_iv.tolist()}")
    
    # Normalize chain and compute flip/IV/net_gamma_at_spot
    chain_norm = _normalize_chain(chain_df)
    
    if len(chain_norm) == 0:
        print(f"WARNING: Empty chain after normalization for {ticker}")
        flip = spot
        iv = float(np.nan)
        net_gamma_at_spot = float(np.nan)
    else:
        # Debug: print column names to verify IV columns exist
        print(f"DEBUG {ticker}: Normalized chain columns: {[c for c in chain_norm.columns if 'iv' in c.lower()]}")
        if "call_iv" in chain_norm.columns:
            sample_iv = chain_norm["call_iv"].dropna()
            if len(sample_iv) > 0:
                print(f"DEBUG {ticker}: Normalized call_iv sample: {sample_iv.head(5).tolist()}")
                print(f"DEBUG {ticker}: call_iv stats: min={sample_iv.min():.2f}, max={sample_iv.max():.2f}, mean={sample_iv.mean():.2f}")
        
        flip = _compute_flip(chain_norm, spot)
        iv = _current_iv(chain_norm, spot)
        net_gamma_at_spot = _compute_net_gamma_at_spot(chain_norm, spot)
    
    # Compute flight envelope coordinates
    # X: Structural Airspeed = |spot - flip| / ATR
    structural_airspeed = abs(spot - flip) / (atr14 + 1e-9) if np.isfinite(atr14) and atr14 > 0 else float(np.nan)
    # Y: Load Factor = IV / HV (both should be in percent already)
    load_factor = iv / (hv20 + 1e-9) if np.isfinite(iv) and np.isfinite(hv20) and hv20 > 0 else float(np.nan)

    # Compute wall distances in ATR space (for multi-ticker charts)
    x_call_wall_atr = None
    x_put_wall_atr = None
    x_nearest_wall_atr = None
    
    if walls.call_wall is not None and np.isfinite(spot) and np.isfinite(atr14) and atr14 > 0:
        x_call_wall_atr = abs(walls.call_wall - spot) / (atr14 + 1e-9)
    
    if walls.put_wall is not None and np.isfinite(spot) and np.isfinite(atr14) and atr14 > 0:
        x_put_wall_atr = abs(spot - walls.put_wall) / (atr14 + 1e-9)
    
    if x_call_wall_atr is not None and x_put_wall_atr is not None:
        x_nearest_wall_atr = min(x_call_wall_atr, x_put_wall_atr)
    elif x_call_wall_atr is not None:
        x_nearest_wall_atr = x_call_wall_atr
    elif x_put_wall_atr is not None:
        x_nearest_wall_atr = x_put_wall_atr

    # expected_move_from_hv expects HV as decimal (not percentage)
    hv20_decimal = hv20 / 100.0 if np.isfinite(hv20) else float(np.nan)
    em_5 = expected_move_from_hv(spot, hv20_decimal, 5)
    em_10 = expected_move_from_hv(spot, hv20_decimal, 10)
    em_20 = expected_move_from_hv(spot, hv20_decimal, 20)

    result = {
        "ticker": ticker.upper(),
        "as_of_stock_date": str(stock_df["Date"].iloc[-1]) if "Date" in stock_df.columns and len(stock_df) else None,
        "as_of_chain_date": chain_date,
        "spot": spot,
        "flip": flip,
        "iv": iv,
        "hv20": hv20,
        "atr14_close_to_close": atr14,
        "structural_airspeed": structural_airspeed,
        "load_factor": load_factor,
        "expected_move": {"5d": em_5, "10d": em_10, "20d": em_20},
        "envelope": {
            "hv_band_10d": [spot - em_10, spot + em_10] if np.isfinite(em_10) else [None, None],
            "atr_band_1x": [spot - atr14, spot + atr14] if np.isfinite(atr14) else [None, None],
            "atr_band_2x": [spot - 2 * atr14, spot + 2 * atr14] if np.isfinite(atr14) else [None, None],
        },
        "walls": {
            "put_wall": walls.put_wall,
            "call_wall": walls.call_wall,
            "band_pct_used": walls.band_pct_used,
            "method": walls.method,
        },
        "wall_distances_atr": {
            "x_call_wall_atr": x_call_wall_atr,
            "x_put_wall_atr": x_put_wall_atr,
            "x_nearest_wall_atr": x_nearest_wall_atr,
        },
        "rre": {
            "rre_raw": rre_raw,
            "rre_z": rre_z,
        },
        "net_gamma_at_spot": net_gamma_at_spot,
    }

    return result


def _rre_size_metric(rp: Dict, has_valid_rre: bool) -> float:
    """Scalar used to rank marker size: |RRE z| when available, else raw RRE."""
    rre_z = rp.get("rre_z", float("nan"))
    rre_raw = rp.get("rre_raw", float("nan"))
    if has_valid_rre and np.isfinite(rre_z):
        return float(abs(rre_z))
    if np.isfinite(rre_raw):
        return float(rre_raw)
    return float("nan")


def _compute_marker_sizes(
    raw_points: List[Dict],
    has_valid_rre: bool,
    highlight_set: Optional[set[str]] = None,
) -> Dict[str, float]:
    """
    Batch-normalize marker areas so RRE expansion is visually obvious on the chart.
    Maps cross-sectional |RRE z| (or raw RRE) to [MARKER_SIZE_MIN, MARKER_SIZE_MAX].
    """
    if highlight_set is None:
        highlight_set = set()

    metrics: List[Tuple[str, float]] = []
    for rp in raw_points:
        metric = _rre_size_metric(rp, has_valid_rre)
        if np.isfinite(metric):
            metrics.append((rp["ticker"].upper(), metric))

    sizes: Dict[str, float] = {}
    if not metrics:
        for rp in raw_points:
            sizes[rp["ticker"].upper()] = float(MARKER_BASE_SIZE)
        return sizes

    vals = np.array([m for _, m in metrics], dtype=float)
    lo = float(np.percentile(vals, 10))
    hi = float(np.percentile(vals, 90))
    if hi <= lo:
        lo, hi = float(vals.min()), float(vals.max())
    if hi <= lo:
        hi = lo + 1.0

    for ticker, metric in metrics:
        t = float(np.clip((metric - lo) / (hi - lo), 0.0, 1.0))
        size = MARKER_SIZE_MIN + t * (MARKER_SIZE_MAX - MARKER_SIZE_MIN)
        if ticker in highlight_set:
            size *= 1.2
        sizes[ticker] = float(size)

    for rp in raw_points:
        key = rp["ticker"].upper()
        if key not in sizes:
            sizes[key] = float(MARKER_BASE_SIZE)

    return sizes


def _zone_name_for_point(x: float, y: float) -> str:
    """Operational name for a point in the flight envelope."""
    if y >= ZONE_Y_OVERLOAD:
        return "Overloaded Envelope"
    if x < ZONE_X_STALL:
        return "Fragile Airspace" if y >= ZONE_Y_CRUISE else "Structural Pin"
    if x < ZONE_X_CLEAR:
        return "Transition Corridor"
    return "High-Speed Transit" if y >= ZONE_Y_CRUISE else "Clear Air"


def _envelope_zone_patches() -> List[Dict]:
    """Colored regions with operational names for matplotlib/plotly."""
    z = []
    # (x0, x1, y0, y1, color, alpha, name)
    specs = [
        (0, ZONE_X_STALL, 0, ZONE_Y_CRUISE, "#e57373", 0.14, "Structural Pin"),
        (0, ZONE_X_STALL, ZONE_Y_CRUISE, ZONE_Y_OVERLOAD, "#ef5350", 0.16, "Fragile Airspace"),
        (0, ZONE_X_STALL, ZONE_Y_OVERLOAD, 3, "#c62828", 0.18, "Overloaded Envelope"),
        (ZONE_X_STALL, ZONE_X_CLEAR, 0, ZONE_Y_OVERLOAD, "#fff176", 0.12, "Transition Corridor"),
        (ZONE_X_STALL, ZONE_X_CLEAR, ZONE_Y_OVERLOAD, 3, "#c62828", 0.18, "Overloaded Envelope"),
        (ZONE_X_CLEAR, 5, 0, ZONE_Y_CRUISE, "#81c784", 0.14, "Clear Air"),
        (ZONE_X_CLEAR, 5, ZONE_Y_CRUISE, ZONE_Y_OVERLOAD, "#aed581", 0.12, "High-Speed Transit"),
        (ZONE_X_CLEAR, 5, ZONE_Y_OVERLOAD, 3, "#c62828", 0.18, "Overloaded Envelope"),
    ]
    for x0, x1, y0, y1, color, alpha, name in specs:
        z.append({"x0": x0, "x1": x1, "y0": y0, "y1": y1, "color": color, "alpha": alpha, "name": name})
    return z


def _draw_envelope_zones(ax) -> None:
    """Draw named permission zones and region labels."""
    seen_names: set[str] = set()
    for patch in _envelope_zone_patches():
        ax.axvspan(
            patch["x0"], patch["x1"],
            ymin=patch["y0"] / 3.0, ymax=patch["y1"] / 3.0,
            alpha=patch["alpha"], color=patch["color"], zorder=0,
        )
        name = patch["name"]
        if name in seen_names:
            continue
        seen_names.add(name)
        cx = (patch["x0"] + patch["x1"]) / 2
        cy = (patch["y0"] + patch["y1"]) / 2
        ax.text(
            cx, cy, name,
            ha="center", va="center", fontsize=8, fontstyle="italic",
            color="#444444", alpha=0.55, zorder=1,
        )

    # Axis intuition labels
    ax.text(2.5, 2.92, "High Load", ha="center", va="top", fontsize=9, color="#666666", zorder=1)
    ax.text(2.5, 0.06, "Low Load", ha="center", va="bottom", fontsize=9, color="#666666", zorder=1)

    # Zone divider lines (subtle)
    for xv in (ZONE_X_STALL, ZONE_X_CLEAR):
        ax.axvline(xv, color="#bbbbbb", linestyle="--", linewidth=0.7, alpha=0.6, zorder=1)
    for yv in (ZONE_Y_CRUISE, ZONE_Y_OVERLOAD):
        ax.axhline(yv, color="#bbbbbb", linestyle="--", linewidth=0.7, alpha=0.6, zorder=1)


def _compute_cruising_centroid(raw_points: List[Dict]) -> Tuple[float, float]:
    """Median cruising altitude — where most names cluster."""
    xs = [rp["x"] for rp in raw_points]
    ys = [rp["y_display"] for rp in raw_points]
    return float(np.median(xs)), float(np.median(ys))


def _apply_structural_isolation(raw_points: List[Dict]) -> Tuple[float, float]:
    """Envelope distance from cruising centroid (structural isolation)."""
    mu_x, mu_y = _compute_cruising_centroid(raw_points)
    for rp in raw_points:
        rp["cruising_mu_x"] = mu_x
        rp["cruising_mu_y"] = mu_y
        rp["envelope_distance"] = float(
            math.hypot(rp["x"] - mu_x, rp["y_display"] - mu_y)
        )
        rp["zone"] = _zone_name_for_point(rp["x"], rp["y_display"])
    return mu_x, mu_y


def _draw_cruising_altitude(ax, mu_x: float, mu_y: float) -> None:
    """Mark the implicit equilibrium / cruising altitude."""
    ax.scatter(
        [mu_x], [mu_y], s=45, marker="+", color="#555555",
        linewidths=1.5, alpha=0.7, zorder=2,
    )
    ax.text(
        mu_x + 0.08, mu_y + 0.08, "Cruising Altitude",
        fontsize=7, color="#555555", alpha=0.75, zorder=2, fontstyle="italic",
    )


def _draw_flight_instruments(ax, has_valid_rre: bool) -> None:
    """Aviation-style instrument panel (replaces generic legend)."""
    lines = ["Flight Instruments", ""]
    if has_valid_rre:
        lines.extend([
            "Size:",
            "  Recent kinetic expansion",
            "  (RRE z-score)",
            "",
        ])
    lines.extend([
        "Color:",
        "  Dealer Stability",
        "  Green = Long Gamma",
        "  Pink  = Short Gamma",
        "  Gray  = Unknown",
    ])
    ax.text(
        0.985, 0.015, "\n".join(lines),
        transform=ax.transAxes,
        fontsize=7,
        va="bottom", ha="right",
        family="monospace",
        bbox=dict(boxstyle="round,pad=0.4", facecolor="white", alpha=0.88, edgecolor="#cccccc"),
        zorder=10,
    )


def _prepare_snapshot_points(
    all_results: Dict[str, Dict],
    dealer_pressure_data: Optional[Dict[str, float]] = None,
) -> Tuple[List[Dict], List[Dict], List[str], bool]:
    """Build plot-ready point lists from batch results."""
    points: List[Dict] = []
    raw_points: List[Dict] = []
    skipped_tickers: List[str] = []

    for ticker, data in all_results.items():
        if "error" in data:
            skipped_tickers.append(f"{ticker} (error: {data.get('error', 'unknown')})")
            continue

        x = data.get("structural_airspeed")
        y_raw = data.get("load_factor")

        if not np.isfinite(x):
            skipped_tickers.append(f"{ticker} (invalid x={x})")
            continue
        if not np.isfinite(y_raw):
            skipped_tickers.append(f"{ticker} (invalid y={y_raw})")
            continue

        y_display = min(y_raw, 5.0)
        wall_dist = data.get("wall_distances_atr", {})
        rre_data = data.get("rre", {})
        rre_z = rre_data.get("rre_z", float(np.nan))

        dps_val = dealer_pressure_data.get(ticker.upper()) if dealer_pressure_data else None
        if dps_val is None:
            dps_val = data.get("net_gamma_at_spot")
        dps = dealer_pressure_sign(dps_val)

        raw_points.append({
            "ticker": ticker,
            "x": x,
            "y_raw": y_raw,
            "y_display": y_display,
            "spot": data.get("spot"),
            "flip": data.get("flip"),
            "iv": data.get("iv"),
            "hv": data.get("hv20"),
            "atr": data.get("atr14_close_to_close"),
            "put_wall": data.get("walls", {}).get("put_wall"),
            "call_wall": data.get("walls", {}).get("call_wall"),
            "x_nearest_wall_atr": wall_dist.get("x_nearest_wall_atr"),
            "rre_z": rre_z,
            "rre_raw": rre_data.get("rre_raw", float(np.nan)),
            "dps": dps,
            "net_gamma_at_spot": data.get("net_gamma_at_spot"),
            "structural_airspeed": x,
            "load_factor": y_raw,
            "expected_move_5d": data.get("expected_move", {}).get("5d"),
            "expected_move_10d": data.get("expected_move", {}).get("10d"),
            "expected_move_20d": data.get("expected_move", {}).get("20d"),
        })
        points.append({
            "ticker": ticker,
            "x": x,
            "y": y_display,
            "rre_z": rre_z,
            "dps": dps,
        })

    has_valid_rre = any(np.isfinite(rp.get("rre_z", float(np.nan))) for rp in raw_points)
    return points, raw_points, skipped_tickers, has_valid_rre


def _select_outlier_label_tickers(
    raw_points: List[Dict],
    has_valid_rre: bool,
    highlight_set: set[str],
    marker_sizes: Dict[str, float],
    top_n: int = LABEL_TOP_N,
    dps_load_threshold: float = DPS_LOAD_THRESHOLD,
    max_labels: int = MAX_STATIC_LABELS,
) -> set[str]:
    """
    Static labels only for outliers (capped):
    top-N load, airspeed, marker size, structural isolation, DPS- above load threshold.
    """
    scores: Dict[str, float] = {}

    def _bump(ticker: str, score: float) -> None:
        key = ticker.upper()
        scores[key] = max(scores.get(key, 0.0), score)

    def _rank_bump(key: str, n: int, weight: float) -> None:
        ranked = sorted(
            raw_points,
            key=lambda rp: rp.get(key, float("-inf")),
            reverse=True,
        )
        for rank, rp in enumerate(ranked[:n]):
            if np.isfinite(rp.get(key, float("nan"))):
                _bump(rp["ticker"], (n - rank) * weight)

    for h in highlight_set:
        _bump(h, 1000.0)

    _rank_bump("load_factor", top_n, 10.0)
    _rank_bump("structural_airspeed", top_n, 10.0)
    _rank_bump("envelope_distance", top_n, 12.0)

    sized = sorted(
        ((rp["ticker"].upper(), marker_sizes.get(rp["ticker"].upper(), MARKER_BASE_SIZE)) for rp in raw_points),
        key=lambda item: item[1],
        reverse=True,
    )
    for rank, (ticker, _) in enumerate(sized[:top_n]):
        _bump(ticker, (top_n - rank) * 8.0)

    for rp in raw_points:
        if rp.get("dps") == "-" and rp.get("load_factor", 0) >= dps_load_threshold:
            _bump(rp["ticker"], 15.0)

    if not scores:
        return set()

    ranked = sorted(scores.items(), key=lambda item: (-item[1], item[0]))
    cap = max(1, max_labels)
    chosen = {ticker for ticker, _ in ranked[:cap]}
    if len(scores) > cap:
        print(
            f"DEBUG: Capped static labels {len(scores)} -> {cap} "
            f"(top load/airspeed/marker + DPS- above {dps_load_threshold})"
        )
    return chosen


def _build_hover_text(rp: Dict) -> str:
    """Rich hover label for Plotly (all tickers)."""
    lines = [
        f"<b>{rp['ticker']}</b>",
        f"Airspeed: {rp.get('structural_airspeed', rp.get('x', float('nan'))):.2f}",
        f"Load: {rp.get('load_factor', rp.get('y_raw', float('nan'))):.2f}",
        f"Zone: {rp.get('zone', _zone_name_for_point(rp.get('x', 0), rp.get('y_display', rp.get('y_raw', 0))))}",
        f"DPS: {rp.get('dps', '?')}",
    ]
    if np.isfinite(rp.get("envelope_distance", float("nan"))):
        lines.append(f"Structural Isolation: {rp['envelope_distance']:.2f}")
    if np.isfinite(rp.get("rre_z", float("nan"))):
        lines.append(f"RRE z: {rp['rre_z']:.2f}")
    if np.isfinite(rp.get("iv", float("nan"))) and np.isfinite(rp.get("hv", float("nan"))):
        lines.append(f"IV/HV: {rp['iv']:.2f} / {rp['hv']:.2f}")
    if np.isfinite(rp.get("spot", float("nan"))):
        lines.append(f"Spot: {rp['spot']:.2f}")
    if np.isfinite(rp.get("flip", float("nan"))):
        lines.append(f"Flip: {rp['flip']:.2f}")
    wall = rp.get("x_nearest_wall_atr")
    if wall is not None and np.isfinite(wall):
        lines.append(f"Nearest wall: {wall:.2f} ATR")
    return "<br>".join(lines)


def _save_detailed_csv(raw_points: List[Dict], csv_path: Path) -> None:
    """Save detailed metrics to CSV file."""
    rows = []
    for rp in raw_points:
        row = {
            "ticker": rp["ticker"],
            "spot": rp.get("spot"),
            "flip": rp.get("flip"),
            "structural_airspeed": rp.get("structural_airspeed") or rp.get("x"),
            "load_factor": rp.get("load_factor") or rp.get("y_raw"),
            "iv": rp.get("iv"),
            "hv20": rp.get("hv"),
            "atr14": rp.get("atr"),
            "put_wall": rp.get("put_wall"),
            "call_wall": rp.get("call_wall"),
            "wall_distance_atr": rp.get("x_nearest_wall_atr"),
            "rre_raw": rp.get("rre_raw"),
            "rre_z": rp.get("rre_z"),
            "net_gamma_at_spot": rp.get("net_gamma_at_spot"),
            "dps": rp.get("dps"),
            "zone": rp.get("zone"),
            "envelope_distance": rp.get("envelope_distance"),
            "cruising_mu_x": rp.get("cruising_mu_x"),
            "cruising_mu_y": rp.get("cruising_mu_y"),
            "expected_move_5d": rp.get("expected_move_5d"),
            "expected_move_10d": rp.get("expected_move_10d"),
            "expected_move_20d": rp.get("expected_move_20d"),
        }
        rows.append(row)
    
    df = pd.DataFrame(rows)
    df.to_csv(csv_path, index=False, float_format="%.4f")
    print(f"Saved {len(rows)} tickers to detailed CSV")


def plot_flight_envelope_snapshot(
    all_results: Dict[str, Dict],
    output_path: Path,
    dealer_pressure_data: Optional[Dict[str, float]] = None,
    label_top_n: int = LABEL_TOP_N,
    dps_load_threshold: float = DPS_LOAD_THRESHOLD,
    max_labels: int = MAX_STATIC_LABELS,
    highlight_tickers: Optional[List[str]] = None,
) -> None:
    """Create a static scatter plot; label outliers only."""
    if highlight_tickers is None:
        highlight_tickers = []

    points, raw_points, skipped_tickers, has_valid_rre = _prepare_snapshot_points(
        all_results, dealer_pressure_data
    )

    if skipped_tickers:
        print(f"DEBUG: Skipped {len(skipped_tickers)} tickers: {', '.join(skipped_tickers)}")

    if not points:
        print("No valid data points to plot")
        return

    print(f"DEBUG: Plotting {len(points)} tickers: {[p['ticker'] for p in points]}")

    highlight_set = {h.upper() for h in highlight_tickers}
    mu_x, mu_y = _apply_structural_isolation(raw_points)
    print(f"DEBUG: Cruising altitude at x={mu_x:.2f}, y={mu_y:.2f}")

    marker_sizes = _compute_marker_sizes(raw_points, has_valid_rre, highlight_set)
    size_vals = list(marker_sizes.values())
    print(
        f"DEBUG: Marker sizes {min(size_vals):.0f}-{max(size_vals):.0f} "
        f"(RRE z range: "
        f"{min(abs(rp['rre_z']) for rp in raw_points if np.isfinite(rp.get('rre_z', float('nan')))):.2f}-"
        f"{max(abs(rp['rre_z']) for rp in raw_points if np.isfinite(rp.get('rre_z', float('nan')))):.2f})"
    )
    label_tickers = _select_outlier_label_tickers(
        raw_points,
        has_valid_rre,
        highlight_set,
        marker_sizes,
        top_n=label_top_n,
        dps_load_threshold=dps_load_threshold,
        max_labels=max_labels,
    )
    print(f"DEBUG: Static labels for {len(label_tickers)} outliers: {sorted(label_tickers)}")

    fig, ax = plt.subplots(figsize=(10, 8))
    is_multi_ticker = len(points) > 1
    
    # Set axis ranges before plotting
    ax.set_xlim(0, 5)
    ax.set_ylim(0, 3)

    _draw_envelope_zones(ax)
    _draw_cruising_altitude(ax, mu_x, mu_y)

    # Grid above zone shading
    ax.grid(True, alpha=0.3, linestyle='-', linewidth=0.5, color='lightgrey', zorder=1)
    ax.set_axisbelow(False)  # Grid above shading but below points
    ax.set_facecolor('white')
    
    # Wall lines: only show for single-ticker charts (multi-ticker = clutter)
    if not is_multi_ticker:
        # Single ticker: show wall lines in ATR-distance space
        ref_point = raw_points[0] if raw_points else None
        put_wall_x = None
        call_wall_x = None
        
        if ref_point and ref_point["atr"] and np.isfinite(ref_point["atr"]) and ref_point["atr"] > 0:
            atr = ref_point["atr"]
            spot = ref_point["spot"]
            
            # Convert walls to ATR-distance space: x = |wall - spot| / ATR
            # This makes walls consistent with the x-axis units (ATRs from spot)
            if ref_point["put_wall"] is not None and np.isfinite(spot):
                put_wall_x = abs(spot - ref_point["put_wall"]) / (atr + 1e-9)
            
            if ref_point["call_wall"] is not None and np.isfinite(spot):
                call_wall_x = abs(ref_point["call_wall"] - spot) / (atr + 1e-9)
        
        # Add wall lines (vertical, converted to ATR-distance space) - above grid
        y_max = 3.0
        if put_wall_x is not None and np.isfinite(put_wall_x) and put_wall_x <= 5:
            ax.axvline(put_wall_x, color='lightblue', linestyle='-', linewidth=1.5, alpha=0.8, zorder=2)
            ax.text(put_wall_x, y_max * 0.98, 'put wall', 
                    rotation=90, va='top', ha='right', fontsize=9, color='black', zorder=3)
        
        if call_wall_x is not None and np.isfinite(call_wall_x) and call_wall_x <= 5:
            ax.axvline(call_wall_x, color='lightblue', linestyle='-', linewidth=1.5, alpha=0.8, zorder=2)
            ax.text(call_wall_x, y_max * 0.98, 'call wall', 
                    rotation=90, va='top', ha='right', fontsize=9, color='black', zorder=3)
    
    # Plot points - above everything else
    label_annotations = []

    for i, p in enumerate(points):
        raw_p = raw_points[i]
        ticker = p["ticker"]
        is_highlighted = ticker.upper() in highlight_set
        show_label = ticker.upper() in label_tickers

        marker_size = marker_sizes.get(ticker.upper(), float(MARKER_BASE_SIZE))
        marker_alpha = 0.92 if show_label else 0.55

        dps = raw_p.get("dps", "?")
        if dps == "+":
            edge_width = 2.0
            edge_color = "black"
            face_tint = (0.85, 1.0, 0.85)
        elif dps == "-":
            edge_width = 2.0
            edge_color = "black"
            face_tint = (1.0, 0.85, 0.85)
        else:
            edge_width = 0.7
            edge_color = (0.6, 0.6, 0.6)
            face_tint = (0.85, 0.85, 0.85)

        if is_highlighted:
            ax.scatter(
                p["x"], p["y"],
                s=marker_size * 1.4,
                facecolor="none",
                edgecolor="white",
                linewidths=1.5,
                alpha=0.7,
                zorder=3,
            )

        ax.scatter(
            p["x"], p["y"],
            s=marker_size,
            alpha=marker_alpha,
            facecolor=face_tint,
            edgecolors=edge_color,
            linewidths=edge_width,
            zorder=4,
        )

        if show_label:
            label = ticker

            bbox_props = dict(
                facecolor="white",
                alpha=0.75,
                boxstyle="round,pad=0.15",
                edgecolor="none",
            )
            fontweight = "bold" if is_highlighted else "normal"

            ann = ax.annotate(
                label,
                xy=(p["x"], p["y"]),
                xytext=(4, 4),
                textcoords="offset points",
                fontsize=8,
                fontweight=fontweight,
                bbox=bbox_props,
                arrowprops=dict(arrowstyle="-", lw=0.5, color="gray", alpha=0.5),
                zorder=5,
            )
            label_annotations.append(ann)

        if raw_p["y_raw"] > 5.0:
            ax.plot(p["x"], min(p["y"], 2.95), "r^", markersize=10, alpha=0.8, zorder=5)

    if HAS_ADJUST_TEXT and label_annotations and len(label_annotations) <= 12:
        try:
            adjust_text(
                label_annotations,
                ax=ax,
                arrowprops=dict(arrowstyle="->", lw=0.5, alpha=0.3),
            )
        except Exception:
            pass
    
    # Formatting - fix title overlap
    fig.suptitle("Option Flight Envelope (Snapshot)", fontsize=14, fontweight='bold', y=0.98)
    ax.set_xlabel("Structural Airspeed = |spot - flip| / ATR", fontsize=11)
    ax.set_ylabel("Load Factor = Risk proxy (IV/HV or custom)", fontsize=11)
    ax.set_title("", fontsize=0)  # Clear default title
    
    # Add axis definitions and metrics in top-left (like reference image)
    info_text = []
    # For multi-ticker, show general info; for single-ticker, show ticker-specific metrics
    if is_multi_ticker:
        # Multi-ticker: show general axis definitions only
        info_text.append(f"{len(points)} tickers plotted")
        info_text.append(f"Cruising altitude: ({mu_x:.2f}, {mu_y:.2f})")
        info_text.append("Structural isolation = dist from cruise")
        info_text.append("Details saved to CSV")
        info_text.append("Hover all tickers in HTML snapshot")
    elif raw_points:
        # Single-ticker: show ticker-specific metrics
        p = raw_points[0]
        if np.isfinite(p.get("iv")) and np.isfinite(p.get("hv")):
            # Format IV and HV with 2 decimal places
            info_text.append(f"IV={p['iv']:.2f} HV={p['hv']:.2f}")
            # Show raw load factor even if clamped
            if p["y_raw"] > 5.0:
                info_text.append(f"Load Factor: {p['y_raw']:.2f} (clamped at 5.0)")
        info_text.append("Structural airspeed x = |spot - flip| / ATR")
        info_text.append("Load proxy y = IV/HV")
    
    if info_text:
        ax.text(0.02, 0.98, '\n'.join(info_text), 
                transform=ax.transAxes, fontsize=9,
                verticalalignment='top', horizontalalignment='left',
                family='monospace')

    _draw_flight_instruments(ax, has_valid_rre)
    
    # Add snapshot parameters below suptitle (only for single-ticker charts)
    # For multi-ticker, skip ticker-specific parameters (they're in point labels)
    if not is_multi_ticker and raw_points:
        p = raw_points[0]
        params = []
        if np.isfinite(p.get("spot")):
            params.append(f"spot={p['spot']:.2f}")
        if np.isfinite(p.get("flip")):
            params.append(f"flip={p['flip']:.2f}")
        if p.get("put_wall") is not None and p.get("call_wall") is not None:
            params.append(f"walls={p['put_wall']:.0f}/{p['call_wall']:.0f}")
        
        if params:
            fig.text(0.5, 0.94, ', '.join(params),
                   fontsize=10,
                   horizontalalignment='center', verticalalignment='bottom')
    elif is_multi_ticker:
        # For multi-ticker, show count instead of ticker-specific params
        fig.text(0.5, 0.94, f"{len(points)} tickers",
               fontsize=10,
               horizontalalignment='center', verticalalignment='bottom')
    
    # Use tight_layout with rect to leave space for suptitle and parameter text
    plt.tight_layout(rect=[0, 0, 1, 0.92])  # Full width since legend is inside axes
    plt.savefig(output_path, dpi=160, bbox_inches='tight')
    plt.close()
    print(f"Flight envelope snapshot saved to {output_path}")
    
    # Save detailed CSV with all metrics
    csv_path = output_path.parent / "flight_envelope_details.csv"
    _save_detailed_csv(raw_points, csv_path)
    print(f"Detailed metrics saved to {csv_path}")


def plot_flight_envelope_interactive(
    all_results: Dict[str, Dict],
    output_path: Path,
    dealer_pressure_data: Optional[Dict[str, float]] = None,
) -> None:
    """Interactive Plotly chart: all tickers visible on hover, no static text labels."""
    if not HAS_PLOTLY:
        print("WARNING: plotly not installed; skipping interactive HTML chart")
        return

    points, raw_points, skipped_tickers, has_valid_rre = _prepare_snapshot_points(
        all_results, dealer_pressure_data
    )
    if not points:
        return

    mu_x, mu_y = _apply_structural_isolation(raw_points)
    highlight_set: set[str] = set()
    marker_sizes = _compute_marker_sizes(raw_points, has_valid_rre, highlight_set)

    xs = [p["x"] for p in points]
    ys = [p["y"] for p in points]
    hover_text = [_build_hover_text(rp) for rp in raw_points]
    sizes = [marker_sizes.get(rp["ticker"].upper(), float(MARKER_BASE_SIZE)) / 5.0 for rp in raw_points]
    colors = []
    for rp in raw_points:
        dps = rp.get("dps", "?")
        if dps == "+":
            colors.append("rgba(85, 200, 85, 0.85)")
        elif dps == "-":
            colors.append("rgba(220, 85, 85, 0.85)")
        else:
            colors.append("rgba(160, 160, 160, 0.75)")

    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=xs,
            y=ys,
            mode="markers",
            marker=dict(size=sizes, color=colors, line=dict(width=1, color="black")),
            text=hover_text,
            hoverinfo="text",
            name="Tickers",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=[mu_x], y=[mu_y], mode="markers+text",
            marker=dict(size=10, color="#555555", symbol="cross"),
            text=["Cruising Altitude"], textposition="top right",
            name="Cruising Altitude", hoverinfo="skip",
        )
    )

    fig.update_layout(
        title="Option Flight Envelope (Interactive)",
        xaxis_title="Structural Airspeed = |spot - flip| / ATR",
        yaxis_title="Load Factor = Risk proxy (IV/HV or custom)",
        xaxis=dict(range=[0, 5]),
        yaxis=dict(range=[0, 3]),
        width=1000,
        height=800,
        template="plotly_white",
        hovermode="closest",
        showlegend=False,
        annotations=[
            dict(x=2.5, y=2.95, text="High Load", showarrow=False, font=dict(size=11, color="#666")),
            dict(x=2.5, y=0.05, text="Low Load", showarrow=False, font=dict(size=11, color="#666")),
        ],
    )

    for patch in _envelope_zone_patches():
        fig.add_shape(
            type="rect",
            x0=patch["x0"], x1=patch["x1"], y0=patch["y0"], y1=patch["y1"],
            fillcolor=patch["color"], opacity=patch["alpha"], line_width=0, layer="below",
        )

    seen: set[str] = set()
    for patch in _envelope_zone_patches():
        name = patch["name"]
        if name in seen:
            continue
        seen.add(name)
        fig.add_annotation(
            x=(patch["x0"] + patch["x1"]) / 2,
            y=(patch["y0"] + patch["y1"]) / 2,
            text=f"<i>{name}</i>",
            showarrow=False,
            font=dict(size=10, color="#555"),
            opacity=0.6,
        )

    for xv in (ZONE_X_STALL, ZONE_X_CLEAR):
        fig.add_vline(x=xv, line=dict(color="#bbb", dash="dash", width=1))
    for yv in (ZONE_Y_CRUISE, ZONE_Y_OVERLOAD):
        fig.add_hline(y=yv, line=dict(color="#bbb", dash="dash", width=1))

    fig.write_html(output_path)
    print(f"Interactive flight envelope saved to {output_path}")


def run_batch(
    tickers: List[str],
    output_json: Path,
    make_charts: bool = False,
    dealer_pressure_path: Optional[Path] = None,
    label_top_n: int = LABEL_TOP_N,
    dps_load_threshold: float = DPS_LOAD_THRESHOLD,
    max_labels: int = MAX_STATIC_LABELS,
    highlight_tickers: Optional[List[str]] = None,
    make_html: bool = True,
    selected: Optional[List[str]] = None,
) -> Dict[str, Dict]:
    output_json.parent.mkdir(parents=True, exist_ok=True)
    out_dir = output_json.parent

    if selected:
        work_tickers = [t.upper() for t in selected]
    else:
        work_tickers = [t.upper() for t in tickers]

    all_results: Dict[str, Dict] = {}
    for t in work_tickers:
        try:
            all_results[t.upper()] = compute_envelope_for_ticker(t, out_dir, make_charts=False)
        except Exception as e:
            all_results[t.upper()] = {"ticker": t.upper(), "error": str(e)}
            print(f"Error processing {t}: {e}")

    dealer_pressure_data = load_dealer_pressure(dealer_pressure_path) if dealer_pressure_path else None

    if selected:
        for t in work_tickers:
            ticker_dir = out_dir / t
            ticker_dir.mkdir(parents=True, exist_ok=True)
            ticker_result = {t: all_results[t]}
            ticker_json = ticker_dir / "flight_envelope.json"
            with open(ticker_json, "w", encoding="utf-8") as f:
                json.dump(ticker_result, f, indent=2)
            if make_charts:
                snapshot_path = ticker_dir / "flight_envelope_snapshot.png"
                plot_flight_envelope_snapshot(
                    ticker_result,
                    snapshot_path,
                    dealer_pressure_data=dealer_pressure_data,
                    label_top_n=label_top_n,
                    dps_load_threshold=dps_load_threshold,
                    max_labels=max_labels,
                    highlight_tickers=highlight_tickers or [],
                )
                if make_html:
                    html_path = ticker_dir / "flight_envelope_snapshot.html"
                    plot_flight_envelope_interactive(
                        ticker_result,
                        html_path,
                        dealer_pressure_data=dealer_pressure_data,
                    )
    else:
        with open(output_json, "w", encoding="utf-8") as f:
            json.dump(all_results, f, indent=2)

        if make_charts:
            snapshot_path = out_dir / "flight_envelope_snapshot.png"
            plot_flight_envelope_snapshot(
                all_results,
                snapshot_path,
                dealer_pressure_data=dealer_pressure_data,
                label_top_n=label_top_n,
                dps_load_threshold=dps_load_threshold,
                max_labels=max_labels,
                highlight_tickers=highlight_tickers or [],
            )
            if make_html:
                html_path = out_dir / "flight_envelope_snapshot.html"
                plot_flight_envelope_interactive(
                    all_results,
                    html_path,
                    dealer_pressure_data=dealer_pressure_data,
                )

    return all_results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate option flight envelope charts with RRE and DPS")
    parser.add_argument("--dealer_pressure_path", type=str, help="Path to JSON/CSV file with dealer pressure data")
    parser.add_argument(
        "--label_top_n",
        type=int,
        default=8,
        help="Top-N tickers per outlier axis considered for static PNG labels (default: 8)",
    )
    parser.add_argument(
        "--dps_load_threshold",
        type=float,
        default=1.2,
        help="Label DPS- (short gamma) tickers with load factor at or above this value (default: 1.2)",
    )
    parser.add_argument(
        "--max_labels",
        type=int,
        default=18,
        help="Hard cap on static PNG labels (default: 18)",
    )
    parser.add_argument("--rre_zwin", type=int, default=60, help="Rolling window for RRE z-score (default: 60)")
    parser.add_argument("--atr_n", type=int, default=14, help="ATR period (default: 14)")
    parser.add_argument("--highlight", nargs="+", default=[], help="Always label these tickers on the static PNG (e.g., --highlight AMD NVDA)")
    parser.add_argument(
        "--selected",
        nargs="+",
        metavar="TICKER",
        help="Only process and plot these tickers; saves per-ticker output under output/{TICKER}/",
    )
    parser.add_argument("--output", type=str, default="output/flight_envelopes.json", help="Output JSON path (default: output/flight_envelopes.json)")
    parser.add_argument("--no-charts", action="store_true", help="Skip chart generation")
    parser.add_argument("--no-html", action="store_true", help="Skip interactive Plotly HTML chart")
    
    args = parser.parse_args()
    
    # Update module-level config (these are used by compute_envelope_for_ticker)
    DEALER_PRESSURE_PATH = Path(args.dealer_pressure_path) if args.dealer_pressure_path else None
    LABEL_TOP_N = args.label_top_n
    DPS_LOAD_THRESHOLD = args.dps_load_threshold
    MAX_STATIC_LABELS = args.max_labels
    RRE_ZWIN = args.rre_zwin
    ATR_N = args.atr_n
    HIGHLIGHT_TICKERS = args.highlight

    tickers = data_loader.load_tickers()
    if args.selected:
        print(f"Running flight envelope for selected tickers: {', '.join(t.upper() for t in args.selected)}")
    else:
        print(
            f"Running flight envelope batch for {len(tickers)} tickers "
            f"from {data_loader.DEFAULT_TICKERS_JSON}"
        )
    run_batch(
        tickers,
        Path(args.output),
        make_charts=not args.no_charts,
        dealer_pressure_path=DEALER_PRESSURE_PATH,
        label_top_n=LABEL_TOP_N,
        dps_load_threshold=DPS_LOAD_THRESHOLD,
        max_labels=MAX_STATIC_LABELS,
        highlight_tickers=HIGHLIGHT_TICKERS,
        make_html=not args.no_html,
        selected=args.selected,
    )
