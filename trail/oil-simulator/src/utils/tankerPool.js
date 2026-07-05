/**
 * Object pool for tanker meshes to improve performance
 * Reuses tanker groups instead of creating/disposing them
 */
export class TankerPool {
  constructor(scene) {
    this.scene = scene
    this.pool = [] // Available tankers
    this.active = new Set() // Active tankers in use
  }

  /**
   * Get a tanker from the pool or create a new one
   * @param {Function} createTankerFn - Function to create a new tanker if pool is empty
   * @param {Object} source - Source country
   * @param {Object} destination - Destination country
   * @returns {Object} Tanker object
   */
  acquire(createTankerFn, source, destination) {
    let tanker
    
    if (this.pool.length > 0) {
      // Reuse from pool
      tanker = this.pool.pop()
      // Reset tanker state
      this.resetTanker(tanker, source, destination, createTankerFn)
    } else {
      // Create new tanker
      tanker = createTankerFn(this.scene, source, destination)
    }
    
    this.active.add(tanker)
    return tanker
  }

  /**
   * Return a tanker to the pool
   * @param {Object} tanker - Tanker to return
   */
  release(tanker) {
    if (!this.active.has(tanker)) return
    
    this.active.delete(tanker)
    
    // Hide tanker and all its components
    if (tanker.mesh) {
      tanker.mesh.visible = false
      tanker.mesh.position.set(0, -1000, 0) // Move off-screen
    }
    if (tanker.pathRay) tanker.pathRay.visible = false
    if (tanker.glowPath) tanker.glowPath.visible = false
    if (tanker.trail) tanker.trail.visible = false
    if (tanker.particles) {
      tanker.particles.forEach(p => p.visible = false)
    }
    
    // Clear trail points
    if (tanker.trailPoints) tanker.trailPoints.length = 0
    
    // Return to pool (limit pool size to prevent memory bloat)
    if (this.pool.length < 20) {
      this.pool.push(tanker)
    } else {
      // Dispose if pool is full
      this.disposeTanker(tanker)
    }
  }

  /**
   * Reset tanker for reuse
   */
  resetTanker(tanker, source, destination, createTankerFn) {
    // Remove old path rays and trails
    if (tanker.pathRay && tanker.pathRay.parent) {
      tanker.pathRay.parent.remove(tanker.pathRay)
    }
    if (tanker.glowPath && tanker.glowPath.parent) {
      tanker.glowPath.parent.remove(tanker.glowPath)
    }
    if (tanker.trail && tanker.trail.parent) {
      tanker.trail.parent.remove(tanker.trail)
    }
    if (tanker.particles) {
      tanker.particles.forEach(p => {
        if (p.parent) p.parent.remove(p)
      })
    }
    
    // Create new path and visuals
    const newTanker = createTankerFn(this.scene, source, destination)
    
    // Copy new properties to existing tanker
    Object.assign(tanker, {
      path: newTanker.path,
      pathRay: newTanker.pathRay,
      glowPath: newTanker.glowPath,
      trail: newTanker.trail,
      trailPoints: newTanker.trailPoints,
      startPos: newTanker.startPos,
      endPos: newTanker.endPos,
      destination: newTanker.destination,
      source: newTanker.source,
      progress: 0,
      totalDistance: newTanker.totalDistance,
      travelTime: newTanker.travelTime,
      capacity: newTanker.capacity,
      startTime: newTanker.startTime,
      particleDelay: 0
    })
    
    // Update mesh position
    if (tanker.mesh && newTanker.mesh) {
      tanker.mesh.position.copy(newTanker.startPos)
      tanker.mesh.visible = true
    }
    
    // Dispose temporary tanker (keep mesh group)
    if (newTanker.mesh && newTanker.mesh !== tanker.mesh) {
      this.disposeTanker(newTanker)
    }
  }

  /**
   * Dispose of a tanker completely
   */
  disposeTanker(tanker) {
    if (tanker.pathRay) {
      if (tanker.pathRay.geometry) tanker.pathRay.geometry.dispose()
      if (tanker.pathRay.material) tanker.pathRay.material.dispose()
      if (tanker.pathRay.parent) tanker.pathRay.parent.remove(tanker.pathRay)
    }
    if (tanker.glowPath) {
      if (tanker.glowPath.geometry) tanker.glowPath.geometry.dispose()
      if (tanker.glowPath.material) tanker.glowPath.material.dispose()
      if (tanker.glowPath.parent) tanker.glowPath.parent.remove(tanker.glowPath)
    }
    if (tanker.trail) {
      if (tanker.trail.geometry) tanker.trail.geometry.dispose()
      if (tanker.trail.material) tanker.trail.material.dispose()
      if (tanker.trail.parent) tanker.trail.parent.remove(tanker.trail)
    }
    if (tanker.particles) {
      tanker.particles.forEach(p => {
        if (p.geometry) p.geometry.dispose()
        if (p.material) p.material.dispose()
        if (p.parent) p.parent.remove(p)
      })
    }
    if (tanker.mesh) {
      tanker.mesh.traverse(child => {
        if (child.geometry) child.geometry.dispose()
        if (child.material) {
          if (Array.isArray(child.material)) {
            child.material.forEach(m => m.dispose())
          } else {
            child.material.dispose()
          }
        }
      })
      if (tanker.mesh.parent) tanker.mesh.parent.remove(tanker.mesh)
    }
  }

  /**
   * Clear the entire pool
   */
  clear() {
    this.pool.forEach(tanker => this.disposeTanker(tanker))
    this.pool = []
    this.active.clear()
  }
}
