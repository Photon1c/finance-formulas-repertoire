"""
3D Volume Visualization - Matplotlib Version
Creates an animated 3D visualization of stock price, volume, and time using matplotlib.

This version uses matplotlib instead of plotly to avoid kaleido hanging issues on Windows.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import List, Optional

import pandas as pd
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d import Axes3D
import numpy as np
import imageio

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
        })
        
        # Ensure index is Datetime
        data.index = pd.to_datetime(data.index, errors='coerce')
        data = data.dropna()
        data = data.sort_index()
        
        if len(data) < min_periods:
            raise ValueError(f"{ticker} has only {len(data)} periods (need {min_periods})")
        
        print(f"[OK] Loaded {ticker}: {len(data)} periods")
        print(f"  Date range: {data.index.min()} to {data.index.max()}")
        
        return data
        
    except Exception as e:
        raise ValueError(f"Error loading {ticker}: {e}")


def create_html_viewer(ticker: str, output_dir: Path, gif_path: Path, num_frames: int) -> Path:
    """Create a rich HTML viewer with slider control."""
    html_path = output_dir / f"{ticker}_viewer.html"
    
    html_content = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{ticker} 3D Volume Interactive</title>
    <style>
        body {{
            margin: 0;
            padding: 20px;
            background: #0d1117;
            color: #c9d1d9;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
            display: flex;
            flex-direction: column;
            align-items: center;
            min-height: 100vh;
        }}
        h1 {{
            margin-bottom: 20px;
            color: #58a6ff;
            font-weight: 300;
        }}
        .container {{
            background: #161b22;
            padding: 20px;
            border-radius: 12px;
            box-shadow: 0 8px 32px rgba(0,0,0,0.4);
            max-width: 1200px;
            width: 95%;
            display: flex;
            flex-direction: column;
            align-items: center;
        }}
        .view-port {{
            position: relative;
            margin-bottom: 20px;
            border: 1px solid #30363d;
            border-radius: 8px;
            overflow: hidden;
            box-shadow: 0 0 20px rgba(0,0,0,0.5);
        }}
        img {{
            max-width: 100%;
            height: auto;
            display: block;
            min-height: 400px;
        }}
        .controls {{
            width: 100%;
            display: flex;
            flex-direction: column;
            gap: 15px;
            padding: 10px;
            background: #0d1117;
            border-radius: 8px;
            border: 1px solid #30363d;
        }}
        .slider-container {{
            display: flex;
            align-items: center;
            gap: 15px;
        }}
        input[type=range] {{
            flex-grow: 1;
            height: 6px;
            background: #30363d;
            border-radius: 3px;
            outline: none;
            -webkit-appearance: none;
        }}
        input[type=range]::-webkit-slider-thumb {{
            -webkit-appearance: none;
            width: 18px;
            height: 18px;
            background: #58a6ff;
            border-radius: 50%;
            cursor: pointer;
            transition: background .15s ease-in-out;
        }}
        input[type=range]::-webkit-slider-thumb:hover {{
            background: #79c0ff;
        }}
        .btn-group {{
            display: flex;
            gap: 10px;
            justify-content: center;
        }}
        button {{
            padding: 8px 16px;
            background: #238636;
            color: white;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            font-weight: 600;
            transition: all 0.2s;
        }}
        button:hover {{
            background: #2ea043;
        }}
        button.secondary {{
            background: #30363d;
        }}
        button.secondary:hover {{
            background: #3fb950;
        }}
        .stats {{
            display: flex;
            justify-content: space-between;
            width: 100%;
            font-size: 0.9em;
            color: #8b949e;
            margin-top: 5px;
        }}
        .mode-switch {{
             display: flex;
             align-items: center;
             gap: 10px;
             margin-bottom: 10px;
        }}
        .loading {{
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            color: #58a6ff;
            pointer-events: none;
            opacity: 0;
            transition: opacity 0.2s;
        }}
    </style>
</head>
<body>
    <h1>{ticker} 3D Volume Explorer</h1>
    
    <div class="container">
        
        <div class="mode-switch">
             <label><input type="radio" name="mode" value="interactive" checked onchange="setMode('interactive')"> Interactive (Slider)</label>
             <label><input type="radio" name="mode" value="gif" onchange="setMode('gif')"> GIF (Loop)</label>
        </div>

        <div class="view-port">
            <div id="loading" class="loading">Loading...</div>
            <img id="displayImage" src="frames/frame_001.png" alt="Visualization">
        </div>

        <div class="controls" id="interactiveControls">
            <div class="slider-container">
                <span id="frameCounter">1</span>
                <input type="range" id="frameSlider" min="1" max="{num_frames}" value="1">
                <span>{num_frames}</span>
            </div>
            
            <div class="btn-group">
                <button id="playPauseBtn" onclick="togglePlay()">Pause</button>
                <button class="secondary" onclick="changeSpeed(0.5)">0.5x</button>
                <button class="secondary" onclick="changeSpeed(1.0)">1x</button>
                <button class="secondary" onclick="changeSpeed(2.0)">2x</button>
            </div>
            <div class="stats">
                <span>Date: <span id="dateDisplay">--</span></span>
                <span>Values accumulating...</span>
            </div>
        </div>
    </div>

    <script>
        const totalFrames = {num_frames};
        const gifPath = "{gif_path.name}";
        let isPlaying = true;
        let currentFrame = 1;
        let speed = 100; // ms per frame
        let intervalId = null;
        let mode = 'interactive';

        // Preload generic generic frames logic
        // To save bandwidth, we rely on browser cache mostly, but could preload.
        
        const imgElement = document.getElementById('displayImage');
        const slider = document.getElementById('frameSlider');
        const counter = document.getElementById('frameCounter');
        const playBtn = document.getElementById('playPauseBtn');
        const controls = document.getElementById('interactiveControls');

        function setMode(newMode) {{
            mode = newMode;
            if (mode === 'gif') {{
                stopAnimation();
                imgElement.src = gifPath;
                controls.style.opacity = '0.5';
                controls.style.pointerEvents = 'none';
            }} else {{
                controls.style.opacity = '1';
                controls.style.pointerEvents = 'all';
                updateFrame(currentFrame);
                startAnimation();
            }}
        }}

        function getFramePath(num) {{
            const pad = num.toString().padStart(3, '0');
            return `frames/frame_${{pad}}.png`;
        }}

        function updateFrame(num) {{
            currentFrame = parseInt(num);
            if (currentFrame > totalFrames) currentFrame = 1;
            if (currentFrame < 1) currentFrame = totalFrames;
            
            imgElement.src = getFramePath(currentFrame);
            slider.value = currentFrame;
            counter.innerText = currentFrame;
        }}

        function nextFrame() {{
            updateFrame(currentFrame + 1);
        }}

        function startAnimation() {{
            if (intervalId) clearInterval(intervalId);
            intervalId = setInterval(nextFrame, speed);
            playBtn.innerText = "Pause";
            playBtn.style.background = "#d29922"; // Yellow/Orange for pause
            isPlaying = true;
        }}

        function stopAnimation() {{
            if (intervalId) clearInterval(intervalId);
            playBtn.innerText = "Play";
            playBtn.style.background = "#238636"; // Green for play
            isPlaying = false;
        }}

        function togglePlay() {{
            if (isPlaying) stopAnimation();
            else startAnimation();
        }}

        function changeSpeed(multiplier) {{
            speed = 100 / multiplier;
            if (isPlaying) startAnimation();
        }}

        // Slider events
        slider.addEventListener('input', (e) => {{
            stopAnimation();
            updateFrame(e.target.value);
        }});

        // Keyboard controls
        document.addEventListener('keydown', (e) => {{
            if (mode !== 'interactive') return;
            if (e.key === 'ArrowRight') {{
                stopAnimation();
                updateFrame(currentFrame + 1);
            }} else if (e.key === 'ArrowLeft') {{
                stopAnimation();
                updateFrame(currentFrame - 1);
            }} else if (e.key === ' ') {{
                e.preventDefault();
                togglePlay();
            }}
        }});

        // Init
        startAnimation();

    </script>
</body>
</html>
"""
    with open(html_path, 'w', encoding='utf-8') as f:
        f.write(html_content)
    
    print(f"[OK] HTML viewer created: {html_path}")
    print(f"     Open this file to view interactive slider & animation!")
    return html_path


