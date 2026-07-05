"""
Thin wrapper around the real data_loader module.

Wired to formula/fineagle/data_loader for stock + option chain feeds.
"""

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

import numpy as np
import pandas as pd

# Add parent directories to path to import fineagle data_loader
_backend_dir = Path(__file__).resolve().parent
# traderbrain_dash/backend -> traderbrain_dash -> traderbrain -> formula -> stock-monitor root
# So we need to go up 4 levels: backend -> traderbrain_dash -> traderbrain -> formula -> root
_project_root = _backend_dir.parent.parent.parent.parent
_fineagle_path = _project_root / "formula" / "fineagle"
sys.path.insert(0, str(_fineagle_path))
print(f"DEBUG: Looking for data_loader in: {_fineagle_path}")
print(f"DEBUG: File exists: {(_fineagle_path / 'data_loader.py').exists()}")

try:
    # Check if the file exists first
    data_loader_file = _fineagle_path / "data_loader.py"
    if not data_loader_file.exists():
        raise ImportError(f"data_loader.py not found at {data_loader_file}")
    
    # Try importing with the full module path
    import importlib.util
    spec = importlib.util.spec_from_file_location("fineagle_data_loader", data_loader_file)
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not create spec for {data_loader_file}")
    
    fineagle_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fineagle_module)
    
    get_latest_price = fineagle_module.get_latest_price
    load_option_chain_data = fineagle_module.load_option_chain_data
    load_stock_data = fineagle_module.load_stock_data
    
    print(f"DEBUG: Successfully imported data_loader from {_fineagle_path}")
except ImportError as e:
    # Fallback if import fails
    import traceback
    print(f"WARNING: Could not import data_loader from {_fineagle_path}")
    print(f"ERROR: {e}")
    print(f"DEBUG: Full traceback:")
    traceback.print_exc()
    print(f"DEBUG: sys.path includes: {sys.path[:5]}")
    get_latest_price = None
    load_option_chain_data = None
    load_stock_data = None
except Exception as e:
    print(f"WARNING: Unexpected error importing data_loader: {e}")
    import traceback
    traceback.print_exc()
    get_latest_price = None
    load_option_chain_data = None
    load_stock_data = None


@dataclass
class StockSnapshot:
    """Latest stock telemetry for a symbol."""

    symbol: str
    spot: float
    iv: Optional[float]
    hv: Optional[float]
    extra: Dict[str, Any]


@dataclass
class OptionSnapshot:
    """Option-chain metrics for a symbol (IV rank, walls, etc.)."""

    symbol: str
    iv_rank: Optional[float]
    iv_percentile: Optional[float]
    put_wall: Optional[float]
    call_wall: Optional[float]
    extra: Dict[str, Any]


def _to_float(series: pd.Series) -> pd.Series:
    """Convert series to float, handling strings with $ and commas."""
    return pd.to_numeric(
        series.astype(str).str.replace("$", "", regex=False).str.replace(",", "", regex=False),
        errors="coerce",
    )


def _calculate_hv(stock_df: pd.DataFrame, window: int = 20) -> Optional[float]:
    """Calculate historical volatility from stock data."""
    if "Close" not in stock_df.columns and "Close/Last" not in stock_df.columns:
        return None
    
    price_col = "Close" if "Close" in stock_df.columns else "Close/Last"
    prices = _to_float(stock_df[price_col]).dropna()
    
    if len(prices) < window + 1:
        return None
    
    # Calculate returns
    returns = prices.pct_change().dropna()
    
    # Annualized volatility (assuming 252 trading days)
    hv = returns.tail(window).std() * np.sqrt(252)
    
    return float(hv) if not pd.isna(hv) else None


def _current_iv(chain: pd.DataFrame, spot: float) -> Optional[float]:
    """Extract ATM IV from option chain."""
    try:
        chain = chain.copy()
        
        # Normalize column names
        chain.columns = [str(c).strip() for c in chain.columns]
        
        # Find strike column
        strike_col = None
        call_iv_col = None
        put_iv_col = None
        
        for col in chain.columns:
            col_lower = str(col).lower()
            if col_lower in ["strike", "strk", "k", "strike_k", "strike_price"]:
                strike_col = col
            if col_lower in ["call_iv", "call iv", "iv"] and call_iv_col is None:
                call_iv_col = col
            if col_lower in ["put_iv", "put iv", "iv.1", "iv_1"] and put_iv_col is None:
                put_iv_col = col
        
        if strike_col is None:
            return None
        
        strikes = _to_float(chain[strike_col])
        chain["_dist"] = (strikes - spot).abs()
        atm = chain.nsmallest(3, "_dist")
        
        ivs = []
        if call_iv_col and call_iv_col in chain.columns:
            ivs.extend(_to_float(atm[call_iv_col]).dropna().tolist())
        if put_iv_col and put_iv_col in chain.columns:
            ivs.extend(_to_float(atm[put_iv_col]).dropna().tolist())
        
        if not ivs:
            return None
        
        # IV values are typically in decimal format (0.1369 = 13.69%)
        iv_mean = np.mean(ivs)
        
        # Convert to decimal if it looks like percentage (> 1.5)
        if iv_mean > 1.5:
            iv_mean = iv_mean / 100.0
        
        return float(iv_mean)
    except Exception as e:
        print(f"Error calculating IV: {e}")
        return None


