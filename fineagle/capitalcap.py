# Time-Boxed Delta Harvest | Convexity Extraction Trade | Finite Horizon Gamma Ride
# timeboxed_delta_harvest.py
from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Optional, List, Dict, Any
import math

import pandas as pd


# ----------------------------
# Config / Policy
# ----------------------------
@dataclass
class HarvestPolicy:
    # timebox in bars (e.g., if 5-min candles and you want 2 hours -> 24 bars)
    max_hold_bars: int = 24

    # entry filters (operate on proxies for now)
    min_gamma: float = 0.05
    min_delta: float = 0.20
    max_delta: float = 0.55

    # "delta acceleration" proxy threshold: delta_slope must exceed this to keep holding
    min_delta_slope_to_hold: float = 0.00

    # exit triggers
    take_profit_r: float = 2.0   # take profit when P/L >= 2R
    stop_loss_r: float = 1.0     # stop at -1R
    stall_bars: int = 3          # consecutive bars of weak delta slope => exit

    # execution assumptions (slippage + spread)
    entry_spread_bps: float = 8.0   # pay up at ask
    exit_spread_bps: float = 8.0    # hit bid
    fee_per_contract: float = 0.65

    # risk model
    risk_per_trade_dollars: float = 100.0  # defines "1R"
    contracts: int = 1


@dataclass
class SimTrade:
    entry_idx: int
    exit_idx: int
    entry_time: Any
    exit_time: Any
    entry_price: float
    exit_price: float
    pnl: float
    r_multiple: float
    mfe: float
    mae: float
    exit_reason: str
    meta: Dict[str, Any]


# ----------------------------
# Option proxy model (swap later)
# ----------------------------
def _sigmoid(x: float) -> float:
    # Prevent exp overflow when x is huge (common when vol_proxy ~ 0)
    x = max(min(x, 60.0), -60.0)
    return 1.0 / (1.0 + math.exp(-x))


def estimate_greeks_proxy(
    close: float,
    close_prev: float,
    vol_proxy: float,
) -> Dict[str, float]:
    """
    Stand-in for delta/gamma/iv. Replace this with:
      - real chain data lookup (delta/gamma/iv at that timestamp)
      - or a BSM estimation using implied vol + strike + DTE.

    For now:
      delta ~ sigmoid(price change / vol)
      gamma ~ sensitivity of delta to change (crudely tied to vol_proxy)
      iv ~ vol_proxy (already)
    """
    dS = close - close_prev
    vol_floor = 1e-4  # tune if needed
    x = dS / max(vol_proxy, vol_floor)

    delta = _sigmoid(x)  # [0,1]
    gamma = abs(delta * (1 - delta)) * 4.0  # peak near delta=0.5
    iv = vol_proxy
    return {"delta": delta, "gamma": gamma, "iv": iv}


