"""
Efficient Frontier Analysis
Computes and visualizes the long-only efficient frontier for a portfolio of stocks.

All components (random cloud, GMVP, tangency, frontier) use identical inputs and
constraints: annualized mean/covariance (*252), sum(w)=1, w>=0. Frontier target
returns span only the upper limb from the GMVP return to max individual asset return.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from scipy.optimize import minimize

import data_loader


# -----------------------------
# Configuration
# -----------------------------
SCRIPT_DIR = Path(__file__).parent
TICKERS_JSON = data_loader.DEFAULT_TICKERS_JSON
STOCKS_DIR = data_loader.DEFAULT_STOCKS_DIR
OUTPUT_DIR = SCRIPT_DIR / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def load_tickers() -> List[str]:
    """Load ticker symbols via data_loader (F:/inputs/tickers.json by default)."""
    return data_loader.load_tickers(TICKERS_JSON)


def load_price_data(tickers: List[str], min_periods: int = 60) -> pd.DataFrame:
    """
    Load historical price data for tickers using data_loader's latest stock CSVs.

    Each ticker resolves through data_loader.find_latest_stock_file / load_stock_data
    so the frontier always uses the most recent Date-max CSV under F:/inputs/stocks.

    Args:
        tickers: List of ticker symbols
        min_periods: Minimum number of periods required

    Returns:
        DataFrame with dates as index and tickers as columns
    """
    price_data = {}
    valid_tickers = []
    source_files: Dict[str, str] = {}
    asof_dates: Dict[str, str] = {}

    print(f"Loading prices from {STOCKS_DIR} via data_loader (latest CSV by max Date)...")

    for ticker in tickers:
        symbol = str(ticker).strip().upper()
        try:
            source = data_loader.find_latest_stock_file(symbol, base_dir=STOCKS_DIR)
            df = data_loader.load_stock_data(symbol, base_dir=STOCKS_DIR)

            if "Close/Last" in df.columns:
                price_col = "Close/Last"
            elif "Close" in df.columns:
                price_col = "Close"
            else:
                print(f"WARNING: No price column found for {symbol}, skipping")
                continue

            if "Date" not in df.columns:
                print(f"WARNING: No Date column found for {symbol}, skipping")
                continue

            df = df.sort_values("Date", ascending=True).set_index("Date")
            prices = pd.to_numeric(df[price_col], errors="coerce").dropna()
            # Collapse duplicate dates (keep last print) so alignment is clean
            if prices.index.has_duplicates:
                prices = prices[~prices.index.duplicated(keep="last")]

            if len(prices) >= min_periods:
                price_data[symbol] = prices
                valid_tickers.append(symbol)
                src_name = source.name if source is not None else "?"
                asof = prices.index.max()
                asof_s = asof.date().isoformat() if hasattr(asof, "date") else str(asof)
                source_files[symbol] = src_name
                asof_dates[symbol] = asof_s
                print(f"✓ Loaded {symbol}: {len(prices)} periods from {src_name} (as of {asof_s})")
            else:
                print(
                    f"WARNING: {symbol} has only {len(prices)} periods "
                    f"(need {min_periods}), skipping"
                )
        except Exception as e:
            print(f"ERROR loading {symbol}: {e}")
            continue

    if not price_data:
        raise ValueError("No valid price data loaded for any ticker")

    prices_df = pd.DataFrame(price_data)
    prices_df = prices_df.sort_index()

    # Forward fill missing values (same ticker across dates)
    prices_df = prices_df.ffill()

    # Drop rows where any ticker is still missing
    prices_df = prices_df.dropna()

    print(f"\nLoaded {len(valid_tickers)} tickers with {len(prices_df)} common periods")
    print(f"Date range: {prices_df.index.min()} to {prices_df.index.max()}")
    if asof_dates:
        oldest_asof = min(asof_dates.items(), key=lambda kv: kv[1])
        newest_asof = max(asof_dates.items(), key=lambda kv: kv[1])
        print(
            f"Per-ticker CSV as-of: oldest {oldest_asof[0]}={oldest_asof[1]}, "
            f"newest {newest_asof[0]}={newest_asof[1]}"
        )

    # Stash provenance on the frame for optional JSON export
    prices_df.attrs["source_files"] = source_files
    prices_df.attrs["asof_dates"] = asof_dates

    return prices_df


def calculate_returns(prices: pd.DataFrame) -> pd.DataFrame:
    """Calculate daily returns from prices."""
    return prices.pct_change().dropna()


def calculate_portfolio_stats(weights: np.ndarray, mu: np.ndarray, cov: np.ndarray) -> Tuple[float, float]:
    """
    Calculate portfolio expected return and standard deviation.
    
    Args:
        weights: Portfolio weights (must sum to 1)
        mu: Expected returns vector
        cov: Covariance matrix
    
    Returns:
        (expected_return, standard_deviation)
    """
    portfolio_return = np.dot(weights, mu)
    portfolio_std = np.sqrt(np.dot(weights, np.dot(cov, weights)))
    return portfolio_return, portfolio_std


def generate_random_portfolios(
    mu: np.ndarray,
    cov: np.ndarray,
    n_portfolios: int = 10000,
    risk_free_rate: float = 0.0
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Generate random portfolios and calculate their statistics.
    
    Returns:
        (weights, returns, stds, sharpes)
    """
    n_assets = len(mu)
    weights = np.random.random(size=(n_portfolios, n_assets))
    weights /= np.sum(weights, axis=1, keepdims=True)
    
    returns = np.zeros(n_portfolios)
    stds = np.zeros(n_portfolios)
    
    for i in range(n_portfolios):
        returns[i], stds[i] = calculate_portfolio_stats(weights[i], mu, cov)
    
    sharpes = (returns - risk_free_rate) / stds
    
    return weights, returns, stds, sharpes


