"""
mps_oematrix_sim.py

Momentum Parachute Straddle (MPS) + Options Exposure Matrix (OEMatrix) – v0.2

Purpose
-------
This script simulates a *small-sleeve* options strategy for a trader with:
- A large "core book" (e.g., 401k / deferred comp mostly long SPY or S&P index),
- A small brokerage sleeve (e.g., $1,200) used as a **tactical hedge / lotto** bucket.

The strategy is a *Momentum Parachute Straddle*:
- Start with a cheap OTM option (call if bias = "long", put if "short"),
- Premium per contract capped (e.g., <= $0.50),
- Hard stop at -75% of premium,
- Take-profit at 2x premium,
- If a leg expires worthless, rotate to the *opposite* side and optionally double quantity,
  subject to a per-trade dollar cap (e.g., max $120 from a $1,200 sleeve).

The OEMatrix piece is minimal but explicit:
- For each open leg we compute per-share Greeks via Black–Scholes,
- Aggregate to total portfolio exposures (Delta, Gamma, Vega, Theta, Rho),
- Log them over time in a DataFrame for later analysis / guardrails.

This is NOT a full-fledged portfolio backtester. It is:
- A small, self-contained harness for Cursor to extend:
  - plug in real intraday SPY data,
  - plug in real IV surfaces from your {symbol}_quotedata.csv files,
  - tighten OEMatrix guardrails around allowed Delta/Vega/Theta bands,
  - wire in per-day / per-week reset logic,
  - map your 401k notional into “synthetic SPY shares” to quantify how
    much this sleeve *actually* hedges the core book.

Inputs
------
- CSV with columns:
    time, spot
  where:
    time : timestamp parseable by pandas.to_datetime
    spot : underlying price (e.g., SPY)

Usage
-----
    python mps_oematrix_sim.py --spot mock_spot.csv --bias long

Key knobs (see Rules / SleeveConfig below):
- premium_cap:         max option price per share (e.g., 0.50 => $50 per contract)
- stop_loss_frac:      fraction of premium to risk (0.75 => stop at -75%)
- take_profit_mult:    target multiple of premium for TP (e.g., 2.0 => 2x)
- min_dte_days:        minimum DTE in days (parachute buffer, e.g., 2)
- per_trade_max_dollars: max dollars per new leg (e.g., 120 from 1200 sleeve)

Cursor TODO hooks
-----------------
- Replace fixed iv_guess with per-leg IV from option chain CSVs.
- Replace toy strike selection with:
    - nearest strikes where ask <= premium_cap,
    - side-aware skew logic.
- Add portfolio-level “core book” abstraction:
    - map 401k balance to effective SPY delta,
    - measure hedge efficiency of puts.
- Enhance OEMatrix:
    - enforce Delta/Vega/Theta guardrails,
    - auto-hedge if exposures breach ranges.

"""

from __future__ import annotations
import argparse
import math
from dataclasses import dataclass
from datetime import timedelta

import pandas as pd

GREEK_ORDER = ("delta", "gamma", "vega", "theta", "rho")


# ---------- Black–Scholes pricing & Greeks (per share) ----------

def _phi(x: float) -> float:
    """Standard normal PDF."""
    return math.exp(-0.5 * x * x) / math.sqrt(2 * math.pi)


def _N(x: float) -> float:
    """Standard normal CDF."""
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def bs_price_greeks(
    S: float,
    K: float,
    r: float,
    t: float,
    sigma: float,
    typ: str,
) -> dict:
    """
    Black–Scholes price and Greeks (per share).

    Parameters
    ----------
    S : float
        Spot price.
    K : float
        Strike price.
    r : float
        Risk-free rate (annualized).
    t : float
        Time to maturity in years.
    sigma : float
        Implied volatility (annualized).
    typ : {'C', 'P'}
        'C' for call, 'P' for put.

    Returns
    -------
    dict
        price, delta, gamma, vega, theta, rho (per share).
    """
    if t <= 0 or sigma <= 0 or S <= 0 or K <= 0:
        intrinsic = max(0.0, (S - K) if typ == "C" else (K - S))
        return {
            "price": intrinsic,
            "delta": 0.0,
            "gamma": 0.0,
            "vega": 0.0,
            "theta": 0.0,
            "rho": 0.0,
        }

    sqrt_t = math.sqrt(t)
    d1 = (math.log(S / K) + (r + 0.5 * sigma * sigma) * t) / (sigma * sqrt_t)
    d2 = d1 - sigma * sqrt_t

    if typ == "C":
        price = S * _N(d1) - K * math.exp(-r * t) * _N(d2)
        delta = _N(d1)
        rho = K * t * math.exp(-r * t) * _N(d2)
    else:
        price = K * math.exp(-r * t) * _N(-d2) - S * _N(-d1)
        delta = _N(d1) - 1.0
        rho = -K * t * math.exp(-r * t) * _N(-d2)

    gamma = _phi(d1) / (S * sigma * sqrt_t)
    vega = S * _phi(d1) * sqrt_t
    theta = (
        -S * _phi(d1) * sigma / (2.0 * sqrt_t)
        - r * K * math.exp(-r * t) * (_N(d2) if typ == "C" else _N(-d2))
    )

    return {
        "price": price,
        "delta": delta,
        "gamma": gamma,
        "vega": vega,
        "theta": theta,
        "rho": rho,
    }


