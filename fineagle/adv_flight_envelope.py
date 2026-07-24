# flight_envelopes.py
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
import matplotlib.patches as mpatches

import data_loader

from flight_envelope import (
    FORWARD_EXPIRATION_DAYS,
    _expiration_anchor_date,
    _expiration_window,
    _filter_chain_with_expiration_fallback,
    compute_flip,
    compute_walls,
    current_iv,
    normalize_chain,
)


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


def compute_envelope_for_ticker(
    ticker: str,
    out_dir: Path,
    make_charts: bool = False,
) -> Dict:
    stock_df = data_loader.load_stock_data(ticker)
    last_row = stock_df.iloc[-1]
    if "Close/Last" in last_row:
        spot = float(last_row["Close/Last"])
    else:
        spot = float(last_row["Close"])
    stock_date = last_row["Date"] if "Date" in last_row else None

    hv20 = compute_hv20(stock_df)
    atr14 = compute_atr14_close_to_close(stock_df)

    stock_ts = pd.to_datetime(stock_date).normalize()
    chain_df, chain_date, chain_snapshot_date = data_loader.load_option_chain_snapshot(
        ticker, as_of_stock_date=stock_ts
    )

    exp_anchor = _expiration_anchor_date(stock_ts)
    exp_window_start, exp_window_end = _expiration_window(stock_ts)
    if chain_snapshot_date is not None and chain_snapshot_date < stock_ts:
        stale_days = int((stock_ts - chain_snapshot_date).days)
        print(
            f"WARNING {ticker.upper()}: option snapshot {chain_date} "
            f"({chain_snapshot_date.date()}) is {stale_days}d behind stock ({stock_ts.date()})."
        )

    chain_norm = normalize_chain(chain_df)
    chain_f, expiration = _filter_chain_with_expiration_fallback(
        chain_norm, spot=spot, reference_date=exp_anchor, strike_window_pct=0.10
    )
    print(
        f"{ticker.upper()}: chain snapshot={chain_date} ({chain_snapshot_date}), "
        f"exp window={exp_window_start.date()}–{exp_window_end.date()}, expiration={expiration}"
    )

    put_wall_strike, call_wall_strike = compute_walls(chain_f)
    walls = WallResult(
        put_wall_strike,
        call_wall_strike,
        0.10,
        "max_OI_near_spot_expiration_filtered",
    )

    flip = compute_flip(chain_f, spot=spot)
    iv = current_iv(chain_f, spot=spot)
    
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
        "as_of_stock_date": str(stock_date) if stock_date is not None else None,
        "as_of_chain_date": chain_date,
        "chain_snapshot_date": str(chain_snapshot_date.date()) if chain_snapshot_date is not None else None,
        "expiration_anchor_date": str(exp_anchor.date()),
        "expiration_window_start": str(exp_window_start.date()),
        "expiration_window_end": str(exp_window_end.date()),
        "forward_expiration_days": FORWARD_EXPIRATION_DAYS,
        "expiration": expiration,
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
    }

    return result


