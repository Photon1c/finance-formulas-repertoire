import json
import pandas as pd
from pathlib import Path

DEFAULT_TICKERS_JSON = Path("F:/inputs/tickers.json")
DEFAULT_OPTIONS_LOG = Path("F:/inputs/options/log")
DEFAULT_STOCKS_DIR = Path("F:/inputs/stocks")


def load_tickers(tickers_file: Path | str = DEFAULT_TICKERS_JSON) -> list[str]:
    """Return ticker symbols from tickers.json (F:/inputs/tickers.json by default)."""
    path = Path(tickers_file)
    if not path.exists():
        raise FileNotFoundError(f"Tickers file not found: {path}")

    with path.open(encoding="utf-8") as f:
        data = json.load(f)

    tickers: list[str] = []
    for item in data.get("tickers", []):
        if isinstance(item, (list, tuple)) and len(item) >= 1:
            symbol = str(item[0]).strip().upper()
            if symbol:
                tickers.append(symbol)
        elif isinstance(item, str) and item.strip():
            tickers.append(item.strip().upper())

    if not tickers:
        raise ValueError(f"No tickers found in {path}")

    return tickers


def _is_ticker_stock_candidate(path: Path, ticker_upper: str) -> bool:
    """
    True if path is a stock CSV for this ticker (not a longer symbol that shares a prefix).

    Accepts: V.csv, V_cleaned.csv, SPY-history.csv
    Rejects: VRT.csv when ticker is V; archive_*.csv
    """
    name = path.name.upper()
    if not name.endswith(".CSV"):
        return False
    if name.startswith("ARCHIVE_"):
        return False
    stem = path.stem.upper()
    if stem == ticker_upper:
        return True
    if stem.startswith(ticker_upper + "_") or stem.startswith(ticker_upper + "-"):
        return True
    return False


def find_latest_stock_file(ticker, base_dir=DEFAULT_STOCKS_DIR):
    """
    Finds the latest stock CSV for a ticker based on max(Date) within the files.

    Prefers exact {TICKER}.csv / {TICKER}_*.csv matches (prefix-safe), then picks
    the file whose Date column extends furthest forward.
    """
    base_path = Path(base_dir)
    ticker_upper = ticker.upper()

    candidates = [
        f for f in base_path.glob("*.csv")
        if _is_ticker_stock_candidate(f, ticker_upper)
    ]

    if not candidates:
        return None

    latest_file = None
    max_date = None

    print(f"DEBUG: Searching for latest {ticker_upper} file in {base_dir}...")

    for f in candidates:
        try:
            temp_df = pd.read_csv(f, nrows=100)
            date_col = next((c for c in temp_df.columns if "Date" in c), None)

            if date_col:
                df_dates = pd.read_csv(f, usecols=[date_col])
                df_dates[date_col] = pd.to_datetime(df_dates[date_col], errors="coerce")
                current_max = df_dates[date_col].max()

                print(f"DEBUG: Found {f.name} with max date {current_max}")

                # Prefer newer max date; on ties prefer exact {TICKER}.csv
                if max_date is None or (
                    current_max is not None and (
                        current_max > max_date
                        or (
                            current_max == max_date
                            and f.stem.upper() == ticker_upper
                            and (latest_file is None or latest_file.stem.upper() != ticker_upper)
                        )
                    )
                ):
                    max_date = current_max
                    latest_file = f
            else:
                print(f"DEBUG: No 'Date' column in {f.name}, skipping for date-based check.")
        except Exception as e:
            print(f"DEBUG: Error reading {f.name}: {e}")
            continue

    if latest_file:
        print(f"DEBUG: Chose {latest_file.name} as latest file for {ticker_upper} (max date: {max_date})")
        return latest_file

    # Fallback: exact {TICKER}.csv if present, else newest mtime among candidates
    exact = base_path / f"{ticker_upper}.csv"
    if exact.exists() and exact in candidates:
        print(f"DEBUG: Fallback to exact name for {ticker_upper}: {exact.name}")
        return exact
    latest_file = max(candidates, key=lambda f: f.stat().st_mtime)
    print(f"DEBUG: Fallback to mtime for {ticker_upper}: {latest_file.name}")
    return latest_file

