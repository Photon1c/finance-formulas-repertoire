# 3D Volume GIF Viewing Guide

## ✅ Your GIF is Working Perfectly!

The GIF file itself is **completely functional** and contains all the animated frames. The issue you're experiencing is that **Windows' default GIF viewer doesn't support animation**.

## How to View the Animation

### **Method 1: Use the Auto-Generated HTML Viewer (EASIEST)**
Every time you generate a GIF, the script now automatically creates an HTML viewer file:

```
output/3dspheres/SPY/SPY_viewer.html
```

**Just double-click this file** and it will open in your browser with the animation playing!

### **Method 2: Drag GIF into Browser**
1. Open Chrome, Firefox, or Edge
2. Drag `SPY_3dvolume_animated.gif` from File Explorer into the browser window
3. The animation will play automatically

### **Method 3: Change Default GIF Viewer**
Make Windows always open GIFs in your browser:
1. Right-click on any `.gif` file
2. Select "Open with" → "Choose another app"
3. Select your web browser (Chrome/Firefox/Edge)
4. ✅ Check "Always use this app to open .gif files"
5. Click OK

Now all GIFs will animate when you double-click them!

### **Method 4: Install a Better Image Viewer**
These free programs support animated GIFs:
- **IrfanView**: https://www.irfanview.com/
- **XnView**: https://www.xnview.com/
- **ImageGlass**: https://imageglass.org/

## Why Windows Photo Viewer Doesn't Work

Windows Photo Viewer and File Explorer preview **only show the first frame** of animated GIFs. This is a limitation of Windows, not your GIF file.

## Verification

You can verify your GIF has all frames by running:
```bash
python -c "import imageio; gif = imageio.mimread('output/3dspheres/SPY/SPY_3dvolume_animated.gif'); print(f'Total frames: {len(gif)}')"
```

## Generated Files

When you run the script, you get:
1. **`SPY_3dvolume_animated.gif`** - The animated GIF file (works in browsers)
2. **`SPY_viewer.html`** - HTML viewer (double-click to view in browser)
3. **`frames/`** folder - Individual PNG frames used to create the GIF
4. **`view_in_browser.bat`** - Batch file to open GIF in browser

## Recommended Workflow

For the best experience:
1. Generate your GIF with the script
2. Open the auto-generated `{TICKER}_viewer.html` file
3. Enjoy the smooth 3D animation in your browser!

## Example Commands

```bash
# Fast preview (every 20th frame)
python 3dvolume_matplotlib.py --ticker SPY --skip-frames 20

# Smooth animation (every 5th frame)
python 3dvolume_matplotlib.py --ticker SPY --skip-frames 5

# Full animation (all 252 frames, takes longer)
python 3dvolume_matplotlib.py --ticker SPY

# Slower animation (0.5 seconds per frame)
python 3dvolume_matplotlib.py --ticker SPY --skip-frames 10 --duration 0.5
```

## Summary

✅ **Your GIF is working correctly**  
✅ **All frames are present and different**  
✅ **The animation plays smoothly in browsers**  
❌ **Windows Photo Viewer doesn't support GIF animation** (this is normal)

**Solution:** Use the auto-generated `SPY_viewer.html` file or drag the GIF into your browser!
