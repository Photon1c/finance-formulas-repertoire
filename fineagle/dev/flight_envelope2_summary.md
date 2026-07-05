# Flight Envelope v2 Implementation Summary

## Overview
Enhanced the existing `adv_flight_envelopev2.py` script with two new features while maintaining backward compatibility and existing chart behavior. All changes were minimal and surgical, preserving the original functionality.

## New Features Added

### 1. Realized Range Expansion (RRE) Analytics
A per-ticker metric derived from underlying historical OHLCV data (no options data required).

#### Implementation Details
- **Location**: New helper functions added after `compute_atr14_close_to_close()` (lines ~66-150)
- **Functions Added**:
  - `compute_true_range(df)` - Computes True Range from OHLCV, falls back to `abs(close.diff())` if High/Low missing
  - `compute_atr(df, n=14)` - Computes ATR with rolling window
  - `compute_rre_metrics(df, atr_n=14, zwin=60)` - Returns tuple `(rre_raw_latest, rre_z_latest)`

#### Computation Logic
1. **True Range (TR)**: `max(High-Low, abs(High-prevClose), abs(Low-prevClose))`
   - Falls back to `abs(close.diff())` if High/Low columns unavailable
   - Handles column name variations: "High"/"High/Last", "Low"/"Low/Last"

2. **ATR_14**: Rolling mean of TR over 14 periods (configurable via `ATR_N`)

3. **RRE_raw**: `TR_today / ATR_14`

4. **RRE_z**: Z-score of RRE_raw over rolling window (default 60 bars, configurable via `RRE_ZWIN`)
   - Formula: `(rre_raw - rolling_mean) / rolling_std`

#### Integration Points
- **Data Collection**: Added to `compute_envelope_for_ticker()` (line ~354)
  ```python
  rre_raw, rre_z = compute_rre_metrics(stock_df, atr_n=ATR_N, zwin=RRE_ZWIN)
  ```
- **Data Storage**: Added to result dict under `"rre"` key (lines ~444-447)
- **Visualization**: Used in `plot_flight_envelope_snapshot()` for marker sizing

#### Visual Encoding
- **Marker Size**: `size = base_size * clip(1 + 0.35*rre_z, 0.5, 3.0)`
  - Base size: 100
  - Clamped between 0.5x and 3.0x base size
  - Higher RRE z-score = larger marker

- **Label Enhancement**: RRE z-score shown in labels for:
  - Top N tickers by `|rre_z|` (default N=8, configurable)
  - Tickers with `x > 2.0` (structural airspeed)
  - Manually highlighted tickers (via `--highlight` CLI arg)
  - Format: `"rre=+X.XXz"` appended to label

### 2. Dealer Pressure Sign (DPS) Overlay
Visual indicator of dealer pressure direction based on net gamma at spot.

#### Implementation Details
- **Location**: Helper functions added after RRE functions (lines ~150-200)
- **Functions Added**:
  - `load_dealer_pressure(path)` - Loads from JSON or CSV, returns `dict[ticker] -> float`
  - `dealer_pressure_sign(val)` - Returns "+", "-", or "?" based on net_gamma_at_spot value

#### Data Loading
- **JSON Format**: Accepts either:
  - `{ticker: value}` - Direct mapping
  - `{ticker: {net_gamma_at_spot: value}}` - Nested structure
- **CSV Format**: Requires columns `ticker` and `net_gamma_at_spot`
- **Graceful Degradation**: Returns empty dict if file missing/invalid, shows "DPS:?" for missing data

#### Sign Logic
- `net_gamma_at_spot > 0` → DPS = "+"
- `net_gamma_at_spot < 0` → DPS = "-"
- Missing/NaN/None → DPS = "?"

#### Visual Encoding
- **Edge Style** (visible in grayscale):
  - **DPS = "+"**: Thick solid edge (2.5px linewidth)
  - **DPS = "-"**: Dashed edge (1.5px linewidth) + "x" marker overlay
  - **DPS = "?"**: Thin solid edge (1.0px linewidth)

- **Label**: Appended as `"DPS:+"`, `"DPS:-"`, or `"DPS:?"` (same conditions as RRE label enhancement)

## Configuration

### Module-Level Variables (lines 18-25)
```python
DEALER_PRESSURE_PATH: Optional[Path] = None
RRE_TOP_N: int = 8
RRE_ZWIN: int = 60
ATR_N: int = 14
HIGHLIGHT_TICKERS: List[str] = []
```

### CLI Arguments (argparse, lines ~790-810)
- `--dealer_pressure_path`: Path to JSON/CSV file with dealer pressure data
- `--rre_top_n`: Number of top tickers by |rre_z| to show enhanced labels (default: 8)
- `--rre_zwin`: Rolling window for RRE z-score computation (default: 60)
- `--atr_n`: ATR period (default: 14)
- `--highlight`: Additional tickers to always show enhanced labels (e.g., `--highlight AMD NVDA`)
- `--output`: Output JSON path (default: `output/flight_envelopes.json`)
- `--no-charts`: Skip chart generation