# ---------- OEMatrix helpers (minimal) ----------

@dataclass
class ExposureSnapshot:
    time: pd.Timestamp
    delta: float
    gamma: float
    vega: float
    theta: float
    rho: float


def aggregate_exposures(per_leg: list[dict]) -> dict:
    """
    Sum Greek exposures across all open legs.

    Each element in `per_leg` must have keys in GREEK_ORDER and be
    already scaled by contracts * multiplier (i.e., portfolio exposure).
    """
    agg = {k: 0.0 for k in GREEK_ORDER}
    for g in per_leg:
        for k in GREEK_ORDER:
            agg[k] += g.get(k, 0.0)
    return agg


# ---------- Strategy configuration & leg state ----------

@dataclass
class Rules:
    premium_cap: float = 0.50         # max option price per share (<= $0.50 => <= $50/contract)
    stop_loss_frac: float = 0.75      # stop at -75% of entry premium
    take_profit_mult: float = 2.0     # TP at 2x entry premium
    min_dte_days: int = 2             # parachute buffer: at least 2 days to expiry
    contract_multiplier: int = 100    # standard US equity options
    double_on_worthless: bool = True  # rotate + double if leg expires worthless


@dataclass
class SleeveConfig:
    """
    Tactical sleeve sizing config.

    Example for a $1,200 sleeve:
      - per_trade_max_dollars = 120 (10% of sleeve)
      - per_trade_min_dollars = 50  (one cheap contract at ~0.50)
    """
    per_trade_max_dollars: float = 120.0
    per_trade_min_dollars: float = 50.0


@dataclass
class LegState:
    typ: str                       # 'C' or 'P'
    strike: float
    expiry: pd.Timestamp
    iv: float
    qty: int                       # number of contracts (positive = long)
    paid: float                    # entry premium per share
    open_time: pd.Timestamp

    closed: bool = False
    close_time: pd.Timestamp | None = None
    exit_reason: str | None = None
    pnl: float = 0.0               # in dollars (contracts * multiplier)


# ---------- Data helpers ----------

def load_spot(csv_path: str) -> pd.DataFrame:
    """
    Load underlying price path.

    Expects CSV with:
        time, spot

    time : any format parseable by pandas.to_datetime
    spot : float
    """
    df = pd.read_csv(csv_path)
    if "time" not in df.columns or "spot" not in df.columns:
        raise ValueError("CSV must have columns: time, spot")

    df["time"] = pd.to_datetime(df["time"])
    df = df.sort_values("time").reset_index(drop=True)
    return df


def minutes_to_expiry(now_ts: pd.Timestamp, expiry_ts: pd.Timestamp) -> float:
    return max(0.0, (expiry_ts - now_ts).total_seconds() / 60.0)


# ---------- Strike / expiry selection (simple, replace later) ----------

def choose_strike(side: str, spot: float, step: float = 1.0) -> float:
    """
    Very simple OTM strike selector.

    For calls: 1 step above current rounded-up level.
    For puts:  1 step below current rounded-down level.

    Cursor: replace with selection from real option chain, constrained by ask <= premium_cap.
    """
    if side == "C":
        base = math.ceil(spot / step) * step + step
    else:
        base = math.floor(spot / step) * step - step
    return round(base, 2)


def pick_expiry(now_ts: pd.Timestamp, min_dte_days: int) -> pd.Timestamp:
    """
    Choose a parachute expiry at least `min_dte_days` in the future.

    Cursor: upgrade to real expiry calendar (Fridays, quarterlies, etc.).
    """
    return now_ts + timedelta(days=min_dte_days)


# ---------- Core simulator ----------