def load_stock_data(ticker, base_dir=DEFAULT_STOCKS_DIR):
    ticker_upper = ticker.upper()
    filepath = find_latest_stock_file(ticker, base_dir)
    
    if filepath and filepath.exists():
        df = pd.read_csv(filepath)
        
        # Robust Date parsing
        date_col = next((c for c in df.columns if "Date" in c), None)
        if date_col:
            df[date_col] = pd.to_datetime(df[date_col], errors='coerce')
            df = df.dropna(subset=[date_col])
            df = df.sort_values(date_col, ascending=True)
            if date_col != "Date":
                df = df.rename(columns={date_col: "Date"})
        
        # Robust Close/Last parsing (remove $ and ,)
        for col in ["Close/Last", "Close"]:
            if col in df.columns:
                df[col] = df[col].astype(str).str.replace("$", "", regex=False).str.replace(",", "", regex=False)
                df[col] = pd.to_numeric(df[col], errors='coerce')
                
        return df
    else:
        raise FileNotFoundError(f"Stock file not found for ticker: {ticker_upper} in {base_dir}")

def get_latest_price(ticker, base_dir=DEFAULT_STOCKS_DIR):
    """
    Get the most recent closing price for a ticker.
    Returns the price from the row with the latest date.
    """
    df = load_stock_data(ticker, base_dir=base_dir)
    
    # Ensure we have data
    if len(df) == 0:
        raise ValueError(f"No data found for {ticker}")
    
    # Sort by date to get most recent (should already be sorted by load_stock_data, but be safe)
    if "Date" in df.columns:
        df = df.sort_values("Date", ascending=True)
    
    # Get the last (most recent) row
    latest_row = df.iloc[-1]
    
    # Extract price from appropriate column
    if "Close/Last" in df.columns:
        price_raw = latest_row["Close/Last"]
        price = float(str(price_raw).replace("$", "").replace(",", "").strip())
    elif "Close" in df.columns:
        price_raw = latest_row["Close"]
        price = float(str(price_raw).replace("$", "").replace(",", "").strip()) if isinstance(price_raw, str) else float(price_raw)
    else:
        raise ValueError(f"No price column found in {ticker} data. Available: {df.columns.tolist()}")
    
    # Get the date for logging
    if "Date" in df.columns:
        latest_date = latest_row["Date"]
        print(f"Latest {ticker} price: ${price:.2f} (as of {latest_date})")
    else:
        print(f"Latest {ticker} price: ${price:.2f}")
    
    return price

def _parse_option_dir_date(name: str):
    """Parse option log folder names (e.g. 2026-05-26, 05_12_2026) into a comparable timestamp."""
    normalized = name.strip().replace("_", "-")
    for fmt in ("%Y-%m-%d", "%m-%d-%Y", "%Y%m%d"):
        parsed = pd.to_datetime(normalized, format=fmt, errors="coerce")
        if pd.notna(parsed):
            return parsed
    return pd.to_datetime(normalized, errors="coerce")


def _resolve_option_date_dir(ticker_dir: Path, as_of_stock_date=None) -> tuple[Path, pd.Timestamp | None]:
    """
    Pick the best option snapshot folder for a stock as-of date.
    Prefer the newest folder on or before as_of_stock_date; otherwise use the newest overall.
    """
    date_dirs = [d for d in ticker_dir.iterdir() if d.is_dir()]
    if not date_dirs:
        raise FileNotFoundError(f"No date directories found in {ticker_dir}.")

    parsed_dirs: list[tuple[Path, pd.Timestamp]] = []
    for d in date_dirs:
        ts = _parse_option_dir_date(d.name)
        if pd.notna(ts):
            parsed_dirs.append((d, ts.normalize()))

    if not parsed_dirs:
        fallback = max(date_dirs, key=lambda d: d.stat().st_mtime)
        return fallback, None

    if as_of_stock_date is not None:
        as_of = pd.to_datetime(as_of_stock_date).normalize()
        eligible = [(d, ts) for d, ts in parsed_dirs if ts <= as_of]
        if eligible:
            return max(eligible, key=lambda item: item[1])

    return max(parsed_dirs, key=lambda item: item[1])


def get_most_recent_option_date(ticker, base_dir=DEFAULT_OPTIONS_LOG, as_of_stock_date=None):
    ticker_lower = ticker.lower()
    ticker_dir = Path(base_dir) / ticker_lower

    date_dir, _ = _resolve_option_date_dir(ticker_dir, as_of_stock_date=as_of_stock_date)
    most_recent_date = date_dir.name
    print(f"Most recent date for {ticker_lower}: {most_recent_date}")
    return most_recent_date


def list_option_tickers(base_dir=DEFAULT_OPTIONS_LOG) -> list[str]:
    """Return tickers that have an option-log directory with at least one dated folder."""
    root = Path(base_dir)
    if not root.exists():
        return []
    out: list[str] = []
    for d in sorted(root.iterdir()):
        if not d.is_dir():
            continue
        if any(child.is_dir() for child in d.iterdir()):
            out.append(d.name.upper())
    return out


