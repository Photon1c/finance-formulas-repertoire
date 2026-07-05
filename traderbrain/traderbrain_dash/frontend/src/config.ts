/**
 * API base URL for the Teixiptla Hangar backend.
 * 
 * Automatically detects if accessed from network and uses the same hostname.
 * When accessing from another device on the network, it will use that device's IP.
 */
function getApiBaseUrl(): string {
  if (typeof window === "undefined") {
    return "http://localhost:5000";
  }
  
  const hostname = window.location.hostname;
  
  // If accessed via localhost or 127.0.0.1, use localhost for API
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return "http://localhost:5000";
  }
  
  // If accessed via network IP, use the same IP for API
  // This handles cases like 192.168.x.x, 10.x.x.x, etc.
  return `http://${hostname}:5000`;
}

export const API_BASE_URL = getApiBaseUrl();

// Log the API URL for debugging
if (typeof window !== "undefined") {
  console.log(`[Config] API_BASE_URL: ${API_BASE_URL} (hostname: ${window.location.hostname})`);
}

/** Auto-refresh interval for /api/tickers (ms). Default: 1 minute. */
export const REFRESH_INTERVAL_MS = 60000;
