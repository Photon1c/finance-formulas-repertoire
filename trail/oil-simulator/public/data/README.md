# GeoJSON Data Directory

## World Borders GeoJSON

Place a simplified world borders GeoJSON file here named `world-borders.geojson`.

### Recommended Sources:

1. **Natural Earth Data** (Recommended):
   - Download from: https://www.naturalearthdata.com/downloads/
   - Use "Cultural Vectors" → "Admin 0 - Countries" 
   - Choose 1:110m or 1:50m resolution for performance
   - File should be < 500KB for best performance

2. **GeoJSON World Map**:
   - Alternative: https://github.com/holtzy/D3-graph-gallery/blob/master/DATA/world.geojson
   - May need simplification for performance

### File Requirements:

- Format: GeoJSON FeatureCollection
- Properties should include country name in one of: `NAME`, `name`, or `NAME_EN`
- File size: < 500KB recommended
- Coordinate system: WGS84 (standard lat/lon)

### Usage:

The application will automatically load `world-borders.geojson` from this directory if it exists.
If the file is not found, the application will continue to work with lat/lon grid lines only.

### Simplification:

If your GeoJSON file is too large, you can simplify it using:
- Mapshaper: https://mapshaper.org/
- Or use a simplified version from Natural Earth Data
