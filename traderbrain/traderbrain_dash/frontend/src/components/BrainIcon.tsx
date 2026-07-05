import React, { useRef, useEffect, Suspense, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { TeixiptlaState } from "../types";
import "./BrainIcon.css";

interface BrainIconProps {
  state: TeixiptlaState;
  size?: number;
}

const STATE_COLORS: Record<TeixiptlaState, string> = {
  rupture: "#ff4466",
  imminent_rupture: "#ff8844",
  pressure_building: "#ffaa44",
  range_bound: "#4d9fff",
  cooldown: "#44cc88",
  no_data: "#606876",
};

// Check if WebGL is available
function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    return !!gl;
  } catch (e) {
    return false;
  }
}

function BrainModel({ state, size = 1 }: { state: TeixiptlaState; size?: number }) {
  console.log(`[BrainModel ${state}] Loading GLTF model...`);
  const gltf = useGLTF("/brain.glb");
  const scene = gltf.scene;
  console.log(`[BrainModel ${state}] GLTF loaded successfully`, scene);
  
  const meshRef = useRef<THREE.Group>(null);
  const color = STATE_COLORS[state];
  const isRupture = state === "rupture";

  useEffect(() => {
    if (!meshRef.current || !scene) {
      console.log(`[BrainModel ${state}] Setup skipped - meshRef: ${!!meshRef.current}, scene: ${!!scene}`);
      return;
    }
    
    console.log(`[BrainModel ${state}] Setting up materials and scaling...`);

    // Clone scene and setup materials for visibility on dark background
    meshRef.current.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material) {
        child.material = child.material.clone();
        if (child.material instanceof THREE.MeshStandardMaterial) {
          // Set base color to be lighter/more visible
          child.material.color = new THREE.Color(0xffffff);
          // Strong emissive glow in state color for visibility
          child.material.emissive = new THREE.Color(color);
          child.material.emissiveIntensity = isRupture ? 0.8 : 0.6;
          // Increase metalness and roughness for better visibility
          child.material.metalness = 0.3;
          child.material.roughness = 0.4;
        }
      }
    });

    // Center and scale the model
    const box = new THREE.Box3().setFromObject(meshRef.current);
    const center = box.getCenter(new THREE.Vector3());
    const size_box = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size_box.x, size_box.y, size_box.z);
    const scale = (0.85 / maxDim) * size;
    
    meshRef.current.scale.setScalar(scale);
    meshRef.current.position.sub(center.multiplyScalar(scale));
  }, [color, isRupture, size, scene]);

  useFrame((state) => {
    if (!meshRef.current) return;
    
    // Subtle rotation
    meshRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.5) * 0.1;
    
    // Pulse effect for rupture state
    if (isRupture) {
      const pulse = Math.sin(state.clock.elapsedTime * 2) * 0.05 + 1;
      const box = new THREE.Box3().setFromObject(scene);
      const size_box = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size_box.x, size_box.y, size_box.z);
      const baseScale = (0.85 / maxDim) * size;
      meshRef.current.scale.setScalar(baseScale * pulse);
    }
  });

  return <primitive ref={meshRef} object={scene} />;
}

function LoadingFallback() {
  return (
    <mesh>
      <sphereGeometry args={[0.3, 16, 16]} />
      <meshStandardMaterial color="#606876" emissive="#606876" emissiveIntensity={0.5} />
    </mesh>
  );
}

