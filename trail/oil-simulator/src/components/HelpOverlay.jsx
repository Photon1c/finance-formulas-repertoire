import './HelpOverlay.css'

export function HelpOverlay({ open, onClose, sources = [], destinations = [] }) {
  if (!open) return null

  return (
    <div className="help-overlay-backdrop" onClick={onClose}>
      <div className="help-overlay" onClick={(e) => e.stopPropagation()}>
        <div className="help-header">
          <div>
            <div className="help-title">How to read the Oil Transport Simulator</div>
            <div className="help-subtitle">
              Press <span className="help-key">I</span> anytime to toggle this help.
            </div>
          </div>
          <button
            className="help-close-btn"
            onClick={onClose}
            aria-label="Close help"
          >
            Esc
          </button>
        </div>

        <div className="help-content">
          <section className="help-section">
            <div className="help-section-title">Panels</div>
            <ul className="help-list">
              <li><b>Global</b>: Live system totals (simulation time, days elapsed, active tankers, total transported).</li>
              <li><b>Source Countries</b>: Oil reserves, extracted barrels, production rate, and reserve life.</li>
              <li><b>Destinations</b>: Total received and per-source import breakdown (e.g., China receives from Venezuela).</li>
              <li><b>Parameters</b>: Select source country, scenario presets, and tune production rate, tanker capacity, speed, and spawn rate.</li>
            </ul>
          </section>

          <section className="help-section">
            <div className="help-section-title">Colors</div>
            <div className="help-color-legend">
              <div className="legend-category">
                <div className="legend-category-title">Source Countries:</div>
                {sources.map(source => (
                  <span 
                    key={source.key}
                    className="color-chip" 
                    style={{ borderColor: source.color, color: source.color }}
                  >
                    {source.name}
                  </span>
                ))}
              </div>
              <div className="legend-category" style={{ marginTop: '10px' }}>
                <div className="legend-category-title">Destination Countries:</div>
                {destinations.map(dest => (
                  <span 
                    key={dest.key}
                    className="color-chip" 
                    style={{ borderColor: dest.color, color: dest.color }}
                  >
                    {dest.name}
                  </span>
                ))}
              </div>
              <div style={{ marginTop: '10px' }}>
                <span className="color-chip" style={{ borderColor: '#00FF88', color: '#00FF88' }}>Green = Base wireframe</span>
              </div>
              <div style={{ marginTop: '8px', fontSize: '11px', color: 'rgba(0, 255, 136, 0.6)' }}>
                Countries and agreements are configured in /public/countries.json
              </div>
            </div>
          </section>

          <section className="help-section">
            <div className="help-section-title">Controls</div>
            <ul className="help-list">
              <li><b>Play/Pause</b>: Controls the simulation clock (visuals keep rendering).</li>
              <li><b>Reset</b>: Clears all tankers and resets counters to baseline.</li>
              <li><b>Mouse drag</b>: Orbit around the globe.</li>
              <li><b>Scroll</b>: Zoom in/out.</li>
              <li><b>F key</b>: Toggle Focus mode (collapses panels for minimal view).</li>
            </ul>
          </section>

          <section className="help-section">
            <div className="help-section-title">30-Second Guide</div>
            <ol className="help-list help-numbered">
              <li>Watch the yellow wireframe globe with pulsing country markers (fixed size, no scaling).</li>
              <li>Select a source country from the Parameters panel dropdown (e.g., Venezuela).</li>
              <li>Oil is extracted from the selected source at the production rate shown in source panels.</li>
              <li>Tankers spawn when enough oil accumulates and travel along curved paths to destination countries.</li>
              <li>Tankers are rectangular ship shapes that follow great-circle routes, visible with trails and paths.</li>
              <li>Destination trails are color-coded by destination (pink=China, orange=Russia, purple=UK, blue=West).</li>
              <li>Use scenario presets or adjust parameters manually to explore different logistics scenarios.</li>
              <li>Simulation speed can be increased (5x, 10x, 50x) to see faster progression.</li>
            </ol>
          </section>
        </div>

        <div className="help-footer">
          Tip: If you feel overwhelmed, collapse panels and watch one destination at a time.
        </div>
      </div>
    </div>
  )
}
