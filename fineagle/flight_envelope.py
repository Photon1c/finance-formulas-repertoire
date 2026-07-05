# Flight Envelope
# option_flight_envelope.py
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import plotly.graph_objects as go

import data_loader  # uses F:/inputs paths

TICKERS_JSON = data_loader.DEFAULT_TICKERS_JSON
OUTPUT_DIR = Path(__file__).resolve().parent / "output"
DEFAULT_SNAPSHOT_PNG = OUTPUT_DIR / "agg_flight_envelope_snapshot.png"
ZONE_RANK = {
    "NORMAL": 0,
    "CAUTION": 1,
    "STALL": 2,
    "TURBULENCE": 3,
    "STRUCTURAL DAMAGE": 4,
}
FORWARD_EXPIRATION_DAYS = 14


# ----------------------------
# Stock features (daily)
# ----------------------------
def _to_float(s):
    return pd.to_numeric(s, errors="coerce")

def compute_atr(df: pd.DataFrame, n: int = 14) -> float:
    # With only Close/Last, use close-to-close true range proxy
    close = _to_float(df["Close/Last"]).dropna().values
    if len(close) < n + 2:
        return float(np.nan)
    tr = np.abs(np.diff(close))
    atr = pd.Series(tr).rolling(n).mean().iloc[-1]
    return float(atr)

def compute_hv(df: pd.DataFrame, n: int = 20, annualization: int = 252) -> float:
    close = _to_float(df["Close/Last"]).dropna()
    ret = np.log(close).diff().dropna()
    if len(ret) < n + 2:
        return float(np.nan)
    hv = ret.rolling(n).std().iloc[-1] * np.sqrt(annualization) * 100.0
    return float(hv)

def thrust_proxy(df: pd.DataFrame, n: int = 10) -> float:
    """
    Daily 'CVD-like' proxy:
      thrust ~ sum(sign(return) * volume) over last n days, scaled to [-1,1]
    """
    d = df.copy()
    d["close"] = _to_float(d["Close/Last"])
    d["vol"] = _to_float(d["Volume"]).fillna(0)
    d["ret"] = d["close"].diff()
    d = d.dropna(subset=["ret"]).tail(n)
    if len(d) == 0:
        return 0.0
    signed = np.sign(d["ret"].values) * d["vol"].values
    raw = np.sum(signed)
    scale = np.sum(np.abs(d["vol"].values)) + 1e-9
    return float(raw / scale)  # -1..+1

def available_expirations(chain: pd.DataFrame) -> list[str]:
    if "Expiration Date" not in chain.columns:
        return []
    return sorted(chain["Expiration Date"].dropna().astype(str).str.strip().unique().tolist())


# ----------------------------
# Option structure extraction
# ----------------------------
def normalize_chain(df: pd.DataFrame) -> pd.DataFrame:
    """
    Expects your quotedata shape: call columns then put columns.
    We only need: Strike, Call/Put OI, Call/Put Gamma, Call/Put IV.
    """
    x = df.copy()
    x["Strike"] = _to_float(x["Strike"])
    # call side
    x["call_oi"] = _to_float(x["Open Interest"])
    x["call_gamma"] = _to_float(x["Gamma"])
    x["call_iv"] = _to_float(x["IV"])
    # put side: these columns share names, so pandas will name them with .1, .2 depending on read
    # Your sample suggests duplicate headers; many CSVs come in as: 'Open Interest.1', 'Gamma.1', 'IV.1'
    for cand in ["Open Interest.1", "Open Interest_1", "Open Interest.2"]:
        if cand in x.columns:
            x["put_oi"] = _to_float(x[cand])
            break
    for cand in ["Gamma.1", "Gamma_1", "Gamma.2"]:
        if cand in x.columns:
            x["put_gamma"] = _to_float(x[cand])
            break
    for cand in ["IV.1", "IV_1", "IV.2"]:
        if cand in x.columns:
            x["put_iv"] = _to_float(x[cand])
            break

    # If any are missing, create them as NaN
    for col in ["put_oi", "put_gamma", "put_iv"]:
        if col not in x.columns:
            x[col] = np.nan

    return x.dropna(subset=["Strike"])

