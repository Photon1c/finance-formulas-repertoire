"""
Diagnostic script to check individual PNG frames
"""
from PIL import Image
from pathlib import Path
import matplotlib.pyplot as plt

frames_dir = Path("output/3dspheres/SPY/frames")

# Get all frame files
frame_files = sorted(frames_dir.glob("frame_*.png"))

print(f"Found {len(frame_files)} frame files\n")

# Check first few frames
frames_to_check = [0, 1, 2, 10, 25, 50]

for idx in frames_to_check:
    if idx < len(frame_files):
        frame_path = frame_files[idx]
        img = Image.open(frame_path)
        print(f"Frame {idx+1} ({frame_path.name}):")
        print(f"  Size: {img.size}")
        print(f"  Mode: {img.mode}")
        print(f"  File size: {frame_path.stat().st_size / 1024:.1f} KB")
        
        # Get pixel data to check if images are actually different
        pixels = list(img.getdata())
        unique_colors = len(set(pixels[:1000]))  # Check first 1000 pixels
        print(f"  Unique colors in first 1000 pixels: {unique_colors}")
        print()

# Create a comparison visualization
print("Creating comparison image of frames 1, 10, 25, and 51...")

fig, axes = plt.subplots(2, 2, figsize=(16, 12))
fig.suptitle('Frame Comparison - Should Show Progressive Data Accumulation', fontsize=16)

frames_to_show = [0, 9, 24, 50]  # indices for frames 1, 10, 25, 51
titles = ['Frame 1 (Day 1)', 'Frame 10 (Day 46)', 'Frame 25 (Day 121)', 'Frame 51 (Day 251)']

for ax, frame_idx, title in zip(axes.flat, frames_to_show, titles):
    if frame_idx < len(frame_files):
        img = Image.open(frame_files[frame_idx])
        ax.imshow(img)
        ax.set_title(title, fontsize=14)
        ax.axis('off')

plt.tight_layout()
comparison_path = Path("output/3dspheres/SPY/frame_comparison.png")
plt.savefig(str(comparison_path), dpi=100, bbox_inches='tight')
print(f"Saved comparison to: {comparison_path}")
print("\nIf the frames look identical in the comparison, there's a bug in frame generation.")
print("If they look different, the GIF should animate correctly.")