def stitch_existing_frames(
    ticker: str,
    output_dir: Path,
    duration: float = 0.1
) -> Path:
    """
    Create a GIF from existing frame files without regenerating them.
    
    Args:
        ticker: Stock ticker symbol (for naming output file)
        output_dir: Directory containing the frames folder
        duration: Duration per frame in seconds
    
    Returns:
        Path to the created GIF file
    """
    frames_path = output_dir / "frames"
    
    if not frames_path.exists():
        raise FileNotFoundError(f"Frames directory not found: {frames_path}")
    
    # Get all frame files
    frame_files = sorted(frames_path.glob("frame_*.png"))
    
    if not frame_files:
        raise FileNotFoundError(f"No frame files found in {frames_path}")
    
    print(f"Found {len(frame_files)} existing frames in: {frames_path}")
    
    # Create GIF
    gif_path = output_dir / f"{ticker}_3dvolume_animated.gif"
    print(f"\nStitching {len(frame_files)} frames into GIF at: {gif_path}")
    print(f"  Output directory: {output_dir}")
    print(f"  Full GIF path: {gif_path.absolute()}")

    try:
        # Use explicit writer instead of context manager to avoid hanging
        writer = imageio.get_writer(str(gif_path.absolute()), mode="I", duration=duration, loop=0)
        
        try:
            for idx, frame_path in enumerate(frame_files, 1):
                if frame_path.exists():
                    img = imageio.imread(str(frame_path.absolute()))
                    writer.append_data(img)
                    if idx % 10 == 0 or idx == len(frame_files):
                        print(f"  Added frame {idx}/{len(frame_files)} to GIF")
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
    
    except Exception as e:
        raise RuntimeError(f"Error creating GIF: {e}")
    
    # Create HTML viewer
    create_html_viewer(ticker, output_dir, gif_path, len(frame_files))

    return gif_path