def filter_chain(chain: pd.DataFrame,
                 spot: float,
                 expirations=None,
                 strike_window_pct: float = 0.10):

    c = chain.copy()

    # Normalize Expiration Date strings once
    if "Expiration Date" in c.columns:
        c["Expiration Date"] = c["Expiration Date"].astype(str).str.strip()

    # Normalize user input to list
    if expirations is not None:
        if isinstance(expirations, str):
            expirations = [expirations.strip()]
        else:
            expirations = [str(x).strip() for x in expirations]

        if "Expiration Date" in c.columns:
            c = c[c["Expiration Date"].isin(expirations)]

    # Strike window
    lo = spot * (1.0 - strike_window_pct)
    hi = spot * (1.0 + strike_window_pct)
    c = c[(c["Strike"] >= lo) & (c["Strike"] <= hi)]

    return c

def compute_walls(chain: pd.DataFrame) -> tuple[float, float]:
    if chain is None or len(chain) == 0:
        raise ValueError("Empty option chain after filters; cannot compute walls.")

    g = chain.groupby("Strike", as_index=False)[["call_oi", "put_oi"]].sum()

    if len(g) == 0:
        raise ValueError("No strikes left after grouping; cannot compute walls.")

    call_wall = float(g.loc[g["call_oi"].fillna(0).idxmax(), "Strike"])
    put_wall  = float(g.loc[g["put_oi"].fillna(0).idxmax(), "Strike"])
    return put_wall, call_wall


def compute_flip(chain: pd.DataFrame, spot: float) -> float:
    c = chain.copy()
    c["net_g"] = (c["call_gamma"].fillna(0) * c["call_oi"].fillna(0)) - (c["put_gamma"].fillna(0) * c["put_oi"].fillna(0))

    g = c.groupby("Strike", as_index=False)["net_g"].sum().sort_values("Strike")
    strikes = g["Strike"].values
    net = g["net_g"].values

    s = np.sign(net)
    change = np.where(np.diff(s) != 0)[0]
    if len(change):
        mids = (strikes[change] + strikes[change + 1]) / 2.0
        return float(mids[int(np.argmin(np.abs(mids - spot)))])

    return float(strikes[int(np.argmin(np.abs(net)))])


def current_iv(chain: pd.DataFrame, spot: float) -> float:
    """
    ATM IV proxy: take strikes nearest spot; average call/put IV.
    Returns IV in percent (e.g. 23.5). Handles decimal CSV values (0.235).
    """
    c = chain.copy()
    c["dist"] = np.abs(c["Strike"] - spot)
    atm = c.nsmallest(3, "dist")
    vals = pd.concat([atm["call_iv"], atm["put_iv"]], ignore_index=True).dropna()
    if len(vals) == 0:
        return float(np.nan)
    if vals.max() < 2.0:
        vals = vals * 100.0
    return float(vals.mean())


def _expiration_anchor_date(stock_date) -> pd.Timestamp:
    """Anchor for the forward expiration window (always the stock as-of date)."""
    return pd.to_datetime(stock_date).normalize()


def _expiration_window(anchor_date, forward_days: int = FORWARD_EXPIRATION_DAYS) -> tuple[pd.Timestamp, pd.Timestamp]:
    anchor = _expiration_anchor_date(anchor_date)
    return anchor, anchor + pd.Timedelta(days=forward_days)


def _parse_expiration_dates(chain: pd.DataFrame) -> list[tuple[str, pd.Timestamp]]:
    parsed = [
        (e, pd.to_datetime(e, format="%a %b %d %Y", errors="coerce"))
        for e in available_expirations(chain)
    ]
    return [(e, d.normalize()) for e, d in parsed if pd.notna(d)]


def _expirations_in_forward_window(
    chain: pd.DataFrame,
    anchor_date,
    forward_days: int = FORWARD_EXPIRATION_DAYS,
) -> list[tuple[str, pd.Timestamp]]:
    start, end = _expiration_window(anchor_date, forward_days)
    return sorted(
        [(e, d) for e, d in _parse_expiration_dates(chain) if start <= d <= end],
        key=lambda x: x[1],
    )