def simulate_mps(
    spot_df: pd.DataFrame,
    bias: str,
    rules: Rules | None = None,
    sleeve: SleeveConfig | None = None,
    r: float = 0.00,
    iv_guess: float = 0.18,
) -> dict:
    """
    Simulate the Momentum Parachute Straddle over a spot path.

    Parameters
    ----------
    spot_df : pandas.DataFrame
        Must contain columns: time, spot (sorted ascending by time).
    bias : {'long', 'short'}
        Initial directional bias:
        - 'long'  -> first leg is call,
        - 'short' -> first leg is put.
    rules : Rules, optional
        Strategy parameters (premium cap, stop loss, TP, DTE).
    sleeve : SleeveConfig, optional
        Dollar caps per trade from tactical sleeve.
    r : float, optional
        Constant risk-free rate for BS.
    iv_guess : float, optional
        Constant IV used for BS in this v0.2. Cursor should replace with
        per-leg, per-time IV from real chain snapshots.

    Returns
    -------
    dict
        {
            "legs": List[LegState],
            "equity": DataFrame(time, equity),
            "exposures": DataFrame(time, exp_delta, exp_gamma, exp_vega, exp_theta, exp_rho),
        }
    """
    if rules is None:
        rules = Rules()
    if sleeve is None:
        sleeve = SleeveConfig()

    legs: list[LegState] = []
    equity_curve: list[dict] = []
    exposure_curve: list[dict] = []

    # --- open initial leg ---
    first_row = spot_df.iloc[0]
    t0: pd.Timestamp = first_row["time"]
    S0: float = float(first_row["spot"])

    first_side = "C" if bias == "long" else "P"
    first_strike = choose_strike(first_side, S0)
    first_expiry = pick_expiry(t0, rules.min_dte_days)

    ttm0_years = max(1.0 / 365.0, minutes_to_expiry(t0, first_expiry) / (60.0 * 24.0 * 365.0))
    g0 = bs_price_greeks(S0, first_strike, r, ttm0_years, iv_guess, first_side)
    raw_premium = g0["price"]
    entry_premium = min(raw_premium, rules.premium_cap)

    # size by sleeve constraints
    per_contract_cost = entry_premium * rules.contract_multiplier
    if per_contract_cost <= 0:
        raise ValueError("Computed zero or negative contract cost; check inputs.")

    max_contracts = int(sleeve.per_trade_max_dollars // per_contract_cost)
    if max_contracts < 1:
        max_contracts = 1  # still take a micro bet; user can override sleeve settings

    legs.append(
        LegState(
            typ=first_side,
            strike=first_strike,
            expiry=first_expiry,
            iv=iv_guess,
            qty=max_contracts,
            paid=entry_premium,
            open_time=t0,
        )
    )

    # rotation mapping
    flip_side = {"C": "P", "P": "C"}

    # --- main loop over time ---
    for _, row in spot_df.iterrows():
        now: pd.Timestamp = row["time"]
        S: float = float(row["spot"])

        per_leg_exposures: list[dict] = []
        open_pnl_total: float = 0.0

        # 1) update each leg (price, stops, expiry, PnL)
        for L in legs:
            if L.closed:
                continue

            minutes_left = minutes_to_expiry(now, L.expiry)
            ttm_years = max(0.0, minutes_left) / (60.0 * 24.0 * 365.0)
            g = bs_price_greeks(S, L.strike, r, ttm_years, L.iv, L.typ)
            price = g["price"]
            cost = L.paid

            # thresholds
            stop_level = max(0.01, cost * (1.0 - rules.stop_loss_frac))
            tp_level = cost * rules.take_profit_mult

            # exit logic
            if now >= L.expiry:
                intrinsic = max(0.0, (S - L.strike) if L.typ == "C" else (L.strike - S))
                L.closed = True
                L.close_time = now
                L.exit_reason = "EXP"
                L.pnl = (intrinsic - cost) * rules.contract_multiplier * L.qty
            elif price <= stop_level:
                L.closed = True
                L.close_time = now
                L.exit_reason = "STOP"
                L.pnl = (price - cost) * rules.contract_multiplier * L.qty
            elif price >= tp_level:
                L.closed = True
                L.close_time = now
                L.exit_reason = "TP"
                L.pnl = (price - cost) * rules.contract_multiplier * L.qty
            else:
                # mark-to-market PnL (unrealized)
                L.pnl = (price - cost) * rules.contract_multiplier * L.qty

            # exposures (already scaled by qty * multiplier)
            per_leg_exposures.append(
                {
                    "delta": g["delta"] * L.qty * rules.contract_multiplier,
                    "gamma": g["gamma"] * L.qty * rules.contract_multiplier,
                    "vega": g["vega"] * L.qty * rules.contract_multiplier,
                    "theta": g["theta"] * L.qty * rules.contract_multiplier,
                    "rho": g["rho"] * L.qty * rules.contract_multiplier,
                }
            )

        # aggregate exposures & equity
        agg = aggregate_exposures(per_leg_exposures) if per_leg_exposures else {k: 0.0 for k in GREEK_ORDER}
        open_pnl_total = sum(L.pnl for L in legs)

        exposure_curve.append(
            {
                "time": now,
                "exp_delta": agg["delta"],
                "exp_gamma": agg["gamma"],
                "exp_vega": agg["vega"],
                "exp_theta": agg["theta"],
                "exp_rho": agg["rho"],
            }
        )
        equity_curve.append({"time": now, "equity": open_pnl_total})

        # 2) check for legs that just expired worthless and rotate
        just_closed = [L for L in legs if L.closed and L.close_time == now]
        for L in just_closed:
            if L.exit_reason == "EXP":
                intrinsic_now = max(0.0, (S - L.strike) if L.typ == "C" else (L.strike - S))
                if intrinsic_now <= 0.01:
                    # treat as "worthless" -> rotate to opposite side
                    new_side = flip_side[L.typ]
                    new_strike = choose_strike(new_side, S)
                    new_expiry = pick_expiry(now, rules.min_dte_days)
                    ttm_new_years = max(
                        1.0 / 365.0,
                        minutes_to_expiry(now, new_expiry) / (60.0 * 24.0 * 365.0),
                    )
                    g_new = bs_price_greeks(S, new_strike, r, ttm_new_years, iv_guess, new_side)
                    raw_new_price = g_new["price"]
                    new_entry_prem = min(raw_new_price, rules.premium_cap)

                    per_contract_cost_new = new_entry_prem * rules.contract_multiplier
                    if per_contract_cost_new <= 0:
                        continue

                    # base quantity = previous qty, doubling if allowed
                    base_qty = max(1, L.qty * (2 if rules.double_on_worthless else 1))

                    # cap by sleeve per-trade dollars
                    max_contracts_new = int(sleeve.per_trade_max_dollars // per_contract_cost_new)
                    if max_contracts_new < 1:
                        max_contracts_new = 1

                    qty_new = min(base_qty, max_contracts_new)

                    # optional lower bound to avoid $5 microbets if you want at least ~1 contract
                    if per_contract_cost_new * qty_new < sleeve.per_trade_min_dollars:
                        # if too small, skip rotation (Cursor can adjust this logic)
                        continue

                    legs.append(
                        LegState(
                            typ=new_side,
                            strike=new_strike,
                            expiry=new_expiry,
                            iv=iv_guess,
                            qty=qty_new,
                            paid=new_entry_prem,
                            open_time=now,
                        )
                    )

    return {
        "legs": legs,
        "equity": pd.DataFrame(equity_curve),
        "exposures": pd.DataFrame(exposure_curve),
    }


# ---------- CLI entrypoint ----------

def main() -> None:
    """
    Lightweight CLI for quick testing.

    Example:
        python mps_oematrix_sim.py --spot mock_spot.csv --bias long
    """
    parser = argparse.ArgumentParser(description="Momentum Parachute Straddle + OEMatrix simulator")
    parser.add_argument("--spot", required=True, help="CSV with columns: time, spot")
    parser.add_argument("--bias", choices=["long", "short"], required=True, help="Initial directional bias")
    parser.add_argument("--premium-cap", type=float, default=0.50, help="Max option price per share (default 0.50)")
    parser.add_argument("--stop", type=float, default=0.75, help="Stop-loss fraction of premium (default 0.75)")
    parser.add_argument("--tp", type=float, default=2.0, help="Take-profit multiple of premium (default 2.0)")
    parser.add_argument("--min-dte-days", type=int, default=2, help="Minimum DTE in days (default 2)")
    parser.add_argument("--per-trade-max", type=float, default=120.0, help="Max dollars per new leg (default 120)")
    parser.add_argument("--per-trade-min", type=float, default=50.0, help="Min dollars per new leg (default 50)")
    args = parser.parse_args()

    rules = Rules(
        premium_cap=args.premium_cap,
        stop_loss_frac=args.stop,
        take_profit_mult=args.tp,
        min_dte_days=args.min_dte_days,
    )
    sleeve = SleeveConfig(
        per_trade_max_dollars=args.per_trade_max,
        per_trade_min_dollars=args.per_trade_min,
    )

    spot_df = load_spot(args.spot)
    result = simulate_mps(spot_df=spot_df, bias=args.bias, rules=rules, sleeve=sleeve)

    print("\n=== Trades ===")
    for L in result["legs"]:
        if L.close_time is None:
            continue
        print(
            f"{L.open_time}  {L.typ}{L.strike} x{L.qty}  "
            f"-> {L.exit_reason} @ {L.close_time}  PnL=${L.pnl:,.2f}"
        )

    total_pnl = sum(L.pnl for L in result["legs"])
    print("\n=== Final PnL ===")
    print(f"${total_pnl:,.2f}")


if __name__ == "__main__":
    main()
