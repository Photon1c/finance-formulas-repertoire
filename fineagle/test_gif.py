"""
Quick test to verify GIF frames are different
"""
import imageio.v2 as imageio
from pathlib import Path
import numpy as np

gif_path = Path("output/3dspheres/SPY/SPY_3dvolume_animated.gif")

# Read the GIF
frames = imageio.mimread(str(gif_path))

print(f"Total frames in GIF: {len(frames)}")
print(f"Frame shapes:")

# Check first 10 frames
for i in range(min(10, len(frames))):
    frame = frames[i]
    print(f"  Frame {i+1}: shape={frame.shape}, dtype={frame.dtype}")

# Check if frames are identical
if len(frames) > 1:
    frame1 = frames[0]
    frame2 = frames[1]
    frame_mid = frames[len(frames)//2]
    frame_last = frames[-1]
    
    identical_1_2 = np.array_equal(frame1, frame2)
    identical_1_mid = np.array_equal(frame1, frame_mid)
    identical_1_last = np.array_equal(frame1, frame_last)
    
    print(f"\nFrame comparison:")
    print(f"  Frame 1 == Frame 2: {identical_1_2}")
    print(f"  Frame 1 == Frame {len(frames)//2}: {identical_1_mid}")
    print(f"  Frame 1 == Frame {len(frames)}: {identical_1_last}")
    
    # Calculate difference
    diff_1_2 = np.abs(frame1.astype(int) - frame2.astype(int)).sum()
    diff_1_last = np.abs(frame1.astype(int) - frame_last.astype(int)).sum()
    
    print(f"\nPixel differences:")
    print(f"  Frame 1 vs Frame 2: {diff_1_2:,} total pixel difference")
    print(f"  Frame 1 vs Frame {len(frames)}: {diff_1_last:,} total pixel difference")
    
    if identical_1_2 and identical_1_last:
        print("\n⚠️ WARNING: All frames appear to be identical!")
    else:
        print("\n✓ Frames are different - GIF should animate correctly")
        
# Check GIF metadata
print(f"\nGIF file size: {gif_path.stat().st_size / 1024:.1f} KB")

# Try to read GIF metadata
try:
    reader = imageio.get_reader(str(gif_path))
    meta = reader.get_meta_data()
    print(f"GIF duration per frame: {meta.get('duration', 'unknown')} ms")
    print(f"GIF loop count: {meta.get('loop', 'unknown')}")
except Exception as e:
    print(f"Could not read GIF metadata: {e}")