def _pick_expiration(
    chain: pd.DataFrame,
    anchor_date,
    forward_days: int = FORWARD_EXPIRATION_DAYS,
) -> str:
    valid = _parse_expiration_dates(chain)
    if not valid:
        raise ValueError("No expirations found in option chain.")

    in_window = _expirations_in_forward_window(chain, anchor_date, forward_days)
    if in_window:
        target = _expiration_anchor_date(anchor_date) + pd.Timedelta(days=forward_days)
        return min(in_window, key=lambda x: abs((x[1] - target).days))[0]

    anchor = _expiration_anchor_date(anchor_date)
    _, window_end = _expiration_window(anchor_date, forward_days)
    on_or_after = sorted([(e, d) for e, d in valid if d >= anchor], key=lambda x: x[1])
    if on_or_after:
        target = anchor + pd.Timedelta(days=forward_days)
        return min(on_or_after, key=lambda x: abs((x[1] - target).days))[0]

    latest = max(valid, key=lambda x: x[1])
    raise ValueError(
        f"No expirations on or after {anchor.date()} (2-week window ends {window_end.date()}). "
        f"Latest in chain file: {latest[0]} ({latest[1].date()}). Refresh option chain data."
    )


def _expiration_candidates(
    chain: pd.DataFrame,
    anchor_date,
    forward_days: int = FORWARD_EXPIRATION_DAYS,
) -> list[str]:
    in_window = _expirations_in_forward_window(chain, anchor_date, forward_days)
    if in_window:
        return [e for e, _ in in_window]

    anchor = _expiration_anchor_date(anchor_date)
    valid = _parse_expiration_dates(chain)
    on_or_after = sorted([(e, d) for e, d in valid if d >= anchor], key=lambda x: x[1])
    if on_or_after:
        return [e for e, _ in on_or_after]
    return []


def _filter_chain_with_expiration_fallback(
    chain: pd.DataFrame,
    spot: float,
    reference_date: pd.Timestamp | None = None,
    strike_window_pct: float = 0.10,
    forward_days: int = FORWARD_EXPIRATION_DAYS,
    *,
    stock_date: pd.Timestamp | None = None,
    chain_snapshot_date: pd.Timestamp | None = None,
) -> tuple[pd.DataFrame, str]:
    if reference_date is None:
        if stock_date is None:
            raise TypeError("reference_date or stock_date is required")
        reference_date = _expiration_anchor_date(stock_date)
    for expirations in _expiration_candidates(chain, reference_date, forward_days=forward_days):
        chain_f = filter_chain(chain, spot=spot, expirations=expirations, strike_window_pct=strike_window_pct)
        if len(chain_f) > 0:
            return chain_f, expirations

    exps = available_expirations(chain)
    raise ValueError(
        "No rows after filtering across all expirations.\n"
        f"Available expirations: {exps[:15]}{' ...' if len(exps) > 15 else ''}"
    )


def _classify_zone(airspeed: float, load: float, turbulence: float) -> str:
    zone = "NORMAL"
    if airspeed < 0.35:
        zone = "STALL"
    if load > 1.5:
        zone = "STRUCTURAL DAMAGE"
    if airspeed > 3.0 or turbulence > 1.4:
        zone = "TURBULENCE"
    if zone == "NORMAL" and (airspeed > 2.25 or load > 1.0 or turbulence > 1.0):
        zone = "CAUTION"
    return zone