## Modified Functions

### `compute_envelope_for_ticker()` (line ~350)
**Added**:
- RRE computation: `rre_raw, rre_z = compute_rre_metrics(stock_df, atr_n=ATR_N, zwin=RRE_ZWIN)`
- RRE data added to result dict under `"rre"` key

**Result Dict Addition**:
```python
"rre": {
    "rre_raw": rre_raw,
    "rre_z": rre_z,
}
```

### `plot_flight_envelope_snapshot()` (lines ~453-650)
**New Parameters**:
- `dealer_pressure_data: Optional[Dict[str, float]] = None`
- `rre_top_n: int = 8`
- `highlight_tickers: Optional[List[str]] = None`

**Key Changes**:
1. Collects RRE z-scores and determines top N tickers (lines ~500-505)
2. Enhanced marker plotting with size and edge style based on RRE/DPS (lines ~550-600)
3. Conditional label enhancement logic (lines ~605-625)
4. Added legend explaining marker size and edge styles (lines ~680-690)

**Marker Plotting Logic**:
```python
# Size from RRE
size_mult = np.clip(1 + 0.35 * rre_z, 0.5, 3.0)
marker_size = base_size * size_mult

# Edge style from DPS
if dps == "+": thick solid edge
elif dps == "-": dashed edge + "x" overlay
else: thin solid edge
```

### `run_batch()` (lines ~700-730)
**New Parameters**:
- `dealer_pressure_path: Optional[Path] = None`
- `rre_top_n: int = 8`
- `highlight_tickers: Optional[List[str]] = None`

**Changes**:
- Loads dealer pressure data if path provided
- Passes all new parameters to `plot_flight_envelope_snapshot()`

### `if __name__ == "__main__"` (lines ~780-825)
**Completely Rewritten**:
- Added argparse for CLI argument parsing
- Updates module-level config variables
- Passes config to `run_batch()`

## Data Flow

1. **Stock Data** → `compute_rre_metrics()` → `(rre_raw, rre_z)`
2. **Dealer Pressure File** → `load_dealer_pressure()` → `dict[ticker: net_gamma]`
3. **Both** → `compute_envelope_for_ticker()` → Result dict with RRE data
4. **Result dict + DPS data** → `plot_flight_envelope_snapshot()` → Visual encoding

## Backward Compatibility

✅ **Fully Maintained**:
- All existing function signatures preserved (new parameters are optional)
- If dealer pressure data missing → shows "DPS:?" (graceful degradation)
- If RRE computation fails → uses base marker size
- Original chart behavior unchanged (new features are additive overlays)
- Script runs without dealer pressure file (optional feature)

## Testing Considerations

1. **RRE Computation**:
   - Test with OHLCV data (should use True Range)
   - Test with Close-only data (should fallback to abs(close.diff()))
   - Test with insufficient data (< 60 bars for z-score)

2. **Dealer Pressure**:
   - Test with JSON file (both formats)
   - Test with CSV file
   - Test with missing file (should not crash)
   - Test with invalid data (should handle gracefully)

3. **Visual Encoding**:
   - Verify marker sizes scale correctly with RRE z-scores
   - Verify edge styles visible for all DPS values
   - Verify labels only enhanced for top N / x>2.0 / highlighted tickers

4. **CLI Arguments**:
   - Test all argument combinations
   - Test default behavior (no args)
   - Test with missing optional files

## Key Design Decisions

1. **Minimal Changes**: Only added new code, didn't rewrite existing functions
2. **Graceful Degradation**: Missing data doesn't crash, shows "?" or uses defaults
3. **Configurable**: All parameters exposed via CLI for flexibility
4. **Visual Clarity**: Reduced label clutter by only enhancing top N / significant tickers
5. **Grayscale Compatible**: Edge styles chosen to be visible without color
6. **Module-Level Config**: Uses global variables for easy access in `compute_envelope_for_ticker()`

## Files Modified

- `formula/fineagle/adv_flight_envelopev2.py` - Main implementation
- `formula/fineagle/adv_flight_envelope.py` - Accidental edit reverted (no changes)

## Usage Examples

```bash
# Basic usage (uses defaults)
python adv_flight_envelopev2.py

# With dealer pressure data
python adv_flight_envelopev2.py --dealer_pressure_path data/dealer_pressure.json

# Custom RRE parameters
python adv_flight_envelopev2.py --rre_top_n 10 --rre_zwin 90 --atr_n 20

# Highlight specific tickers
python adv_flight_envelopev2.py --highlight AMD NVDA TSLA

# Full example
python adv_flight_envelopev2.py \
    --dealer_pressure_path data/dps.json \
    --rre_top_n 12 \
    --rre_zwin 60 \
    --atr_n 14 \
    --highlight AMD \
    --output results/envelopes.json
```

## Notes for Reviewer

- All existing chart behavior preserved
- New features are completely optional
- Error handling added for missing/invalid data
- Legend added to explain new visual encodings
- Code follows existing style and patterns
- No breaking changes to existing API