# Long-only fully invested portfolio: sum(w)=1, w>=0
_WEIGHT_SUM_TOL = 1e-5
_RETURN_TOL = 5e-4  # absolute, on annualized return (loose enough for SLSQP drift)
_WEIGHT_FLOOR_TOL = 1e-8


def _is_feasible_long_only(
    weights: np.ndarray,
    mu: np.ndarray,
    target_return: Optional[float] = None,
) -> bool:
    """Validate long-only fully-invested constraints (and optional return target)."""
    if weights is None or len(weights) == 0:
        return False
    if np.any(weights < -_WEIGHT_FLOOR_TOL):
        return False
    if abs(float(np.sum(weights)) - 1.0) > _WEIGHT_SUM_TOL:
        return False
    if target_return is not None:
        realized = float(np.dot(weights, mu))
        # Allow modest absolute drift; also tolerate tiny relative error on large targets
        tol = max(_RETURN_TOL, 1e-3 * abs(target_return))
        if abs(realized - target_return) > tol:
            return False
    return True


def _normalize_long_only(weights: np.ndarray) -> Optional[np.ndarray]:
    """Clip negatives and renormalize to sum=1; return None if unusable."""
    w = np.clip(np.asarray(weights, dtype=float), 0.0, None)
    total = float(w.sum())
    if total <= 0 or not np.isfinite(total):
        return None
    return w / total


def find_min_variance_portfolio(
    mu: np.ndarray,
    cov: np.ndarray,
) -> Tuple[np.ndarray, float, float]:
    """
    Find the global minimum-variance portfolio (long-only, fully invested).

    Returns:
        (weights, return, std)
    """
    n_assets = len(mu)

    def portfolio_variance(weights):
        return float(np.dot(weights, np.dot(cov, weights)))

    constraints = {"type": "eq", "fun": lambda w: np.sum(w) - 1.0}
    bounds = [(0.0, 1.0)] * n_assets
    initial_weights = np.ones(n_assets) / n_assets

    result = minimize(
        portfolio_variance,
        initial_weights,
        method="SLSQP",
        bounds=bounds,
        constraints=constraints,
        options={"maxiter": 1000, "ftol": 1e-12},
    )

    weights = _normalize_long_only(result.x)
    if weights is None:
        weights = np.ones(n_assets) / n_assets
        print("WARNING: Min-variance weights invalid; falling back to equal weight")
    port_return, port_std = calculate_portfolio_stats(weights, mu, cov)

    if not result.success:
        print(f"WARNING: Min-variance optimization did not converge: {result.message}")

    return weights, port_return, port_std