// 2D SVG fallback for when WebGL is not available
function BrainIcon2D({ state }: { state: TeixiptlaState }) {
  const color = STATE_COLORS[state];
  const isRupture = state === "rupture";

  return (
    <div
      style={{
        width: "56px",
        height: "56px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        "--brain-color": color,
      } as React.CSSProperties}
    >
      <svg
        width="56"
        height="56"
        viewBox="0 0 56 56"
        className={isRupture ? "brain-icon-2d-pulse" : ""}
        style={{
          filter: isRupture 
            ? `drop-shadow(0 0 8px ${color})` 
            : `drop-shadow(0 0 4px ${color})`,
        }}
      >
        {/* Brain shape - simplified representation */}
        <path
          d="M 28 8 C 20 8, 14 12, 14 20 C 14 24, 16 28, 18 30 C 16 32, 14 36, 14 40 C 14 44, 18 48, 22 48 C 24 50, 26 50, 28 50 C 30 50, 32 50, 34 48 C 38 48, 42 44, 42 40 C 42 36, 40 32, 38 30 C 40 28, 42 24, 42 20 C 42 12, 36 8, 28 8 Z"
          fill={color}
          fillOpacity="0.9"
          stroke={color}
          strokeWidth="1.5"
        />
        {/* Brain texture lines */}
        <path
          d="M 20 24 Q 24 22, 28 24 Q 32 22, 36 24"
          stroke={color}
          strokeWidth="1"
          fill="none"
          opacity="0.6"
        />
        <path
          d="M 20 32 Q 24 30, 28 32 Q 32 30, 36 32"
          stroke={color}
          strokeWidth="1"
          fill="none"
          opacity="0.6"
        />
        <path
          d="M 20 38 Q 24 36, 28 38 Q 32 36, 36 38"
          stroke={color}
          strokeWidth="1"
          fill="none"
          opacity="0.6"
        />
      </svg>
    </div>
  );
}

export default function BrainIcon({ state, size = 0.8 }: BrainIconProps) {
  const [webglError, setWebglError] = useState(false);
  const [modelError, setModelError] = useState(false);
  const [webglAvailable, setWebglAvailable] = useState<boolean | null>(null);

  const addDebug = (msg: string) => {
    console.log(`[BrainIcon ${state}] ${msg}`);
  };

  // ALL HOOKS MUST BE CALLED BEFORE ANY CONDITIONAL RETURNS
  useEffect(() => {
    // Test WebGL availability first
    const testCanvas = document.createElement("canvas");
    const testGl = testCanvas.getContext("webgl") || testCanvas.getContext("experimental-webgl");
    const isAvailable = !!testGl;
    setWebglAvailable(isAvailable);
    
    if (!isAvailable) {
      addDebug("WebGL test failed - using 2D fallback immediately");
      setWebglError(true);
      return; // Early return from effect, not from component
    }
    
    addDebug("WebGL test passed - attempting 3D render");
    
    // Test if the model file exists
    addDebug("Checking if model file exists...");
    fetch("/brain.glb", { method: "HEAD" })
      .then((res) => {
        if (res.ok) {
          addDebug(`Model file exists: ${res.status} ${res.statusText}`);
        } else {
          addDebug(`Model file error: ${res.status} ${res.statusText}`);
          setModelError(true);
        }
      })
      .catch((e) => {
        addDebug(`Model file fetch failed: ${e.message}`);
        setModelError(true);
      });

    // Try to preload the model if the function exists and returns a promise
    // Note: Preload is optional - the model will load when needed in Suspense
    if (typeof useGLTF.preload === "function") {
      try {
        const preloadResult = useGLTF.preload("/brain.glb");
        if (preloadResult && typeof preloadResult.then === "function") {
          addDebug("Model preload started...");
          preloadResult
            .then(() => {
              addDebug("Model preload successful");
            })
            .catch((e) => {
              addDebug(`Model preload failed: ${e.message || e}`);
              console.warn("Failed to preload brain model:", e);
              // Don't set modelError here - let the Canvas try first
            });
        } else {
          addDebug("Model preload called (no promise returned - this is OK)");
        }
      } catch (e) {
        addDebug(`Model preload error: ${e}`);
        console.warn("Error calling useGLTF.preload:", e);
        // Don't set modelError here - let the Canvas try first
      }
    } else {
      addDebug("useGLTF.preload not available - model will load on demand");
    }
  }, [state]);

  const color = STATE_COLORS[state];

  // NOW we can do conditional returns - all hooks have been called
  if (webglError || modelError || webglAvailable === false) {
    if (webglError) {
      addDebug("Using 2D fallback: WebGL error");
    } else if (modelError) {
      addDebug("Using 2D fallback: Model error");
    } else if (webglAvailable === false) {
      addDebug("Using 2D fallback: WebGL not available");
    }
    return <BrainIcon2D state={state} />;
  }

  // If we haven't checked yet, show 2D while checking
  if (webglAvailable === null) {
    return <BrainIcon2D state={state} />;
  }

  // Try to render 3D, but catch errors
  return (
    <ErrorBoundary3D 
      fallback={<BrainIcon2D state={state} />}
      onError={() => {
        addDebug("Error boundary caught error - falling back to 2D");
        setWebglError(true);
      }}
    >
      <div style={{ width: "48px", height: "48px", position: "relative" }}>
        <Canvas
          camera={{ position: [0, 0, 1.5], fov: 50 }}
          gl={{ 
            antialias: true, 
            alpha: true,
            powerPreference: "high-performance",
            failIfMajorPerformanceCaveat: false,
            preserveDrawingBuffer: false,
            stencil: false,
            depth: true,
          }}
          style={{ background: "transparent" }}
          onCreated={({ gl }) => {
            addDebug("Canvas onCreated called");
            try {
              // Check if WebGL context was actually created
              const context = gl.getContext();
              if (!context) {
                addDebug("WebGL context creation failed - no context");
                console.warn("WebGL context creation failed, falling back to 2D");
                setWebglError(true);
                return;
              }
              
              addDebug("WebGL context created successfully");
              
              // Check for WebGL errors
              const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
              if (debugInfo) {
                const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
                const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
                addDebug(`WebGL vendor: ${vendor}, renderer: ${renderer}`);
                console.log("WebGL context created:", { vendor, renderer });
              }
            } catch (e) {
              addDebug(`Error in onCreated: ${e}`);
              setWebglError(true);
            }
          }}
          onError={(error) => {
            addDebug(`Canvas onError called: ${error}`);
            console.warn("Canvas error, falling back to 2D:", error);
            setWebglError(true);
          }}
          dpr={[1, 2]}
        >
          {/* Enhanced lighting for visibility on dark background */}
          <ambientLight intensity={1.2} />
          <directionalLight position={[2, 2, 2]} intensity={1.5} />
          <pointLight position={[-2, -2, -2]} intensity={1.0} color={color} />
          <pointLight position={[2, -2, 2]} intensity={0.8} color={color} />
          <Suspense 
            fallback={<LoadingFallback />}
          >
            <BrainModelWrapper 
              state={state} 
              size={size} 
              onError={() => setWebglError(true)} 
            />
          </Suspense>
        </Canvas>
      </div>
    </ErrorBoundary3D>
  );
}

