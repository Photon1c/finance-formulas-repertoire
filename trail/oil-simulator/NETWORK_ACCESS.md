# Accessing the App on Your Local Network

## Configuration

The Vite development server is configured to be accessible on your local network. When you run `npm run dev`, Vite will display both:

1. **Local URL**: `http://localhost:5173` (only accessible on this computer)
2. **Network URL**: `http://192.168.x.x:5173` (accessible on any device on your WiFi network)

## Steps to Access from Another Device

1. **Start the dev server** on your main computer:
   ```bash
   npm run dev
   ```

2. **Find your Network URL** in the terminal output. It will look like:
   ```
   ➜  Local:   http://localhost:5173/
   ➜  Network: http://192.168.1.105:5173/
   ```

3. **On your other device** (phone, tablet, another computer):
   - Make sure it's connected to the **same WiFi network**
   - Open a web browser
   - Enter the Network URL (e.g., `http://192.168.1.105:5173`)

## Troubleshooting

### Can't see the Network URL?
- Make sure your computer's firewall isn't blocking the connection
- Try accessing `http://0.0.0.0:5173` or check your computer's local IP address manually

### Connection refused on other device?
- **Firewall**: Temporarily disable your firewall or allow port 5173
- **Windows**: Check Windows Defender Firewall settings
- **Mac**: Check System Preferences > Security & Privacy > Firewall
- **Same network**: Ensure both devices are on the same WiFi network

### Finding your IP address manually:

**Windows:**
```bash
ipconfig
```
Look for "IPv4 Address" under your WiFi adapter

**Mac/Linux:**
```bash
ifconfig
```
or
```bash
ip addr
```
Look for your WiFi adapter's inet address

### Performance Note

If you're experiencing performance issues, try:
- Reducing animation speed in the Parameters panel
- Closing other browser tabs
- Using a device with better graphics capabilities for the 3D rendering