def _find_walls(chain_df: pd.DataFrame, spot: float) -> Tuple[Optional[float], Optional[float]]:
    """Find put and call walls from option chain."""
    try:
        chain_df = chain_df.copy()
        chain_df.columns = [str(c).strip() for c in chain_df.columns]
        
        # Find strike and OI columns
        strike_col = None
        call_oi_col = None
        put_oi_col = None
        
        for col in chain_df.columns:
            col_lower = str(col).lower()
            if col_lower in ["strike", "strk", "k"]:
                strike_col = col
            if col_lower in ["open interest", "oi", "openinterest"] and call_oi_col is None:
                call_oi_col = col
            if col_lower in ["open interest.1", "open interest_1", "oi.1"]:
                put_oi_col = col
        
        if strike_col is None:
            return None, None
        
        strikes = _to_float(chain_df[strike_col])
        chain_df["_strike"] = strikes
        chain_df = chain_df.dropna(subset=["_strike"])
        
        put_wall = None
        call_wall = None
        
        # Search within bands around spot
        for band_pct in (0.03, 0.05, 0.08, 0.12):
            lo, hi = spot * (1 - band_pct), spot * (1 + band_pct)
            w = chain_df[(chain_df["_strike"] >= lo) & (chain_df["_strike"] <= hi)].copy()
            
            if len(w) == 0:
                continue
            
            if call_oi_col and call_oi_col in chain_df.columns:
                call_oi = _to_float(w[call_oi_col]).fillna(-1)
                if call_oi.max() > 0:
                    i = call_oi.idxmax()
                    call_wall = float(w.loc[i, "_strike"])
            
            if put_oi_col and put_oi_col in chain_df.columns:
                put_oi = _to_float(w[put_oi_col]).fillna(-1)
                if put_oi.max() > 0:
                    i = put_oi.idxmax()
                    put_wall = float(w.loc[i, "_strike"])
            
            if call_wall is not None or put_wall is not None:
                break
        
        return put_wall, call_wall
    except Exception as e:
        print(f"Error finding walls: {e}")
        return None, None


def load_stock_and_options(symbol: str) -> Tuple[Optional[StockSnapshot], Optional[OptionSnapshot]]:
    """
    Load stock and option data using the real data_loader module.

    Returns:
        (StockSnapshot | None, OptionSnapshot | None)
    """
    if get_latest_price is None or load_option_chain_data is None or load_stock_data is None:
        print(f"WARNING: data_loader module not available, returning None for {symbol}")
        return None, None
    
    try:
        # Get spot price
        spot = get_latest_price(symbol)
        
        # Load stock data for HV calculation
        stock_df = load_stock_data(symbol)
        hv = _calculate_hv(stock_df)
        
        # Load option chain
        iv = None
        put_wall = None
        call_wall = None
        
        try:
            chain_df = load_option_chain_data(symbol)
            iv = _current_iv(chain_df, spot)
            put_wall, call_wall = _find_walls(chain_df, spot)
        except Exception as e:
            print(f"Warning: Could not load option data for {symbol}: {e}")
        
        stock = StockSnapshot(symbol=symbol, spot=spot, iv=iv, hv=hv, extra={})
        
        # IV rank/percentile: simplified for now (would need historical IV data)
        # TODO: Implement proper IV rank/percentile calculation with historical data
        iv_rank = None
        iv_percentile = None
        
        options = OptionSnapshot(
            symbol=symbol,
            iv_rank=iv_rank,
            iv_percentile=iv_percentile,
            put_wall=put_wall,
            call_wall=call_wall,
            extra={},
        )
        
        return stock, options
        
    except Exception as e:
        print(f"Error loading data for {symbol}: {e}")
        return None, None