// Error boundary component to catch WebGL errors
class ErrorBoundary3D extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode; onError: () => void },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode; onError: () => void }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.warn("ErrorBoundary3D caught error:", error, errorInfo);
    this.props.onError();
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

// Wrapper component to catch errors from BrainModel
function BrainModelWrapper({ 
  state, 
  size, 
  onError 
}: { 
  state: TeixiptlaState; 
  size: number; 
  onError: () => void;
}) {
  useEffect(() => {
    console.log(`[BrainModelWrapper ${state}] Setting up error handlers`);
    
    const handleError = (event: ErrorEvent) => {
      const msg = event.message || "";
      console.log(`[BrainModelWrapper ${state}] Error event:`, msg, event.filename, event.lineno);
      // Catch any WebGL/GLTF related errors
      if (msg.includes("WebGL") || 
          msg.includes("GL") || 
          msg.includes("GLTF") ||
          msg.includes("brain") ||
          msg.includes("context") ||
          msg.includes("Could not create")) {
        console.warn("3D model error caught:", event);
        onError();
      }
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason?.toString() || "";
      console.log(`[BrainModelWrapper ${state}] Promise rejection:`, reason);
      if (reason.includes("WebGL") || 
          reason.includes("GL") || 
          reason.includes("GLTF") ||
          reason.includes("brain") ||
          reason.includes("Could not create")) {
        console.warn("3D model promise rejection:", event.reason);
        onError();
      }
    };

    // Also listen for WebGL context lost events
    const handleContextLost = (event: Event) => {
      console.warn(`[BrainModelWrapper ${state}] WebGL context lost`);
      onError();
    };

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleRejection);
    
    // Try to get the canvas and listen for context lost
    const canvas = document.querySelector("canvas");
    if (canvas) {
      canvas.addEventListener("webglcontextlost", handleContextLost);
    }

    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleRejection);
      if (canvas) {
        canvas.removeEventListener("webglcontextlost", handleContextLost);
      }
    };
  }, [onError, state]);

  console.log(`[BrainModelWrapper ${state}] Rendering BrainModel`);
  
  // Wrap in error boundary
  try {
    return <BrainModel state={state} size={size} />;
  } catch (error) {
    console.error(`[BrainModelWrapper ${state}] Error rendering BrainModel:`, error);
    onError();
    return null;
  }
}