# ----------------------------
# Engine
# ----------------------------
def simulate_timeboxed_delta_harvest(
    df: pd.DataFrame,
    policy: HarvestPolicy,
    *,
    price_col: str = "close",
    time_col: Optional[str] = None,
) -> List[SimTrade]:
    """
    df must have a monotonic index (or time column) and at least `price_col`.
    If you have intraday candles, each row = one bar.

    This sim:
      - looks for entries when gamma & delta are in range
      - holds while delta slope is positive enough
      - exits on stop/takeprofit/timebox/stall
    """
    if price_col not in df.columns:
        raise ValueError(f"df missing required column: {price_col}")

    dfx = df.copy()
    dfx["_close"] = dfx[price_col].astype(float)

    # vol proxy: rolling std of returns
    rets = dfx["_close"].pct_change().fillna(0.0)
    dfx["_vol"] = (
        rets.rolling(20, min_periods=5).std()
        .bfill()
        .fillna(0.0)
    )


    # compute proxy greeks + delta slope
    deltas = [0.5]
    gammas = [0.0]
    ivs = [dfx["_vol"].iloc[0]]
    for i in range(1, len(dfx)):
        g = estimate_greeks_proxy(
            close=dfx["_close"].iloc[i],
            close_prev=dfx["_close"].iloc[i - 1],
            vol_proxy=dfx["_vol"].iloc[i],
        )
        deltas.append(g["delta"])
        gammas.append(g["gamma"])
        ivs.append(g["iv"])

    dfx["_delta"] = deltas
    dfx["_gamma"] = gammas
    dfx["_iv"] = ivs
    dfx["_delta_slope"] = dfx["_delta"].diff().fillna(0.0)

    trades: List[SimTrade] = []
    in_trade = False
    entry_idx = -1
    entry_price = 0.0
    stall_count = 0
    mfe = 0.0
    mae = 0.0

    # helper for timestamp
    def _t(i: int):
        if time_col and time_col in dfx.columns:
            return dfx[time_col].iloc[i]
        return dfx.index[i]

    # simplistic option price proxy: map delta * underlying move + iv term
    # Replace with real mid/ask/bid from chain later.
    def option_price_proxy(i: int) -> float:
        # baseline premium proxy
        base = 1.00
        move_term = 50.0 * abs(rets.iloc[i]) * dfx["_delta"].iloc[i]
        iv_term = 10.0 * dfx["_iv"].iloc[i]
        return max(0.05, base + move_term + iv_term)

    def apply_spread(price: float, bps: float, side: str) -> float:
        # side: "buy" pays up, "sell" receives less
        adj = price * (bps / 10_000.0)
        return price + adj if side == "buy" else max(0.01, price - adj)

    i = 20  # start after warmup
    while i < len(dfx):
        if not in_trade:
            # ENTRY LOGIC
            delta = dfx["_delta"].iloc[i]
            gamma = dfx["_gamma"].iloc[i]

            if (
                gamma >= policy.min_gamma
                and policy.min_delta <= delta <= policy.max_delta
            ):
                # enter at ask (spread penalty)
                raw = option_price_proxy(i)
                entry_price = apply_spread(raw, policy.entry_spread_bps, "buy")
                entry_idx = i
                in_trade = True
                stall_count = 0
                mfe = 0.0
                mae = 0.0
        else:
            # UPDATE P/L
            raw_now = option_price_proxy(i)
            exit_mark = apply_spread(raw_now, policy.exit_spread_bps, "sell")

            # P/L per contract
            pnl_gross = (exit_mark - entry_price) * 100.0 * policy.contracts
            fees = policy.fee_per_contract * policy.contracts * 2  # in+out
            pnl = pnl_gross - fees

            mfe = max(mfe, pnl)
            mae = min(mae, pnl)

            # convert to R
            r = pnl / max(policy.risk_per_trade_dollars, 1e-9)

            # EXIT CONDITIONS
            held = i - entry_idx
            delta_slope = dfx["_delta_slope"].iloc[i]

            if r >= policy.take_profit_r:
                reason = "take_profit"
            elif r <= -policy.stop_loss_r:
                reason = "stop_loss"
            elif held >= policy.max_hold_bars:
                reason = "timebox_expired"
            else:
                # stall logic
                if delta_slope <= policy.min_delta_slope_to_hold:
                    stall_count += 1
                else:
                    stall_count = 0

                if stall_count >= policy.stall_bars:
                    reason = "delta_stall"
                else:
                    reason = ""

            if reason:
                trades.append(
                    SimTrade(
                        entry_idx=entry_idx,
                        exit_idx=i,
                        entry_time=_t(entry_idx),
                        exit_time=_t(i),
                        entry_price=entry_price,
                        exit_price=exit_mark,
                        pnl=pnl,
                        r_multiple=r,
                        mfe=mfe,
                        mae=mae,
                        exit_reason=reason,
                        meta={
                            "entry_delta": float(dfx["_delta"].iloc[entry_idx]),
                            "entry_gamma": float(dfx["_gamma"].iloc[entry_idx]),
                            "exit_delta": float(dfx["_delta"].iloc[i]),
                            "exit_gamma": float(dfx["_gamma"].iloc[i]),
                            "held_bars": held,
                        },
                    )
                )
                in_trade = False

        i += 1

    return trades


def trades_to_frame(trades: List[SimTrade]) -> pd.DataFrame:
    rows = []
    for t in trades:
        d = asdict(t)
        meta = d.pop("meta", {})
        d.update({f"meta_{k}": v for k, v in meta.items()})
        rows.append(d)
    return pd.DataFrame(rows)


# ----------------------------
# Example usage
# ----------------------------
if __name__ == "__main__":
    # Example: load your bar data; you replace this with your loader.
    # df = pd.read_csv("spy_5m.csv", parse_dates=["timestamp"])
    # df = df.sort_values("timestamp").reset_index(drop=True)

    # Placeholder synthetic series for demo:
    import numpy as np
    idx = pd.date_range("2026-01-02 09:30", periods=200, freq="5min")
    price = 500 * (1 + np.cumsum(np.random.normal(0, 0.001, size=len(idx))))
    df = pd.DataFrame({"close": price}, index=idx)

    policy = HarvestPolicy(max_hold_bars=24, take_profit_r=2.0, stop_loss_r=1.0)
    trades = simulate_timeboxed_delta_harvest(df, policy)

    out = trades_to_frame(trades)
    print(out.tail(10))
    print("\nTrades:", len(out), "Avg R:", out["r_multiple"].mean() if len(out) else None)