def list_option_snapshot_folders(
    ticker: str,
    base_dir=DEFAULT_OPTIONS_LOG,
) -> list[dict]:
    """
    List dated option snapshot folders for a ticker, oldest → newest.

    Each item: {folder, date (ISO or None), path}
    """
    ticker_lower = ticker.lower()
    ticker_dir = Path(base_dir) / ticker_lower
    if not ticker_dir.exists():
        raise FileNotFoundError(f"Option log dir not found: {ticker_dir}")

    items: list[tuple[pd.Timestamp | None, dict]] = []
    for d in ticker_dir.iterdir():
        if not d.is_dir():
            continue
        csv_path = _find_quotedata_csv(d, ticker_lower)
        if csv_path is None:
            continue
        ts = _parse_option_dir_date(d.name)
        iso = None
        sort_key = None
        if pd.notna(ts):
            ts = ts.normalize()
            iso = str(ts.date())
            sort_key = ts
        items.append(
            (
                sort_key,
                {
                    "folder": d.name,
                    "date": iso,
                    "path": str(csv_path),
                },
            )
        )

    # Dated folders first (chrono), then undated by folder name
    dated = sorted([(k, v) for k, v in items if k is not None], key=lambda x: x[0])
    undated = sorted([(k, v) for k, v in items if k is None], key=lambda x: x[1]["folder"])
    return [v for _, v in dated + undated]


def _find_quotedata_csv(date_dir: Path, ticker_lower: str) -> Path | None:
    """Prefer {ticker}_quotedata.csv; fall back to any *_quotedata.csv in the folder."""
    preferred = date_dir / f"{ticker_lower}_quotedata.csv"
    if preferred.exists():
        return preferred
    matches = sorted(date_dir.glob("*_quotedata.csv"))
    return matches[0] if matches else None


def resolve_option_quotedata_path(
    ticker: str,
    date: str | None = None,
    base_dir=DEFAULT_OPTIONS_LOG,
    as_of_stock_date=None,
) -> tuple[Path, str, pd.Timestamp | None]:
    """
    Resolve the quotedata CSV path for a ticker snapshot.

    Returns (filepath, folder_name, parsed_snapshot_date).
    """
    ticker_lower = ticker.lower()
    ticker_dir = Path(base_dir) / ticker_lower

    if date:
        date_dir = ticker_dir / date
        if not date_dir.exists():
            raise FileNotFoundError(f"Option snapshot folder not found: {date_dir}")
        snapshot_ts = _parse_option_dir_date(date)
        if pd.notna(snapshot_ts):
            snapshot_ts = snapshot_ts.normalize()
        else:
            snapshot_ts = None
    else:
        date_dir, snapshot_ts = _resolve_option_date_dir(ticker_dir, as_of_stock_date=as_of_stock_date)

    filepath = _find_quotedata_csv(date_dir, ticker_lower)
    if filepath is None or not filepath.exists():
        raise FileNotFoundError(
            f"Option chain file not found in {date_dir} "
            f"(expected {ticker_lower}_quotedata.csv)"
        )

    return filepath, date_dir.name, snapshot_ts


def read_option_quotedata_raw(
    ticker: str,
    date: str | None = None,
    base_dir=DEFAULT_OPTIONS_LOG,
    as_of_stock_date=None,
) -> tuple[str, str, pd.Timestamp | None]:
    """Read full quotedata CSV text (including header rows) for dashboard parsers."""
    filepath, folder, snapshot_ts = resolve_option_quotedata_path(
        ticker, date=date, base_dir=base_dir, as_of_stock_date=as_of_stock_date
    )
    text = filepath.read_text(encoding="utf-8", errors="replace")
    return text, folder, snapshot_ts


def load_option_chain_snapshot(
    ticker,
    date=None,
    base_dir=DEFAULT_OPTIONS_LOG,
    as_of_stock_date=None,
) -> tuple[pd.DataFrame, str, pd.Timestamp | None]:
    """Load quotedata CSV and return (dataframe, folder_name, parsed_snapshot_date)."""
    filepath, folder, snapshot_ts = resolve_option_quotedata_path(
        ticker, date=date, base_dir=base_dir, as_of_stock_date=as_of_stock_date
    )
    return pd.read_csv(filepath, skiprows=3), folder, snapshot_ts