def create_animated_gif(
    data: pd.DataFrame,
    ticker: str,
    output_dir: Path,
    duration: float = 0.1,
    skip_frames: int = 1
) -> Path:
    """
    Create an animated 3D chart using matplotlib and save it as a GIF.
    
    Args:
        data: DataFrame with Date index, Close and Volume columns
        ticker: Stock ticker symbol (for naming output file)
        output_dir: Directory to save output files
        duration: Duration per frame in seconds
        skip_frames: Only save every Nth frame (1 = all frames, 2 = every other frame, etc.)
    
    Returns:
        Path to the created GIF file
    """
    prices = data['Close'].reset_index(drop=True)
    volumes = data['Volume'].reset_index(drop=True)
    time_stamps = data.index

    # Normalize for visualization
    if prices.max() > 0 and volumes.max() > 0:
        # Normalize volumes for better visualization
        norm_volumes = (volumes - volumes.min()) / (volumes.max() - volumes.min())
        sphere_sizes = 50 + norm_volumes * 200  # Size between 50 and 250
    else:
        sphere_sizes = pd.Series([100.0] * len(prices))

    # Create frames directory
    frames_path = output_dir / "frames"
    frames_path.mkdir(parents=True, exist_ok=True)
    print(f"Frames will be saved to: {frames_path}")

    # Set up the figure style
    plt.style.use('dark_background')
    
    # Generate frames
    total_frames = len(prices)
    frames_to_save = list(range(1, total_frames + 1, skip_frames))
    print(f"Generating {len(frames_to_save)} frames (skipping every {skip_frames})...")
    
    saved_frames = []
    
    for frame_idx, data_point_idx in enumerate(frames_to_save, 1):
        # Create figure
        fig = plt.figure(figsize=(12, 8), facecolor='#0a0a0a')
        ax = fig.add_subplot(111, projection='3d', facecolor='#0a0a0a')
        
        # Plot data up to current data point (not frame index!)
        scatter = ax.scatter(
            list(range(data_point_idx)),
            prices.iloc[:data_point_idx],
            volumes.iloc[:data_point_idx],
            c=volumes.iloc[:data_point_idx],
            s=sphere_sizes.iloc[:data_point_idx],
            cmap='viridis',
            alpha=0.8,
            edgecolors='white',
            linewidth=0.5
        )
        
        # Custom X-axis ticks (Dates)
        # Select 6 evenly spaced ticks
        n_ticks = 6
        tick_indices = np.linspace(0, total_frames-1, n_ticks, dtype=int)
        tick_labels = []
        for idx in tick_indices:
            try:
                ts = time_stamps[idx]
                if pd.notna(ts):
                    tick_labels.append(ts.strftime('%Y-%m-%d'))
                else:
                    tick_labels.append(str(idx))
            except:
                tick_labels.append(str(idx))
                
        ax.set_xticks(tick_indices)
        ax.set_xticklabels(tick_labels, rotation=20, ha='right')

        # Customize the plot
        ax.set_xlabel('Date', color='white', fontsize=10, labelpad=10)
        ax.set_ylabel('Price ($)', color='white', fontsize=10)
        ax.set_zlabel('Volume', color='white', fontsize=10)
        
        # Use simple date string for title if available
        try:
            current_date = time_stamps[data_point_idx-1].strftime('%Y-%m-%d')
            title_text = f'{ticker} 3D Volume (Day {data_point_idx}/{total_frames})\n{current_date}'
        except:
            title_text = f'{ticker} 3D Volume (Day {data_point_idx}/{total_frames})'
            
        ax.set_title(title_text, color='white', fontsize=14, pad=20)
        
        # Set axis limits to keep scale consistent
        ax.set_xlim(0, total_frames)
        ax.set_ylim(prices.min() * 0.95, prices.max() * 1.05)
        ax.set_zlim(volumes.min() * 0.95, volumes.max() * 1.05)
        
        # Customize tick colors
        ax.tick_params(colors='white', labelsize=8)
        
        # Add colorbar
        cbar = plt.colorbar(scatter, ax=ax, pad=0.1, shrink=0.8)
        cbar.set_label('Volume', color='white', fontsize=10)
        cbar.ax.tick_params(colors='white', labelsize=8)
        
        # Set viewing angle (rotate over time for dynamic effect)
        angle = 45 + (data_point_idx / total_frames) * 360
        ax.view_init(elev=20, azim=angle)
        
        # Grid styling
        ax.grid(True, alpha=0.3, color='gray')
        ax.xaxis.pane.fill = False
        ax.yaxis.pane.fill = False
        ax.zaxis.pane.fill = False
        
        # Save frame
        frame_path = frames_path / f"frame_{frame_idx:03d}.png"
        try:
            plt.savefig(
                str(frame_path.absolute()),
                dpi=100,
                bbox_inches='tight',
                facecolor='#0a0a0a',
                edgecolor='none'
            )
            plt.close(fig)
            
            if frame_path.exists() and frame_path.stat().st_size > 0:
                saved_frames.append(frame_path)
                if (frame_idx % 10 == 0) or (frame_idx == len(frames_to_save)):
                    print(f"  Saved frame {frame_idx}/{len(frames_to_save)}: {frame_path.name} ({frame_path.stat().st_size / 1024:.1f} KB)")
            else:
                print(f"  Warning: Frame {frame_idx} was not saved properly")
                
        except Exception as e:
            print(f"  Error saving frame {frame_idx}: {e}")
            plt.close(fig)
            continue

    # Check if we have any frames saved
    if not saved_frames:
        raise RuntimeError(f"No frames were successfully saved for {ticker}.")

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
    
    # Create HTML viewer
    create_html_viewer(ticker, output_dir, gif_path, len(saved_frames))

    return gif_path


def main(
    ticker: Optional[str] = None,
    tickers: Optional[List[str]] = None,
    output_dir: Optional[Path] = None,
    duration: float = 0.1,
    min_periods: int = 30,
    skip_frames: int = 1,
    stitch: bool = False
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
        stitch: If True, stitch existing frames instead of generating new ones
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
            
            if stitch:
                # Stitch existing frames
                gif_path = stitch_existing_frames(
                    ticker_symbol, ticker_output_dir, duration=duration
                )
            else:
                # Load data
                data = get_stock_data(ticker_symbol, min_periods=min_periods)
                
                # Create animated GIF
                gif_path = create_animated_gif(
                    data, ticker_symbol, ticker_output_dir, duration=duration, skip_frames=skip_frames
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
        description="Create animated 3D volume visualizations for stock data using matplotlib"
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
        "--stitch", action="store_true",
        help="Stitch existing frames into a GIF without regenerating them"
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
        stitch=args.stitch
    )
