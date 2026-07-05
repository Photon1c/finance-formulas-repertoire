"""
3D Volume Visualization - Plotly Version
Creates an animated 3D visualization of stock price, volume, and time using Plotly.

NOTE: This version requires 'kaleido' or 'orca' for image export and may have stability issues on Windows.
For a more reliable experience on Windows, use '3dvolume_matplotlib.py' instead.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import List, Optional
import threading
import time

import pandas as pd
import plotly.graph_objects as go
import imageio
import os

import data_loader


# -----------------------------
# Configuration
# -----------------------------
SCRIPT_DIR = Path(__file__).parent
TICKERS_JSON = SCRIPT_DIR.parent.parent / "tickers.json"
OUTPUT_DIR = SCRIPT_DIR / "output" / "3dspheres"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def load_tickers() -> List[str]:
    """Load ticker symbols from shared JSON file."""
    if not TICKERS_JSON.exists():
        raise FileNotFoundError(f"Tickers file not found: {TICKERS_JSON}")
    
    with open(TICKERS_JSON, "r", encoding="utf-8") as f:
        data = json.load(f)
    
    # Extract just the ticker symbols (first element of each [symbol, type] pair)
    return [ticker[0] for ticker in data["tickers"]]


def get_stock_data(ticker: str, min_periods: int = 30) -> pd.DataFrame:
    """
    Retrieve historical stock data for the specified ticker using data_loader.
    
    Args:
        ticker: Stock ticker symbol
        min_periods: Minimum number of periods required
    
    Returns:
        DataFrame with Date as index and Close/Last/Close and Volume columns
    """
    try:
        df = data_loader.load_stock_data(ticker)
        
        # Get close price column
        if "Close/Last" in df.columns:
            price_col = "Close/Last"
        elif "Close" in df.columns:
            price_col = "Close"
        else:
            raise ValueError(f"No price column found for {ticker}. Available columns: {df.columns.tolist()}")
        
        # Ensure Date column exists
        if "Date" not in df.columns:
            raise ValueError(f"No Date column found for {ticker}")
        
        # Ensure Volume column exists
        if "Volume" not in df.columns:
            raise ValueError(f"No Volume column found for {ticker}")
        
        # Set Date as index
        df = df.set_index("Date")
        
        # Extract and validate required columns
        data = pd.DataFrame({
            'Close': pd.to_numeric(df[price_col], errors='coerce'),
            'Volume': pd.to_numeric(df['Volume'], errors='coerce')
        }).dropna()
        
        if len(data) < min_periods:
            raise ValueError(f"{ticker} has only {len(data)} periods (need {min_periods})")
        
        print(f"[OK] Loaded {ticker}: {len(data)} periods")
        print(f"  Date range: {data.index.min()} to {data.index.max()}")
        
        return data
        
    except Exception as e:
        raise ValueError(f"Error loading {ticker}: {e}")


def create_animated_gif(
    data: pd.DataFrame,
    ticker: str,
    output_dir: Path,
    duration: float = 0.1,
    skip_frames: int = 1,
    frame_timeout: int = 10
) -> Path:
    """
    Create a simplified animated 3D chart and save it as a GIF.
    
    Args:
        data: DataFrame with Date index, Close and Volume columns
        ticker: Stock ticker symbol (for naming output file)
        output_dir: Directory to save output files
        duration: Duration per frame in seconds
        skip_frames: Only save every Nth frame (1 = all frames, 2 = every other frame, etc.)
        frame_timeout: Maximum seconds to wait for each frame to save (default: 10)
    
    Returns:
        Path to the created GIF file
    """
    prices = data['Close'].reset_index(drop=True)  # Reset index for safe positional access
    volumes = data['Volume'].reset_index(drop=True)  # Reset index for safe positional access
    time_stamps = data.index

    # Normalize for visualization - use volume for both size and color
    if volumes.max() > 0:
        # Normalize volumes for sphere sizes
        sphere_sizes = volumes / volumes.max()
    else:
        # Fallback if max is zero
        sphere_sizes = pd.Series([1.0] * len(volumes))

    # Create frames directory
    frames_path = output_dir / "frames"
    frames_path.mkdir(parents=True, exist_ok=True)
    print(f"Frames will be saved to: {frames_path}")

    # Generate frames and save them
    total_frames = len(prices)
    frames_to_save = list(range(1, total_frames + 1, skip_frames))
    print(f"Generating {len(frames_to_save)} frames (skipping every {skip_frames}, total data points: {total_frames})...")
    saved_frames = []
    engines_to_try = ["kaleido", "orca"]
    
    for frame_idx, data_point_idx in enumerate(frames_to_save, 1):
        fig = go.Figure()
        fig.add_trace(go.Scatter3d(
            x=list(range(data_point_idx)),  # Time index
            y=prices.iloc[:data_point_idx],
            z=volumes.iloc[:data_point_idx],
            mode='markers',
            marker=dict(
                size=sphere_sizes.iloc[:data_point_idx] * 50,
                color=volumes.iloc[:data_point_idx],
                colorscale='Viridis',
                opacity=0.8,
                showscale=True,
                colorbar=dict(title="Volume")
            )
        ))
        fig.update_layout(
            scene=dict(
                xaxis_title="Time Index",
                yaxis_title="Price",
                zaxis_title="Volume",
                camera=dict(
                    eye=dict(x=1.5, y=1.5, z=1.5)
                )
            ),
            title=f"{ticker} 3D Volume Visualization (Day {data_point_idx}/{total_frames})",
            width=1200,
            height=800
        )
        
        frame_path = frames_path / f"frame_{frame_idx:03d}.png"
        frame_saved = False
        
        # Try different engines for image export
        for engine in engines_to_try:
            try:
                # Use absolute path to avoid any path resolution issues
                abs_frame_path = frame_path.absolute()
                fig.write_image(str(abs_frame_path), engine=engine, width=1200, height=800)
                
                # Verify the file was actually created
                if frame_path.exists() and frame_path.stat().st_size > 0:
                    saved_frames.append(frame_path)
                    frame_saved = True
                    if (i % 10 == 0) or (i == len(prices)):
                        print(f"  Saved frame {i}/{len(prices)}: {frame_path.name} (using {engine}, {frame_path.stat().st_size / 1024:.1f} KB)")
                    break
            except Exception as e:
                if engine == engines_to_try[-1]:  # Last engine failed
                    print(f"  Error saving frame {i} with all engines: {e}")
                    print(f"    Tried engines: {', '.join(engines_to_try)}")
                    print(f"    Install kaleido: pip install kaleido")
                    print(f"    Or install orca: conda install -c plotly plotly-orca")
                continue
        
        if not frame_saved:
            print(f"  Warning: Could not save frame {frame_idx}, skipping...")
            # If we're failing repeatedly, suggest using matplotlib version
            if frame_idx <= 5 and len(saved_frames) == 0:
                print(f"\n  ⚠️  SUGGESTION: If frames keep failing, try using 3dvolume_matplotlib.py instead")
                print(f"     It uses matplotlib which is more reliable on Windows.")

    # Check if we have any frames saved
    if not saved_frames:
        raise RuntimeError(f"No frames were successfully saved for {ticker}. Check that kaleido or orca is installed.")

    # Create GIF
    gif_path = output_dir / f"{ticker}_3dvolume_animated.gif"
    print(f"\nCreating GIF from {len(saved_frames)} frames at: {gif_path}")
    print(f"  Output directory: {output_dir}")
    print(f"  Full GIF path: {gif_path.absolute()}")

    try:
        # Use explicit writer instead of context manager to avoid hanging
        writer = imageio.get_writer(str(gif_path.absolute()), mode="I", duration=duration, loop=0)
        
        try:
            for idx, frame_path in enumerate(saved_frames, 1):
                if frame_path.exists():
                    img = imageio.imread(str(frame_path.absolute()))
                    writer.append_data(img)
                    if idx % 10 == 0 or idx == len(saved_frames):
                        print(f"  Added frame {idx}/{len(saved_frames)} to GIF")
                else:
                    print(f"  Warning: Frame not found: {frame_path}")
            
            # Explicitly close the writer to ensure file is written
            print(f"  Closing GIF writer...")
            writer.close()
            print(f"  Writer closed successfully")
            
        except Exception as e:
            # Make sure to close writer even if there's an error
            try:
                writer.close()
            except:
                pass
            raise e
        
        # Verify the file was created
        if gif_path.exists() and gif_path.stat().st_size > 0:
            print(f"[OK] GIF successfully created: {gif_path} ({gif_path.stat().st_size / 1024:.1f} KB)")
        else:
            raise RuntimeError(f"GIF file was not created or is empty: {gif_path}")
            
    except Exception as e:
        raise RuntimeError(f"Error creating GIF: {e}")

    return gif_path


def main(
    ticker: Optional[str] = None,
    tickers: Optional[List[str]] = None,
    output_dir: Optional[Path] = None,
    duration: float = 0.1,
    min_periods: int = 30,
    skip_frames: int = 1,
    frame_timeout: int = 10
) -> None:
    """
    Main function to create 3D volume visualizations.
    
    Args:
        ticker: Single ticker symbol to visualize
        tickers: List of ticker symbols to visualize
        output_dir: Output directory for GIF files
        duration: Duration per frame in seconds
        min_periods: Minimum number of periods required per ticker
        skip_frames: Only save every Nth frame (1 = all frames, 2 = every other frame, etc.)
        frame_timeout: Maximum seconds to wait for each frame to save
    """
    if output_dir is None:
        output_dir = OUTPUT_DIR
    
    # Determine which tickers to process
    if ticker:
        tickers_to_process = [ticker]
    elif tickers:
        tickers_to_process = tickers
    else:
        # Load from tickers.json
        tickers_to_process = load_tickers()
        print(f"Loaded {len(tickers_to_process)} tickers from {TICKERS_JSON}")
    
    print(f"\nProcessing {len(tickers_to_process)} ticker(s)...")
    
    # Process each ticker
    successful = []
    failed = []
    
    for ticker_symbol in tickers_to_process:
        try:
            print(f"\n{'='*70}")
            print(f"Processing {ticker_symbol}...")
            print('='*70)
            
            # Create ticker-specific output directory
            ticker_output_dir = output_dir / ticker_symbol
            ticker_output_dir.mkdir(parents=True, exist_ok=True)
            
            # Load data
            data = get_stock_data(ticker_symbol, min_periods=min_periods)
            
            # Create animated GIF
            gif_path = create_animated_gif(
                data, ticker_symbol, ticker_output_dir, duration=duration,
                skip_frames=skip_frames, frame_timeout=frame_timeout
            )
            
            successful.append((ticker_symbol, gif_path))
            
        except Exception as e:
            print(f"[ERROR] Failed to process {ticker_symbol}: {e}")
            failed.append(ticker_symbol)
            continue
    
    # Print summary
    print(f"\n{'='*70}")
    print("SUMMARY")
    print('='*70)
    print(f"Successfully processed: {len(successful)} ticker(s)")
    for ticker_symbol, gif_path in successful:
        print(f"  [OK] {ticker_symbol}: {gif_path}")
    
    if failed:
        print(f"\nFailed: {len(failed)} ticker(s)")
        for ticker_symbol in failed:
            print(f"  [FAIL] {ticker_symbol}")
    print('='*70)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Create animated 3D volume visualizations for stock data"
    )
    parser.add_argument(
        "--ticker", type=str,
        help="Single ticker symbol to visualize (mutually exclusive with --tickers)"
    )
    parser.add_argument(
        "--tickers", nargs="+",
        help="List of ticker symbols to visualize (mutually exclusive with --ticker)"
    )
    parser.add_argument(
        "--output-dir", type=str,
        help=f"Output directory base for ticker folders (default: {OUTPUT_DIR})"
    )
    parser.add_argument(
        "--duration", type=float, default=0.1,
        help="Duration per frame in seconds (default: 0.1)"
    )
    parser.add_argument(
        "--min-periods", type=int, default=30,
        help="Minimum number of periods required per ticker (default: 30)"
    )
    parser.add_argument(
        "--skip-frames", type=int, default=1,
        help="Only save every Nth frame (1=all, 2=every other, etc.) to speed up processing (default: 1)"
    )
    parser.add_argument(
        "--frame-timeout", type=int, default=10,
        help="Maximum seconds to wait for each frame to save before timing out (default: 10)"
    )
    
    args = parser.parse_args()
    
    # Validate arguments
    if args.ticker and args.tickers:
        parser.error("--ticker and --tickers are mutually exclusive")
    
    output_dir = Path(args.output_dir) if args.output_dir else None
    
    main(
        ticker=args.ticker,
        tickers=args.tickers,
        output_dir=output_dir,
        duration=args.duration,
        min_periods=args.min_periods,
        skip_frames=args.skip_frames,
        frame_timeout=args.frame_timeout
    )