def compute_envelope_metrics(
    ticker: str,
    risk_budget: float = 1.0,
    max_loss: float = 1.0,
    spot_override: float | None = None,
    verbose: bool = False,
) -> dict:
    stock = data_loader.load_stock_data(ticker)
    last_row = stock.iloc[-1]

    if spot_override is not None:
        spot = float(spot_override)
    else:
        spot = float(last_row["Close/Last"]) if "Close/Last" in last_row else float(last_row["Close"])

    if verbose:
        print(f"DEBUG: Using spot price: {spot:.2f} (from {'override' if spot_override else 'stock data'})")
        print("STOCK LAST DATE:", last_row["Date"], "LAST CLOSE:", spot)

    stock_date = pd.to_datetime(last_row["Date"]).normalize()
    chain_raw, chain_folder, chain_snapshot_date = data_loader.load_option_chain_snapshot(
        ticker, as_of_stock_date=stock_date
    )
    chain = normalize_chain(chain_raw)
    exp_anchor = _expiration_anchor_date(stock_date)
    exp_window_start, exp_window_end = _expiration_window(stock_date)

    if chain_snapshot_date is not None and chain_snapshot_date < stock_date:
        stale_days = int((stock_date - chain_snapshot_date).days)
        msg = (
            f"WARNING {ticker.upper()}: option snapshot {chain_folder} "
            f"({chain_snapshot_date.date()}) is {stale_days}d behind stock ({stock_date.date()}). "
            "Refresh F:/inputs/options/log to get current-month expirations."
        )
        print(msg)

    in_window = _expirations_in_forward_window(chain, exp_anchor)
    if not in_window:
        print(
            f"WARNING {ticker.upper()}: no expirations inside "
            f"{exp_window_start.date()} – {exp_window_end.date()} window."
        )

    try:
        expirations = _pick_expiration(chain, exp_anchor)
    except ValueError as exc:
        coverage = data_loader.summarize_option_coverage(ticker, stock_date=stock_date)
        report = data_loader.format_option_coverage_report(
            coverage, window_end=exp_window_end.date()
        )
        raise ValueError(f"{exc}\n\n{report}") from exc

    if verbose:
        print("Available expirations:", available_expirations(chain))
        print(f"Chain snapshot: {chain_folder} ({chain_snapshot_date})")
        print(
            f"Expiration window: {exp_window_start.date()} – {exp_window_end.date()} "
            f"({FORWARD_EXPIRATION_DAYS}d forward from stock)"
        )
        print(f"Using expiration: {expirations}")

    chain_f, expirations = _filter_chain_with_expiration_fallback(
        chain, spot=spot, reference_date=exp_anchor, strike_window_pct=0.10
    )
    if verbose and expirations != _pick_expiration(chain, exp_anchor):
        print(f"Fallback expiration with strikes in window: {expirations}")

    exp_ts = pd.to_datetime(expirations, format="%a %b %d %Y", errors="coerce")
    expiration_in_forward_window = bool(
        pd.notna(exp_ts) and exp_window_start <= exp_ts.normalize() <= exp_window_end
    )
    expiration_expired_vs_stock = bool(pd.notna(exp_ts) and exp_ts < stock_date)

    atr = compute_atr(stock, n=14)
    hv = compute_hv(stock, n=20)
    put_wall, call_wall = compute_walls(chain_f)
    flip = compute_flip(chain_f, spot=spot)
    iv = current_iv(chain_f, spot=spot)

    airspeed = abs(spot - flip) / (atr + 1e-9)
    thrust = thrust_proxy(stock, n=10)
    load = max_loss / risk_budget

    iv_hv = (iv - hv) if np.isfinite(iv) and np.isfinite(hv) else np.nan
    turbulence = 0.0
    if np.isfinite(iv_hv):
        turbulence = float(np.clip((iv_hv / 15.0), 0, 2))

    zone = _classify_zone(airspeed, load, turbulence)

    call_wall_atr = abs(call_wall - spot) / (atr + 1e-9) if np.isfinite(call_wall) else float(np.nan)
    put_wall_atr = abs(spot - put_wall) / (atr + 1e-9) if np.isfinite(put_wall) else float(np.nan)
    wall_dists = [d for d in (call_wall_atr, put_wall_atr) if np.isfinite(d)]
    nearest_wall_atr = float(min(wall_dists)) if wall_dists else float(np.nan)

    iv_hv_ratio = iv / (hv + 1e-9) if np.isfinite(iv) and np.isfinite(hv) and hv > 0 else float(np.nan)

    return {
        "ticker": ticker.upper(),
        "stock_date": last_row["Date"],
        "chain_snapshot": chain_folder,
        "chain_snapshot_date": chain_snapshot_date,
        "expiration_anchor_date": exp_anchor,
        "expiration_window_start": exp_window_start,
        "expiration_window_end": exp_window_end,
        "forward_expiration_days": FORWARD_EXPIRATION_DAYS,
        "expiration_in_forward_window": expiration_in_forward_window,
        "expiration_expired_vs_stock": expiration_expired_vs_stock,
        "expiration": expirations,
        "spot": spot,
        "flip": flip,
        "put_wall": put_wall,
        "call_wall": call_wall,
        "atr": atr,
        "hv": hv,
        "iv_atm": iv,
        "iv_minus_hv_pp": iv_hv,
        "iv_hv_ratio": iv_hv_ratio,
        "nearest_wall_atr": nearest_wall_atr,
        "airspeed": airspeed,
        "thrust": thrust,
        "load_factor": load,
        "turbulence_score": turbulence,
        "zone": zone,
    }