def find_tangency_portfolio(
    mu: np.ndarray,
    cov: np.ndarray,
    risk_free_rate: float = 0.0
) -> Tuple[np.ndarray, float, float, float]:
    """
    Find the tangency portfolio (maximum Sharpe ratio).

    Long-only and fully invested: sum(w)=1, w>=0. Same constraints as the frontier.

    Returns:
        (weights, return, std, sharpe)
    """
    n_assets = len(mu)

    def negative_sharpe(weights):
        port_return, port_std = calculate_portfolio_stats(weights, mu, cov)
        if port_std <= 0 or not np.isfinite(port_std):
            return 1e10
        return -(port_return - risk_free_rate) / port_std

    constraints = {"type": "eq", "fun": lambda w: np.sum(w) - 1.0}
    bounds = [(0.0, 1.0)] * n_assets

    # Multi-start: equal weight + a few random long-only seeds
    rng = np.random.default_rng(42)
    starts = [np.ones(n_assets) / n_assets]
    for _ in range(min(8, max(2, n_assets // 10))):
        w = rng.random(n_assets)
        starts.append(w / w.sum())

    best = None
    best_sharpe = -np.inf

    for initial_weights in starts:
        result = minimize(
            negative_sharpe,
            initial_weights,
            method="SLSQP",
            bounds=bounds,
            constraints=constraints,
            options={"maxiter": 1000, "ftol": 1e-12},
        )
        weights = _normalize_long_only(result.x)
        if weights is None or not _is_feasible_long_only(weights, mu):
            continue
        port_return, port_std = calculate_portfolio_stats(weights, mu, cov)
        if port_std <= 0 or not np.isfinite(port_std):
            continue
        sharpe = (port_return - risk_free_rate) / port_std
        if sharpe > best_sharpe:
            best_sharpe = sharpe
            best = (weights, port_return, port_std, sharpe)

    if best is None:
        raise RuntimeError("Tangency portfolio optimization failed for all starts")

    return best


def calculate_efficient_frontier(
    mu: np.ndarray,
    cov: np.ndarray,
    n_points: int = 100,
    gmvp_return: Optional[float] = None,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Calculate the long-only efficient frontier (upper limb only).

    Target returns span [GMVP return, max individual asset return]. This excludes the
    inefficient lower limb (returns below GMVP) that looks like a short-enabled hyperbola.

    Constraints match tangency / random portfolios: sum(w)=1, w>=0.

    Returns:
        (frontier_returns, frontier_stds)
    """
    def portfolio_variance(weights):
        return float(np.dot(weights, np.dot(cov, weights)))

    n_assets = len(mu)
    max_return = float(np.max(mu))

    if gmvp_return is None:
        _, gmvp_return, _ = find_min_variance_portfolio(mu, cov)

    # Only the investable upper frontier for long-only portfolios
    lo = float(gmvp_return)
    hi = max_return
    if hi <= lo:
        # Degenerate: all assets have nearly identical means
        return np.array([lo]), np.array([
            calculate_portfolio_stats(np.ones(n_assets) / n_assets, mu, cov)[1]
        ])

    frontier_targets = np.linspace(lo, hi, n_points)
    frontier_returns_out: List[float] = []
    frontier_stds_out: List[float] = []

    bounds = [(0.0, 1.0)] * n_assets

    for target_return in frontier_targets:
        # Capture target_return by value (avoid late-binding lambda pitfall)
        constraints = [
            {"type": "eq", "fun": lambda w: np.sum(w) - 1.0},
            {"type": "eq", "fun": lambda w, tr=float(target_return): np.dot(w, mu) - tr},
        ]

        # Seed toward assets near the target return to improve feasibility
        distances = np.abs(mu - target_return)
        seed = np.zeros(n_assets)
        nearest = int(np.argmin(distances))
        seed[nearest] = 1.0
        # Blend with equal weight for stability
        initial_weights = 0.7 * seed + 0.3 * (np.ones(n_assets) / n_assets)
        initial_weights = initial_weights / initial_weights.sum()

        result = minimize(
            portfolio_variance,
            initial_weights,
            method="SLSQP",
            bounds=bounds,
            constraints=constraints,
            options={"maxiter": 1000, "ftol": 1e-12},
        )

        if not result.success:
            continue

        weights = _normalize_long_only(result.x)
        if weights is None:
            continue

        # Require long-only / fully invested; allow small return drift after renormalize
        if not _is_feasible_long_only(weights, mu, target_return=float(target_return)):
            # Still accept if weights are valid and realized return is inside [lo, hi]
            if not _is_feasible_long_only(weights, mu):
                continue
            realized = float(np.dot(weights, mu))
            if realized < lo - _RETURN_TOL or realized > hi + _RETURN_TOL:
                continue

        port_return, port_std = calculate_portfolio_stats(weights, mu, cov)
        if not np.isfinite(port_std) or port_std <= 0:
            continue

        frontier_returns_out.append(port_return)
        frontier_stds_out.append(port_std)

    if not frontier_returns_out:
        raise RuntimeError(
            "No feasible long-only frontier points found. "
            "Check return/covariance inputs and constraints."
        )

    # Sort by volatility for a clean curve
    order = np.argsort(frontier_stds_out)
    return (
        np.asarray(frontier_returns_out, dtype=float)[order],
        np.asarray(frontier_stds_out, dtype=float)[order],
    )


def plot_efficient_frontier(
    portfolio_stds: np.ndarray,
    portfolio_returns: np.ndarray,
    sharpes: np.ndarray,
    frontier_stds: np.ndarray,
    frontier_returns: np.ndarray,
    tangency_std: float,
    tangency_return: float,
    tangency_weights: np.ndarray,
    tickers: List[str],
    output_path: Path,
    risk_free_rate: float = 0.0,
    mu: Optional[np.ndarray] = None,
    asset_stds: Optional[np.ndarray] = None,
    gmvp_std: Optional[float] = None,
    gmvp_return: Optional[float] = None,
) -> None:
    """Create visualization of the long-only efficient frontier."""
    fig, ax = plt.subplots(figsize=(14, 10))

    # Plot random portfolios with color by Sharpe ratio
    scatter = ax.scatter(
        portfolio_stds, portfolio_returns,
        c=sharpes, cmap="viridis",
        alpha=0.6, s=20, edgecolors="none",
        zorder=1, label="Random long-only portfolios",
    )

    # Individual assets (optional context)
    if mu is not None and asset_stds is not None:
        ax.scatter(
            asset_stds, mu,
            s=40, marker="o", color="dimgray",
            alpha=0.7, edgecolors="white", linewidths=0.5,
            zorder=2, label="Individual assets",
        )

    # Plot efficient frontier (upper limb only)
    ax.plot(
        frontier_stds, frontier_returns,
        "r-", linewidth=2.5, label="Long-only efficient frontier",
        zorder=3,
    )

    # GMVP marker
    if gmvp_std is not None and gmvp_return is not None:
        ax.scatter(
            gmvp_std, gmvp_return,
            s=180, marker="D", color="steelblue",
            edgecolors="black", linewidths=1.2,
            label="Min-variance (GMVP)",
            zorder=4,
        )

    # Plot tangency portfolio
    tangency_sharpe = (tangency_return - risk_free_rate) / tangency_std if tangency_std > 0 else float("nan")
    ax.scatter(
        tangency_std, tangency_return,
        s=400, marker="*", color="gold",
        edgecolors="black", linewidths=2,
        label="Tangency portfolio (max Sharpe)",
        zorder=5,
    )

    # Capital market line (if non-zero rf)
    if risk_free_rate != 0:
        x_max = max(float(portfolio_stds.max()), float(frontier_stds.max()), float(tangency_std))
        ax.plot(
            [0, x_max], [risk_free_rate, tangency_return],
            "g:", linewidth=2, alpha=0.7,
            label=f"Capital market line (rf={risk_free_rate:.2%})",
            zorder=2,
        )

    ax.set_xlabel("Risk (annualized volatility)", fontsize=13, fontweight="bold")
    ax.set_ylabel("Expected return (annualized)", fontsize=13, fontweight="bold")
    ax.set_title(
        "Long-Only Efficient Frontier and Tangency Portfolio\n"
        "(in-sample; constraints: sum(w)=1, w≥0)",
        fontsize=14, fontweight="bold", pad=16,
    )

    cbar = plt.colorbar(scatter, ax=ax)
    cbar.set_label("Sharpe Ratio", fontsize=11, rotation=270, labelpad=20)

    ax.grid(True, alpha=0.3, linestyle="--", linewidth=0.5)
    ax.set_axisbelow(True)
    ax.legend(loc="upper right", fontsize=9, framealpha=0.9, frameon=True)

    # Tangency weight box (non-negligible holdings only)
    sorted_idx = np.argsort(tangency_weights)[::-1]
    weight_text = "Tangency weights (long-only):\n"
    for i in sorted_idx:
        if tangency_weights[i] >= 1e-4:
            weight_text += f"{tickers[i]}: {tangency_weights[i]:.2%}\n"
    top3 = float(np.sort(tangency_weights)[::-1][:3].sum())
    top5 = float(np.sort(tangency_weights)[::-1][:5].sum())
    weight_text += f"\nTop-3 concentration: {top3:.1%}"
    weight_text += f"\nTop-5 concentration: {top5:.1%}"
    weight_text += f"\nSharpe: {tangency_sharpe:.3f}"
    weight_text += f"\nReturn: {tangency_return:.2%}"
    weight_text += f"\nRisk: {tangency_std:.2%}"
    weight_text += "\n\nNote: in-sample; not a\nforward-looking expectation."

    ax.text(
        0.02, 0.98, weight_text,
        transform=ax.transAxes,
        fontsize=9,
        verticalalignment="top",
        horizontalalignment="left",
        bbox=dict(boxstyle="round", facecolor="wheat", alpha=0.85),
        family="monospace",
        zorder=10,
    )

    plt.tight_layout()
    plt.savefig(output_path, dpi=150, bbox_inches="tight")
    plt.close()
    print(f"Chart saved to {output_path}")


def _concentration_stats(weights: np.ndarray) -> Dict[str, float]:
    """Top-N weight concentration for the tangency portfolio."""
    ordered = np.sort(weights)[::-1]
    n = len(ordered)
    return {
        "top_3": float(ordered[: min(3, n)].sum()),
        "top_5": float(ordered[: min(5, n)].sum()),
        "n_nonzero": int(np.sum(weights >= 1e-4)),
        "herfindahl": float(np.sum(weights ** 2)),
    }


def save_results(
    tangency_weights: np.ndarray,
    tangency_return: float,
    tangency_std: float,
    tangency_sharpe: float,
    tickers: List[str],
    frontier_returns: np.ndarray,
    frontier_stds: np.ndarray,
    output_path: Path,
    mu: Optional[np.ndarray] = None,
    gmvp_return: Optional[float] = None,
    gmvp_std: Optional[float] = None,
    gmvp_weights: Optional[np.ndarray] = None,
    risk_free_rate: float = 0.0,
    constraints: Optional[Dict] = None,
    data_sources: Optional[Dict] = None,
) -> None:
    """Save results to JSON file."""
    conc = _concentration_stats(tangency_weights)
    results = {
        "constraints": constraints or {
            "long_only": True,
            "fully_invested": True,
            "sum_weights": 1.0,
            "weight_bounds": [0.0, 1.0],
            "shorting_allowed": False,
            "leverage_allowed": False,
        },
        "data_sources": data_sources or {
            "tickers_json": str(TICKERS_JSON),
            "stocks_dir": str(STOCKS_DIR),
            "loader": "data_loader.find_latest_stock_file / load_stock_data",
        },
        "estimation_note": (
            "In-sample mean/covariance estimates. Reported Sharpe is historical "
            "configuration quality, not a forward-looking portfolio expectation."
        ),
        "tangency_portfolio": {
            "weights": {
                ticker: float(weight)
                for ticker, weight in zip(tickers, tangency_weights)
                if weight >= 1e-6
            },
            "weights_all": {ticker: float(weight) for ticker, weight in zip(tickers, tangency_weights)},
            "expected_return": float(tangency_return),
            "standard_deviation": float(tangency_std),
            "sharpe_ratio": float(tangency_sharpe),
            "risk_free_rate": float(risk_free_rate),
            "concentration": conc,
        },
        "min_variance_portfolio": {
            "expected_return": None if gmvp_return is None else float(gmvp_return),
            "standard_deviation": None if gmvp_std is None else float(gmvp_std),
            "weights": (
                None
                if gmvp_weights is None
                else {
                    ticker: float(weight)
                    for ticker, weight in zip(tickers, gmvp_weights)
                    if weight >= 1e-6
                }
            ),
        },
        "return_bounds": {
            "gmvp_return": None if gmvp_return is None else float(gmvp_return),
            "max_asset_return": None if mu is None else float(np.max(mu)),
            "min_asset_return": None if mu is None else float(np.min(mu)),
            "frontier_target_range": "gmvp_return → max_asset_return (upper long-only limb only)",
        },
        "efficient_frontier": {
            "returns": frontier_returns.tolist(),
            "standard_deviations": frontier_stds.tolist(),
        },
        "tickers": tickers,
        "n_frontier_points": len(frontier_returns),
    }

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)

    print(f"Results saved to {output_path}")


def print_summary(
    tickers: List[str],
    mu: np.ndarray,
    tangency_weights: np.ndarray,
    tangency_return: float,
    tangency_std: float,
    tangency_sharpe: float,
    gmvp_return: Optional[float] = None,
    gmvp_std: Optional[float] = None,
) -> None:
    """Print summary statistics."""
    conc = _concentration_stats(tangency_weights)
    print("\n" + "=" * 70)
    print("EFFICIENT FRONTIER ANALYSIS SUMMARY (long-only, fully invested)")
    print("=" * 70)
    print(f"\nTickers analyzed: {len(tickers)}")
    print(f"Asset return range: {mu.min():.2%} → {mu.max():.2%} (annualized)")
    if gmvp_return is not None and gmvp_std is not None:
        print(f"GMVP: return={gmvp_return:.2%}, vol={gmvp_std:.2%}")
        print(f"Frontier targets: {gmvp_return:.2%} → {mu.max():.2%} (upper limb only)")

    print("\nTangency holdings (≥0.01%):")
    print("-" * 70)
    for i in np.argsort(tangency_weights)[::-1]:
        if tangency_weights[i] >= 1e-4:
            print(
                f"  {tickers[i]:6s}: Weight={tangency_weights[i]:6.2%}  "
                f"Asset μ={mu[i]:7.2%}"
            )

    print("\nTangency Portfolio (Maximum Sharpe Ratio):")
    print("-" * 70)
    print(f"  Expected Return:     {tangency_return:7.2%}")
    print(f"  Standard Dev:        {tangency_std:7.2%}")
    print(f"  Sharpe Ratio:        {tangency_sharpe:7.3f}")
    print(f"  Non-zero names:      {conc['n_nonzero']}")
    print(f"  Top-3 concentration: {conc['top_3']:7.1%}")
    print(f"  Top-5 concentration: {conc['top_5']:7.1%}")
    print(f"  Herfindahl index:    {conc['herfindahl']:7.3f}")
    print(
        "\nNote: Sharpe is an in-sample covariance diagnosis, "
        "not a forward-looking expectation."
    )
    print("=" * 70 + "\n")


def main(
    tickers: Optional[List[str]] = None,
    n_portfolios: int = 10000,
    n_frontier_points: int = 100,
    risk_free_rate: float = 0.0,
    min_periods: int = 60,
    output_dir: Optional[Path] = None
) -> None:
    """Main analysis function."""
    if output_dir is None:
        output_dir = OUTPUT_DIR

    # Load tickers
    if tickers is None:
        tickers = load_tickers()

    print(f"Analyzing {len(tickers)} tickers from {TICKERS_JSON}...")

    # Load price data (latest CSV per ticker via data_loader)
    prices = load_price_data(tickers, min_periods=min_periods)

    # Use only tickers that were successfully loaded
    tickers = list(prices.columns)
    source_files = dict(prices.attrs.get("source_files") or {})
    asof_dates = dict(prices.attrs.get("asof_dates") or {})

    # Calculate returns
    returns = calculate_returns(prices)

    # Identical annualization for all components (mu, cov, random, frontier, tangency)
    mu = returns.mean().values * 252
    cov = returns.cov().values * 252
    asset_stds = np.sqrt(np.diag(cov))

    print("\nFinding global minimum-variance portfolio (long-only)...")
    gmvp_weights, gmvp_return, gmvp_std = find_min_variance_portfolio(mu, cov)
    print(f"  GMVP return={gmvp_return:.2%}, vol={gmvp_std:.2%}")
    print(
        f"  Frontier will target returns in "
        f"[{gmvp_return:.2%}, {mu.max():.2%}] (≤ max asset μ)"
    )

    print(f"\nCalculating long-only efficient frontier with {n_frontier_points} points...")
    frontier_returns, frontier_stds = calculate_efficient_frontier(
        mu, cov, n_points=n_frontier_points, gmvp_return=gmvp_return
    )
    print(f"  Feasible frontier points: {len(frontier_returns)}")

    print(f"Generating {n_portfolios} random long-only portfolios...")
    weights, portfolio_returns, portfolio_stds, sharpes = generate_random_portfolios(
        mu, cov, n_portfolios=n_portfolios, risk_free_rate=risk_free_rate
    )

    print("Finding tangency portfolio (same long-only constraints)...")
    tangency_weights, tangency_return, tangency_std, tangency_sharpe = find_tangency_portfolio(
        mu, cov, risk_free_rate=risk_free_rate
    )

    print_summary(
        tickers, mu, tangency_weights, tangency_return, tangency_std, tangency_sharpe,
        gmvp_return=gmvp_return, gmvp_std=gmvp_std,
    )

    chart_path = output_dir / "efficient_frontier.png"
    plot_efficient_frontier(
        portfolio_stds, portfolio_returns, sharpes,
        frontier_stds, frontier_returns,
        tangency_std, tangency_return, tangency_weights,
        tickers, chart_path, risk_free_rate=risk_free_rate,
        mu=mu, asset_stds=asset_stds,
        gmvp_std=gmvp_std, gmvp_return=gmvp_return,
    )

    results_path = output_dir / "efficient_frontier_results.json"
    save_results(
        tangency_weights, tangency_return, tangency_std, tangency_sharpe,
        tickers, frontier_returns, frontier_stds, results_path,
        mu=mu, gmvp_return=gmvp_return, gmvp_std=gmvp_std,
        gmvp_weights=gmvp_weights, risk_free_rate=risk_free_rate,
        data_sources={
            "tickers_json": str(TICKERS_JSON),
            "stocks_dir": str(STOCKS_DIR),
            "loader": "data_loader.find_latest_stock_file / load_stock_data",
            "panel_start": str(prices.index.min()),
            "panel_end": str(prices.index.max()),
            "source_files": source_files,
            "asof_dates": asof_dates,
        },
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Calculate and visualize efficient frontier for portfolio of stocks"
    )
    parser.add_argument(
        "--tickers", nargs="+",
        help="Specific tickers to analyze (default: all from tickers.json)"
    )
    parser.add_argument(
        "--n-portfolios", type=int, default=10000,
        help="Number of random portfolios to generate (default: 10000)"
    )
    parser.add_argument(
        "--n-frontier-points", type=int, default=100,
        help="Number of points on efficient frontier (default: 100)"
    )
    parser.add_argument(
        "--risk-free-rate", type=float, default=0.0,
        help="Risk-free rate for Sharpe ratio calculation (default: 0.0)"
    )
    parser.add_argument(
        "--min-periods", type=int, default=60,
        help="Minimum number of periods required per ticker (default: 60)"
    )
    parser.add_argument(
        "--output-dir", type=str,
        help="Output directory (default: formula/fineagle/output)"
    )
    
    args = parser.parse_args()
    
    output_dir = Path(args.output_dir) if args.output_dir else None
    
    main(
        tickers=args.tickers,
        n_portfolios=args.n_portfolios,
        n_frontier_points=args.n_frontier_points,
        risk_free_rate=args.risk_free_rate,
        min_periods=args.min_periods,
        output_dir=output_dir
    )