def summarize_option_coverage(
    ticker,
    stock_date=None,
    base_dir=DEFAULT_OPTIONS_LOG,
) -> dict:
    """Report what expiration dates exist on disk vs a stock as-of date."""
    ticker_lower = ticker.lower()
    ticker_dir = Path(base_dir) / ticker_lower
    stock_ts = pd.to_datetime(stock_date).normalize() if stock_date is not None else None

    if not ticker_dir.exists():
        return {"ticker": ticker.upper(), "error": f"Missing option log dir: {ticker_dir}"}

    folders: list[tuple[str, pd.Timestamp]] = []
    for d in ticker_dir.iterdir():
        if d.is_dir():
            ts = _parse_option_dir_date(d.name)
            if pd.notna(ts):
                folders.append((d.name, ts.normalize()))
    folders.sort(key=lambda x: x[1])

    latest_folder = max(folders, key=lambda x: x[1])[0] if folders else None
    latest_ts = max(folders, key=lambda x: x[1])[1] if folders else None

    chosen_folder = latest_folder
    chosen_ts = latest_ts
    if stock_ts is not None and folders:
        eligible = [(n, ts) for n, ts in folders if ts <= stock_ts]
        if eligible:
            chosen_folder, chosen_ts = max(eligible, key=lambda x: x[1])

    expirations: list[str] = []
    quote_header_date = None
    if chosen_folder:
        fpath = ticker_dir / chosen_folder / f"{ticker_lower}_quotedata.csv"
        if fpath.exists():
            with fpath.open(encoding="utf-8", errors="replace") as fh:
                lines = [fh.readline().strip() for _ in range(2)]
            if len(lines) >= 2:
                quote_header_date = lines[1]
            df = pd.read_csv(fpath, skiprows=3)
            if "Expiration Date" in df.columns:
                expirations = sorted(
                    df["Expiration Date"].dropna().astype(str).str.strip().unique().tolist()
                )

    parsed_exps = [
        (e, pd.to_datetime(e, format="%a %b %d %Y", errors="coerce")) for e in expirations
    ]
    june_exps = [e for e, d in parsed_exps if pd.notna(d) and d.month == 6 and d.year == 2026]

    return {
        "ticker": ticker.upper(),
        "option_log_dir": str(ticker_dir),
        "folder_count": len(folders),
        "latest_folder": latest_folder,
        "latest_folder_date": str(latest_ts.date()) if latest_ts is not None else None,
        "chosen_folder": chosen_folder,
        "chosen_folder_date": str(chosen_ts.date()) if chosen_ts is not None else None,
        "quote_header_date": quote_header_date,
        "expirations_in_file": expirations,
        "june_2026_expirations": june_exps,
        "stock_date": str(stock_ts.date()) if stock_ts is not None else None,
        "folders_newer_than_chosen": [
            n for n, ts in folders if chosen_ts is not None and ts > chosen_ts
        ],
    }


def format_option_coverage_report(coverage: dict, window_end=None) -> str:
    lines = [
        f"{coverage.get('ticker', '?')}: option chain data on disk",
        f"  Log path: {coverage.get('option_log_dir')}",
        f"  Folders: {coverage.get('folder_count', 0)} | latest: {coverage.get('latest_folder')} ({coverage.get('latest_folder_date')})",
        f"  Using for load: {coverage.get('chosen_folder')} ({coverage.get('chosen_folder_date')})",
    ]
    if coverage.get("quote_header_date"):
        lines.append(f"  Quote export stamp: {coverage['quote_header_date']}")
    if coverage.get("stock_date"):
        lines.append(f"  Stock as-of: {coverage['stock_date']}")
    exps = coverage.get("expirations_in_file") or []
    lines.append(f"  Expirations in CSV ({len(exps)}): {', '.join(exps) if exps else '(none)'}")
    june = coverage.get("june_2026_expirations") or []
    if not june:
        lines.append("  June 2026 expirations in file: none")
    else:
        lines.append(f"  June 2026 expirations in file: {', '.join(june)}")
    newer = coverage.get("folders_newer_than_chosen") or []
    if newer:
        lines.append(f"  Note: folders newer than chosen exist: {newer}")
    elif coverage.get("stock_date") and coverage.get("chosen_folder_date"):
        if coverage["chosen_folder_date"] < coverage["stock_date"]:
            lines.append(
                "  Gap: latest option snapshot is older than stock date — "
                "re-export quotedata into a new dated folder under the log path."
            )
    if window_end is not None:
        lines.append(f"  Required expiration window ends: {window_end}")
    return "\n".join(lines)


def load_option_chain_data(ticker, date=None, base_dir=DEFAULT_OPTIONS_LOG, as_of_stock_date=None):
    df, _, _ = load_option_chain_snapshot(
        ticker, date=date, base_dir=base_dir, as_of_stock_date=as_of_stock_date
    )
    return df

def load_option_data(ticker, date=None, base_dir=DEFAULT_OPTIONS_LOG, as_of_stock_date=None):
    return load_option_chain_data(
        ticker, date=date, base_dir=base_dir, as_of_stock_date=as_of_stock_date
    )

if __name__ == "__main__":
    # Example usage:
    stock_df = load_stock_data("SPY")
    option_df = load_option_chain_data("spy")  # auto-discover most recent date
    most_recent_date = get_most_recent_option_date("spy")  # just print the date
