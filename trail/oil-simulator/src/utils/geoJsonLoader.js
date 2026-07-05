/**
 * GeoJSON loader utility for rendering country borders on the globe
 * @param {Object} geoJson - GeoJSON FeatureCollection
 * @param {Function} latLonToVector3 - Function to convert lat/lon to 3D coordinates
 * @param {number} earthRadius - Radius of the Earth sphere
 * @param {Array<string>} countryNames - Optional: filter to only these countries
 * @returns {Array<THREE.Vector3[]>} Array of coordinate arrays for each border
 */
export function parseGeoJsonBorders(geoJson, latLonToVector3, earthRadius, countryNames = null) {
  const borders = []
  
  if (!geoJson || !geoJson.features) {
    console.warn('Invalid GeoJSON format')
    return borders
  }
  
  geoJson.features.forEach(feature => {
    // Filter by country name if provided (but allow null/empty to show all)
    if (countryNames && countryNames.length > 0) {
      const countryName = feature.properties?.NAME || feature.properties?.name || feature.properties?.NAME_EN || feature.properties?.NAME_EN
      if (!countryName || !countryNames.some(name => 
        countryName.toLowerCase().includes(name.toLowerCase()) ||
        name.toLowerCase().includes(countryName.toLowerCase())
      )) {
        return
      }
    }
    
    // Handle different geometry types
    if (feature.geometry.type === 'Polygon') {
      feature.geometry.coordinates.forEach(ring => {
        const points = ring.map(([lon, lat]) => 
          latLonToVector3(lat, lon, earthRadius)
        )
        borders.push(points)
      })
    } else if (feature.geometry.type === 'MultiPolygon') {
      feature.geometry.coordinates.forEach(polygon => {
        polygon.forEach(ring => {
          const points = ring.map(([lon, lat]) => 
            latLonToVector3(lat, lon, earthRadius)
          )
          borders.push(points)
        })
      })
    }
  })
  
  return borders
}
