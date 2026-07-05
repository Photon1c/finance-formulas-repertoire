import { useEffect, useRef, useState, useMemo } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { useHotkeys } from './hooks/useHotkeys'
import { HelpOverlay } from './components/HelpOverlay'
import { CountryLabel } from './components/CountryLabel'
import { DropdownCheckbox } from './components/DropdownCheckbox'
import { parseGeoJsonBorders } from './utils/geoJsonLoader'
import { TankerPool } from './utils/tankerPool'
import './App.css'

const EARTH_RADIUS = 100

// Convert hex color to number
const hexToNumber = (hex) => {
  return parseInt(hex.replace('#', ''), 16)
}

const COLORS = {
  background: 0x000000,
  wireframe: 0xFFFF00, // Yellow base color
  accent1: 0xFF0088,
  accent2: 0xFF8800,
  accent3: 0x8800FF,
  grid: 0x00FF00 // Brighter green for borders
}

function App() {
  const mountRef = useRef(null)
  const sceneRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const animationFrameRef = useRef(null)
  const countryMarkersRef = useRef([])
  const highlightTargetRef = useRef(null) // For panel hover highlighting
  const markerObjectsRef = useRef({}) // Store marker references by name
  const routeRaysRef = useRef([]) // Store permanent route rays
  const destinationsRef = useRef([]) // Store loaded destinations
  const sourcesRef = useRef([]) // Store loaded sources
  const agreementsRef = useRef([]) // Store loaded agreements
  const selectedDestinationKeysRef = useRef([]) // Store selected destination keys for filtering routes
  const [destinations, setDestinations] = useState([])
  const [sources, setSources] = useState([])
  const [agreements, setAgreements] = useState([])
  const [webglError, setWebglError] = useState(null)
  const [animationSpeed, setAnimationSpeed] = useState(1.0) // Simulation speed multiplier (1x, 5x, 10x, 50x)
  const simStateRef = useRef({
    isPaused: true, // Start paused, user clicks START
    simTime: 0,
    day: 0,
    venezuelaReserves: 300000000000,
    venezuelaExtracted: 0,
    productionRate: 750000, // Realistic: ~750k barrels/day (Venezuela 2024)
    tankers: [],
    totalTransported: 0,
    destinations: {
      // Will be populated when countries.json loads
    },
    lastSpawnTime: 0,
    tankerCapacity: 2000000, // Realistic: 2M barrels for VLCC (Very Large Crude Carrier)
    tankerSpeed: 15, // Realistic: ~15 knots (27.78 km/h) for large tankers
    spawnRate: 2 // Realistic: 2-3 tankers per day (based on production rate and capacity)
  })
  
  const [simState, setSimState] = useState({
    isPaused: true, // Start paused
    simTime: 0,
    day: 0,
    venezuelaReserves: 300000000000, // Backward compatibility
    venezuelaExtracted: 0, // Backward compatibility
    productionRate: 750000, // Backward compatibility - will be updated from first source
    sources: {}, // Multi-source support (for future expansion)
    tankers: [],
    totalTransported: 0,
    destinations: {
      // Will be populated when countries.json loads
    },
    lastSpawnTime: 0, // Backward compatibility
    tankerCapacity: 2000000, // Realistic: 2M barrels for VLCC (Very Large Crude Carrier)
    tankerSpeed: 15, // Realistic: ~15 knots (27.78 km/h) for large tankers
    spawnRate: 2 // Realistic: 2-3 tankers per day
  })
  
  // Object pool for tankers
  const tankerPoolRef = useRef(null)
  // GeoJSON borders
  const countryBordersRef = useRef([])
  
  // UI state for new features
  const [helpOpen, setHelpOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [panelStates, setPanelStates] = useState({
    global: false,
    venezuela: false,
    destinations: false,
    parameters: false
  })
  const [hoveredCountry, setHoveredCountry] = useState(null)
  const [labelPosition, setLabelPosition] = useState({ x: 0, y: 0 })
  const [selectedDestinationKeys, setSelectedDestinationKeys] = useState([]) // Track selected destinations for display
  const [hoveredTanker, setHoveredTanker] = useState(null) // Track hovered tanker for follow card
  const [hoverCardData, setHoverCardData] = useState(null) // Data for follow hover card
  const [hoverCardPosition, setHoverCardPosition] = useState({ x: 0, y: 0 })
  
  // Settings state
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [globeBrightness, setGlobeBrightness] = useState(0.0001) // Very dim (0.01% opacity) for subtle grid lines - borders are much brighter
  const [autoHidePanels, setAutoHidePanels] = useState({
    global: false,
    sources: false,
    destinations: false,
    parameters: false
  })
  const earthMaterialRef = useRef(null) // Reference to update globe brightness
  
  // Update globe brightness when setting changes
  useEffect(() => {
    // Update grid line opacity when brightness changes
    // Grid lines are now separate Line2 objects, so we update them in the scene
    if (sceneRef.current && globeBrightness !== undefined) {
      sceneRef.current.children.forEach(child => {
        // Update grid lines (lat/lon) but not borders or other objects
        if (child.renderOrder === 1 && child.material && child.material.isLineMaterial) {
          // This is a grid line - update its opacity based on brightness
          child.material.opacity = Math.max(globeBrightness * 5, 0.001) // Scale for visibility, min opacity
          child.material.needsUpdate = true
        }
      })
    }
  }, [globeBrightness])

  // Load countries and agreements from JSON
  useEffect(() => {
    // Load countries.json and GeoJSON borders
    Promise.all([
      fetch('/countries.json').then(res => res.json()),
      fetch('/data/world-borders.geojson').then(res => res.json()).catch(() => null) // Optional: may not exist
    ]).then(([data, geoJson]) => {
        // Process sources
        const srcs = data.sources.map(src => ({
          ...src,
          colorNumber: hexToNumber(src.color),
          key: src.name.toLowerCase()
        }))
        sourcesRef.current = srcs
        setSources(srcs)
        
        // Process destinations
        const dests = data.destinations.map(dest => ({
          ...dest,
          colorNumber: hexToNumber(dest.color),
          key: dest.name.toLowerCase()
        }))
        destinationsRef.current = dests
        setDestinations(dests)
        
        // Initialize selected destinations to all destinations by default
        if (dests.length > 0) {
          const allDestKeys = dests.map(d => d.key)
          setSelectedDestinationKeys(allDestKeys)
          selectedDestinationKeysRef.current = allDestKeys
        }
        
        // Process agreements
        agreementsRef.current = data.agreements || []
        setAgreements(data.agreements || [])
        
          // Initialize source state (using first source as default)
          const firstSource = srcs[0]
          if (firstSource) {
            // Update both ref and state for backward compatibility
            const defaultProductionRate = firstSource.productionRate || 750000
            const defaultReserves = firstSource.reserves || 300000000000
            
            setSimState(prev => ({
              ...prev,
              venezuelaReserves: defaultReserves,
              productionRate: defaultProductionRate
            }))
            simStateRef.current.venezuelaReserves = defaultReserves
            simStateRef.current.productionRate = defaultProductionRate
            
            // Set default selected source in GUI (will be set via useEffect in GUIPanel if needed)
          
          // Also initialize sources object for future multi-source support
          const sourcesObj = {}
          srcs.forEach(src => {
            sourcesObj[src.key] = {
              reserves: src.reserves || 0,
              extracted: 0,
              productionRate: src.productionRate || 750000,
              lastSpawnTime: 0
            }
          })
          simStateRef.current.sources = sourcesObj
        }
        
        // Initialize destination state with per-source tracking
        const newDestinations = {}
        dests.forEach(dest => {
          newDestinations[dest.key] = {
            received: 0, // Total received
            imports: {} // Track imports by source: imports[sourceKey] = barrels
          }
          srcs.forEach(src => {
            newDestinations[dest.key].imports[src.key] = 0
          })
        })
        
        setSimState(prev => ({
          ...prev,
          destinations: newDestinations
        }))
        simStateRef.current.destinations = newDestinations
        
        // Load and render GeoJSON country borders if available
        if (geoJson && sceneRef.current) {
          try {
            // Render ALL borders for maximum visibility (no filtering for now)
            const borders = parseGeoJsonBorders(
              geoJson,
              latLonToVector3,
              EARTH_RADIUS + 6, // Higher above surface for better visibility
              null // Don't filter - show all countries
            )
            countryBordersRef.current = borders
            
            console.log(`Loaded ${borders.length} country border segments from GeoJSON (rendering all countries)`)
            
            // Render borders with NEON GLOW effect - create glow layer behind main border
            borders.forEach((borderPoints, idx) => {
              if (borderPoints.length > 1) {
                // Create glow layer - thicker, slightly offset outward for neon effect
                const glowPoints = borderPoints.map(point => {
                  // Offset glow slightly outward for depth effect
                  const direction = point.clone().normalize()
                  return point.clone().add(direction.multiplyScalar(1.5)) // Offset 1.5 units outward
                })
                
                // Outer glow layer - very subtle neon aura (further reduced brightness and thickness)
                const outerGlow = createLine2(glowPoints, 0x00FF88, 6, 0.08, false) // Reduced from 12px to 6px, opacity 0.08
                if (outerGlow) {
                  outerGlow.renderOrder = 6 // Behind everything else
                  outerGlow.visible = true
                  if (outerGlow.material) {
                    outerGlow.material.needsUpdate = true
                    outerGlow.material.transparent = true
                  }
                  sceneRef.current.add(outerGlow)
                }
                
                // Inner glow layer - subtle intensity (further reduced brightness and thickness)
                const innerGlow = createLine2(borderPoints, 0x00FF88, 4, 0.15, false) // Reduced from 8px to 4px, opacity 0.15
                if (innerGlow) {
                  innerGlow.renderOrder = 7 // Above outer glow
                  innerGlow.visible = true
                  if (innerGlow.material) {
                    innerGlow.material.needsUpdate = true
                    innerGlow.material.transparent = true
                  }
                  sceneRef.current.add(innerGlow)
                }
                
                // Main border line - very thin, subtle neon core (reduced thickness and brightness)
                const borderLine = createLine2(borderPoints, 0x00FF88, 2, 0.6, false) // Reduced from 4px to 2px, opacity 0.6
                if (borderLine) {
                  borderLine.renderOrder = 8 // Above glow layers, below paths
                  borderLine.visible = true
                  if (borderLine.material) {
                    borderLine.material.needsUpdate = true
                    borderLine.material.opacity = 1.0 // Full brightness for neon core
                    borderLine.material.transparent = false // Solid neon line
                  }
                  sceneRef.current.add(borderLine)
                  if (idx === 0 || idx % 100 === 0) {
                    console.log(`Added border with neon glow ${idx + 1}/${borders.length}`)
                  }
                } else {
                  console.warn(`Failed to create border line ${idx} with ${borderPoints.length} points`)
                }
              }
            })
            console.log(`✓ Successfully rendered ${borders.length} border segments`)
          } catch (error) {
            console.error('Error parsing GeoJSON borders:', error)
            console.error('Error details:', error.stack)
          }
        } else if (!geoJson) {
          console.log('GeoJSON not found - using lat/lon grid lines as borders (already created in useEffect)')
        }
        
        // Create markers for sources and destinations after they're loaded
        if (sceneRef.current) {
          // Clear existing markers (except if already created)
          const existingMarkers = countryMarkersRef.current.length
          
          srcs.forEach(src => {
            // Check if marker already exists
            const exists = countryMarkersRef.current.some(m => 
              m.userData && m.userData.name === src.name
            )
            if (!exists) {
              const marker = createCountryMarker(sceneRef.current, src.lat, src.lon, src.colorNumber, src.name)
              countryMarkersRef.current.push(marker.marker, marker.glow)
            }
          })
          dests.forEach(dest => {
            // Check if marker already exists
            const exists = countryMarkersRef.current.some(m => 
              m.userData && m.userData.name === dest.name
            )
            if (!exists) {
              const marker = createCountryMarker(sceneRef.current, dest.lat, dest.lon, dest.colorNumber, dest.name)
              countryMarkersRef.current.push(marker.marker, marker.glow)
            }
          })
          
          // Create permanent route rays for all agreements
          agreementsRef.current.forEach(agreement => {
            const source = srcs.find(s => s.name.toLowerCase().trim() === agreement.source.toLowerCase().trim())
            const dest = dests.find(d => d.name.toLowerCase().trim() === agreement.destination.toLowerCase().trim())
            
            if (source && dest) {
              const startPos = latLonToVector3(source.lat, source.lon, EARTH_RADIUS + 1.5)
              const endPos = latLonToVector3(dest.lat, dest.lon, EARTH_RADIUS + 1.5)
              const path = createTankerPath(startPos, endPos)
              const pathPoints = path.getPoints(50)
              const rayGeometry = new THREE.BufferGeometry().setFromPoints(pathPoints)
              const rayMaterial = new THREE.LineBasicMaterial({
                color: dest.colorNumber,
                transparent: true,
                opacity: 0.15,
                linewidth: 1
              })
              const ray = new THREE.Line(rayGeometry, rayMaterial)
              sceneRef.current.add(ray)
              routeRaysRef.current.push(ray)
            }
          })
        }
      })
      .catch(err => {
        console.error('Failed to load countries:', err)
        // Fallback to default configuration
        const defaultSources = [
          { name: 'Venezuela', lat: 8.0, lon: -66.0, color: '#00FF88', colorNumber: 0x00FF88, key: 'venezuela', reserves: 300000000000 }
        ]
        const defaultDests = [
          { name: 'China', lat: 35.0, lon: 105.0, color: '#FF0088', colorNumber: 0xFF0088, key: 'china' },
          { name: 'Russia', lat: 61.0, lon: 105.0, color: '#FF8800', colorNumber: 0xFF8800, key: 'russia' },
          { name: 'UK', lat: 54.0, lon: -2.0, color: '#8800FF', colorNumber: 0x8800FF, key: 'uk' },
          { name: 'West', lat: 40.0, lon: -100.0, color: '#0088FF', colorNumber: 0x0088FF, key: 'west' }
        ]
        sourcesRef.current = defaultSources
        destinationsRef.current = defaultDests
        setSources(defaultSources)
        setDestinations(defaultDests)
        agreementsRef.current = [
          { source: 'Venezuela', destination: 'China' },
          { source: 'Venezuela', destination: 'Russia' },
          { source: 'Venezuela', destination: 'UK' },
          { source: 'Venezuela', destination: 'West' }
        ]
        setAgreements(agreementsRef.current)
      })
  }, [])
  
  // Sync ref to state for initial values
  useEffect(() => {
    simStateRef.current = { ...simState }
  }, [simState])
  
  // Hotkey handlers
  const hotkeys = useMemo(() => ({
    i: () => setHelpOpen(v => !v),
    escape: () => setHelpOpen(false),
    f: () => {
      if (!focusMode) {
        // Entering focus mode - save current states
        setPanelStates({
          global: false,
          venezuela: false,
          destinations: false,
          parameters: false
        })
      }
      setFocusMode(v => !v)
    }
  }), [focusMode])
  
  useHotkeys(hotkeys)

  /**
   * Convert geographic coordinates (latitude/longitude) to 3D Cartesian coordinates
   * Uses spherical coordinate system: phi (colatitude), theta (azimuth)
   * @param {number} lat - Latitude in degrees (-90 to 90)
   * @param {number} lon - Longitude in degrees (-180 to 180)
   * @param {number} radius - Distance from center (EARTH_RADIUS + offset)
   * @returns {THREE.Vector3} 3D position vector
   */
  const latLonToVector3 = (lat, lon, radius) => {
    const phi = (90 - lat) * (Math.PI / 180)
    const theta = (lon + 180) * (Math.PI / 180)
    const x = -(radius * Math.sin(phi) * Math.cos(theta))
    const z = radius * Math.sin(phi) * Math.sin(theta)
    const y = radius * Math.cos(phi)
    return new THREE.Vector3(x, y, z)
  }

  /**
   * Create a Line2 with LineMaterial for reliable thick lines
   * @param {THREE.Vector3[]} points - Array of 3D points
   * @param {number} color - Color as hex number
   * @param {number} linewidth - Line width in pixels
   * @param {number} opacity - Opacity (0-1)
   * @param {boolean} dashed - Whether to use dashed pattern
   * @param {number} dashScale - Dash scale for dashed lines
   * @returns {Line2} Line2 object
   */
  const createLine2 = (points, color, linewidth = 5, opacity = 1.0, dashed = false, dashScale = 1) => {
    if (!points || points.length < 2) {
      console.warn('createLine2: Not enough points', points)
      return null
    }
    
    const positions = []
    points.forEach(point => {
      if (point && point.x !== undefined && point.y !== undefined && point.z !== undefined) {
        positions.push(point.x, point.y, point.z)
      }
    })
    
    if (positions.length < 6) { // Need at least 2 points (6 values)
      console.warn('createLine2: Invalid positions array', positions)
      return null
    }
    
    try {
      const geometry = new LineGeometry()
      geometry.setPositions(positions)
      
      const resolution = new THREE.Vector2(window.innerWidth, window.innerHeight)
      const material = new LineMaterial({
        color: color,
        linewidth: linewidth,
        opacity: opacity,
        transparent: opacity < 1.0,
        dashed: dashed,
        dashScale: dashScale,
        resolution: resolution,
        depthTest: true,
        depthWrite: false,
        worldUnits: false // Screen-space width
      })
      
      const line = new Line2(geometry, material)
      line.computeLineDistances()
      return line
    } catch (error) {
      console.error('Error creating Line2:', error, { points: points.length, positions: positions.length })
      // Fallback to regular Line if Line2 fails
      const fallbackGeometry = new THREE.BufferGeometry().setFromPoints(points)
      const fallbackMaterial = dashed 
        ? new THREE.LineDashedMaterial({ color, opacity, dashSize: 10, gapSize: 5 })
        : new THREE.LineBasicMaterial({ color, opacity, linewidth })
      const fallbackLine = new THREE.Line(fallbackGeometry, fallbackMaterial)
      if (dashed) fallbackLine.computeLineDistances()
      return fallbackLine
    }
  }

  /**
   * Calculate great circle distance between two points on a sphere using haversine formula
   * @param {number} lat1 - Latitude of first point in degrees
   * @param {number} lon1 - Longitude of first point in degrees
   * @param {number} lat2 - Latitude of second point in degrees
   * @param {number} lon2 - Longitude of second point in degrees
   * @param {number} radius - Radius of the sphere in kilometers
   * @returns {number} Distance in kilometers
   */
  const calculateDistance = (lat1, lon1, lat2, lon2, radius) => {
    const dLat = (lat2 - lat1) * Math.PI / 180
    const dLon = (lon2 - lon1) * Math.PI / 180
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))
    return radius * c
  }

    // Create country marker with label - more visible
    const createCountryMarker = (scene, lat, lon, color, name) => {
      const pos = latLonToVector3(lat, lon, EARTH_RADIUS + 5)
      
      // Larger marker for visibility and easier hover detection
      const geometry = new THREE.SphereGeometry(5, 16, 16) // Increased size for visibility
      const material = new THREE.MeshStandardMaterial({
        color: color,
        wireframe: true,
        emissive: color,
        emissiveIntensity: 0.8, // Strong glow for visibility
        transparent: true,
        opacity: 1.0
      })
      const marker = new THREE.Mesh(geometry, material)
      marker.position.copy(pos)
      marker.userData.name = name
      marker.userData.lat = lat
      marker.userData.lon = lon
      marker.userData.type = 'country'
      marker.renderOrder = 15 // Render on top for visibility
      scene.add(marker)
      
      // Store reference for raycasting/hover
      markerObjectsRef.current[name.toLowerCase()] = { marker, name, lat, lon, color }
      
      // Larger glow for visibility and hover detection
      const glowGeometry = new THREE.SphereGeometry(7, 16, 16) // Larger glow for hover detection
      const glowMaterial = new THREE.MeshStandardMaterial({
        color: color,
        transparent: true,
        opacity: 0.4, // More visible
        wireframe: true,
        emissive: color,
        emissiveIntensity: 0.5
      })
      const glow = new THREE.Mesh(glowGeometry, glowMaterial)
      glow.position.copy(pos)
      glow.userData.name = name
      glow.userData.type = 'country'
      glow.renderOrder = 14 // Render below marker but visible
      scene.add(glow)
    
    let pulse = 0
    const baseScale = 1.0 // Fixed base scale - no pulsing size changes
    const animatePulse = () => {
      pulse += 0.05
      // Check if this marker should be highlighted (only opacity changes, not size)
      const highlightMultiplier = highlightTargetRef.current === name.toLowerCase() ? 2.0 : 
                                   highlightTargetRef.current === 'all' ? 1.5 : 1.0
      // Keep scale fixed at baseScale - only change opacity for pulse effect
      marker.scale.set(baseScale, baseScale, baseScale)
      glow.scale.set(baseScale, baseScale, baseScale)
      
      // Increase opacity when highlighted
      if (highlightTargetRef.current === name.toLowerCase() || highlightTargetRef.current === 'all') {
        glowMaterial.opacity = 0.4 * highlightMultiplier
      } else {
        glowMaterial.opacity = 0.2
      }
    }
    
    marker.userData.animate = animatePulse
    glow.userData.animate = animatePulse
    
    // Store reference for highlighting
    const nameKey = name.toLowerCase()
    if (!markerObjectsRef.current[nameKey]) {
      markerObjectsRef.current[nameKey] = { marker, glow, material: glowMaterial }
    }
    
    return { marker, glow, position: pos, name }
  }

  /**
   * Create smooth curved path for tanker following great circle route
   * Uses spherical interpolation (slerp) for proper circumnavigation around the globe
   * @param {THREE.Vector3} startPos - Starting position on globe
   * @param {THREE.Vector3} endPos - Ending position on globe
   * @returns {THREE.CatmullRomCurve3} Curved path for tanker to follow
   */
  const createTankerPath = (startPos, endPos) => {
    // Normalize positions to ensure they're on the sphere surface
    const start = startPos.clone().normalize()
    const end = endPos.clone().normalize()
    const radius = EARTH_RADIUS + 2
    
    // Use spherical interpolation (slerp) for great circle path
    // This ensures the path follows the sphere surface without cutting through
    const slerp = (v1, v2, t) => {
      const dot = v1.dot(v2)
      // Clamp dot to prevent numerical errors
      const clampedDot = Math.max(-1, Math.min(1, dot))
      const theta = Math.acos(clampedDot)
      const sinTheta = Math.sin(theta)
      
      if (sinTheta < 0.001) {
        // Vectors are nearly parallel, use linear interpolation
        return v1.clone().lerp(v2, t).normalize()
      }
      
      const w1 = Math.sin((1 - t) * theta) / sinTheta
      const w2 = Math.sin(t * theta) / sinTheta
      
      return v1.clone().multiplyScalar(w1).add(v2.clone().multiplyScalar(w2)).normalize()
    }
    
    // Create intermediate points using spherical interpolation for proper great circle
    const points = []
    const numPoints = 30 // More points for smoother curve on sphere
    for (let i = 0; i <= numPoints; i++) {
      const t = i / numPoints
      const point = slerp(start, end, t).multiplyScalar(radius)
      points.push(point)
    }
    
    // Use CatmullRomCurve3 for smooth interpolation through the spherical points
    // These points are already on the sphere surface, so the curve will follow the great circle
    return new THREE.CatmullRomCurve3(points, false, 'catmullrom')
  }

  /**
   * Create a tanker ship with realistic visuals and path
   * @param {THREE.Scene} scene - Three.js scene to add tanker to
   * @param {Object} source - Source country object with lat, lon, name, color
   * @param {Object} destination - Destination country object with lat, lon, name, color
   * @returns {Object} Tanker object with mesh, path, trail, and properties
   */
  const createTanker = (scene, source, destination) => {
    const startPos = latLonToVector3(source.lat, source.lon, EARTH_RADIUS + 2)
    const endPos = latLonToVector3(destination.lat, destination.lon, EARTH_RADIUS + 2)
    
    const colorValue = destination.colorNumber || COLORS.wireframe
    
    // Create ship-shaped tanker with realistic proportions (like a real oil tanker)
    // Realistic size: VLCC tankers are ~330m long, scaled to globe (EARTH_RADIUS 100 = ~6400km)
    // Scale factor: ~0.05 for visible but realistic size
    const shipLength = 35 // Increased for better visibility
    const shipWidth = 6 // Increased for better visibility
    const shipHeight = 4.5 // Increased for better visibility
    
    // Main ship hull - simplified box for better visibility (extrude was causing issues)
    // Use box geometry with better proportions for visibility
    const hullGeometry = new THREE.BoxGeometry(shipLength, shipHeight, shipWidth)
    const hullMaterial = new THREE.MeshStandardMaterial({
      color: colorValue,
      wireframe: false,
      transparent: false, // Fully opaque for visibility
      opacity: 1.0,
      emissive: colorValue,
      emissiveIntensity: 4.0, // Increased glow for better visibility
      flatShading: false,
      metalness: 0.1,
      roughness: 0.3
    })
    const hull = new THREE.Mesh(hullGeometry, hullMaterial)
    hull.position.set(0, 0, 0)
    hull.visible = true
    
    // Ship superstructure (smaller box on top, positioned toward stern)
    const superStructureGeometry = new THREE.BoxGeometry(shipLength * 0.35, shipHeight * 0.6, shipWidth * 0.8)
    const superStructureMaterial = new THREE.MeshStandardMaterial({
      color: colorValue,
      wireframe: false,
      transparent: false,
      opacity: 1.0,
      emissive: colorValue,
      emissiveIntensity: 3.5 // Increased glow for better visibility
    })
    const superStructure = new THREE.Mesh(superStructureGeometry, superStructureMaterial)
    superStructure.position.set(-shipLength * 0.15, shipHeight * 0.8, 0) // Positioned toward stern
    superStructure.visible = true
    
    // Group ship parts together for unified movement and rotation
    const tanker = new THREE.Group()
    tanker.add(hull)
    tanker.add(superStructure)
    tanker.position.copy(startPos)
    tanker.userData.type = 'tanker'
    tanker.userData.destination = destination.name
    tanker.userData.source = source.name
    tanker.userData.destinationColor = destination.color || '#00FF88'
    
    // Set render order on all children for proper visibility (above borders/paths, below UI)
    hull.renderOrder = 20
    superStructure.renderOrder = 20
    tanker.renderOrder = 20 // Render above borders and paths
    tanker.visible = true
    scene.add(tanker)
    
    // Add wireframe overlay for neon effect (ship shape)
    const wireframeGeometry = new THREE.BoxGeometry(shipLength, shipHeight, shipWidth)
    const wireframeMaterial = new THREE.MeshStandardMaterial({
      color: colorValue,
      wireframe: true,
      transparent: false,
      opacity: 1.0,
      emissive: colorValue,
      emissiveIntensity: 4.0, // Increased glow for better visibility
      side: THREE.DoubleSide
    })
    const wireframe = new THREE.Mesh(wireframeGeometry, wireframeMaterial)
    wireframe.position.set(0, 0, 0)
    wireframe.renderOrder = 21 // Above hull
    wireframe.visible = true
    tanker.add(wireframe)
    
    // Add pulsing glow effect (around ship) - more visible
    const glowSize = shipLength * 1.3 // Reduced glow size to match smaller tanker
    const glowGeometry = new THREE.BoxGeometry(glowSize, shipHeight * 1.4, shipWidth * 1.3)
    const glowMaterial = new THREE.MeshStandardMaterial({
      color: colorValue,
      transparent: true,
      opacity: 0.8, // More visible glow
      wireframe: true,
      emissive: colorValue,
      emissiveIntensity: 2.5, // Stronger glow for visibility
      side: THREE.DoubleSide
    })
    const glow = new THREE.Mesh(glowGeometry, glowMaterial)
    glow.position.set(0, 0, 0)
    glow.renderOrder = 19 // Below hull but visible
    glow.visible = true
    tanker.add(glow)
    
    // Add particle trail effect (small spheres following)
    const particles = []
    for (let i = 0; i < 3; i++) {
      const particleGeometry = new THREE.SphereGeometry(0.5, 8, 8)
      const particleMaterial = new THREE.MeshBasicMaterial({
        color: colorValue,
        transparent: true,
        opacity: 0.6
      })
      const particle = new THREE.Mesh(particleGeometry, particleMaterial)
      particle.position.copy(startPos)
      particle.userData.delay = i * 0.1
      particles.push(particle)
      scene.add(particle)
    }
    
    // Create path curve
    const path = createTankerPath(startPos.clone(), endPos.clone())
    
    // Create trail line using Line2 for reliable thickness - VERY THICK for visibility
    // Start with 2 points (start and a point slightly offset) so Line2 works correctly
    const trailPoints = [startPos.clone(), startPos.clone().add(new THREE.Vector3(0.01, 0.01, 0.01))]
    let trail = createLine2(trailPoints, colorValue, 4, 0.7, false) // Reduced from 20 to 4px for realism
    if (trail) {
      trail.renderOrder = 13 // Above paths, below tankers
      trail.visible = true
      scene.add(trail)
    } else {
      console.warn('Failed to create trail line')
      // Fallback: create empty trail geometry that will be updated later
      const fallbackTrail = new THREE.Line(
        new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ color: colorValue, opacity: 1.0 })
      )
      trail = fallbackTrail
      trail.renderOrder = 13
      trail.visible = true
      scene.add(trail)
    }
    
    // Calculate distance (great circle distance in km)
    const distanceKm = calculateDistance(
      source.lat, source.lon,
      destination.lat, destination.lon,
      6371 // Earth radius in km for distance calculation
    )
    
    const state = simStateRef.current
    // Convert km/h to m/s, then calculate travel time
    // Realistic tanker speed is ~15 knots = ~27.78 km/h
    const speedKmh = state.tankerSpeed
    const travelTimeSeconds = (distanceKm / speedKmh) * 3600 // Convert hours to seconds
    
    // Create pre-rendered path ray using Line2 for reliable thick lines
    const pathPoints = path.getPoints(100)
    
    // Create white dashed trajectory line - realistic thickness
    let pathRay = createLine2(pathPoints, 0xFFFFFF, 6, 0.9, true, 1.0) // Reduced from 50 to 6px for realism
    if (pathRay) {
      pathRay.renderOrder = 12 // Render above borders, below tankers
      pathRay.visible = true
      scene.add(pathRay)
    } else {
      // Fallback: create basic line if Line2 fails
      console.warn('Failed to create pathRay with Line2, using fallback')
      pathRay = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pathPoints),
        new THREE.LineDashedMaterial({ 
          color: 0xFFFFFF, 
          dashSize: 10, 
          gapSize: 5,
          opacity: 1.0,
          transparent: false
        })
      )
      pathRay.computeLineDistances()
      pathRay.renderOrder = 12
      pathRay.visible = true
      scene.add(pathRay)
    }
    
    // Add subtle glow effect - realistic thickness
    let glowPath = createLine2(pathPoints, colorValue, 10, 0.4, true, 1.0) // Reduced from 80 to 10px for subtle glow
    if (glowPath) {
      glowPath.renderOrder = 11 // Behind the white line but above borders
      glowPath.visible = true
      // Subtle glow opacity
      if (glowPath.material) {
        glowPath.material.opacity = 0.4 // Reduced opacity for subtle glow
        glowPath.material.transparent = true
      }
      scene.add(glowPath)
    } else {
      // Fallback: create basic line if Line2 fails
      console.warn('Failed to create glowPath with Line2, using fallback')
      glowPath = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pathPoints),
        new THREE.LineDashedMaterial({ 
          color: colorValue, 
          dashSize: 8, 
          gapSize: 4,
          opacity: 0.4, // Reduced opacity for subtle glow
          transparent: true
        })
      )
      glowPath.computeLineDistances()
      glowPath.renderOrder = 11
      glowPath.visible = true
      scene.add(glowPath)
    }
    
    return {
      mesh: tanker,
      wireframe: wireframe,
      glow: glow,
      particles: particles,
      trail: trail,
      pathRay: pathRay,
      glowPath: glowPath,
      trailPoints: trailPoints,
      path: path,
      startPos: startPos,
      endPos: endPos,
      destination: destination.name.toLowerCase(),
      source: source.name.toLowerCase(), // Track source for import stats
      progress: 0,
      totalDistance: distanceKm,
      travelTime: travelTimeSeconds,
      capacity: state.tankerCapacity,
      startTime: state.simTime,
      particleDelay: 0
    }
  }

  // Update tanker with smooth path following
  const updateTanker = (tanker, dt) => {
    // Apply animation speed multiplier
    const adjustedDt = dt * animationSpeed
    tanker.progress += adjustedDt / tanker.travelTime
    tanker.particleDelay += adjustedDt
    
    if (tanker.progress >= 1.0) {
      return false
    }
    
    // Get position along curved path
    const currentPos = tanker.path.getPointAt(tanker.progress)
    tanker.mesh.position.copy(currentPos)
    if (tanker.wireframe) tanker.wireframe.position.copy(currentPos)
    tanker.glow.position.copy(currentPos)
    
    // Animate pulsing glow - keep size fixed, only animate opacity
    tanker.glow.scale.set(1.0, 1.0, 1.0) // Fixed scale - no size pulsing
    tanker.glow.material.opacity = 0.4 + Math.sin(tanker.particleDelay * 5) * 0.2
    
    // Update particles (trailing effect)
    if (tanker.particles) {
      tanker.particles.forEach((particle, index) => {
        const particleProgress = Math.max(0, tanker.progress - (index + 1) * 0.05)
        if (particleProgress > 0) {
          const particlePos = tanker.path.getPointAt(particleProgress)
          particle.position.copy(particlePos)
          particle.material.opacity = 0.6 * (1 - particleProgress)
        } else {
          particle.position.copy(currentPos)
          particle.material.opacity = 0
        }
      })
    }
    
    // Update trail (thick glowing line) - optimized to prevent excessive updates
    const lastPoint = tanker.trailPoints[tanker.trailPoints.length - 1]
    if (!lastPoint || currentPos.distanceTo(lastPoint) > 12) { // Increased threshold to reduce update frequency
      tanker.trailPoints.push(currentPos.clone())
      // Limit trail points for performance (keep last 150 points)
      if (tanker.trailPoints.length > 150) {
        tanker.trailPoints.shift()
      }
    }
    // Update geometry only when trail points change (not every frame)
    if (tanker.trailPoints.length > 1 && tanker.trail.geometry && (!lastPoint || currentPos.distanceTo(lastPoint) > 12)) {
      try {
        // Update Line2 geometry only when needed
        const positions = []
        tanker.trailPoints.forEach(point => {
          positions.push(point.x, point.y, point.z)
        })
        tanker.trail.geometry.setPositions(positions)
        tanker.trail.computeLineDistances()
      } catch (error) {
        // Silently handle geometry update errors to prevent flickering
      }
    } else {
      // Update last point smoothly
      tanker.trailPoints[tanker.trailPoints.length - 1].copy(currentPos)
    }
    
    // Make trail glow brighter as it grows (capped to prevent over-brightness)
    if (tanker.trail && tanker.trail.material) {
      tanker.trail.material.opacity = Math.min(0.8, 0.4 + tanker.trailPoints.length * 0.01)
      tanker.trail.material.linewidth = Math.min(3, 1 + tanker.trailPoints.length * 0.02)
    }
    
    // Orient tanker along path
    const tangent = tanker.path.getTangentAt(tanker.progress).normalize()
    if (tangent.length() > 0) {
      const lookAtPos = currentPos.clone().add(tangent)
      tanker.mesh.lookAt(lookAtPos)
      if (tanker.wireframe) tanker.wireframe.lookAt(lookAtPos)
      tanker.glow.lookAt(lookAtPos)
    }
    
    return true
  }

  // Initialize Three.js
  useEffect(() => {
    if (!mountRef.current) return

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(COLORS.background)
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000)
    camera.position.set(0, 0, 300)

    // Check WebGL support
    try {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl')
      if (!gl) {
        throw new Error('WebGL is not supported in this browser')
      }
    } catch (error) {
      setWebglError('WebGL is not available. Please enable hardware acceleration or update your graphics drivers.')
      return
    }

    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ 
        antialias: true,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false
      })
      renderer.setSize(window.innerWidth, window.innerHeight)
      renderer.setPixelRatio(window.devicePixelRatio)
      mountRef.current.appendChild(renderer.domElement)
      rendererRef.current = renderer
      
      // Line2/LineMaterial requires proper renderer setup
      // Update resolution for all LineMaterials on resize
      const updateLineResolution = () => {
        const resolution = new THREE.Vector2(window.innerWidth, window.innerHeight)
        scene.traverse(child => {
          if (child.material && child.material.isLineMaterial) {
            child.material.resolution.copy(resolution)
          }
        })
      }
      window.addEventListener('resize', updateLineResolution)
    } catch (error) {
      console.error('Error creating WebGL renderer:', error)
      setWebglError('Failed to create WebGL context. Your browser may not support WebGL, or it may be disabled. Please check your browser settings and graphics drivers.')
      return
    }

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.05
    controls.minDistance = 200
    controls.maxDistance = 600
    controlsRef.current = controls

    // Focus on first source (or center if no sources yet)
    const focusPos = sourcesRef.current.length > 0 
      ? sourcesRef.current[0] 
      : { lat: 8.0, lon: -66.0 } // Default to Venezuela position
    const focusVector = latLonToVector3(focusPos.lat, focusPos.lon, EARTH_RADIUS)
    controls.target.copy(focusVector)
    camera.position.set(
      focusVector.x * 2,
      focusVector.y * 2 + 50,
      focusVector.z * 2 + 100
    )

    // Create realistic latitude/longitude grid system instead of wireframe mesh
    // Much dimmer and more subtle to allow borders to be visible
    earthMaterialRef.current = null // No mesh material needed - using grid lines only

    // Add country borders (lat/lon grid) using Line2 for reliable thickness
    // Note: Real country borders from GeoJSON are loaded separately in countries.json useEffect
    
    // Helper function to convert lat/lon to 3D - matches global latLonToVector3 function
    const latLonToVec3 = (lat, lon, radius) => {
      // Use same coordinate system as global function for consistency
      const phi = (90 - lat) * (Math.PI / 180)
      const theta = (lon + 180) * (Math.PI / 180)
      const x = -(radius * Math.sin(phi) * Math.cos(theta))
      const z = radius * Math.sin(phi) * Math.sin(theta)
      const y = radius * Math.cos(phi)
      return new THREE.Vector3(x, y, z)
    }
    
    // Create realistic latitude/longitude grid system - DIM for subtle reference
    // Create latitude lines (horizontal) - dim and subtle
    for (let lat = -80; lat <= 80; lat += 10) {
      if (lat === 0) continue // Skip equator, added separately below
      const points = []
      for (let lon = -180; lon <= 180; lon += 2) {
        const pos = latLonToVec3(lat, lon, EARTH_RADIUS + 0.5) // Very close to surface
        points.push(pos)
      }
      if (points.length > 0) {
        // Dim grid lines - very subtle
        const line = createLine2(points, 0xFFFF00, 2, globeBrightness * 5, false) // Dim yellow grid
        if (line) {
          line.renderOrder = 1 // Render early, behind borders
          line.visible = true
          if (line.material) {
            line.material.needsUpdate = true
            line.material.depthTest = true
            line.material.depthWrite = false
          }
          scene.add(line)
        }
      }
    }
    
    // Create longitude lines (vertical) - dim and subtle
    for (let lon = -180; lon <= 180; lon += 15) {
      if (lon === 0) continue // Skip prime meridian per user request
      const points = []
      for (let lat = -80; lat <= 80; lat += 1) {
        const pos = latLonToVec3(lat, lon, EARTH_RADIUS + 0.5) // Very close to surface
        points.push(pos)
      }
      if (points.length > 0) {
        // Dim grid lines - very subtle
        const line = createLine2(points, 0xFFFF00, 2, globeBrightness * 5, false) // Dim yellow grid
        if (line) {
          line.renderOrder = 1 // Render early, behind borders
          line.visible = true
          if (line.material) {
            line.material.needsUpdate = true
            line.material.depthTest = true
            line.material.depthWrite = false
          }
          scene.add(line)
        }
      }
    }
    
    // Add equator as subtle reference line
    const equatorPoints = []
    for (let lon = -180; lon <= 180; lon += 1) {
      equatorPoints.push(latLonToVec3(0, lon, EARTH_RADIUS + 0.5))
    }
    const equator = createLine2(equatorPoints, 0xFFFF00, 3, globeBrightness * 8, false) // Slightly brighter equator
    if (equator) {
      equator.renderOrder = 1 // Render early, behind borders
      equator.visible = true
      if (equator.material) {
        equator.material.needsUpdate = true
        if (equator.material.isLineMaterial) {
          equator.material.depthTest = true
          equator.material.depthWrite = false
        }
      }
      scene.add(equator)
    }
    console.log(`✓ Created ${Math.floor((80 - (-80)) / 5)} latitude lines and ${Math.floor((180 - (-180)) / 10)} longitude lines as borders`)

    // Grid helper removed - using border lines instead for better visibility

    // Create country markers
    const markers = []
    countryMarkersRef.current = markers

    // Source and destination markers will be created when they're loaded via useEffect

    // Ambient light for MeshStandardMaterial visibility (emissive materials are self-illuminating but need some light)
    const ambientLight = new THREE.AmbientLight(0xFFFFFF, 1.0) // Full brightness for visibility
    scene.add(ambientLight)
    
    // Add directional lights from multiple angles for better visibility of 3D objects
    const directionalLight1 = new THREE.DirectionalLight(0xFFFFFF, 0.8)
    directionalLight1.position.set(100, 100, 50)
    scene.add(directionalLight1)
    
    const directionalLight2 = new THREE.DirectionalLight(0xFFFFFF, 0.6)
    directionalLight2.position.set(-100, 50, -50)
    scene.add(directionalLight2)

    // Animation loop
    let lastTime = performance.now()
    let lastReportTime = performance.now()
    let prevSimTimeAtReport = null // Start as null to detect first report
    let reportInterval = 5000 // Report every 5 seconds
    const animate = () => {
      animationFrameRef.current = requestAnimationFrame(animate)
      
      const currentTime = performance.now()
      const dt = (currentTime - lastTime) / 1000 // Real-time delta (for rendering)
      lastTime = currentTime

      const state = simStateRef.current
      if (!state.isPaused) {
        // PARAMETER → ENGINE: Apply animation speed to simulation time
        const simulationDt = dt * animationSpeed // Scaled delta for simulation logic
        const prevSimTime = state.simTime
        const prevDay = state.day
        
        // Update simulation time with scaled delta
        state.simTime += simulationDt
        state.day = Math.floor(state.simTime / 86400)

        // Update extraction with scaled delta
        const barrelsPerSecond = state.productionRate / 86400
        const newExtraction = barrelsPerSecond * simulationDt
        const prevExtracted = state.venezuelaExtracted
        if (state.venezuelaExtracted + newExtraction <= state.venezuelaReserves) {
          state.venezuelaExtracted += newExtraction
        }

        // Spawn tankers based on agreements (uses scaled time)
        const dayInSeconds = 86400
        const spawnInterval = dayInSeconds / state.spawnRate
        const timeSinceLastSpawn = state.simTime - state.lastSpawnTime
        // VERY LOW minimum load for demo - spawn immediately with any oil
        const minLoadAmount = 100 // Only 100 barrels needed for demo
        const hasEnoughOil = state.venezuelaExtracted >= minLoadAmount
        const hasSources = sourcesRef.current.length > 0
        const hasAgreements = agreementsRef.current.length > 0
        // VERY SHORT time threshold for demo - spawn every 5 seconds
        const timeThreshold = Math.min(spawnInterval, 5) // Max 5 second wait for demo
        const canSpawn = (timeSinceLastSpawn >= timeThreshold) && hasEnoughOil && hasSources && hasAgreements
        
        // Debug logging for tanker spawning - ALWAYS log to diagnose
        if (!state.isPaused && state.simTime % 5 < 0.1) { // Log every 5 seconds
          const progressPercent = ((state.venezuelaExtracted / minLoadAmount) * 100).toFixed(1)
          console.log('🚢 Spawn Check:', {
            extracted: state.venezuelaExtracted.toFixed(0) + ' bbl',
            minLoad: minLoadAmount + ' bbl',
            progress: progressPercent + '%',
            timeSinceSpawn: timeSinceLastSpawn.toFixed(1) + 's',
            timeThreshold: timeThreshold.toFixed(1) + 's',
            hasEnoughOil,
            hasSources,
            hasAgreements,
            sourceCount: sourcesRef.current.length,
            agreementCount: agreementsRef.current.length,
            canSpawn,
            currentTankers: state.tankers.length
          })
        }
        
        if (canSpawn) {
          console.log('🚢 ATTEMPTING TO SPAWN TANKER...', {
            extracted: state.venezuelaExtracted,
            sources: sourcesRef.current.length,
            agreements: agreementsRef.current.length,
            destinations: destinationsRef.current.length
          })
          
          // Get valid routes from agreements
          if (sourcesRef.current.length === 0) {
            console.error('❌ No sources loaded! Cannot spawn tankers.')
          } else {
            const firstSource = sourcesRef.current[0] // Use first source for now
            console.log('🔍 Checking routes for source:', firstSource.name)
          
          const validRoutes = agreementsRef.current
            .filter(agreement => {
              // Match by name (case-insensitive)
              const sourceName = agreement.source.toLowerCase().trim()
              const destName = agreement.destination.toLowerCase().trim()
              const matches = sourceName === firstSource.name.toLowerCase().trim()
              if (!matches) {
                console.log(`  Route rejected: ${sourceName} !== ${firstSource.name.toLowerCase().trim()}`)
              }
              return matches
            })
            .map(agreement => {
              const destName = agreement.destination.toLowerCase().trim()
              const dest = destinationsRef.current.find(d => d.name.toLowerCase().trim() === destName)
              if (!dest) {
                console.log(`  Destination not found: ${destName}`)
              }
              return dest ? { source: firstSource, destination: dest } : null
            })
            .filter(route => route !== null)
          
          console.log(`✓ Found ${validRoutes.length} valid routes`)
          
          if (validRoutes.length > 0) {
            const randomRoute = validRoutes[Math.floor(Math.random() * validRoutes.length)]
            console.log(`→ Creating tanker: ${randomRoute.source.name} → ${randomRoute.destination.name}`)
            try {
              // Create tanker directly (object pool can be enabled later)
              const tanker = createTanker(scene, randomRoute.source, randomRoute.destination)
              
              if (tanker && tanker.mesh) {
                // Calculate actual load (allow partial loads up to capacity)
                const actualLoad = Math.min(state.venezuelaExtracted, state.tankerCapacity)
                tanker.capacity = actualLoad // Store actual load amount
                tanker.loadPercent = (actualLoad / state.tankerCapacity) * 100
                
                console.log(`✓ Tanker CREATED: ${randomRoute.source.name} → ${randomRoute.destination.name}`, {
                  load: actualLoad.toLocaleString() + ' bbl',
                  loadPercent: tanker.loadPercent.toFixed(1) + '%',
                  visible: tanker.mesh.visible,
                  position: tanker.mesh.position,
                  children: tanker.mesh.children.length,
                  inScene: scene.children.includes(tanker.mesh)
                })
                
                state.tankers.push(tanker)
                state.venezuelaExtracted -= actualLoad // Deduct actual load, not full capacity
                state.lastSpawnTime = state.simTime
                
                console.log(`📊 Tankers array length: ${state.tankers.length}`)
                
                // Force immediate UI update when tanker spawns
                setSimState(prev => ({
                  ...prev,
                  tankers: state.tankers.slice(), // Create new array reference
                  venezuelaExtracted: state.venezuelaExtracted
                }))
                
                console.log(`✓ UI updated with ${state.tankers.length} tankers`)
              } else {
                console.error('❌ Tanker creation failed: tanker or mesh is null', { 
                  tanker: !!tanker, 
                  mesh: !!tanker?.mesh,
                  tankerKeys: tanker ? Object.keys(tanker) : []
                })
              }
            } catch (error) {
              console.error('❌ Error creating tanker:', error)
              console.error('Stack:', error.stack)
            }
          } else {
            console.warn('⚠ No valid routes found', {
              source: firstSource.name,
              agreements: agreementsRef.current.map(a => `${a.source}→${a.destination}`),
              destinations: destinationsRef.current.map(d => d.name)
            })
          }
          } // Close else block for sources check
        }

        // Update tankers - define updateTanker locally for this scope
        const updateTankerLocal = (tanker, simDt) => {
          // Use simulation delta (already scaled by animationSpeed)
          // Ensure progress increases smoothly and doesn't get stuck
          
          // Validate travelTime to prevent division by zero or invalid values
          if (!tanker.travelTime || tanker.travelTime <= 0 || isNaN(tanker.travelTime)) {
            console.warn(`Invalid travelTime for tanker: ${tanker.travelTime}, using default 86400`)
            tanker.travelTime = 86400 // Default to 1 day
          }
          
          const progressIncrement = simDt / tanker.travelTime
          
          // Ensure progress always increases (never decreases or stays the same)
          const oldProgress = tanker.progress || 0
          tanker.progress = Math.min((tanker.progress || 0) + progressIncrement, 1.0)
          
          // Safety check: if progress didn't increase, force a minimum increment
          if (tanker.progress <= oldProgress && simDt > 0) {
            tanker.progress = Math.min(oldProgress + 0.0001, 1.0) // Force minimum progress
          }
          
          tanker.particleDelay += simDt
          
          // Clamp progress to prevent getting stuck
          if (tanker.progress >= 1.0) {
            tanker.progress = 1.0
            return false
          }
          
          // Ensure progress is valid (not NaN or negative)
          if (isNaN(tanker.progress) || tanker.progress < 0) {
            tanker.progress = Math.max(0, oldProgress) // Reset to previous valid value or 0
          }
          
          // Get position along curved path
          const currentPos = tanker.path.getPointAt(tanker.progress)
          
          // For grouped tanker, update the group position
          if (tanker.mesh && tanker.mesh.isGroup) {
            tanker.mesh.position.copy(currentPos)
            tanker.mesh.visible = true // Ensure visibility
            
            // Update glow animation within the group (find by userData or material emissive)
            // Keep size fixed - only animate opacity for pulse effect (no scaling)
            const glowMesh = tanker.mesh.children.find(child => 
              child.type === 'Mesh' && 
              child.material && 
              (child.material.emissiveIntensity > 0 || child.userData.isGlow)
            )
            if (glowMesh) {
              // Fixed scale - no pulsing size changes
              glowMesh.scale.set(1.0, 1.0, 1.0)
              if (glowMesh.material && glowMesh.material.transparent) {
                // Only animate opacity, not size
                glowMesh.material.opacity = 0.6 + Math.sin(tanker.particleDelay * 5) * 0.2
              }
            }
            
            // Ensure all children are visible
            tanker.mesh.children.forEach(child => {
              if (child) child.visible = true
            })
          } else {
            // Legacy support for individual meshes
            if (tanker.mesh) tanker.mesh.position.copy(currentPos)
            if (tanker.wireframe && tanker.wireframe.parent === scene) tanker.wireframe.position.copy(currentPos)
            if (tanker.glow && tanker.glow.parent === scene) {
              tanker.glow.position.copy(currentPos)
              // Animate pulsing glow - keep size fixed, only animate opacity
              tanker.glow.scale.set(1.0, 1.0, 1.0) // Fixed scale - no size pulsing
              tanker.glow.material.opacity = 0.4 + Math.sin(tanker.particleDelay * 5) * 0.2
            }
          }
          
          // Update particles (trailing effect)
          if (tanker.particles) {
            tanker.particles.forEach((particle, index) => {
              const particleProgress = Math.max(0, tanker.progress - (index + 1) * 0.05)
              if (particleProgress > 0 && tanker.path) {
                const particlePos = tanker.path.getPointAt(particleProgress)
                particle.position.copy(particlePos)
                particle.material.opacity = 0.6 * (1 - particleProgress)
              } else {
                if (currentPos) particle.position.copy(currentPos)
                particle.material.opacity = 0
              }
            })
          }
          
          // Update trail (thick glowing line) - Line2 update - SMOOTH ANIMATION
          if (tanker.trail && tanker.trailPoints) {
            const lastPoint = tanker.trailPoints[tanker.trailPoints.length - 1]
            // Add new point more frequently for smoother visual movement (reduced threshold)
            if (!lastPoint || currentPos.distanceTo(lastPoint) > 8) { // Reduced from 15 to 8 for smoother trails
              tanker.trailPoints.push(currentPos.clone())
              
              // Limit trail points to prevent memory issues (keep last 150 points)
              if (tanker.trailPoints.length > 150) {
                tanker.trailPoints.shift()
              }
            } else {
              // Update last point smoothly every frame
              tanker.trailPoints[tanker.trailPoints.length - 1].copy(currentPos)
            }
            
            // Update Line2 geometry every frame for smooth visible movement
            if (tanker.trailPoints.length > 1 && tanker.trail.geometry) {
              try {
                const positions = []
                tanker.trailPoints.forEach(point => {
                  positions.push(point.x, point.y, point.z)
                })
                tanker.trail.geometry.setPositions(positions)
                tanker.trail.computeLineDistances()
              } catch (error) {
                // Silently handle geometry update errors
              }
            }
            
            // Trail opacity - visible but realistic
            if (tanker.trail.material) {
              tanker.trail.material.opacity = Math.min(0.8, 0.5 + Math.min(tanker.trailPoints.length, 50) * 0.006)
            }
          }
          
          // Orient tanker along path with proper up vector for spherical movement
          if (tanker.path && tanker.mesh) {
            const tangent = tanker.path.getTangentAt(tanker.progress).normalize()
            if (tangent.length() > 0) {
              // Calculate proper up vector (radial from center for spherical movement)
              const up = currentPos.clone().normalize()
              
              // For grouped tanker, use proper orientation with quaternion
              if (tanker.mesh.isGroup) {
                // Create basis vectors for ship orientation
                // Forward direction: along tangent
                const forward = tangent.clone().negate() // Negate because we want to look in direction of travel
                
                // Right direction: perpendicular to both forward and up
                const right = new THREE.Vector3().crossVectors(up, forward).normalize()
                
                // Recalculate up to ensure orthogonality
                const correctedUp = new THREE.Vector3().crossVectors(forward, right).normalize()
                
                // Build rotation matrix: ship's X axis (length) aligns with forward, Y axis (height) with up
                const matrix = new THREE.Matrix4()
                matrix.makeBasis(right, correctedUp, forward)
                
                // Create quaternion from matrix
                const baseQuaternion = new THREE.Quaternion().setFromRotationMatrix(matrix)
                
                // Ship geometry: length along X, height along Y, width along Z
                // We need to rotate so ship length (X) aligns with forward direction
                // Rotate 90° around Y to align X-axis forward, then 45° around X for path-facing angle
                const yRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)
                const xRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 4)
                
                // Combine rotations: base orientation * Y rotation * X rotation
                tanker.mesh.quaternion.copy(baseQuaternion).multiply(yRot).multiply(xRot)
              } else if (tanker.mesh) {
                // Legacy support: simple lookAt with corrections
                const lookAtPos = currentPos.clone().add(tangent)
                tanker.mesh.lookAt(lookAtPos)
                // Apply same corrections for non-group meshes
                tanker.mesh.rotateY(Math.PI / 2)
                tanker.mesh.rotateX(Math.PI / 4)
              }
            }
          }
          
          return true
        }
        
        // Update tankers (pass simulationDt to maintain consistency)
        state.tankers = state.tankers.filter(tanker => {
          try {
            if (!tanker || !tanker.mesh) return false
            const keep = updateTankerLocal(tanker, simulationDt)
            if (!keep) {
              // Tanker arrived - add visual feedback
              const arrivalFlash = new THREE.PointLight(tanker.mesh.material.color, 2, 20)
              arrivalFlash.position.copy(tanker.endPos)
              scene.add(arrivalFlash)
              
              // Remove flash after short delay
              setTimeout(() => {
                if (scene) scene.remove(arrivalFlash)
              }, 500)
              
            // Tanker arrived - update import stats (use actual load)
            const deliveredAmount = tanker.capacity || state.tankerCapacity // Use actual load if stored, otherwise fallback
            if (tanker.destination && state.destinations && state.destinations[tanker.destination]) {
              const destKey = tanker.destination.toLowerCase()
              if (state.destinations[destKey]) {
                state.destinations[destKey].received += deliveredAmount
                // Track imports by source
                if (!state.destinations[destKey].imports) {
                  state.destinations[destKey].imports = {}
                }
                const sourceKey = tanker.source ? (typeof tanker.source === 'string' ? tanker.source.toLowerCase() : tanker.source.name?.toLowerCase()) : 'venezuela'
                if (!state.destinations[destKey].imports[sourceKey]) {
                  state.destinations[destKey].imports[sourceKey] = 0
                }
                state.destinations[destKey].imports[sourceKey] += deliveredAmount
              }
            }
            state.totalTransported += deliveredAmount
              
              // Return tanker to pool instead of disposing
              if (tankerPoolRef.current) {
                tankerPoolRef.current.release(tanker)
              } else {
                // Fallback: cleanup tanker visuals if pool not available
                if (tanker.mesh) {
                  // If it's a group, remove all children first
                  if (tanker.mesh.isGroup) {
                    while(tanker.mesh.children.length > 0) {
                      tanker.mesh.remove(tanker.mesh.children[0])
                    }
                  }
                  if (tanker.mesh.parent === scene) {
                    scene.remove(tanker.mesh)
                  }
                }
                // Legacy support for individual meshes
                if (tanker.wireframe && tanker.wireframe.parent === scene) {
                  scene.remove(tanker.wireframe)
                }
                if (tanker.glow && tanker.glow.parent === scene) {
                  scene.remove(tanker.glow)
                }
                if (tanker.particles) {
                  tanker.particles.forEach(p => {
                    if (p.parent === scene) scene.remove(p)
                  })
                }
                if (tanker.trail && tanker.trail.parent === scene) {
                  scene.remove(tanker.trail)
                }
                if (tanker.pathRay && tanker.pathRay.parent === scene) {
                  scene.remove(tanker.pathRay)
                }
                if (tanker.glowPath && tanker.glowPath.parent === scene) {
                  scene.remove(tanker.glowPath)
                }
              }
              
              // Force update UI immediately when tanker arrives
              setSimState(prev => ({
                ...prev,
                destinations: JSON.parse(JSON.stringify(state.destinations)),
                totalTransported: state.totalTransported,
                tankers: state.tankers.slice() // Create new array reference to trigger re-render
              }))
              return false
            }
            return keep
          } catch (error) {
            console.error('Error updating tanker:', error)
            return false
          }
        })

        // OUTPUT → UI: Generate debug report periodically
        const timeSinceLastReport = currentTime - lastReportTime
        if (timeSinceLastReport >= reportInterval) {
          const realElapsedTime = timeSinceLastReport / 1000 // Real seconds elapsed
          // Only calculate time ratio if we have a previous value (skip first report)
          const simElapsedTime = prevSimTimeAtReport !== null ? state.simTime - prevSimTimeAtReport : 0
          const timeRatio = (prevSimTimeAtReport !== null && realElapsedTime > 0) 
            ? simElapsedTime / realElapsedTime 
            : animationSpeed // Use animation speed as fallback on first report
          
          // Clean console output - only show warnings/errors, not verbose reports
          // Validate time scaling (skip on first report)
          if (prevSimTimeAtReport !== null) {
            const expectedRatio = animationSpeed
            const ratioError = Math.abs(timeRatio - expectedRatio)
            if (ratioError > 0.5) {
              console.warn(`⚠️ Time scaling: Expected ${expectedRatio}x, got ${timeRatio.toFixed(2)}x`)
            }
          }
          
          // Check for desync issues
          const timeSyncDiff = Math.abs(state.simTime - (simState.simTime || 0))
          if (timeSyncDiff > 2) {
            console.warn(`⚠️ UI desync: ${timeSyncDiff.toFixed(1)}s difference`)
          }
          
          // Update tracking variables for next report
          lastReportTime = currentTime
          prevSimTimeAtReport = state.simTime
        }
        
        // Update React state frequently for live updating UI - always update in animation loop
        // Update every frame when simulation is running to ensure live stats
        const updateInterval = 0.05 // Update every 50ms for very responsive UI
        const shouldUpdate = Math.floor(state.simTime / updateInterval) !== Math.floor((prevSimTime || 0) / updateInterval)
        
        // Always check for changes to trigger updates
        const currentTankerCount = state.tankers.length
        const prevTankerCount = simState.tankers?.length || 0
        const tankersChanged = currentTankerCount !== prevTankerCount
        
        // Check if destinations changed (use JSON comparison)
        const currentDestsStr = JSON.stringify(state.destinations)
        const prevDestsStr = JSON.stringify(simState.destinations || {})
        const destsChanged = currentDestsStr !== prevDestsStr
        
        // Check if extraction changed (very low threshold for frequent updates)
        const extractionChanged = Math.abs(state.venezuelaExtracted - (simState.venezuelaExtracted || 0)) > 0.01 // Update if changed by >0.01 barrels
        
        // Check if transported changed (very low threshold)
        const transportedChanged = Math.abs(state.totalTransported - (simState.totalTransported || 0)) > 0.01 // Update if changed by >0.01 barrels
        
        // Check if sim time/day changed (very aggressive - update on any change)
        const timeChanged = state.day !== simState.day || Math.abs(state.simTime - (simState.simTime || 0)) > 0.02 // Update if changed by >0.02s
        
        // Force update if simulation is running (update very frequently)
        const forceUpdate = !state.isPaused && (Math.floor(state.simTime * 60) % 1 === 0) // Update every ~0.017s (60fps)
        
        // CRITICAL: Always update UI when simulation is running to prevent DESYNC
        // Update on any change or every few frames - VERY AGGRESSIVE to prevent desync
        const needsUpdate = shouldUpdate || tankersChanged || destsChanged || extractionChanged || transportedChanged || timeChanged || forceUpdate || !state.isPaused
        
        // Force update at least every 0.1s when running to ensure UI stays in sync
        const timeSinceLastUpdate = state.simTime - (simState.simTime || 0)
        const needsForcedUpdate = !state.isPaused && timeSinceLastUpdate > 0.1
        
        if (needsUpdate || needsForcedUpdate) {
          setSimState(prev => ({ 
            ...prev,
            isPaused: state.isPaused,
            simTime: state.simTime,
            day: state.day,
            venezuelaReserves: state.venezuelaReserves,
            venezuelaExtracted: state.venezuelaExtracted,
            productionRate: state.productionRate,
            tankers: state.tankers.slice(), // Create new array reference to force update
            totalTransported: state.totalTransported,
            destinations: JSON.parse(JSON.stringify(state.destinations)), // Deep copy
            lastSpawnTime: state.lastSpawnTime,
            tankerCapacity: state.tankerCapacity,
            tankerSpeed: state.tankerSpeed,
            spawnRate: state.spawnRate
          }))
        }
      }

      // Animate markers and handle highlighting
      countryMarkersRef.current.forEach(marker => {
        if (marker.userData && marker.userData.animate) {
          marker.userData.animate()
        }
      })
      
      // Update tanker trail highlights
      if (highlightTargetRef.current) {
        const highlightDest = highlightTargetRef.current
        const state = simStateRef.current
        state.tankers.forEach(tanker => {
          if (tanker.trail && tanker.trail.material) {
            if (tanker.destination === highlightDest) {
              tanker.trail.material.opacity = 0.9
            } else if (highlightDest === 'all') {
              tanker.trail.material.opacity = 0.7
            } else {
              tanker.trail.material.opacity = 0.6
            }
          }
        })
      }
      

      controls.update()
      
      // Update LineMaterial resolution every frame for proper Line2 rendering
      // CRITICAL: LineMaterial requires resolution updates every frame
      const resolution = new THREE.Vector2(window.innerWidth, window.innerHeight)
      scene.traverse(child => {
        if (child && child.material && child.material.isLineMaterial) {
          if (!child.material.resolution) {
            child.material.resolution = new THREE.Vector2(window.innerWidth, window.innerHeight)
          }
          child.material.resolution.copy(resolution)
          child.material.needsUpdate = true
        }
      })
      
      renderer.render(scene, camera)
    }

    animate()

    // Handle mouse hover for labels and tankers (raycasting) - enhanced with follow cards
    const handleMouseMove = (event) => {
      if (!renderer.domElement || !camera || !sceneRef.current) return
      
      const mouse = new THREE.Vector2()
      mouse.x = (event.clientX / window.innerWidth) * 2 - 1
      mouse.y = -(event.clientY / window.innerHeight) * 2 + 1
      
      const raycaster = new THREE.Raycaster()
      raycaster.setFromCamera(mouse, camera)
      
      // Update hover card position to follow mouse
      setHoverCardPosition({ x: event.clientX + 15, y: event.clientY - 15 })
      
      // Check all markers and glows for hover detection
      const markerObjects = []
      Object.values(markerObjectsRef.current).forEach(obj => {
        if (obj.marker) markerObjects.push(obj.marker)
      })
      
      // Also check all country markers from the scene
      countryMarkersRef.current.forEach(marker => {
        if (marker && marker.userData && marker.userData.type === 'country') {
          markerObjects.push(marker)
        }
      })
      
      // Check for tanker hover (prioritize tankers over countries)
      const tankerObjects = []
      const state = simStateRef.current
      state.tankers.forEach(tanker => {
        if (tanker.mesh && tanker.mesh.visible) {
          // Add all children of the tanker group for better hit detection
          tanker.mesh.traverse(child => {
            if (child.type === 'Mesh' && child.visible) {
              tankerObjects.push(child)
            }
          })
        }
      })
      
      // First check tankers
      const tankerIntersects = raycaster.intersectObjects(tankerObjects, true)
      if (tankerIntersects.length > 0) {
        const hit = tankerIntersects[0]
        // Find the parent tanker group
        let tankerGroup = hit.object
        while (tankerGroup && tankerGroup.userData.type !== 'tanker') {
          tankerGroup = tankerGroup.parent
        }
        
        if (tankerGroup && tankerGroup.userData.type === 'tanker') {
          const tanker = state.tankers.find(t => t.mesh === tankerGroup)
          if (tanker) {
            const progressPercent = (tanker.progress * 100).toFixed(1)
            const loadPercent = tanker.loadPercent || 0
            const distanceRemaining = tanker.travelTime * (1 - tanker.progress) * (simStateRef.current.tankerSpeed || 15) * 1.852 // Convert knots to km
            
            setHoveredTanker(tanker)
            setHoverCardData({
              type: 'tanker',
              title: `Tanker: ${tankerGroup.userData.source} → ${tankerGroup.userData.destination}`,
              details: [
                `Progress: ${progressPercent}%`,
                `Load: ${loadPercent.toFixed(1)}% (${((tanker.capacity || 0) / 1e6).toFixed(2)}M barrels)`,
                `Distance Remaining: ${distanceRemaining.toFixed(0)} km`,
                `Speed: ${simStateRef.current.tankerSpeed || 15} knots`
              ],
              color: tankerGroup.userData.destinationColor || '#00FF88'
            })
            setHoveredCountry(null) // Clear country hover when hovering tanker
            return
          }
        }
      }
      
      // Then check countries
      const intersects = raycaster.intersectObjects(markerObjects)
      if (intersects.length > 0) {
        const hit = intersects[0]
        const markerName = hit.object.userData.name
        if (markerName) {
          // Find the country data
          const allCountries = [...sourcesRef.current, ...destinationsRef.current]
          const country = allCountries.find(c => 
            c.name.toLowerCase() === markerName.toLowerCase()
          )
          if (country) {
            setHoveredCountry(country)
            setLabelPosition({ x: event.clientX, y: event.clientY })
            setHoverCardData({
              type: 'country',
              title: country.name,
              details: [
                country.description || 'Oil trading partner',
                country.type === 'source' ? `Production: ${(country.productionRate || 0).toLocaleString()} bbl/day` : `Imports: Active`,
                country.type === 'source' ? `Reserves: ${((country.reserves || 0) / 1e9).toFixed(1)}B barrels` : ''
              ].filter(Boolean),
              color: country.color || '#00FF88'
            })
            setHoveredTanker(null) // Clear tanker hover when hovering country
          } else {
            // Also check markerObjectsRef for country data
            const markerObj = markerObjectsRef.current[markerName.toLowerCase()]
            if (markerObj) {
              const foundCountry = allCountries.find(c => 
                c.name.toLowerCase() === markerName.toLowerCase()
              )
              if (foundCountry) {
                setHoveredCountry(foundCountry)
                setLabelPosition({ x: event.clientX, y: event.clientY })
                setHoverCardData({
                  type: 'country',
                  title: foundCountry.name,
                  details: [
                    foundCountry.description || 'Oil trading partner',
                    foundCountry.type === 'source' ? `Production: ${(foundCountry.productionRate || 0).toLocaleString()} bbl/day` : `Imports: Active`
                  ],
                  color: foundCountry.color || '#00FF88'
                })
                setHoveredTanker(null)
              }
            }
          }
        }
      } else {
        setHoveredCountry(null)
        setHoveredTanker(null)
        setHoverCardData(null)
      }
    }
    
    renderer.domElement.addEventListener('mousemove', handleMouseMove)

    // Handle resize
    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight
      camera.updateProjectionMatrix()
      renderer.setSize(window.innerWidth, window.innerHeight)
    }
    window.addEventListener('resize', handleResize)

    // Cleanup
    return () => {
      renderer.domElement.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('resize', handleResize)
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
      if (mountRef.current && renderer.domElement) {
        mountRef.current.removeChild(renderer.domElement)
      }
      renderer.dispose()
    }
  }, [])

  // Track selected scenario to apply on start
  const selectedScenarioRef = useRef(null)
  
  const startSim = () => {
    // Apply selected scenario if one is selected
    if (selectedScenarioRef.current) {
      const scenario = selectedScenarioRef.current
      console.log(`Applying scenario "${scenario.name}" and starting simulation...`)
      
      simStateRef.current.productionRate = scenario.production
      simStateRef.current.tankerCapacity = scenario.capacity
      simStateRef.current.tankerSpeed = scenario.speed
      simStateRef.current.spawnRate = scenario.spawn
      
      setSimState(prev => ({
        ...prev,
        productionRate: scenario.production,
        tankerCapacity: scenario.capacity,
        tankerSpeed: scenario.speed,
        spawnRate: scenario.spawn,
        isPaused: false
      }))
      console.log(`✓ Scenario "${scenario.name}" applied: Production=${scenario.production.toLocaleString()}, Capacity=${scenario.capacity.toLocaleString()}, Speed=${scenario.speed}, Spawn=${scenario.spawn}`)
    } else {
      setSimState(prev => ({ ...prev, isPaused: false }))
      console.log('Simulation started (no scenario selected - using default settings)')
    }
    
    simStateRef.current.isPaused = false
    console.log('Simulation is now running')
  }

  const togglePause = () => {
    simStateRef.current.isPaused = !simStateRef.current.isPaused
    setSimState(prev => ({ ...prev, isPaused: simStateRef.current.isPaused }))
    console.log(`Simulation ${simStateRef.current.isPaused ? 'paused' : 'resumed'}`)
  }

  const resetSim = () => {
    if (sceneRef.current) {
      // Clean up all tankers from scene
      simStateRef.current.tankers.forEach(tanker => {
        if (tanker.mesh && tanker.mesh.parent === sceneRef.current) {
          sceneRef.current.remove(tanker.mesh)
        }
        if (tanker.trail && tanker.trail.parent === sceneRef.current) {
          sceneRef.current.remove(tanker.trail)
        }
        if (tanker.pathRay && tanker.pathRay.parent === sceneRef.current) {
          sceneRef.current.remove(tanker.pathRay)
        }
        if (tanker.glowPath && tanker.glowPath.parent === sceneRef.current) {
          sceneRef.current.remove(tanker.glowPath)
        }
        if (tanker.particles) {
          tanker.particles.forEach(p => {
            if (p.parent === sceneRef.current) sceneRef.current.remove(p)
          })
        }
      })
      
      // Reset to default state (scenario selection persists)
      const resetState = {
        isPaused: true, // Reset to paused state
        simTime: 0,
        day: 0,
        venezuelaReserves: simState.venezuelaReserves || 300000000000,
        venezuelaExtracted: 0,
        productionRate: simState.productionRate || 750000, // Keep scenario settings if applied
        tankers: [],
        totalTransported: 0,
        destinations: JSON.parse(JSON.stringify(simStateRef.current.destinations || {})), // Preserve destination structure
        lastSpawnTime: 0,
        tankerCapacity: simState.tankerCapacity || 2000000, // Keep scenario settings
        tankerSpeed: simState.tankerSpeed || 15, // Keep scenario settings
        spawnRate: simState.spawnRate || 2 // Keep scenario settings
      }
      
      // Reset ref state
      simStateRef.current.isPaused = true
      simStateRef.current.simTime = 0
      simStateRef.current.day = 0
      simStateRef.current.venezuelaExtracted = 0
      simStateRef.current.tankers = []
      simStateRef.current.totalTransported = 0
      simStateRef.current.lastSpawnTime = 0
      // Keep production parameters from scenario
      
      setSimState(resetState)
      console.log('Simulation reset (scenario settings preserved)')
    }
  }

  const formatTime = () => {
    const minutes = Math.floor(simState.simTime / 60)
    const seconds = Math.floor(simState.simTime % 60)
    return `${minutes}:${seconds.toString().padStart(2, '0')}`
  }

  // WebGL error fallback UI
  if (webglError) {
    return (
      <div className="app">
        <div className="webgl-error-container">
          <div className="webgl-error-message">
            <h2>WebGL Not Available</h2>
            <p>{webglError}</p>
            <div className="webgl-error-suggestions">
              <h3>Try these solutions:</h3>
              <ul>
                <li>Enable hardware acceleration in your browser settings</li>
                <li>Update your graphics drivers</li>
                <li>Try a different browser (Chrome, Firefox, or Edge)</li>
                <li>Check if WebGL is enabled at <a href="https://get.webgl.org" target="_blank" rel="noopener noreferrer">get.webgl.org</a></li>
                <li>Disable browser extensions that might interfere with WebGL</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Generate dynamic title with selected destinations
  const getTitle = () => {
    if (selectedDestinationKeys.length === 0 || selectedDestinationKeys.length === destinations.length) {
      return 'OIL TRANSPORT SIMULATOR'
    }
    const selectedDests = destinations
      .filter(d => selectedDestinationKeys.includes(d.key))
      .map(d => d.name)
      .join(', ')
    return `OIL TRANSPORT SIMULATOR → ${selectedDests}`
  }

  return (
    <div className="app">
      <div className="title">{getTitle()}</div>
      
      {/* Instructions hint */}
      <div className="instructions-hint">
        Press <span className="key-hint">I</span> for instructions | <span className="key-hint" onClick={() => setSettingsOpen(!settingsOpen)} style={{cursor: 'pointer', textDecoration: 'underline', pointerEvents: 'auto'}}>⚙️ Settings</span>
      </div>
      
      {/* Settings Panel */}
      {settingsOpen && (
        <>
          <div className="settings-backdrop" onClick={() => setSettingsOpen(false)} />
          <SettingsPanel
            globeBrightness={globeBrightness}
            setGlobeBrightness={setGlobeBrightness}
            autoHidePanels={autoHidePanels}
            setAutoHidePanels={setAutoHidePanels}
            onClose={() => setSettingsOpen(false)}
          />
        </>
      )}
      
      {/* Legend - Highlight selected destinations */}
      <div className="legend-row">
        {destinations.map(dest => {
          const isSelected = selectedDestinationKeys.length === 0 || selectedDestinationKeys.includes(dest.key)
          return (
            <span 
              key={dest.key}
              className={`legend-chip ${isSelected ? 'legend-chip-selected' : 'legend-chip-unselected'}`}
              style={{ 
                borderColor: dest.color, 
                color: dest.color,
                opacity: isSelected ? 1.0 : 0.4
              }}
            >
              {dest.name}
            </span>
          )
        })}
        <span className="legend-chip" style={{ borderColor: '#00FF88', color: '#00FF88' }}>Green = Base</span>
      </div>
      
      <div className="ui-overlay top-bar">
        {/* START button - only show when simulation hasn't started yet */}
        {simState.isPaused && simState.simTime === 0 && (
          <button 
            onClick={startSim} 
            className="active"
            title={selectedScenarioRef.current ? `Start simulation with "${selectedScenarioRef.current.name}" scenario` : 'Start simulation'}
          >
            ▶ START {selectedScenarioRef.current ? `(${selectedScenarioRef.current.name})` : ''}
          </button>
        )}
        
        {/* PLAY/PAUSE button - show when simulation has been started */}
        {(simState.simTime > 0 || !simState.isPaused) && (
          <button 
            onClick={togglePause} 
            className={!simState.isPaused ? 'running' : ''}
            title={simState.isPaused ? 'Resume simulation' : 'Pause simulation'}
          >
            {simState.isPaused ? '▶ PLAY' : '⏸ PAUSE'}
          </button>
        )}
        
        <button onClick={resetSim} title="Reset simulation (keeps scenario selection)">RESET</button>
        {focusMode && <span className="focus-mode-indicator">FOCUS MODE (Press F to exit)</span>}
      </div>
      
      {/* Help Overlay */}
      <HelpOverlay 
        open={helpOpen} 
        onClose={() => setHelpOpen(false)}
        sources={sources}
        destinations={destinations}
      />
      
      {/* Country Label on Hover */}
      {hoveredCountry && (
        <CountryLabel 
          country={hoveredCountry} 
          position={labelPosition}
          visible={!!hoveredCountry}
        />
      )}
      
      {/* Follow hover card for tankers and countries */}
      {hoverCardData && (
        <div 
          className="hover-card"
          style={{
            left: `${hoverCardPosition.x}px`,
            top: `${hoverCardPosition.y}px`,
            borderColor: hoverCardData.color,
            boxShadow: `0 0 20px ${hoverCardData.color}40`
          }}
        >
          <div className="hover-card-header" style={{ color: hoverCardData.color }}>
            {hoverCardData.title}
          </div>
          <div className="hover-card-content">
            {hoverCardData.details.map((detail, idx) => (
              <div key={idx} className="hover-card-detail">{detail}</div>
            ))}
          </div>
        </div>
      )}

      {/* Left side panels */}
      <div className="left-panels-container">
        <StatsPanel 
          id="global-stats"
          title="GLOBAL STATS"
          visible={!focusMode && (!autoHidePanels.global || panelStates.global)}
          autoHide={autoHidePanels.global}
          onHover={() => {
            highlightTargetRef.current = 'all'
            if (autoHidePanels.global) setPanelStates(prev => ({...prev, global: true}))
          }}
          onHoverEnd={() => {
            highlightTargetRef.current = null
            if (autoHidePanels.global) setPanelStates(prev => ({...prev, global: false}))
          }}
        >
          <div className="stat-item">
            <span className="stat-label">Simulation Time:</span>
            <span className="stat-value">{formatTime()}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Days Elapsed:</span>
            <span className="stat-value">{simState.day}</span> days
          </div>
          <div className="stat-item">
            <span className="stat-label">Active Fleet:</span>
            <span className="stat-value">
              {Array.isArray(simState.tankers) ? simState.tankers.length : (simState.tankers || 0)}
            </span> tankers in transit
          </div>
          <div className="stat-item">
            <span className="stat-label">Daily Throughput:</span>
            <span className="stat-value">{(simState.productionRate || 0).toLocaleString()}</span> bbl/day
          </div>
          <div className="stat-item">
            <span className="stat-label">Total Transported:</span>
            <span className="stat-value">{(simState.totalTransported / 1e6).toFixed(2)}M</span> barrels
          </div>
          <div className="stat-item">
            <span className="stat-label">In Transit:</span>
            <span className="stat-value">
              {Array.isArray(simState.tankers) 
                ? (simState.tankers.length * simState.tankerCapacity / 1e6).toFixed(1) + 'M'
                : '0'
              }
            </span> barrels
          </div>
        </StatsPanel>

        {/* Source stats panels */}
        {sources.map((source, index) => (
          <StatsPanel 
            key={source.key}
            id={`${source.key}-stats`}
            title={source.name.toUpperCase()}
            visible={!focusMode && (!autoHidePanels.sources || panelStates[source.key] || false)}
            autoHide={autoHidePanels.sources}
            onHover={() => {
              highlightTargetRef.current = source.key
              if (autoHidePanels.sources) setPanelStates(prev => ({...prev, [source.key]: true}))
            }}
            onHoverEnd={() => {
              highlightTargetRef.current = null
              if (autoHidePanels.sources) setPanelStates(prev => ({...prev, [source.key]: false}))
            }}
          >
            <div className="stat-item">
              <span className="stat-label">Proven Reserves:</span>
              <span className="stat-value">{(source.reserves / 1e9).toFixed(1)}B</span> barrels
            </div>
            <div className="stat-item">
              <span className="stat-label">Cumulative Extraction:</span>
              <span className="stat-value">{((simState.venezuelaExtracted || 0) / 1e6).toFixed(2)}M</span> barrels
            </div>
            <div className="stat-item">
              <span className="stat-label">Production Rate:</span>
              <span className="stat-value">{(simState.productionRate || 0).toLocaleString()}</span> bbl/day
            </div>
            <div className="stat-item">
              <span className="stat-label">Reserve Life:</span>
              <span className="stat-value">
                {simState.productionRate ? ((source.reserves - (simState.venezuelaExtracted || 0)) / simState.productionRate / 365).toFixed(0) : '0'}
              </span> years
            </div>
            <div className="stat-item">
              <span className="stat-label">Fleet Capacity:</span>
              <span className="stat-value">{(simState.tankerCapacity / 1e6).toFixed(1)}M</span> bbl/tanker
            </div>
          </StatsPanel>
        ))}

        <StatsPanel 
          id="destinations-stats"
          title="DESTINATIONS"
          visible={!focusMode && (!autoHidePanels.destinations || panelStates.destinations)}
          autoHide={autoHidePanels.destinations}
          onHover={() => {
            highlightTargetRef.current = 'all'
            if (autoHidePanels.destinations) setPanelStates(prev => ({...prev, destinations: true}))
          }}
          onHoverEnd={() => {
            highlightTargetRef.current = null
            if (autoHidePanels.destinations) setPanelStates(prev => ({...prev, destinations: false}))
          }}
        >
          {destinations.map(dest => {
            const destData = simState.destinations[dest.key] || { received: 0, imports: {} }
            return (
              <div key={dest.key} className="dest-stat-group">
                <div 
                  className="stat-item stat-item-hoverable"
                  onMouseEnter={() => highlightTargetRef.current = dest.key}
                  onMouseLeave={() => highlightTargetRef.current = null}
                >
                  <span className="stat-label">{dest.name}:</span>
                  <span className="stat-value">
                    {((destData.received || 0) / 1e6).toFixed(2)}M
                  </span> barrels received
                </div>
                {/* Show imports by source */}
                {sources.map(source => {
                  const importAmount = destData.imports?.[source.key] || 0
                  if (importAmount === 0 && destData.received === 0) return null
                  // Calculate number of tankers that have delivered
                  const tankerCount = Math.floor(importAmount / simState.tankerCapacity)
                  return (
                    <div 
                      key={source.key}
                      className="stat-item stat-subitem"
                      style={{ marginLeft: '15px', fontSize: '11px' }}
                      onMouseEnter={() => highlightTargetRef.current = source.key}
                      onMouseLeave={() => highlightTargetRef.current = null}
                    >
                      <span className="stat-label" style={{ color: source.color }}>
                        ↳ From {source.name}:
                      </span>
                      <span className="stat-value">{(importAmount / 1e6).toFixed(2)}M</span> barrels
                      {tankerCount > 0 && (
                        <span style={{ fontSize: '10px', opacity: 0.7 }}> ({tankerCount} shipments)</span>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </StatsPanel>
      </div>

      {/* Right side panel - Parameters */}
      <GUIPanel 
        simState={simState} 
        setSimState={setSimState}
        simStateRef={simStateRef}
        visible={!focusMode && (!autoHidePanels.parameters || panelStates.parameters)}
        autoHide={autoHidePanels.parameters}
        onHover={() => {
          if (autoHidePanels.parameters) setPanelStates(prev => ({...prev, parameters: true}))
        }}
        onHoverEnd={() => {
          if (autoHidePanels.parameters) setPanelStates(prev => ({...prev, parameters: false}))
        }}
        animationSpeed={animationSpeed}
        setAnimationSpeed={setAnimationSpeed}
        selectedScenarioRef={selectedScenarioRef}
        sources={sources}
        destinations={destinations}
        selectedDestinationKeysRef={selectedDestinationKeysRef}
        selectedDestinationKeys={selectedDestinationKeys}
        setSelectedDestinationKeys={setSelectedDestinationKeys}
      />
      
      {/* Focus mode summary */}
      {focusMode && (
        <div className="focus-summary">
          <div className="focus-stat">
            <span className="focus-label">Barrels/Day:</span>
            <span className="focus-value">{(simState.productionRate || 0).toLocaleString()}</span>
          </div>
          <div className="focus-stat">
            <span className="focus-label">Active Tankers:</span>
            <span className="focus-value">{simState.tankers.length}</span>
          </div>
          <div className="focus-stat">
            <span className="focus-label">Total Delivered:</span>
            <span className="focus-value">{(simState.totalTransported || 0).toLocaleString()}</span>
          </div>
        </div>
      )}

      <div ref={mountRef} className="canvas-container" />
    </div>
  )
}

function StatsPanel({ id, title, children, style, visible = true, autoHide = false, onHover, onHoverEnd, highlightTarget }) {
  const [collapsed, setCollapsed] = useState(false)

  if (!visible) return null

  return (
    <div 
      className={`stats-panel ${collapsed ? 'collapsed' : ''} ${autoHide ? 'auto-hide' : ''}`} 
      id={id} 
      style={style}
      onMouseEnter={onHover}
      onMouseLeave={onHoverEnd}
    >
      <div className="stats-header" onClick={() => setCollapsed(!collapsed)}>
        <h3>{title}</h3>
        <button className="close-btn" onClick={(e) => { e.stopPropagation(); setCollapsed(!collapsed) }}>
          −
        </button>
      </div>
      {!collapsed && <div className="stats-content">{children}</div>}
    </div>
  )
}

function GUIPanel({ simState, setSimState, simStateRef, visible = true, autoHide = false, onHover, onHoverEnd, animationSpeed, setAnimationSpeed, selectedScenarioRef, sources = [], destinations = [], selectedDestinationKeysRef, selectedDestinationKeys = [], setSelectedDestinationKeys }) {
  const [collapsed, setCollapsed] = useState(false)
  const [selectedScenarioIndex, setSelectedScenarioIndex] = useState('')
  const [selectedSourceKeys, setSelectedSourceKeys] = useState(sources.length > 0 ? [sources[0].key] : [])
  
  // Update selected sources when sources load or change
  useEffect(() => {
    if (sources.length > 0 && selectedSourceKeys.length === 0) {
      setSelectedSourceKeys([sources[0].key])
      // Also update activeSourceKey in ref
      if (simStateRef) {
        simStateRef.current.activeSourceKey = sources[0].key
        setSimState(prev => ({ ...prev, activeSourceKey: sources[0].key }))
      }
    }
  }, [sources, selectedSourceKeys, simStateRef, setSimState])
  
  // Update selected destinations when destinations load or change
  useEffect(() => {
    if (destinations.length > 0 && selectedDestinationKeys.length === 0) {
      const allKeys = destinations.map(d => d.key)
      setSelectedDestinationKeys(allKeys)
    }
  }, [destinations, selectedDestinationKeys])
  
  // Update active source key when selection changes
  useEffect(() => {
    if (selectedSourceKeys.length > 0 && simStateRef) {
      const activeKey = selectedSourceKeys[0] // Use first selected as primary
      if (simStateRef.current.activeSourceKey !== activeKey) {
        simStateRef.current.activeSourceKey = activeKey
        setSimState(prev => ({ ...prev, activeSourceKey: activeKey }))
      }
    }
  }, [selectedSourceKeys, simStateRef, setSimState])
  
  const scenarios = [
    { name: 'Balanced (default)', production: 750000, capacity: 2000000, speed: 15, spawn: 2 },
    { name: 'Surge Production', production: 1200000, capacity: 2000000, speed: 15, spawn: 3 },
    { name: 'Slow Fleet / Congestion', production: 500000, capacity: 2000000, speed: 12, spawn: 1 },
    { name: 'High-Capacity Tankers', production: 750000, capacity: 3000000, speed: 15, spawn: 1 },
    { name: 'Stress Test', production: 1500000, capacity: 2500000, speed: 18, spawn: 4 }
  ]
  
  const applyScenario = (scenario, immediate = false) => {
    if (!scenario || !simStateRef) return
    
    // Store selected scenario in ref so it can be applied when START is clicked
    selectedScenarioRef.current = scenario
    
    // If immediate is true or simulation is already running, apply immediately
    if (immediate || !simState.isPaused) {
      simStateRef.current.productionRate = scenario.production
      simStateRef.current.tankerCapacity = scenario.capacity
      simStateRef.current.tankerSpeed = scenario.speed
      simStateRef.current.spawnRate = scenario.spawn
      
      setSimState(prev => ({
        ...prev,
        productionRate: scenario.production,
        tankerCapacity: scenario.capacity,
        tankerSpeed: scenario.speed,
        spawnRate: scenario.spawn
      }))
      console.log(`Scenario "${scenario.name}" applied immediately`)
    } else {
      console.log(`Scenario "${scenario.name}" selected - will apply when START is clicked`)
    }
  }

  if (!visible) return null

  return (
    <div 
      className={`gui-panel-right ${collapsed ? 'collapsed' : ''} ${autoHide ? 'auto-hide' : ''}`} 
      id="gui-panel"
      onMouseEnter={onHover}
      onMouseLeave={onHoverEnd}
    >
      <div className="gui-header" onClick={() => setCollapsed(!collapsed)}>
        <h3>PARAMETERS</h3>
        <button className="close-btn" onClick={(e) => { e.stopPropagation(); setCollapsed(!collapsed) }}>
          −
        </button>
      </div>
      {!collapsed && (
        <div className="gui-content">
          <div className="param-group">
            <label>Simulation Speed:</label>
            <input 
              type="range" 
              id="simulation-speed" 
              min="0" 
              max="3" 
              value={animationSpeed === 1 ? 0 : animationSpeed === 5 ? 1 : animationSpeed === 10 ? 2 : 3} 
              step="1"
              onChange={(e) => {
                const index = parseInt(e.target.value)
                const speeds = [1, 5, 10, 50]
                setAnimationSpeed(speeds[index])
              }}
            />
            <div className="param-value">
              <span className="speed-indicator">{animationSpeed}x</span>
              <span className="speed-label">
                {animationSpeed === 1 ? 'Normal' : 
                 animationSpeed === 5 ? 'Fast' :
                 animationSpeed === 10 ? 'Very Fast' :
                 animationSpeed === 50 ? 'Ultra Fast' : ''}
              </span>
            </div>
            <div className="speed-options">
              <button 
                className={`speed-btn ${animationSpeed === 1 ? 'active' : ''}`}
                onClick={() => setAnimationSpeed(1)}
                title="Normal speed - Real-time simulation"
              >
                1x
              </button>
              <button 
                className={`speed-btn ${animationSpeed === 5 ? 'active' : ''}`}
                onClick={() => setAnimationSpeed(5)}
                title="5x speed - Accelerated simulation"
              >
                5x
              </button>
              <button 
                className={`speed-btn ${animationSpeed === 10 ? 'active' : ''}`}
                onClick={() => setAnimationSpeed(10)}
                title="10x speed - Fast simulation"
              >
                10x
              </button>
              <button 
                className={`speed-btn ${animationSpeed === 50 ? 'active' : ''}`}
                onClick={() => setAnimationSpeed(50)}
                title="50x speed - Maximum speed"
              >
                50x
              </button>
            </div>
          </div>
          <div className="param-group">
            <DropdownCheckbox
              label="Source Countries"
              options={sources}
              selectedValues={selectedSourceKeys}
              onChange={(keys) => {
                setSelectedSourceKeys(keys)
                if (keys.length > 0 && sources.length > 0) {
                  // Use first selected source as primary
                  const primarySource = sources.find(s => s.key === keys[0])
                  if (primarySource && simStateRef) {
                    const defaultProductionRate = primarySource.productionRate || 750000
                    const defaultReserves = primarySource.reserves || 300000000000
                    
                    simStateRef.current.productionRate = defaultProductionRate
                    simStateRef.current.venezuelaReserves = defaultReserves
                    simStateRef.current.activeSourceKey = keys[0]
                    
                    setSimState(prev => ({
                      ...prev,
                      productionRate: defaultProductionRate,
                      venezuelaReserves: defaultReserves,
                      activeSourceKey: keys[0]
                    }))
                    console.log(`Switched to source: ${primarySource.name}`)
                  }
                }
              }}
              getLabel={(opt) => opt.name}
              getValue={(opt) => opt.key}
            />
            {selectedSourceKeys.length > 0 && (
              <div className="scenario-hint" style={{ fontSize: '11px', marginTop: '4px' }}>
                {selectedSourceKeys.length === 1 
                  ? sources.find(s => s.key === selectedSourceKeys[0])?.description || 'Active source'
                  : `${selectedSourceKeys.length} sources selected`
                }
              </div>
            )}
          </div>
          <div className="param-group">
            <DropdownCheckbox
              label="Destination Countries"
              options={destinations}
              selectedValues={selectedDestinationKeys}
              onChange={(keys) => {
                setSelectedDestinationKeys(keys)
                if (selectedDestinationKeysRef) {
                  selectedDestinationKeysRef.current = keys
                }
                console.log(`Selected ${keys.length} destination(s): ${keys.join(', ')}`)
              }}
              getLabel={(opt) => opt.name}
              getValue={(opt) => opt.key}
            />
            {selectedDestinationKeys.length > 0 && (
              <div className="scenario-hint" style={{ fontSize: '11px', marginTop: '4px' }}>
                {selectedDestinationKeys.length === destinations.length
                  ? 'All destinations selected'
                  : `${selectedDestinationKeys.length} destination(s) selected`
                }
              </div>
            )}
          </div>
          <div className="param-group">
            <label>Scenario Preset:</label>
            <select 
              id="scenario-select"
              className="scenario-select"
              value={selectedScenarioIndex}
              onChange={(e) => {
                const idx = parseInt(e.target.value)
                if (!isNaN(idx) && idx >= 0 && idx < scenarios.length) {
                  const scenario = scenarios[idx]
                  setSelectedScenarioIndex(e.target.value)
                  // Apply scenario immediately if simulation is already running (simTime > 0), otherwise store for START
                  const isRunning = !simState.isPaused && simState.simTime > 0
                  applyScenario(scenario, isRunning)
                } else {
                  setSelectedScenarioIndex('')
                  selectedScenarioRef.current = null
                  console.log('Scenario selection cleared')
                }
              }}
            >
              <option value="">Select a scenario...</option>
              {scenarios.map((scenario, idx) => (
                <option key={idx} value={idx}>{scenario.name}</option>
              ))}
            </select>
            {selectedScenarioIndex && selectedScenarioRef.current && (
              <div className="scenario-hint">
                {simState.isPaused && simState.simTime === 0 
                  ? 'Will apply when you click START'
                  : `Applied: ${selectedScenarioRef.current.name}`
                }
              </div>
            )}
          </div>
          <div className="param-group">
            <label>Production Rate (barrels/day):</label>
            <input 
              type="range" 
              id="production-rate" 
              min="10000" 
              max="1000000" 
              value={simState.productionRate || 750000} 
              step="10000"
              onChange={(e) => {
                const val = parseInt(e.target.value)
                simStateRef.current.productionRate = val
                setSimState(prev => ({ ...prev, productionRate: val }))
              }}
            />
            <div className="param-value">{(simState.productionRate || 0).toLocaleString()}</div>
          </div>
          <div className="param-group">
            <label>Tanker Capacity (barrels):</label>
            <input 
              type="range" 
              id="tanker-capacity" 
              min="500000" 
              max="3000000" 
              value={simState.tankerCapacity} 
              step="100000"
              onChange={(e) => {
                const val = parseInt(e.target.value)
                simStateRef.current.tankerCapacity = val
                setSimState(prev => ({ ...prev, tankerCapacity: val }))
              }}
            />
            <div className="param-value">{simState.tankerCapacity.toLocaleString()}</div>
          </div>
          <div className="param-group">
            <label>Tanker Speed (knots):</label>
            <input 
              type="range" 
              id="tanker-speed" 
              min="10" 
              max="25" 
              value={simState.tankerSpeed} 
              step="1"
              onChange={(e) => {
                const val = parseInt(e.target.value)
                simStateRef.current.tankerSpeed = val
                setSimState(prev => ({ ...prev, tankerSpeed: val }))
              }}
            />
            <div className="param-value">{simState.tankerSpeed} knots (~{Math.round(simState.tankerSpeed * 1.852)} km/h)</div>
          </div>
          <div className="param-group">
            <label>Tanker Spawn Rate (per day):</label>
            <input 
              type="range" 
              id="spawn-rate" 
              min="1" 
              max="20" 
              value={simState.spawnRate} 
              step="1"
              onChange={(e) => {
                const val = parseInt(e.target.value)
                simStateRef.current.spawnRate = val
                setSimState(prev => ({ ...prev, spawnRate: val }))
              }}
            />
            <div className="param-value">{simState.spawnRate}</div>
          </div>
        </div>
      )}
    </div>
  )
}

function SettingsPanel({ globeBrightness, setGlobeBrightness, autoHidePanels, setAutoHidePanels, onClose }) {
  return (
    <div className="settings-panel">
      <div className="settings-content">
        <div className="settings-header">
          <h3>⚙️ SETTINGS</h3>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        
        <div className="settings-section">
          <h4>Visual Settings</h4>
          
          <div className="setting-item">
            <label>Globe Wireframe Brightness:</label>
            <div className="setting-control">
              <input
                type="range"
                min="0"
                max="0.5"
                step="0.01"
                value={globeBrightness}
                onChange={(e) => setGlobeBrightness(parseFloat(e.target.value))}
              />
              <span className="setting-value">{(globeBrightness * 100).toFixed(0)}%</span>
            </div>
            <div className="setting-description">Lower values reduce green wireframe glow</div>
          </div>
        </div>
        
        <div className="settings-section">
          <h4>Panel Auto-Hide</h4>
          <div className="setting-description">Panels will hide until hovered when enabled</div>
          
          <div className="setting-item">
            <label>
              <input
                type="checkbox"
                checked={autoHidePanels.global}
                onChange={(e) => setAutoHidePanels(prev => ({...prev, global: e.target.checked}))}
              />
              Auto-hide Global Stats
            </label>
          </div>
          
          <div className="setting-item">
            <label>
              <input
                type="checkbox"
                checked={autoHidePanels.sources}
                onChange={(e) => setAutoHidePanels(prev => ({...prev, sources: e.target.checked}))}
              />
              Auto-hide Source Stats
            </label>
          </div>
          
          <div className="setting-item">
            <label>
              <input
                type="checkbox"
                checked={autoHidePanels.destinations}
                onChange={(e) => setAutoHidePanels(prev => ({...prev, destinations: e.target.checked}))}
              />
              Auto-hide Destination Stats
            </label>
          </div>
          
          <div className="setting-item">
            <label>
              <input
                type="checkbox"
                checked={autoHidePanels.parameters}
                onChange={(e) => setAutoHidePanels(prev => ({...prev, parameters: e.target.checked}))}
              />
              Auto-hide Parameters Panel
            </label>
          </div>
        </div>
      </div>
    </div>
  )
}

export default App