def load_tickers(tickers_file: Path | str = TICKERS_JSON) -> list[str]:
    """All symbols from tickers.json (F:/inputs/tickers.json by default)."""
    return data_loader.load_tickers(tickers_file)


def rank_envelope_rows(rows: list[dict]) -> pd.DataFrame:
    df = pd.DataFrame(rows)
    if df.empty:
        return df

    df["zone_rank"] = df["zone"].map(ZONE_RANK).fillna(99).astype(int)
    df = df.sort_values(
        ["zone_rank", "turbulence_score", "airspeed"],
        ascending=[True, True, True],
    ).reset_index(drop=True)
    df.insert(0, "rank", range(1, len(df) + 1))
    return df


def scan_all_tickers(
    tickers_file: Path | str = TICKERS_JSON,
) -> tuple[list[dict], list[tuple[str, str]]]:
    tickers = load_tickers(tickers_file)
    print(f"Scanning {len(tickers)} tickers from {tickers_file}...")

    rows: list[dict] = []
    errors: list[tuple[str, str]] = []

    for i, ticker in enumerate(tickers, start=1):
        print(f"[{i}/{len(tickers)}] {ticker}...", end=" ", flush=True)
        try:
            summary = compute_envelope_metrics(ticker, verbose=False)
            rows.append(summary)
            print(summary["zone"])
        except Exception as exc:
            errors.append((ticker, str(exc)))
            print(f"SKIP ({exc})")

    return rows, errors


def plot_aggregate_snapshot(
    rows: list[dict],
    output_path: Path | str = DEFAULT_SNAPSHOT_PNG,
) -> Path:
    """Multi-ticker scatter chart (matches legacy agg_flight_envelope_snapshot.png style)."""
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    fig, ax = plt.subplots(figsize=(10, 8))
    points: list[dict] = []
    skipped: list[str] = []

    for row in rows:
        x = row.get("airspeed")
        y_raw = row.get("iv_hv_ratio")
        if not np.isfinite(x) or not np.isfinite(y_raw):
            skipped.append(row.get("ticker", "?"))
            continue
        points.append({
            "ticker": row["ticker"],
            "x": float(x),
            "y_raw": float(y_raw),
            "y_display": min(float(y_raw), 5.0),
            "nearest_wall_atr": row.get("nearest_wall_atr"),
            "iv": row.get("iv_atm"),
            "hv": row.get("hv"),
            "spot": row.get("spot"),
            "flip": row.get("flip"),
            "put_wall": row.get("put_wall"),
            "call_wall": row.get("call_wall"),
            "zone": row.get("zone"),
        })

    if skipped:
        print(f"Chart skipped {len(skipped)} tickers with invalid coordinates: {', '.join(skipped)}")

    if not points:
        plt.close(fig)
        raise ValueError("No valid data points to plot for aggregate snapshot.")

    ax.set_xlim(0, 5)
    ax.set_ylim(0, 3)

    ax.axvspan(1.5, 5, ymin=0, ymax=1.2 / 3.0, alpha=0.12, color="green", zorder=0)
    ax.axvspan(0.8, 1.5, ymin=0, ymax=2.0 / 3.0, alpha=0.08, color="yellow", zorder=0)
    ax.axvspan(0, 0.8, ymin=0, ymax=1, alpha=0.12, color="red", zorder=0)
    ax.axhspan(2.0, 3.0, xmin=0, xmax=1, alpha=0.12, color="red", zorder=0)

    ax.grid(True, alpha=0.3, linestyle="-", linewidth=0.5, color="lightgrey", zorder=1)
    ax.set_axisbelow(False)
    ax.set_facecolor("white")

    for p in points:
        ax.scatter(p["x"], p["y_display"], s=100, alpha=0.7, edgecolors="black", linewidths=1.5, zorder=4)
        label = p["ticker"]
        wall = p["nearest_wall_atr"]
        if wall is not None and np.isfinite(wall):
            label = f"{p['ticker']} (w={wall:.2f}ATR)"
        ax.annotate(
            label,
            xy=(p["x"], p["y_display"]),
            xytext=(5, 5),
            textcoords="offset points",
            fontsize=9,
            fontweight="bold",
            arrowprops=dict(arrowstyle="->", lw=1, color="black", alpha=0.6),
            zorder=5,
        )
        if p["y_raw"] > 5.0:
            ax.plot(p["x"], min(p["y_display"], 2.95), "r^", markersize=10, alpha=0.8, zorder=5)

    fig.suptitle("Option Flight Envelope (Snapshot)", fontsize=14, fontweight="bold", y=0.98)
    ax.set_xlabel("Structural Airspeed = |spot - flip| / ATR", fontsize=11)
    ax.set_ylabel("Load Factor = Risk proxy (IV/HV or custom)", fontsize=11)

    info_text = [
        f"{len(points)} tickers plotted",
        "Structural airspeed x = |spot - flip| / ATR",
        "Load proxy y = IV/HV",
        "Wall distance shown in labels (w=X.XXATR)",
    ]
    ax.text(
        0.02, 0.98, "\n".join(info_text),
        transform=ax.transAxes, fontsize=9,
        verticalalignment="top", horizontalalignment="left",
        family="monospace",
    )
    fig.text(0.5, 0.94, f"{len(points)} tickers", fontsize=10, ha="center", va="bottom")

    plt.tight_layout(rect=[0, 0, 1, 0.92])
    fig.savefig(output_path, dpi=160, bbox_inches="tight")
    plt.close(fig)

    print(f"[SUCCESS] Aggregate snapshot saved to: {output_path.resolve()}")
    return output_path


