import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import type { Airport } from '@/types/airport';

export interface LiveOsmMapController {
  updatePlane(lat: number, lon: number, headingDeg: number): void;
  setRoute(origin: Airport, destination: Airport): void;
  notifyShown(): void;
  destroy(): void;
}

function fmtLatLonShort(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(3)}°${ns} ${Math.abs(lon).toFixed(3)}°${ew}`;
}

function routeLatLngs(origin: Airport, dest: Airport): L.LatLngExpression[] {
  const steps = 36;
  const out: L.LatLngExpression[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push([origin.lat + (dest.lat - origin.lat) * t, origin.lon + (dest.lon - origin.lon) * t]);
  }
  return out;
}

function planeIcon(): L.DivIcon {
  return L.divIcon({
    className: 'osm-plane-marker-wrap',
    html: '<div class="osm-plane-stack"><div class="osm-plane-arrow">▲</div><span class="osm-plane-tag">ACFT</span></div>',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
}

function airportPinIcon(ap: Airport, kind: 'dep' | 'arr'): L.DivIcon {
  const code = (ap.iata || ap.icao || '—').toUpperCase();
  const sub = ap.city.length > 14 ? `${ap.city.slice(0, 14)}…` : ap.city;
  return L.divIcon({
    className: 'map-airport-pin-wrap',
    html: `<div class="map-airport-pin map-airport-pin--${kind}">
      <span class="map-airport-pin__ring"></span>
      <span class="map-airport-pin__code">${code}</span>
      <span class="map-airport-pin__sub">${sub}</span>
    </div>`,
    iconSize: [112, 52],
    iconAnchor: [56, 44],
  });
}

function addNorthControl(map: L.Map): void {
  const C = L.Control.extend({
    onAdd() {
      const el = L.DomUtil.create('div', 'leaflet-bar map-north-control');
      el.innerHTML = '<div class="map-north-arrow" title="North">↑ N</div>';
      L.DomEvent.disableClickPropagation(el);
      return el;
    },
  });
  new C({ position: 'topleft' }).addTo(map);
}

/** Satellite / street bases, route, labeled fixes, scale — Earth-style situational view. */
export function createLiveOsmMap(
  hostEl: HTMLElement,
  origin: Airport,
  destination: Airport,
): LiveOsmMapController {
  const map = L.map(hostEl, {
    zoomControl: true,
    attributionControl: true,
    scrollWheelZoom: true,
    zoomSnap: 0.25,
  });

  const esriSat = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      attribution:
        '&copy; Esri, Maxar, Earthstar &mdash; <a href="https://www.esri.com/">Esri</a>',
      maxZoom: 18,
    },
  );

  const osmStreet = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  });

  /** Light place / road names over imagery — reads like an atlas overlay. */
  const labelOverlay = L.tileLayer(
    'https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png',
    {
      attribution: '&copy; <a href="https://carto.com/">CARTO</a>',
      opacity: 0.92,
      maxZoom: 20,
      subdomains: 'abcd',
    },
  );

  const earthHybrid = L.layerGroup([esriSat, labelOverlay]);
  earthHybrid.addTo(map);

  L.control.layers(
    { 'Earth (satellite + labels)': earthHybrid, 'Street map': osmStreet },
    {},
    { position: 'topright', collapsed: true },
  ).addTo(map);

  L.control
    .scale({
      maxWidth: 120,
      metric: true,
      imperial: true,
      position: 'bottomleft',
    })
    .addTo(map);

  addNorthControl(map);

  const frame = hostEl.closest('.map-earth-frame');
  const posEl = frame?.querySelector('#map-readout-pos') ?? null;
  const centerEl = frame?.querySelector('#map-readout-center') ?? null;
  const zoomEl = frame?.querySelector('#map-readout-zoom') ?? null;

  function syncMapReadout(): void {
    const c = map.getCenter();
    if (centerEl) centerEl.textContent = fmtLatLonShort(c.lat, c.lng);
    if (zoomEl) zoomEl.textContent = map.getZoom().toFixed(2);
  }
  map.on('moveend zoomend', syncMapReadout);
  syncMapReadout();

  const routeLayer = L.polyline(routeLatLngs(origin, destination), {
    color: '#ff0088',
    weight: 3,
    opacity: 0.88,
    dashArray: '10 12',
    lineCap: 'round',
    lineJoin: 'round',
  }).addTo(map);

  const originMarker = L.marker([origin.lat, origin.lon], { icon: airportPinIcon(origin, 'dep'), zIndexOffset: 200 }).addTo(
    map,
  );
  const destMarker = L.marker([destination.lat, destination.lon], {
    icon: airportPinIcon(destination, 'arr'),
    zIndexOffset: 200,
  }).addTo(map);

  originMarker.bindPopup(
    `<strong>${origin.iata || origin.icao}</strong><br>${origin.name}<br><span class="map-popup-meta">${origin.city}, ${origin.country}</span>`,
    { className: 'map-popup-hud' },
  );
  destMarker.bindPopup(
    `<strong>${destination.iata || destination.icao}</strong><br>${destination.name}<br><span class="map-popup-meta">${destination.city}, ${destination.country}</span>`,
    { className: 'map-popup-hud' },
  );

  const planeMarker = L.marker([origin.lat, origin.lon], {
    icon: planeIcon(),
    zIndexOffset: 900,
  }).addTo(map);

  planeMarker.bindTooltip('Simulated position · drag map to inspect tiles', { sticky: true });

  let curOrigin = origin;
  let curDest = destination;

  function fitRoute(): void {
    const o = L.latLng(curOrigin.lat, curOrigin.lon);
    const d = L.latLng(curDest.lat, curDest.lon);
    if (o.distanceTo(d) < 250) {
      map.setView(o, 11, { animate: false });
      return;
    }
    const b = L.latLngBounds(o, d);
    map.fitBounds(b, { padding: [40, 40], maxZoom: 8, animate: false });
  }

  fitRoute();

  return {
    updatePlane(lat: number, lon: number, headingDeg: number): void {
      planeMarker.setLatLng([lat, lon]);
      if (posEl) posEl.textContent = fmtLatLonShort(lat, lon);
      const inner = planeMarker.getElement()?.querySelector('.osm-plane-arrow');
      if (inner instanceof HTMLElement) {
        inner.style.transform = `rotate(${headingDeg}deg)`;
      }
      const tag = planeMarker.getElement()?.querySelector('.osm-plane-tag');
      if (tag instanceof HTMLElement) {
        tag.textContent = `${Math.round(headingDeg).toString().padStart(3, '0')}°`;
      }
      planeMarker.setTooltipContent(
        `Track · ${lat.toFixed(4)}, ${lon.toFixed(4)} · HDG ${Math.round(headingDeg)}°`,
      );
    },

    setRoute(o: Airport, d: Airport): void {
      curOrigin = o;
      curDest = d;
      routeLayer.setLatLngs(routeLatLngs(o, d));
      originMarker.setLatLng([o.lat, o.lon]);
      destMarker.setLatLng([d.lat, d.lon]);
      originMarker.setIcon(airportPinIcon(o, 'dep'));
      destMarker.setIcon(airportPinIcon(d, 'arr'));
      originMarker.setPopupContent(
        `<strong>${o.iata || o.icao}</strong><br>${o.name}<br><span class="map-popup-meta">${o.city}, ${o.country}</span>`,
      );
      destMarker.setPopupContent(
        `<strong>${d.iata || d.icao}</strong><br>${d.name}<br><span class="map-popup-meta">${d.city}, ${d.country}</span>`,
      );
      fitRoute();
    },

    notifyShown(): void {
      map.invalidateSize({ animate: false });
    },

    destroy(): void {
      map.remove();
    },
  };
}
