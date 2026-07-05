# 3dvolume.py Fix Notes

## Problem
The script was getting stuck during the **frame generation** phase, not the GIF creation phase. It would hang indefinitely when trying to save PNG frames using Plotly's `write_image()` function with kaleido on Windows.

## Root Cause Identified

### **Plotly's `write_image()` Hanging on Windows**
The primary issue is that Plotly's `fig.write_image()` function, which uses the `kaleido` library to export static images, frequently hangs on Windows systems. This is a known issue with kaleido, especially when:
- Processing many frames (252 in this case)
- Running on Windows
- Using certain Python/conda environments

The script would start generating frames but hang indefinitely on one of the early frames, with no error message or timeout.

## Two Solutions Provided

### Solution 1: **3dvolume_matplotlib.py** (RECOMMENDED)
A completely rewritten version using **matplotlib** instead of plotly. This is the most reliable solution for Windows.

**Advantages:**
- ✅ No dependency on kaleido (which causes the hanging)
- ✅ More reliable on Windows
- ✅ Faster frame generation
- ✅ Better control over styling and appearance
- ✅ Includes rotating camera angle for dynamic effect

**Usage:**
```bash
python 3dvolume_matplotlib.py --ticker SPY
```

**Speed up processing:**
```bash
# Generate every 5th frame instead of all frames
python 3dvolume_matplotlib.py --ticker SPY --skip-frames 5
```

### Solution 2: **3dvolume.py** (Updated with Timeout)
The original plotly version has been updated with timeout handling and better error recovery.

**New Features:**
- ⏱️ **Timeout mechanism**: Each frame has a 10-second timeout (configurable with `--frame-timeout`)
- 🔄 **Skip frames option**: Process every Nth frame to speed up generation
- 📊 **Better progress feedback**: Shows which frames are being saved
- ⚠️ **Early warning**: Suggests using matplotlib version if frames keep failing

**Usage:**
```bash
# With default 10-second timeout per frame
python 3dvolume.py --ticker SPY

# With faster timeout and skip every other frame
python 3dvolume.py --ticker SPY --frame-timeout 5 --skip-frames 2
```

## Technical Details

### What Changed in 3dvolume.py

1. **Added Threading-Based Timeout:**
```python
def save_frame():
    nonlocal frame_save_error
    try:
        fig.write_image(str(abs_frame_path), engine=engine, width=1200, height=800)
    except Exception as e:
        frame_save_error = e

save_thread = threading.Thread(target=save_frame)
save_thread.daemon = True
save_thread.start()
save_thread.join(timeout=frame_timeout)

if save_thread.is_alive():
    print(f"  Warning: Frame {frame_idx} timed out after {frame_timeout}s")
    continue
```

2. **Added Skip Frames Feature:**
```python
frames_to_save = list(range(1, total_frames + 1, skip_frames))
# If skip_frames=5, only processes frames 1, 6, 11, 16, etc.
```

3. **Better Error Messages:**
- Shows which engine (kaleido/orca) is being used
- Displays file sizes for saved frames
- Suggests matplotlib version if plotly keeps failing

### What's Different in 3dvolume_matplotlib.py

1. **Uses matplotlib's 3D plotting:**
```python
from mpl_toolkits.mplot3d import Axes3D
fig = plt.figure(figsize=(12, 8))
ax = fig.add_subplot(111, projection='3d')
```

2. **Direct PNG saving (no kaleido needed):**
```python
plt.savefig(str(frame_path.absolute()), dpi=100, bbox_inches='tight')
```

3. **Rotating camera angle:**
```python
angle = 45 + (i / total_frames) * 360
ax.view_init(elev=20, azim=angle)
```

## Recommendations

1. **First try the matplotlib version:**
   ```bash
   python 3dvolume_matplotlib.py --ticker SPY --skip-frames 3
   ```
   This will generate every 3rd frame (84 frames instead of 252), making it much faster.

2. **If you need plotly's specific styling**, use the updated version with timeouts:
   ```bash
   python 3dvolume.py --ticker SPY --skip-frames 3 --frame-timeout 5
   ```

3. **For production use**, consider:
   - Using `--skip-frames 5` or higher to reduce processing time
   - Processing during off-hours if generating many tickers
   - Using the matplotlib version for batch processing

## Testing

Test with a single ticker first:
```bash
# Matplotlib version (recommended)
python 3dvolume_matplotlib.py --ticker SPY --skip-frames 5

# Plotly version (if you prefer plotly's look)
python 3dvolume.py --ticker SPY --skip-frames 5 --frame-timeout 5
```

Expected output location:
- Frames: `output/3dspheres/SPY/frames/`
- GIF: `output/3dspheres/SPY/SPY_3dvolume_animated.gif`

## Additional Notes

- The matplotlib version uses a dark theme by default for a premium look
- Both versions support the same command-line arguments
- The GIF creation part (using imageio) works reliably in both versions
- Frame timeout only applies to the plotly version (matplotlib doesn't need it)