def run_universal(
    tickers_file: Path | str = TICKERS_JSON,
    output_csv: Path | str = "flight_envelope_universal.csv",
) -> pd.DataFrame:
    rows, errors = scan_all_tickers(tickers_file)
    ranked = rank_envelope_rows(rows)
    output_path = Path(output_csv)
    ranked.to_csv(output_path, index=False)

    print(f"\n[SUCCESS] Ranked table saved to: {output_path.resolve()}")
    print(f"Processed: {len(rows)} ok, {len(errors)} skipped")
    if errors:
        print("\nSkipped tickers:")
        for ticker, msg in errors:
            print(f"  {ticker}: {msg}")

    return ranked


def run_all_charts(
    tickers_file: Path | str = TICKERS_JSON,
    output_png: Path | str = DEFAULT_SNAPSHOT_PNG,
    output_csv: Path | str | None = None,
) -> tuple[list[dict], Path]:
    rows, errors = scan_all_tickers(tickers_file)

    if output_csv:
        ranked = rank_envelope_rows(rows)
        csv_path = Path(output_csv)
        ranked.to_csv(csv_path, index=False)
        print(f"[SUCCESS] Ranked table saved to: {csv_path.resolve()}")

    chart_path = plot_aggregate_snapshot(rows, output_png)

    print(f"Processed: {len(rows)} ok, {len(errors)} skipped")
    if errors:
        print("\nSkipped tickers:")
        for ticker, msg in errors:
            print(f"  {ticker}: {msg}")

    return rows, chart_path


