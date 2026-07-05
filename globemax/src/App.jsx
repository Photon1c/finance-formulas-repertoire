import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const LogisticsGlobe = () => {
  const containerRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [panelExpanded, setPanelExpanded] = useState(false);
  const [deployMode, setDeployMode] = useState(null); // 'cargo', 'ship', 'plane', etc.
  const [routeMode, setRouteMode] = useState(false);
  const [selectedElement, setSelectedElement] = useState(null);
  const [elements, setElements] = useState([]);
  const [hoveredElement, setHoveredElement] = useState(null);
  const [settingOrigin, setSettingOrigin] = useState(false);
  const [settingDestination, setSettingDestination] = useState(false);
  
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const globeRef = useRef(null);
  const elementsRef = useRef([]);
  const routesRef = useRef([]);
  const isInitializedRef = useRef(false);
  const raycasterRef = useRef(null);
  const mouseRef = useRef(new THREE.Vector2());
  const currentRouteRef = useRef(null);
  const deployModeRef = useRef(null);
  const routeModeRef = useRef(false);
  const selectedElementRef = useRef(null);
  const settingOriginRef = useRef(false);
  const settingDestinationRef = useRef(false);
  const hoveredElementIdRef = useRef(null);
  const loadDatasetRef = useRef(null);

  // Sync refs with state so click handlers can access current values
  useEffect(() => {
    deployModeRef.current = deployMode;
    console.log('deployMode state updated:', deployMode, 'ref updated to:', deployModeRef.current);
  }, [deployMode]);

  useEffect(() => {
    routeModeRef.current = routeMode;
    console.log('routeMode state updated:', routeMode);
  }, [routeMode]);

  useEffect(() => {
    selectedElementRef.current = selectedElement;
    console.log('selectedElement state updated:', selectedElement?.id);
  }, [selectedElement]);

  useEffect(() => {
    settingOriginRef.current = settingOrigin;
  }, [settingOrigin]);

  useEffect(() => {
    settingDestinationRef.current = settingDestination;
  }, [settingDestination]);

  useEffect(() => {
    if (!containerRef.current) return;
    
    if (isInitializedRef.current) return;
    
    // Check WebGL support
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) {
        setError('WebGL is not supported in your browser');
        setLoading(false);
        return;
      }
    } catch (e) {
      setError('Failed to check WebGL support');
      setLoading(false);
      return;
    }

    // Clean up any existing renderer
    if (rendererRef.current) {
      try {
        const existingRenderer = rendererRef.current;
        if (existingRenderer.domElement && containerRef.current.contains(existingRenderer.domElement)) {
          containerRef.current.removeChild(existingRenderer.domElement);
        }
        existingRenderer.dispose();
        rendererRef.current = null;
      } catch (e) {
        console.warn('Error cleaning up existing renderer:', e);
      }
    }

    while (containerRef.current.firstChild) {
      containerRef.current.removeChild(containerRef.current.firstChild);
    }
    
    isInitializedRef.current = true;

    // Scene setup
    const scene = new THREE.Scene();
    scene.name = 'main_scene';
    sceneRef.current = scene;
    scene.background = new THREE.Color(0x0a0a0a);

    // Camera setup
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    const startPosition = { x: 0, y: -280, z: 160 };
    const targetPosition = { x: 0, y: 0, z: 220 };
    camera.position.set(startPosition.x, startPosition.y, startPosition.z);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;
    
    let introProgress = 0;
    const introDuration = 3000;
    const introStartTime = Date.now();
    let introComplete = false;
    let bordersLoaded = false;

    // Renderer setup
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ 
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: false,
        failIfMajorPerformanceCaveat: false
      });
      
      if (!renderer.getContext()) {
        throw new Error('WebGL context could not be created');
      }
      
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      containerRef.current.appendChild(renderer.domElement);
      rendererRef.current = renderer;
    } catch (error) {
      console.error('Failed to create WebGL renderer:', error);
      setError(`Failed to initialize WebGL: ${error.message}`);
      setLoading(false);
      isInitializedRef.current = false;
      return;
    }

    // Create globe group
    const globeGroup = new THREE.Group();
    globeGroup.name = 'globe_group';
    // Rotate globe to match standard orientation (prime meridian facing forward)
    globeGroup.rotation.y = 0; // Can adjust if needed for correct orientation
    scene.add(globeGroup);
    globeRef.current = globeGroup;

    const globeRadius = 110;
    // Routes and elements exactly on the globe surface (radius = globeRadius).
    // No offset — path lines and moving assets use the same radius as the sphere.
    const elementElevation = 0;
    const routeElevation = 0;
    const markerElevation = 0;
    const geometry = new THREE.SphereGeometry(globeRadius, 64, 64);
    
    // Create golden glowing globe material
    const goldenGlowMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd700,
      emissive: 0xffaa00,
      emissiveIntensity: 0.5,
      metalness: 0.8,
      roughness: 0.2,
      side: THREE.DoubleSide,
      name: 'globe_material'
    });
    
    const globe = new THREE.Mesh(geometry, goldenGlowMaterial);
    globe.name = 'globe';
    globeGroup.add(globe);

    // Add point light for glow effect
    const pointLight = new THREE.PointLight(0xffd700, 2, 500);
    pointLight.name = 'glow_light';
    pointLight.position.set(0, 0, 0);
    scene.add(pointLight);

    // Add ambient light
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    ambientLight.name = 'ambient_light';
    scene.add(ambientLight);

    // Function to convert lat/lon to 3D coordinates
    // Uses standard geographic coordinate system
    // lat: -90 (south) to +90 (north)
    // lon: -180 (west) to +180 (east)
    const latLonToVector3 = (lat, lon, radius) => {
      // Clamp lat/lon to valid ranges
      const clampedLat = Math.max(-90, Math.min(90, lat));
      const clampedLon = Math.max(-180, Math.min(180, lon));
      
      // Convert to radians
      const latRad = clampedLat * (Math.PI / 180);
      const lonRad = clampedLon * (Math.PI / 180);
      
      // Standard geographic to 3D conversion for Three.js (Y-up coordinate system)
      // This conversion matches real-world geography:
      // - Prime meridian (0°) faces forward (negative Z)
      // - Equator is horizontal (Y=0)
      // - North pole is at top (Y=radius)
      // - East is positive X, West is negative X
      const x = radius * Math.cos(latRad) * Math.sin(-lonRad); // Negate lon to fix mirroring
      const y = radius * Math.sin(latRad);
      const z = -radius * Math.cos(latRad) * Math.cos(-lonRad);
      
      return new THREE.Vector3(x, y, z);
    };

    // Helper function to interpolate along great circle
    // Uses the same coordinate conversion as latLonToVector3
    const interpolateGreatCircle = (lat1, lon1, lat2, lon2, t, radius) => {
      // Convert both points using the same conversion
      const v1 = latLonToVector3(lat1, lon1, radius);
      const v2 = latLonToVector3(lat2, lon2, radius);
      
      // Spherical linear interpolation (slerp)
      const dot = v1.dot(v2) / (radius * radius);
      const theta = Math.acos(Math.max(-1, Math.min(1, dot)));
      
      if (theta < 0.001) return v1.clone();
      
      const sinTheta = Math.sin(theta);
      const w1 = Math.sin((1 - t) * theta) / sinTheta;
      const w2 = Math.sin(t * theta) / sinTheta;
      
      return v1.multiplyScalar(w1).add(v2.multiplyScalar(w2)).normalize().multiplyScalar(radius);
    };

    const drawBorder = (coordinates, group, radius) => {
      if (!coordinates || coordinates.length < 2) return;
      
      const points = [];
      
      // Use actual coordinates directly - only interpolate for very long segments
      for (let i = 0; i < coordinates.length; i++) {
        const coord = coordinates[i];
        if (!coord || coord.length < 2) continue;
        
        const [lon, lat] = coord;
        
        // Validate coordinates
        if (typeof lat !== 'number' || typeof lon !== 'number' || 
            isNaN(lat) || isNaN(lon) ||
            lat < -90 || lat > 90 || lon < -180 || lon > 180) {
          continue;
        }
        
        // Convert to 3D position using actual coordinates
        const point = latLonToVector3(lat, lon, radius);
        points.push(point);
        
        // Only interpolate for very long segments (> 5 degrees) to prevent gaps
        // This preserves the natural shape of borders
        if (i < coordinates.length - 1) {
          const nextCoord = coordinates[i + 1];
          if (!nextCoord || nextCoord.length < 2) continue;
          
          const [nextLon, nextLat] = nextCoord;
          
          if (typeof nextLat !== 'number' || typeof nextLon !== 'number' ||
              isNaN(nextLat) || isNaN(nextLon)) {
            continue;
          }
          
          // Calculate great circle distance
          const lat1Rad = lat * (Math.PI / 180);
          const lon1Rad = lon * (Math.PI / 180);
          const lat2Rad = nextLat * (Math.PI / 180);
          const lon2Rad = nextLon * (Math.PI / 180);
          
          const dLat = lat2Rad - lat1Rad;
          const dLon = lon2Rad - lon1Rad;
          const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                    Math.cos(lat1Rad) * Math.cos(lat2Rad) *
                    Math.sin(dLon / 2) * Math.sin(dLon / 2);
          const angularDistance = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          
          // Only interpolate for segments longer than 5 degrees (keeps borders realistic)
          if (angularDistance > (5 * Math.PI / 180)) {
            // Use fewer steps to maintain natural border shape
            const steps = Math.min(Math.ceil(angularDistance * 5), 10);
            for (let j = 1; j < steps; j++) {
              const t = j / steps;
              const interpPoint = interpolateGreatCircle(lat, lon, nextLat, nextLon, t, radius);
              points.push(interpPoint);
            }
          }
        }
      }

      // Only create line if we have enough valid points
      if (points.length >= 2) {
        try {
          const lineGeometry = new THREE.BufferGeometry().setFromPoints(points);
          const lineMaterial = new THREE.LineBasicMaterial({ 
            color: 0xffffff, 
            transparent: true, 
            opacity: 0.7, // Slightly more visible
            name: 'border_material'
          });
          const line = new THREE.LineLoop(lineGeometry, lineMaterial);
          line.name = 'border_line';
          group.add(line);
        } catch (e) {
          console.warn('Error creating border line:', e);
        }
      }
    };

    // Load country borders after globe is visible
    const loadCountryBorders = async () => {
      // Wait for intro to complete
      await new Promise(resolve => setTimeout(resolve, 3500));
      
      try {
        // Use a more detailed GeoJSON source for realistic borders
        const response = await fetch('https://raw.githubusercontent.com/johan/world.geo.json/master/countries.geo.json');
        const geoData = await response.json();
        
        const borderGroup = new THREE.Group();
        borderGroup.name = 'country_borders';
        const radius = globeRadius + 0.5;

        let borderCount = 0;
        
        // Process all features with their actual coordinates
        geoData.features.forEach((feature, featureIndex) => {
          if (!feature || !feature.geometry) return;
          
          try {
            if (feature.geometry.type === 'Polygon') {
              // Polygon: first array is outer ring, rest are holes
              if (feature.geometry.coordinates && feature.geometry.coordinates.length > 0) {
                // Use outer ring (first coordinate array)
                const outerRing = feature.geometry.coordinates[0];
                if (outerRing && outerRing.length >= 3) {
                  drawBorder(outerRing, borderGroup, radius);
                  borderCount++;
                }
              }
            } else if (feature.geometry.type === 'MultiPolygon') {
              // MultiPolygon: array of polygons
              if (feature.geometry.coordinates && Array.isArray(feature.geometry.coordinates)) {
                feature.geometry.coordinates.forEach(multiPolygon => {
                  if (multiPolygon && multiPolygon.length > 0) {
                    // Use outer ring of each polygon
                    const outerRing = multiPolygon[0];
                    if (outerRing && outerRing.length >= 3) {
                      drawBorder(outerRing, borderGroup, radius);
                      borderCount++;
                    }
                  }
                });
              }
            }
          } catch (e) {
            console.warn(`Error processing feature ${featureIndex}:`, e);
          }
        });

        console.log(`Loaded ${borderCount} border polygons`);
        globeGroup.add(borderGroup);
        bordersLoaded = true;
        setLoading(false);
      } catch (error) {
        console.error('Error loading country borders:', error);
        setLoading(false);
      }
    };

    loadCountryBorders();

    // Raycaster for interactions
    const raycaster = new THREE.Raycaster();
    raycasterRef.current = raycaster;
    const mouse = new THREE.Vector2();
    mouseRef.current = mouse;

    // Element deployment system with neon effects
    const deployElement = (type, lat, lon) => {
      console.log('deployElement called:', { type, lat, lon });
      const id = Date.now();
      
      // Convert lat/lon to position in globe's local space
      // Elements are children of globeGroup, so they use local coordinates
      const position = latLonToVector3(lat, lon, globeRadius + elementElevation);
      
      console.log('Element position (local space):', position);
      
      // Neon colors for each element type
      const neonColors = {
        cargo: { main: 0x4477ff, glow: 0x00aaff, pulse: 0x88ccff },
        ship: { main: 0x00aaff, glow: 0x00ffff, pulse: 0x66eeff },
        plane: { main: 0x00ff88, glow: 0x00ffaa, pulse: 0x88ffcc },
        truck: { main: 0xffaa00, glow: 0xffcc00, pulse: 0xffdd66 }
      };
      
      const colors = neonColors[type] || { main: 0xffffff, glow: 0xffffff, pulse: 0xffffff };
      
      // Create neon element: group holds position; children at (0,0,0) so they stay on the path.
      // Small box/glow so they read on the surface, not as satellites.
      const geometry = new THREE.BoxGeometry(0.9, 0.9, 0.9);
      const material = new THREE.MeshStandardMaterial({
        color: colors.main,
        emissive: colors.glow,
        emissiveIntensity: 1.2,
        metalness: 0.9,
        roughness: 0.1,
        name: `material_${type}_${id}`
      });
      
      const elementMesh = new THREE.Mesh(geometry, material);
      elementMesh.name = `element_${id}_mesh`;
      elementMesh.position.set(0, 0, 0);
      elementMesh.userData = { id, type, lat, lon, route: [], pulseTime: 0 };
      
      const glowGeometry = new THREE.SphereGeometry(1, 16, 16);
      const glowMaterial = new THREE.MeshBasicMaterial({
        color: colors.glow,
        transparent: true,
        opacity: 0.4,
        name: `glow_material_${type}_${id}`
      });
      const glow = new THREE.Mesh(glowGeometry, glowMaterial);
      glow.name = `element_${id}_glow`;
      glow.position.set(0, 0, 0);
      
      const pulseGeometry = new THREE.RingGeometry(0.5, 0.8, 16);
      const pulseMaterial = new THREE.MeshBasicMaterial({
        color: colors.pulse,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
        name: `pulse_material_${type}_${id}`
      });
      const pulseRing = new THREE.Mesh(pulseGeometry, pulseMaterial);
      pulseRing.name = `element_${id}_pulse`;
      pulseRing.position.set(0, 0, 0);
      pulseRing.lookAt(0, 0, 0);
      
      const trailGeometry = new THREE.BufferGeometry();
      const trailMaterial = new THREE.LineBasicMaterial({
        color: colors.glow,
        transparent: true,
        opacity: 0.8,
        linewidth: 2
      });
      const trail = new THREE.Line(trailGeometry, trailMaterial);
      trail.name = `element_${id}_trail`;
      
      const elementGroup = new THREE.Group();
      elementGroup.name = `element_${id}_group`;
      elementGroup.position.copy(position);
      elementGroup.add(elementMesh);
      elementGroup.add(glow);
      elementGroup.add(pulseRing);
      elementGroup.add(trail);
      globeGroup.add(elementGroup);
      
      const element = {
        id,
        type,
        lat,
        lon,
        origin: { lat, lon }, // default: deployment click position is the origin
        destination: null, // { lat, lon }
        route: [], // Legacy - will be calculated from origin/destination
        mesh: elementGroup,
        elementMesh: elementMesh,
        glow: glow,
        pulseRing: pulseRing,
        trail: trail,
        currentRouteIndex: 0,
        progress: 0,
        pulseTime: 0,
        status: 'idle', // 'idle', 'traveling', 'loading', 'unloading'
        cargo: null
      };
      
      elementsRef.current.push(element);
      setElements(prev => [...prev, element]);
      
      console.log('Element deployed successfully:', element.id);
      return element;
    };


    // Route system - set origin/destination
    const setElementOrigin = (lat, lon, elementId) => {
      const element = elementsRef.current.find(e => e.id === elementId);
      if (!element) return;
      
      element.origin = { lat, lon };
      element.lat = lat;
      element.lon = lon;
      
      const position = latLonToVector3(lat, lon, globeRadius + elementElevation);
      element.mesh.position.copy(position);
      if (element.pulseRing) element.pulseRing.lookAt(0, 0, 0);
      
      // Update route if destination exists
      if (element.destination) {
        updateRouteVisualization(element);
      }
      
      setElements(prev => prev.map(e => e.id === elementId ? { ...e, origin: element.origin } : e));
    };

    const setElementDestination = (lat, lon, elementId) => {
      const element = elementsRef.current.find(e => e.id === elementId);
      if (!element) return;
      
      element.destination = { lat, lon };
      
      // Calculate route from origin to destination
      if (element.origin) {
        element.route = [element.origin, element.destination];
        element.status = 'traveling';
        element.progress = 0;
        element.currentRouteIndex = 0;
      }
      
      // Update route visualization
      updateRouteVisualization(element);
      
      setElements(prev => prev.map(e => e.id === elementId ? { ...e, destination: element.destination, route: element.route } : e));
    };

    // Load sample dataset (routes or tasks) and deploy assets with origin/destination
    loadDatasetRef.current = (data) => {
      const list = data.routes || data.tasks || [];
      list.forEach((r) => {
        const el = deployElement(r.type, r.origin.lat, r.origin.lon);
        if (el && r.destination) setElementDestination(r.destination.lat, r.destination.lon, el.id);
      });
    };

    // Create dashed line using shader
    const createDashedLine = (points, color, dashSize = 0.5, gapSize = 0.3) => {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      
      // Calculate cumulative distances along the line
      const positions = geometry.attributes.position;
      const lineDistances = [];
      let distance = 0;
      
      for (let i = 0; i < positions.count; i++) {
        if (i > 0) {
          const prev = new THREE.Vector3().fromBufferAttribute(positions, i - 1);
          const curr = new THREE.Vector3().fromBufferAttribute(positions, i);
          distance += prev.distanceTo(curr);
        }
        lineDistances.push(distance);
      }
      geometry.setAttribute('lineDistance', new THREE.Float32BufferAttribute(lineDistances, 1));
      
      // Custom shader material for dashed lines
      const material = new THREE.ShaderMaterial({
        uniforms: {
          dashSize: { value: dashSize },
          gapSize: { value: gapSize },
          color: { value: new THREE.Color(color) },
          opacity: { value: 0.9 }
        },
        vertexShader: `
          attribute float lineDistance;
          varying float vLineDistance;
          void main() {
            vLineDistance = lineDistance;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float dashSize;
          uniform float gapSize;
          uniform vec3 color;
          uniform float opacity;
          varying float vLineDistance;
          void main() {
            float pattern = mod(vLineDistance, dashSize + gapSize);
            if (pattern > dashSize) discard;
            gl_FragColor = vec4(color, opacity);
          }
        `,
        transparent: true,
        depthWrite: false
      });
      
      return new THREE.Line(geometry, material);
    };

    const updateRouteVisualization = (element) => {
      if (!element) return;
      
      // Remove old route visualization
      if (element.routeLine && globeGroup) {
        try {
          globeGroup.remove(element.routeLine);
          if (element.routeLine.geometry) element.routeLine.geometry.dispose();
          if (element.routeLine.material) element.routeLine.material.dispose();
        } catch (e) {
          console.warn('Error removing route line:', e);
        }
      }
      if (element.routeTrail && globeGroup) {
        try {
          globeGroup.remove(element.routeTrail);
          if (element.routeTrail.geometry) element.routeTrail.geometry.dispose();
          if (element.routeTrail.material) element.routeTrail.material.dispose();
        } catch (e) {
          console.warn('Error removing route trail:', e);
        }
      }
      
      // Use origin/destination if available, otherwise use route array
      let startPoint, endPoint;
      if (element.origin && element.destination) {
        startPoint = element.origin;
        endPoint = element.destination;
      } else if (element.route && element.route.length >= 2) {
        startPoint = element.route[0];
        endPoint = element.route[element.route.length - 1];
      } else {
        return; // No route to visualize
      }
      
      if (!startPoint || !endPoint) return;
      
      // Create smooth path from origin to destination
      const points = [];
      const steps = 100; // More steps for smoother curve
      
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        try {
          const pos = interpolateGreatCircle(
            startPoint.lat, startPoint.lon,
            endPoint.lat, endPoint.lon,
            t, globeRadius + routeElevation
          );
          points.push(pos);
        } catch (e) {
          console.warn('Error interpolating route:', e);
        }
      }
      
      if (points.length < 2) return;
      
      try {
        // Neon route colors based on element type
        const routeColors = {
          cargo: 0x4477ff,
          ship: 0x00aaff,
          plane: 0x00ff88,
          truck: 0xffaa00
        };
        const routeColor = routeColors[element.type] || 0x00ff88;
        
        // Create dashed line for travel path (supply chain flow)
        const routeLine = createDashedLine(points, routeColor, 0.8, 0.4);
        routeLine.name = `route_${element.id}`;
        element.routeLine = routeLine;
        globeGroup.add(routeLine);
        
        // Add glowing trail effect (solid line behind dashed)
        const trailGeometry = new THREE.BufferGeometry().setFromPoints(points);
        const trailMaterial = new THREE.LineBasicMaterial({
          color: routeColor,
          transparent: true,
          opacity: 0.2,
          name: `route_trail_${element.id}`
        });
        const trailLine = new THREE.Line(trailGeometry, trailMaterial);
        trailLine.name = `route_trail_${element.id}`;
        element.routeTrail = trailLine;
        globeGroup.add(trailLine);
        
        // Add origin and destination markers
        if (element.originMarker && globeGroup) {
          globeGroup.remove(element.originMarker);
          if (element.originMarker.geometry) element.originMarker.geometry.dispose();
          if (element.originMarker.material) element.originMarker.material.dispose();
        }
        if (element.destinationMarker && globeGroup) {
          globeGroup.remove(element.destinationMarker);
          if (element.destinationMarker.geometry) element.destinationMarker.geometry.dispose();
          if (element.destinationMarker.material) element.destinationMarker.material.dispose();
        }
        
        // Origin marker (green)
        const originPos = latLonToVector3(startPoint.lat, startPoint.lon, globeRadius + markerElevation);
        const originGeometry = new THREE.RingGeometry(1.5, 2, 16);
        const originMaterial = new THREE.MeshBasicMaterial({
          color: 0x00ff88,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide
        });
        const originMarker = new THREE.Mesh(originGeometry, originMaterial);
        originMarker.position.copy(originPos);
        originMarker.lookAt(0, 0, 0);
        originMarker.name = `origin_${element.id}`;
        element.originMarker = originMarker;
        globeGroup.add(originMarker);
        
        // Destination marker (red)
        const destPos = latLonToVector3(endPoint.lat, endPoint.lon, globeRadius + markerElevation);
        const destGeometry = new THREE.RingGeometry(1.5, 2, 16);
        const destMaterial = new THREE.MeshBasicMaterial({
          color: 0xff4444,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide
        });
        const destMarker = new THREE.Mesh(destGeometry, destMaterial);
        destMarker.position.copy(destPos);
        destMarker.lookAt(0, 0, 0);
        destMarker.name = `destination_${element.id}`;
        element.destinationMarker = destMarker;
        globeGroup.add(destMarker);
      } catch (e) {
        console.error('Error creating route visualization:', e);
      }
    };

    // Element movement animation with neon effects
    const animateElements = () => {
      if (!elementsRef.current || elementsRef.current.length === 0) return;
      
      const time = Date.now() * 0.001; // Time for pulsing effects
      
      elementsRef.current.forEach(element => {
        try {
          // Animate pulsing effect for all elements
          element.pulseTime = (element.pulseTime || 0) + 0.02;
          const pulse = Math.sin(element.pulseTime) * 0.3 + 0.7; // 0.4 to 1.0
          
          if (element.elementMesh && element.elementMesh.material) {
            element.elementMesh.material.emissiveIntensity = 0.8 + pulse * 0.4;
          }
          
          if (element.glow && element.glow.material) {
            element.glow.material.opacity = 0.3 + pulse * 0.2;
            element.glow.scale.set(1 + pulse * 0.1, 1 + pulse * 0.1, 1 + pulse * 0.1);
          }
          
          if (element.pulseRing && element.pulseRing.material) {
            element.pulseRing.material.opacity = 0.4 + pulse * 0.3;
            element.pulseRing.rotation.z += 0.01;
          }
          
          // Movement logic - use origin/destination if available
          let startPoint, endPoint;
          if (element.origin && element.destination) {
            startPoint = element.origin;
            endPoint = element.destination;
          } else if (element.route && element.route.length >= 2) {
            // Fallback to route array for backwards compatibility
            const currentIndex = (element.currentRouteIndex || 0) % element.route.length;
            const nextIndex = (currentIndex + 1) % element.route.length;
            startPoint = element.route[currentIndex];
            endPoint = element.route[nextIndex];
            
            element.progress = (element.progress || 0) + 0.005;
            if (element.progress >= 1) {
              element.progress = 0;
              element.currentRouteIndex = nextIndex;
            }
          } else {
            return; // No route to follow
          }
          
          if (!startPoint || !endPoint || 
              typeof startPoint.lat !== 'number' || typeof startPoint.lon !== 'number' ||
              typeof endPoint.lat !== 'number' || typeof endPoint.lon !== 'number') {
            return;
          }
          
          // Update progress for origin/destination routes
          if (element.origin && element.destination) {
            element.progress = (element.progress || 0) + 0.003; // Slower speed for long routes
            
            // Loop back to origin when reaching destination
            if (element.progress >= 1) {
              element.progress = 0;
              // Swap origin and destination for return trip (supply chain loop)
              const temp = element.origin;
              element.origin = element.destination;
              element.destination = temp;
              element.route = [element.origin, element.destination];
              updateRouteVisualization(element);
            }
          }
          
          const currentPos = latLonToVector3(
            startPoint.lat,
            startPoint.lon,
            globeRadius + elementElevation
          );
          const nextPos = latLonToVector3(
            endPoint.lat,
            endPoint.lon,
            globeRadius + elementElevation
          );
          
          const interpPos = interpolateGreatCircle(
            startPoint.lat, startPoint.lon,
            endPoint.lat, endPoint.lon,
            element.progress,
            globeRadius + elementElevation
          );
          
          if (element.mesh && interpPos) {
            element.mesh.position.copy(interpPos);
          }
          if (element.pulseRing) element.pulseRing.lookAt(0, 0, 0);
          
          if (element.trail && element.trail.geometry && interpPos) {
            const trailPoints = [];
            for (let i = 0; i < 5; i++) {
              const t = Math.max(0, element.progress - i * 0.1);
              if (t > 0) {
                const trailPos = interpolateGreatCircle(
                  startPoint.lat, startPoint.lon,
                  endPoint.lat, endPoint.lon,
                  t,
                  globeRadius + elementElevation
                );
                trailPoints.push(trailPos.clone().sub(interpPos));
              }
            }
            if (trailPoints.length > 1) {
              element.trail.geometry.setFromPoints(trailPoints);
            }
          }
          
          // Make element face direction of travel
          if (element.elementMesh && currentPos && nextPos) {
            try {
              const direction = new THREE.Vector3().subVectors(nextPos, currentPos);
              if (direction.length() > 0.001) {
                direction.normalize();
                const targetPos = interpPos.clone().add(direction);
                element.elementMesh.lookAt(targetPos);
              }
            } catch (e) {
              // Silently handle lookAt errors
            }
          }
          
          // Update element's current position for hover detection
          if (element.origin && element.destination) {
            element.lat = startPoint.lat + (endPoint.lat - startPoint.lat) * element.progress;
            element.lon = startPoint.lon + (endPoint.lon - startPoint.lon) * element.progress;
          }
        } catch (e) {
          console.warn('Error animating element:', e);
        }
      });
    };

    // Helper function to convert 3D point back to lat/lon
    // Inverse of latLonToVector3
    const vector3ToLatLon = (point, radius) => {
      // Normalize the point to get direction
      const normalized = point.clone().normalize();
      
      // Calculate latitude from Y component (y = sin(lat))
      const lat = Math.asin(Math.max(-1, Math.min(1, normalized.y))) * (180 / Math.PI);
      
      // Calculate longitude from X and Z components
      // x = cos(lat) * sin(-lon), z = -cos(lat) * cos(-lon)
      // So: atan2(-x, -z) gives us longitude (negate x to account for negated lon)
      const lon = -Math.atan2(normalized.x, -normalized.z) * (180 / Math.PI);
      
      return { lat, lon };
    };

    // Mouse interactions
    const onGlobeClick = (event) => {
      console.log('Globe click detected');
      
      if (!globe || !camera || !raycaster) {
        console.warn('Missing globe, camera, or raycaster');
        return;
      }
      
      mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
      
      try {
        raycaster.setFromCamera(mouse, camera);
        // Try intersecting with the globe mesh directly
        const intersects = raycaster.intersectObject(globe, true);
        
        console.log('Raycast intersects:', intersects.length, 'mouse:', mouse.x, mouse.y);
        
        if (intersects.length > 0) {
          const intersect = intersects[0];
          if (!intersect.point) {
            console.warn('No intersection point');
            return;
          }
          
          // Get intersection point in world space
          const worldPoint = intersect.point.clone();
          
          // Transform to globe's local coordinate space
          // This accounts for any rotation of the globeGroup
          globeGroup.updateMatrixWorld();
          const inverseMatrix = new THREE.Matrix4();
          inverseMatrix.copy(globeGroup.matrixWorld).invert();
          const localPoint = worldPoint.clone().applyMatrix4(inverseMatrix);
          
          // Normalize to get direction vector from center
          const direction = localPoint.normalize();
          
          // Convert normalized direction to lat/lon
          // Using the same formula as the inverse conversion
          const lat = Math.asin(Math.max(-1, Math.min(1, direction.y))) * (180 / Math.PI);
          const lon = -Math.atan2(direction.x, -direction.z) * (180 / Math.PI);
          
          console.log('Click conversion:', {
            worldPoint: worldPoint.toArray(),
            localPoint: localPoint.toArray(),
            direction: direction.toArray(),
            lat,
            lon
          });
          
          // Verify: convert back and check if it matches
          const testPos = latLonToVector3(lat, lon, globeRadius);
          const distance = testPos.distanceTo(localPoint.normalize().multiplyScalar(globeRadius));
          console.log('Verification - distance from click to converted position:', distance);
          
          // Use refs to get current state values (avoid closure issues)
          const currentDeployMode = deployModeRef.current;
          const currentRouteMode = routeModeRef.current;
          const currentSelectedElement = selectedElementRef.current;
          const currentSettingOrigin = settingOriginRef.current;
          const currentSettingDestination = settingDestinationRef.current;
          
          if (currentDeployMode) {
            console.log('Deploying element:', currentDeployMode);
            deployElement(currentDeployMode, lat, lon);
            setDeployMode(null);
          } else if (currentSettingOrigin && currentSelectedElement) {
            console.log('Setting origin for element:', currentSelectedElement.id);
            setElementOrigin(lat, lon, currentSelectedElement.id);
            setSettingOrigin(false);
            setSelectedElement(null);
          } else if (currentSettingDestination && currentSelectedElement) {
            console.log('Setting destination for element:', currentSelectedElement.id);
            setElementDestination(lat, lon, currentSelectedElement.id);
            setSettingDestination(false);
            setSelectedElement(null);
          } else if (currentRouteMode && currentSelectedElement) {
            console.log('Adding route point to element:', currentSelectedElement.id);
            addRoutePoint(lat, lon, currentSelectedElement.id);
          }
        } else {
          console.log('No intersection with globe');
        }
      } catch (e) {
        console.error('Error in globe click handler:', e);
      }
    };

    // Mouse drag to rotate
    let isDragging = false;
    let previousMousePosition = { x: 0, y: 0 };
    let rotationVelocity = { x: 0, y: 0 };
    const damping = 0.95;

    let mouseDownTime = 0;
    let mouseDownPos = { x: 0, y: 0 };
    let hasDragged = false;
    let dragThreshold = 5; // pixels
    
    const handleMouseDown = (e) => {
      mouseDownTime = Date.now();
      mouseDownPos = { x: e.clientX, y: e.clientY };
      hasDragged = false;
      isDragging = true;
      previousMousePosition = { x: e.clientX, y: e.clientY };
      rotationVelocity = { x: 0, y: 0 };
    };
    
    const handleMouseMove = (e) => {
      if (!isDragging) return;
      
      const deltaMove = {
        x: e.clientX - previousMousePosition.x,
        y: e.clientY - previousMousePosition.y
      };
      
      // Check if mouse has moved significantly (drag vs click)
      const totalMove = Math.abs(e.clientX - mouseDownPos.x) + Math.abs(e.clientY - mouseDownPos.y);
      if (totalMove > dragThreshold) {
        hasDragged = true;
      }
      
      // Only rotate if we've dragged
      if (hasDragged) {
        const rotationSpeed = 0.005;
        globeGroup.rotation.y += deltaMove.x * rotationSpeed;
        globeGroup.rotation.x += deltaMove.y * rotationSpeed;
        rotationVelocity.x = deltaMove.y * rotationSpeed;
        rotationVelocity.y = deltaMove.x * rotationSpeed;
      }
      
      previousMousePosition = { x: e.clientX, y: e.clientY };
    };
    
    const handleMouseUp = (e) => {
      const mouseUpTime = Date.now();
      const timeDiff = mouseUpTime - mouseDownTime;
      const moveDiff = Math.abs(e.clientX - mouseDownPos.x) + Math.abs(e.clientY - mouseDownPos.y);
      
      const wasClick = timeDiff < 300 && moveDiff < dragThreshold && !hasDragged;
      isDragging = false;
      
      // If it was a click (not a drag), handle as click
      if (wasClick) {
        // Use requestAnimationFrame to ensure state refs are current
        requestAnimationFrame(() => {
          onGlobeClick(e);
        });
      }
    };
    
    // Hover detection for elements
    const onMouseMoveHover = (event) => {
      // Don't check hover while dragging
      if (isDragging) return;
      
      if (!camera || !raycaster || elementsRef.current.length === 0) {
        if (hoveredElementIdRef.current !== null) {
          hoveredElementIdRef.current = null;
          setHoveredElement(null);
          document.body.style.cursor = 'default';
        }
        return;
      }
      
      mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
      
      raycaster.setFromCamera(mouse, camera);
      
      // Check for element intersections
      const elementMeshes = elementsRef.current
        .filter(e => e && e.elementMesh)
        .map(e => e.elementMesh);
      
      if (elementMeshes.length === 0) {
        if (hoveredElementIdRef.current !== null) {
          hoveredElementIdRef.current = null;
          setHoveredElement(null);
          document.body.style.cursor = 'default';
        }
        return;
      }
      
      const intersects = raycaster.intersectObjects(elementMeshes, false);
      
      if (intersects.length > 0) {
        const intersectedMesh = intersects[0].object;
        const element = elementsRef.current.find(e => e && e.elementMesh === intersectedMesh);
        if (element && element.id !== hoveredElementIdRef.current) {
          hoveredElementIdRef.current = element.id;
          setHoveredElement(element);
          document.body.style.cursor = 'pointer';
        }
      } else {
        if (hoveredElementIdRef.current !== null) {
          hoveredElementIdRef.current = null;
          setHoveredElement(null);
          document.body.style.cursor = 'default';
        }
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mousemove', onMouseMoveHover);
    window.addEventListener('mouseup', handleMouseUp);

    // Mouse wheel zoom
    let targetZoom = 220;
    let currentZoom = 160;
    const minZoom = 140;
    const maxZoom = 450;

    const onWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY;
      targetZoom += delta * 0.1;
      targetZoom = Math.max(minZoom, Math.min(maxZoom, targetZoom));
    };

    window.addEventListener('wheel', onWheel, { passive: false });

    // Animation loop
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    const animate = () => {
      requestAnimationFrame(animate);
      
      const currentTime = Date.now();
      const elapsed = currentTime - introStartTime;
      
      // Intro animation
      if (!introComplete && elapsed < introDuration) {
        introProgress = Math.min(elapsed / introDuration, 1);
        const easedProgress = easeOutCubic(introProgress);
        
        camera.position.x = startPosition.x + (targetPosition.x - startPosition.x) * easedProgress;
        camera.position.y = startPosition.y + (targetPosition.y - startPosition.y) * easedProgress;
        camera.position.z = startPosition.z + (targetPosition.z - startPosition.z) * easedProgress;
        camera.lookAt(0, 0, 0);
        
        currentZoom = startPosition.z + (targetPosition.z - startPosition.z) * easedProgress;
        targetZoom = targetPosition.z;
        
        if (introProgress >= 1) {
          introComplete = true;
        }
      } else if (!introComplete) {
        introComplete = true;
      }
      
      // Smooth zoom
      if (introComplete) {
        currentZoom += (targetZoom - currentZoom) * 0.1;
        camera.position.z = currentZoom;
      }
      
      // Momentum rotation
      if (!isDragging && introComplete) {
        globeGroup.rotation.y += rotationVelocity.y;
        globeGroup.rotation.x += rotationVelocity.x;
        rotationVelocity.x *= damping;
        rotationVelocity.y *= damping;
        globeGroup.rotation.y += 0.0005;
      }

      globeGroup.rotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, globeGroup.rotation.x));

      // Animate elements
      try {
        animateElements();
      } catch (e) {
        console.warn('Error in animateElements:', e);
      }

      // Only render if everything is valid
      if (renderer && renderer.getContext() && scene && camera && globeGroup) {
        try {
          // Ensure scene is valid before rendering
          if (scene.children && scene.children.length > 0) {
            renderer.render(scene, camera);
          }
        } catch (e) {
          // Suppress trim errors - they're often harmless Three.js internal issues
          if (!e.message || !e.message.includes('trim')) {
            console.error('Error rendering scene:', e);
          }
        }
      }
    };
    animate();

    // Handle resize
    const handleResize = () => {
      if (!camera || !renderer) return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    // Cleanup
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousemove', onMouseMoveHover);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', handleResize);
      
      try {
        const currentRenderer = rendererRef.current;
        if (currentRenderer && currentRenderer.domElement) {
          if (containerRef.current && containerRef.current.contains(currentRenderer.domElement)) {
            containerRef.current.removeChild(currentRenderer.domElement);
          }
        }
        
        const currentScene = sceneRef.current;
        if (currentScene) {
          currentScene.traverse((object) => {
            if (object.geometry) object.geometry.dispose();
            if (object.material) {
              if (Array.isArray(object.material)) {
                object.material.forEach(m => m.dispose());
              } else {
                object.material.dispose();
              }
            }
          });
        }
        
        if (currentRenderer) {
          try {
            currentRenderer.dispose();
            const context = currentRenderer.getContext();
            if (context) {
              const loseContext = context.getExtension('WEBGL_lose_context');
              if (loseContext) loseContext.loseContext();
            }
          } catch (e) {
            console.warn('Error disposing renderer:', e);
          }
        }
      } catch (error) {
        console.warn('Error during cleanup:', error);
      }
      
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      globeRef.current = null;
      elementsRef.current = [];
      loadDatasetRef.current = null;
      isInitializedRef.current = false;
    };
  }, []);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      {error && (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          color: '#ff6b6b',
          fontSize: '18px',
          textAlign: 'center',
          background: 'rgba(10, 10, 10, 0.9)',
          padding: '20px',
          borderRadius: '8px',
          border: '1px solid #ff6b6b',
          maxWidth: '500px'
        }}>
          <div style={{ marginBottom: '10px', fontWeight: 'bold' }}>WebGL Error</div>
          <div style={{ fontSize: '14px', marginBottom: '15px' }}>{error}</div>
          <button 
            onClick={() => window.location.reload()}
            style={{
              padding: '10px 20px',
              background: '#4477ff',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '14px'
            }}
          >
            Reload Page
          </button>
        </div>
      )}
      
      {loading && !error && (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          color: '#ffd700',
          fontSize: '18px',
          textAlign: 'center'
        }}>
          <div>Loading data integration platform...</div>
        </div>
      )}
      
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      
      {/* Side Panel */}
      <div style={{
        position: 'absolute',
        right: panelExpanded ? '0' : '-350px',
        top: '0',
        width: '350px',
        height: '100vh',
        background: 'rgba(10, 10, 10, 0.95)',
        borderLeft: '1px solid #4477ff',
        backdropFilter: 'blur(10px)',
        transition: 'right 0.3s ease',
        zIndex: 1000,
        overflowY: 'auto',
        padding: '20px'
      }}>
        <div style={{ color: 'white', marginBottom: '20px' }}>
          <h2 style={{ margin: '0 0 8px 0', fontSize: '22px', color: '#ffd700' }}>
            Insights & Controls
          </h2>
          <p style={{ margin: '0 0 20px 0', fontSize: '12px', color: '#888' }}>
            Visualize · Identify · Predict rupture events
          </p>

          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ fontSize: '13px', marginBottom: '10px', color: '#4477ff' }}>Load sample dataset</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                onClick={() => fetch('/datasets/shipping-routes.json').then((r) => r.json()).then((d) => loadDatasetRef.current?.(d))}
                style={{ padding: '10px', background: 'rgba(68, 119, 255, 0.2)', color: '#aad', border: '1px solid #4477ff', borderRadius: '6px', cursor: 'pointer', fontSize: '13px' }}
              >
                📦 Shipping routes
              </button>
              <button
                onClick={() => fetch('/datasets/shipping-tasks.json').then((r) => r.json()).then((d) => loadDatasetRef.current?.(d))}
                style={{ padding: '10px', background: 'rgba(68, 119, 255, 0.2)', color: '#aad', border: '1px solid #4477ff', borderRadius: '6px', cursor: 'pointer', fontSize: '13px' }}
              >
                📋 Shipping tasks
              </button>
            </div>
          </div>

          <div style={{ marginBottom: '30px' }}>
            <h3 style={{ fontSize: '16px', marginBottom: '15px', color: '#4477ff' }}>Deploy assets</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                onClick={() => {
                  const newMode = deployMode === 'cargo' ? null : 'cargo';
                  console.log('Cargo button clicked, setting deployMode to:', newMode);
                  setDeployMode(newMode);
                  setRouteMode(false);
                }}
                style={{
                  padding: '12px',
                  background: deployMode === 'cargo' ? '#4477ff' : 'rgba(68, 119, 255, 0.2)',
                  color: 'white',
                  border: '1px solid #4477ff',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: deployMode === 'cargo' ? 'bold' : 'normal'
                }}
              >
                📦 Deploy Cargo
              </button>
              <button
                onClick={() => {
                  const newMode = deployMode === 'ship' ? null : 'ship';
                  console.log('Ship button clicked, setting deployMode to:', newMode);
                  setDeployMode(newMode);
                  setRouteMode(false);
                }}
                style={{
                  padding: '12px',
                  background: deployMode === 'ship' ? '#00aaff' : 'rgba(0, 170, 255, 0.2)',
                  color: 'white',
                  border: '1px solid #00aaff',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: deployMode === 'ship' ? 'bold' : 'normal'
                }}
              >
                🚢 Deploy Ship
              </button>
              <button
                onClick={() => {
                  const newMode = deployMode === 'plane' ? null : 'plane';
                  console.log('Plane button clicked, setting deployMode to:', newMode);
                  setDeployMode(newMode);
                  setRouteMode(false);
                }}
                style={{
                  padding: '12px',
                  background: deployMode === 'plane' ? '#00ff88' : 'rgba(0, 255, 136, 0.2)',
                  color: 'white',
                  border: '1px solid #00ff88',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: deployMode === 'plane' ? 'bold' : 'normal'
                }}
              >
                ✈️ Deploy Plane
              </button>
              <button
                onClick={() => {
                  const newMode = deployMode === 'truck' ? null : 'truck';
                  console.log('Truck button clicked, setting deployMode to:', newMode);
                  setDeployMode(newMode);
                  setRouteMode(false);
                }}
                style={{
                  padding: '12px',
                  background: deployMode === 'truck' ? '#ffaa00' : 'rgba(255, 170, 0, 0.2)',
                  color: 'white',
                  border: '1px solid #ffaa00',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: deployMode === 'truck' ? 'bold' : 'normal'
                }}
              >
                🚚 Deploy Truck
              </button>
            </div>
          </div>

          {deployMode && (
            <div style={{
              padding: '15px',
              background: 'rgba(68, 119, 255, 0.3)',
              borderRadius: '6px',
              marginBottom: '20px',
              fontSize: '14px',
              color: '#fff',
              border: '2px solid #4477ff',
              animation: 'pulse 2s infinite',
              fontWeight: 'bold',
              textAlign: 'center'
            }}>
              Click on the globe to deploy {deployMode.toUpperCase()}
            </div>
          )}

          <div style={{ marginBottom: '30px' }}>
            <h3 style={{ fontSize: '16px', marginBottom: '15px', color: '#4477ff' }}>Active assets</h3>
            {elements.length === 0 ? (
              <div style={{ color: '#666', fontSize: '14px' }}>No assets. Load a sample or deploy on the globe.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {elements.map((element) => (
                  <div
                    key={element.id}
                    style={{
                      padding: '12px',
                      background: selectedElement?.id === element.id 
                        ? 'rgba(68, 119, 255, 0.3)' 
                        : 'rgba(68, 119, 255, 0.1)',
                      border: '1px solid #4477ff',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '14px',
                      marginBottom: '10px'
                    }}
                  >
                    <div style={{ fontWeight: 'bold', marginBottom: '8px' }}>
                      {element.type.charAt(0).toUpperCase() + element.type.slice(1)} #{element.id}
                    </div>
                    <div style={{ fontSize: '12px', color: '#aaa', marginBottom: '8px' }}>
                      Status: <span style={{ color: element.status === 'traveling' ? '#00ff88' : '#ffaa00' }}>
                        {element.status || 'idle'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedElement(element);
                          setSettingOrigin(true);
                          setSettingDestination(false);
                          setRouteMode(false);
                          setDeployMode(null);
                        }}
                        style={{
                          padding: '6px',
                          background: settingOrigin && selectedElement?.id === element.id 
                            ? '#00ff88' 
                            : 'rgba(0, 255, 136, 0.2)',
                          color: 'white',
                          border: '1px solid #00ff88',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          fontSize: '11px'
                        }}
                      >
                        📍 Set Origin
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedElement(element);
                          setSettingDestination(true);
                          setSettingOrigin(false);
                          setRouteMode(false);
                          setDeployMode(null);
                        }}
                        style={{
                          padding: '6px',
                          background: settingDestination && selectedElement?.id === element.id 
                            ? '#ff4444' 
                            : 'rgba(255, 68, 68, 0.2)',
                          color: 'white',
                          border: '1px solid #ff4444',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          fontSize: '11px'
                        }}
                      >
                        🎯 Set Destination
                      </button>
                    </div>
                    {(element.origin || element.destination) && (
                      <div style={{ fontSize: '11px', color: '#888', marginTop: '8px' }}>
                        {element.origin && (
                          <div>From: {element.origin.lat.toFixed(2)}°, {element.origin.lon.toFixed(2)}°</div>
                        )}
                        {element.destination && (
                          <div>To: {element.destination.lat.toFixed(2)}°, {element.destination.lon.toFixed(2)}°</div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {settingOrigin && selectedElement && (
            <div style={{
              padding: '10px',
              background: 'rgba(0, 255, 136, 0.2)',
              borderRadius: '6px',
              marginBottom: '20px',
              fontSize: '12px',
              color: '#00ff88',
              border: '1px solid #00ff88'
            }}>
              ✨ Click on the globe to set origin for {selectedElement.type}
            </div>
          )}
          
          {settingDestination && selectedElement && (
            <div style={{
              padding: '10px',
              background: 'rgba(255, 68, 68, 0.2)',
              borderRadius: '6px',
              marginBottom: '20px',
              fontSize: '12px',
              color: '#ff4444',
              border: '1px solid #ff4444'
            }}>
              ✨ Click on the globe to set destination for {selectedElement.type}
            </div>
          )}
          
          {routeMode && selectedElement && (
            <div style={{
              padding: '10px',
              background: 'rgba(0, 255, 136, 0.1)',
              borderRadius: '6px',
              marginBottom: '20px',
              fontSize: '12px',
              color: '#aaa'
            }}>
              Click on the globe to add waypoints to {selectedElement.type} route
            </div>
          )}
        </div>
      </div>

      {/* Panel Toggle Button */}
      <button
        onClick={() => setPanelExpanded(!panelExpanded)}
        style={{
          position: 'absolute',
          right: panelExpanded ? '350px' : '0',
          top: '50%',
          transform: 'translateY(-50%)',
          width: '40px',
          height: '80px',
          background: 'rgba(10, 10, 10, 0.9)',
          border: '1px solid #4477ff',
          borderRight: 'none',
          borderTopLeftRadius: '8px',
          borderBottomLeftRadius: '8px',
          color: '#ffd700',
          fontSize: '20px',
          cursor: 'pointer',
          zIndex: 1001,
          transition: 'right 0.3s ease',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        {panelExpanded ? '→' : '←'}
      </button>

      {/* Hover Card */}
      {hoveredElement && (
        <div style={{
          position: 'absolute',
          top: '20px',
          left: '20px',
          background: 'rgba(10, 10, 10, 0.95)',
          border: '2px solid #4477ff',
          borderRadius: '12px',
          padding: '20px',
          color: 'white',
          minWidth: '280px',
          backdropFilter: 'blur(10px)',
          boxShadow: '0 4px 20px rgba(68, 119, 255, 0.3)',
          zIndex: 1000
        }}>
          <div style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center',
            marginBottom: '15px'
          }}>
            <h3 style={{ 
              margin: 0, 
              fontSize: '20px', 
              color: '#ffd700',
              textTransform: 'capitalize'
            }}>
              {hoveredElement.type} #{hoveredElement.id}
            </h3>
            <button
              onClick={() => setHoveredElement(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#999',
                cursor: 'pointer',
                fontSize: '24px',
                padding: '0',
                width: '24px',
                height: '24px'
              }}
            >
              ×
            </button>
          </div>
          
          <div style={{ fontSize: '14px', lineHeight: '1.8' }}>
            <div style={{ marginBottom: '10px' }}>
              <strong style={{ color: '#4477ff' }}>Status:</strong>{' '}
              <span style={{ 
                color: hoveredElement.status === 'traveling' ? '#00ff88' : '#ffaa00' 
              }}>
                {hoveredElement.status || 'idle'}
              </span>
            </div>
            
            <div style={{ marginBottom: '10px' }}>
              <strong style={{ color: '#4477ff' }}>Position:</strong>{' '}
              {hoveredElement.lat?.toFixed(2)}°, {hoveredElement.lon?.toFixed(2)}°
            </div>
            
            {hoveredElement.origin && (
              <div style={{ marginBottom: '10px' }}>
                <strong style={{ color: '#00ff88' }}>📍 Origin:</strong>{' '}
                {hoveredElement.origin.lat.toFixed(2)}°, {hoveredElement.origin.lon.toFixed(2)}°
              </div>
            )}
            
            {hoveredElement.destination && (
              <div style={{ marginBottom: '10px' }}>
                <strong style={{ color: '#ff4444' }}>🎯 Destination:</strong>{' '}
                {hoveredElement.destination.lat.toFixed(2)}°, {hoveredElement.destination.lon.toFixed(2)}°
              </div>
            )}
            
            {!hoveredElement.origin && !hoveredElement.destination && (
              <div style={{ 
                padding: '10px', 
                background: 'rgba(255, 170, 0, 0.1)', 
                borderRadius: '6px',
                fontSize: '12px',
                color: '#ffaa00'
              }}>
                No route. Set destination in panel to track and predict rupture risk.
              </div>
            )}
            
            {hoveredElement.origin && hoveredElement.destination && (
              <div style={{ 
                marginTop: '10px',
                padding: '10px', 
                background: 'rgba(0, 255, 136, 0.1)', 
                borderRadius: '6px',
                fontSize: '12px',
                color: '#00ff88'
              }}>
                ✓ Flow active · Rupture risk: low
              </div>
            )}
          </div>
        </div>
      )}

      {/* Title & tagline */}
      <div style={{
        position: 'absolute',
        top: '20px',
        left: hoveredElement ? '320px' : '20px',
        transition: 'left 0.3s ease',
        zIndex: 999
      }}>
        <div style={{ color: '#ffd700', fontSize: '28px', fontWeight: 'bold', textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>
          Data Fusion Globe
        </div>
        <div style={{ color: '#888', fontSize: '13px', marginTop: '4px' }}>
          AI & data integration — combine, analyze, manage complex datasets
        </div>
      </div>

      {/* Insights: rupture events & bottlenecks */}
      <div style={{
        position: 'absolute',
        bottom: '20px',
        left: '20px',
        right: panelExpanded ? '380px' : '50px',
        display: 'flex',
        gap: '20px',
        alignItems: 'center',
        flexWrap: 'wrap',
        zIndex: 999
      }}>
        <div style={{
          background: 'rgba(10, 10, 10, 0.85)',
          border: '1px solid #4477ff',
          borderRadius: '8px',
          padding: '12px 16px',
          color: 'white',
          fontSize: '12px',
          backdropFilter: 'blur(10px)'
        }}>
          <span style={{ color: '#888' }}>Rupture events:</span> <span style={{ color: '#00ff88' }}>0</span>
          <span style={{ marginLeft: '16px', color: '#888' }}>Bottlenecks:</span> <span style={{ color: '#ffaa00' }}>0</span>
        </div>
        <div style={{
          background: 'rgba(10, 10, 10, 0.85)',
          border: '1px solid #4477ff',
          borderRadius: '8px',
          padding: '12px 16px',
          color: 'white',
          fontSize: '12px',
          backdropFilter: 'blur(10px)'
        }}>
          <strong>Controls:</strong> Drag to rotate · Scroll to zoom · Click to deploy/set origin & destination · Panel for assets & samples
        </div>
      </div>
    </div>
  );
};

export default LogisticsGlobe;
