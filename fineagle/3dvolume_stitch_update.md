# Update: Added --stitch Flag

I've added the `--stitch` flag to `3dvolume_matplotlib.py` as requested. This allows you to quickly create a GIF from existing frames without regenerating all the images.

## Usage

```bash
# Stitch existing frames for SPY
python 3dvolume_matplotlib.py --ticker SPY --stitch
```

## How it works
1. It looks for existing `.png` frames in the `output/3dspheres/{TICKER}/frames` directory.
2. It orders them by filename (frame_001.png, frame_002.png, etc.).
3. It creates the animated GIF and the HTML viewer.
4. It skips the expensive data loading and plotting steps.

## Benefits
- **Super fast:** Takes seconds instead of minutes.
- **Safe:** Reuses your existing work.
- **Flexible:** You can regenerate the GIF with different durations without regenerating frames:
  ```bash
  # Create a slower animation from existing frames
  python 3dvolume_matplotlib.py --ticker SPY --stitch --duration 0.2
  ```