# ----------------------------
# Envelope computation & plot
# ----------------------------
def build_envelope(
    ticker: str,
    risk_budget: float = 1.0,
    max_loss: float = 1.0,
    spot_override: float | None = None,
    verbose: bool = True,
):
    summary = compute_envelope_metrics(
        ticker,
        risk_budget=risk_budget,
        max_loss=max_loss,
        spot_override=spot_override,
        verbose=verbose,
    )
    ticker = summary["ticker"]
    spot = summary["spot"]
    flip = summary["flip"]
    put_wall = summary["put_wall"]
    call_wall = summary["call_wall"]
    airspeed = summary["airspeed"]
    thrust = summary["thrust"]
    load = summary["load_factor"]
    iv_hv = summary["iv_minus_hv_pp"]
    zone = summary["zone"]
    fig = go.Figure()

    x_max = max(5.0, airspeed * 1.15)

    # Background zones along airspeed axis
    fig.add_vrect(x0=0, x1=0.35, fillcolor="lightgray", opacity=0.25, line_width=0)
    fig.add_vrect(x0=0.35, x1=2.25, fillcolor="gainsboro", opacity=0.18, line_width=0)
    fig.add_vrect(x0=2.25, x1=3.0, fillcolor="khaki", opacity=0.18, line_width=0)
    fig.add_vrect(x0=3.0, x1=x_max, fillcolor="salmon", opacity=0.16, line_width=0)

    # Structural damage ceiling (load)
    fig.add_hrect(y0=1.5, y1=3.0, fillcolor="salmon", opacity=0.16, line_width=0)

    # Point (your current condition)
    fig.add_trace(go.Scatter(
        x=[airspeed],
        y=[load],
        mode="markers+text",
        text=[f"{ticker}"],
        textposition="top center",
        marker=dict(size=14),
        name="Current"
    ))

    # Secondary annotation: thrust & turbulence
    fig.add_annotation(
        x=airspeed, y=load,
        xref="x", yref="y",
        text=f"Zone: {zone}<br>Airspeed: {airspeed:.2f} ATR<br>Load: {load:.2f}x<br>Thrust: {thrust:+.2f}<br>IV-HV: {iv_hv:+.2f} pp",
        showarrow=True, arrowhead=2, ax=40, ay=-60
    )

    fig.update_layout(
        title=f"Option Flight Envelope — {ticker} | spot={spot:.2f} flip={flip:.2f} walls={put_wall:.0f}/{call_wall:.0f}",
        xaxis_title="Structural Airspeed = |spot − flip| / ATR",
        yaxis_title="Load Factor = MaxLoss / RiskBudget",
        xaxis=dict(range=[0, x_max]),
        yaxis=dict(range=[0, 3]),
        height=520
    )

    return fig, summary


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Option flight envelope scanner")
    parser.add_argument("ticker", nargs="?", default="AAPL", help="Ticker for single-ticker chart mode")
    parser.add_argument(
        "--universal",
        action="store_true",
        help="Scan all tickers in tickers.json and save a ranked CSV (no charts)",
    )
    parser.add_argument(
        "--all-charts",
        action="store_true",
        help="Scan all tickers and save one aggregate snapshot PNG (legacy multi-ticker chart)",
    )
    parser.add_argument(
        "--tickers-file",
        default=str(TICKERS_JSON),
        help=f"Path to tickers.json (default: {TICKERS_JSON})",
    )
    parser.add_argument(
        "--output",
        default="flight_envelope_universal.csv",
        help="CSV output path for --universal (or with --all-charts if both flags are set)",
    )
    parser.add_argument(
        "--chart-output",
        default=str(DEFAULT_SNAPSHOT_PNG),
        help=f"PNG output path for --all-charts (default: {DEFAULT_SNAPSHOT_PNG})",
    )
    parser.add_argument(
        "--html",
        default=None,
        help="HTML chart output path for single-ticker mode (default: <TICKER>_flight_envelope.html)",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if args.universal and args.all_charts:
        run_all_charts(
            tickers_file=args.tickers_file,
            output_png=args.chart_output,
            output_csv=args.output,
        )
        return 0

    if args.universal:
        run_universal(tickers_file=args.tickers_file, output_csv=args.output)
        return 0

    if args.all_charts:
        run_all_charts(
            tickers_file=args.tickers_file,
            output_png=args.chart_output,
            output_csv=None,
        )
        return 0

    fig, summary = build_envelope(args.ticker.upper())

    print("\n--- Summary Data ---")
    for k, v in summary.items():
        print(f"{k}: {v}")

    output_path = args.html or f"{args.ticker.upper()}_flight_envelope.html"
    fig.write_html(output_path)
    print(f"\n[SUCCESS] Chart saved to: {output_path}")
    print("Double-click the file to view the Flight Envelope in your browser.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