def plot_flight_envelope_snapshot(
    all_results: Dict[str, Dict],
    output_path: Path,
) -> None:
    """Create a single scatter plot with all tickers on the flight envelope chart."""
    fig, ax = plt.subplots(figsize=(10, 8))
    
    # Collect valid data points (with clamped/log load factor for display)
    points = []
    raw_points = []  # Keep raw values for annotations
    skipped_tickers = []
    
    for ticker, data in all_results.items():
        if "error" in data:
            skipped_tickers.append(f"{ticker} (error: {data.get('error', 'unknown')})")
            continue
        
        x = data.get("structural_airspeed")
        y_raw = data.get("load_factor")
        
        # Debug: check why points might be skipped
        if not np.isfinite(x):
            skipped_tickers.append(f"{ticker} (invalid x={x})")
            continue
        if not np.isfinite(y_raw):
            skipped_tickers.append(f"{ticker} (invalid y={y_raw})")
            continue
        
        # Clamp load factor for visibility (while keeping raw for display)
        y_display = min(y_raw, 5.0)  # Clamp at 5.0 for visibility
        wall_dist = data.get("wall_distances_atr", {})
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
        })
        points.append({
            "ticker": ticker,
            "x": x,
            "y": y_display,
        })
    
    if skipped_tickers:
        print(f"DEBUG: Skipped {len(skipped_tickers)} tickers: {', '.join(skipped_tickers)}")
    
    if not points:
        print("No valid data points to plot")
        return
    
    print(f"DEBUG: Plotting {len(points)} tickers: {[p['ticker'] for p in points]}")
    
    # Detect if multi-ticker chart
    is_multi_ticker = len(points) > 1
    
    # Set axis ranges before plotting
    ax.set_xlim(0, 5)
    ax.set_ylim(0, 3)
    
    # Add quadrant shading (permission zones) - draw before points so they appear behind
    # Green: x >= 1.5 and y <= 1.2 (room to move, not overloaded)
    ax.axvspan(1.5, 5, ymin=0, ymax=1.2/3.0, alpha=0.12, color='green', zorder=0)
    # Yellow: mid regions (caution zone)
    ax.axvspan(0.8, 1.5, ymin=0, ymax=2.0/3.0, alpha=0.08, color='yellow', zorder=0)
    # Red: x <= 0.8 (stall) or y >= 2.0 (overload)
    ax.axvspan(0, 0.8, ymin=0, ymax=1, alpha=0.12, color='red', zorder=0)
    ax.axhspan(2.0, 3.0, xmin=0, xmax=1, alpha=0.12, color='red', zorder=0)
    
    # Add grid - light grey like reference (above shading)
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
    for i, p in enumerate(points):
        raw_p = raw_points[i]
        ax.scatter(p["x"], p["y"], s=100, alpha=0.7, edgecolors='black', linewidths=1.5, zorder=4)
        
        # Build label: ticker + optional wall distance (for multi-ticker)
        label = p["ticker"]
        if is_multi_ticker and raw_p["x_nearest_wall_atr"] is not None and np.isfinite(raw_p["x_nearest_wall_atr"]):
            label = f"{p['ticker']} (w={raw_p['x_nearest_wall_atr']:.2f}ATR)"
        
        # Add ticker label with arrow
        ax.annotate(
            label,
            xy=(p["x"], p["y"]),
            xytext=(5, 5),
            textcoords='offset points',
            fontsize=10,
            fontweight='bold',
            arrowprops=dict(arrowstyle='->', lw=1, color='black', alpha=0.6),
            zorder=5
        )
        
        # If load factor was clamped, show red triangle indicator
        if raw_p["y_raw"] > 5.0:
            ax.plot(p["x"], min(p["y"], 2.95), 'r^', markersize=10, alpha=0.8, zorder=5)
    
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
        info_text.append("Structural airspeed x = |spot - flip| / ATR")
        info_text.append("Load proxy y = IV/HV")
        info_text.append("Wall distance shown in labels (w=X.XXATR)")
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
    plt.tight_layout(rect=[0, 0, 1, 0.92])
    plt.savefig(output_path, dpi=160, bbox_inches='tight')
    plt.close()
    print(f"Flight envelope snapshot saved to {output_path}")


def run_batch(
    tickers: List[str],
    output_json: Path,
    make_charts: bool = False,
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
                plot_flight_envelope_snapshot(ticker_result, snapshot_path)
    else:
        with open(output_json, "w", encoding="utf-8") as f:
            json.dump(all_results, f, indent=2)

        if make_charts:
            snapshot_path = out_dir / "flight_envelope_snapshot.png"
            plot_flight_envelope_snapshot(all_results, snapshot_path)

    return all_results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate option flight envelope charts")
    parser.add_argument(
        "--selected",
        nargs="+",
        metavar="TICKER",
        help="Only process and plot these tickers; saves per-ticker output under output/{TICKER}/",
    )
    parser.add_argument(
        "--output",
        type=str,
        default="output/flight_envelopes.json",
        help="Output JSON path for full-batch mode (default: output/flight_envelopes.json)",
    )
    parser.add_argument("--no-charts", action="store_true", help="Skip chart generation")

    args = parser.parse_args()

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
        selected=args.selected,
    )
