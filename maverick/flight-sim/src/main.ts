import './style.css';

import { formatCmdAck, parsePilotCommand } from '@/ai/pilotChatCommands';
import { hasOpenAiCopilotConfigured, normalizePilotLineViaOpenAI } from '@/ai/openaiCopilot';
import { airportFromPlanInput, searchAirports } from '@/data/airportSearch';
import { getAirports } from '@/data/loadAirports';
import { runwayYawRad } from '@/geo/bearingYaw';
import { bearingDeg, haversineNm, latLonFromOffsetNm, offsetNmFromOrigin } from '@/geo/nav';
import { createKeyTracker } from '@/input/keyboard';
import { isDocumentTextFocus } from '@/input/focusContext';
import type { Camera } from '@/render/project';
import { renderScene, updateCamera } from '@/render/scene';
import { tickFlight } from '@/sim/flightDynamics';
import { createAircraftAtAirport, type AircraftState, type FlightPlan } from '@/sim/flightTypes';
import { airportLabel, type Airport } from '@/types/airport';
import { createLiveOsmMap, type LiveOsmMapController } from '@/ui/liveOsmMap';

const DEG = Math.PI / 180;

function isTypingInField(): boolean {
  return isDocumentTextFocus();
}

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function mountUi(root: HTMLElement): void {
  root.innerHTML = `
    <canvas class="sim-canvas" id="sim"></canvas>
    <div class="hud-grid" id="hud-grid" aria-hidden="false">
      <div class="hud-grid-cell hud-grid-plan">
        <div class="plan-panel hud-panel interactive" id="plan-panel">
          <div class="plan-header">
            <span class="plan-title">Flight plan</span>
            <button type="button" class="panel-btn secondary" id="toggle-plan">Hide</button>
          </div>
          <div class="plan-body" id="plan-body">
            <div class="presets" id="presets"></div>
            <div class="field">
              <label for="from-input">Origin</label>
              <input type="search" id="from-input" autocomplete="off" placeholder="e.g. KEF, Reykjavik" spellcheck="false" />
              <ul class="suggest-list" id="from-suggest" hidden></ul>
            </div>
            <div class="field">
              <label for="to-input">Destination</label>
              <input type="search" id="to-input" autocomplete="off" placeholder="e.g. JFK, London" spellcheck="false" />
              <ul class="suggest-list" id="to-suggest" hidden></ul>
            </div>
            <div class="field alt-row">
              <label for="cruise-alt">Cruise FL × 100 ft</label>
              <input type="range" id="cruise-alt" min="150" max="430" value="350" />
              <span id="cruise-alt-label">350</span>
            </div>
            <div class="row-actions">
              <button type="button" class="panel-btn" id="btn-depart">Depart runway</button>
              <button type="button" class="panel-btn secondary" id="btn-reset">Reset position</button>
            </div>
            <div class="mode-controls">
              <div class="mode-row">
                <span class="mode-label">Flight control</span>
                <div class="segmented" role="group" aria-label="Autopilot or manual flight">
                  <button type="button" class="seg-btn" id="btn-mode-ap">Autopilot</button>
                  <button type="button" class="seg-btn selected" id="btn-mode-manual">Manual</button>
                </div>
              </div>
              <div class="mode-row">
                <span class="mode-label">Engine</span>
                <div class="segmented" role="group" aria-label="Engine state">
                  <button type="button" class="seg-btn selected" id="btn-engine-off">Engine OFF</button>
                  <button type="button" class="seg-btn" id="btn-engine-on">Engine ON</button>
                </div>
              </div>
              <div class="mode-row">
                <span class="mode-label">Camera</span>
                <div class="segmented" role="group" aria-label="Camera view">
                  <button type="button" class="seg-btn" id="btn-view-cockpit">Cockpit</button>
                  <button type="button" class="seg-btn selected" id="btn-view-chase">Chase</button>
                </div>
              </div>
              <div class="mode-keys-hint">Shortcuts: <strong>Space</strong> play/pause · <strong>Tab</strong> autopilot · <strong>M</strong> map · <strong>V</strong> camera</div>
            </div>
            <div class="help-line" id="plan-meta"></div>
            <div class="plan-notice" id="plan-notice" aria-live="polite"></div>
          </div>
        </div>
      </div>
      <div class="hud-grid-cell hud-grid-nav">
        <div class="hud-panel hud-strip hud-nav-radial" id="hud-nav-strip">
          <div><span class="hud-label">DIST</span><span class="hud-value" id="h-dist">—</span> NM</div>
          <div><span class="hud-label">BRG</span><span class="hud-value" id="h-brg">—</span>°</div>
          <div><span class="hud-label">ETA*</span><span class="hud-value" id="h-eta">—</span></div>
          <div><span class="hud-label">LEG</span><span class="hud-value" id="h-leg">—</span> NM</div>
          <div class="help-line hud-eta-note">*Straight-line at GS</div>
        </div>
      </div>
      <div class="hud-grid-cell hud-grid-tel">
        <div class="hud-panel hud-strip hud-flight-stack" id="hud-flight">
          <div class="mode-stack">
            <span class="mode-pill state-manual" id="hud-mode-badge">MANUAL</span>
            <span class="mode-pill view-pill" id="hud-view-badge">CHASE CAM</span>
          </div>
          <div class="hud-telemetry-grid">
            <div><span class="hud-label">SPD</span><span class="hud-value" id="h-spd">0</span><span class="hud-unit">KTS</span></div>
            <div><span class="hud-label">ALT</span><span class="hud-value" id="h-alt">0</span><span class="hud-unit">MSL</span></div>
            <div><span class="hud-label">HDG</span><span class="hud-value" id="h-hdg">000</span><span class="hud-unit">°</span></div>
            <div><span class="hud-label">G</span><span class="hud-value" id="h-g">1.0</span></div>
            <div class="hud-telemetry-wide"><span class="hud-label">LAT</span><span class="hud-value" id="h-lat">—</span></div>
            <div class="hud-telemetry-wide"><span class="hud-label">LON</span><span class="hud-value" id="h-lon">—</span></div>
          </div>
          <div class="help-line" id="h-phase">PARKED — engine OFF · press Space to play</div>
        </div>
      </div>
      <div class="hud-grid-cell hud-grid-map">
        <div id="flight-map" class="flight-map hud-panel interactive hidden" aria-hidden="true">
          <div class="flight-map-head">
            <span class="flight-map-title">Globe / map</span>
            <span class="flight-map-sub">M · satellite · sim track</span>
          </div>
          <div class="map-earth-frame">
            <div class="map-tile-seams" aria-hidden="true"></div>
            <div class="map-earth-grid" aria-hidden="true"></div>
            <div id="map-leaflet" class="map-leaflet-host" aria-label="Live position map"></div>
            <div class="map-earth-corners" aria-hidden="true"></div>
            <div class="map-readout-hud" aria-hidden="true">
              <div class="map-readout-line">
                <span class="map-readout-k">ACFT</span>
                <span id="map-readout-pos" class="map-readout-v">—</span>
              </div>
              <div class="map-readout-line">
                <span class="map-readout-k">CTR</span>
                <span id="map-readout-center" class="map-readout-v">—</span>
                <span class="map-readout-k map-readout-k--z">Z</span>
                <span id="map-readout-zoom" class="map-readout-v">—</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="hud-grid-cell hud-grid-copilot">
        <div id="pilot-chat" class="pilot-chat hud-panel interactive hidden" aria-hidden="true">
          <div class="pilot-chat-head">
            <span class="pilot-chat-title">AI copilot</span>
            <span class="pilot-chat-sub">Autopilot — type a command</span>
          </div>
          <div id="pilot-chat-log" class="pilot-chat-log" aria-live="polite"></div>
          <form id="pilot-chat-form" class="pilot-chat-form">
            <input
              id="pilot-chat-input"
              type="text"
              autocomplete="off"
              spellcheck="false"
              placeholder="e.g. Head to London · take off · land"
            />
            <button type="submit" class="panel-btn pilot-chat-send">Send</button>
          </form>
        </div>
      </div>
      <div class="hud-grid-cell hud-grid-mission">
        <div class="hud-panel hud-bottom hud-mission-strip">
          <div class="mission-line" id="mission-line">Select airports — Maverick-style HUD</div>
          <div class="help-line" id="waypoint-line"></div>
          <div class="help-line" id="controls-hint">Manual: W/S thrust · A/D roll · Q/E pitch · Space play/pause · Tab AP · M map · G rotate · H diagnostics</div>
        </div>
      </div>
    </div>
    <div class="detailed-hud" id="detail-hud"></div>
  `;
}

function setupDetailedHud(el: HTMLElement): () => void {
  el.innerHTML = `
    <h3>Diagnostics</h3>
    <div class="drow"><span class="dlabel">Pitch</span><span class="dval" id="d-pitch"></span></div>
    <div class="drow"><span class="dlabel">Roll</span><span class="dval" id="d-roll"></span></div>
    <div class="drow"><span class="dlabel">Yaw</span><span class="dval" id="d-yaw"></span></div>
    <div class="drow"><span class="dlabel">Burner</span><span class="dval accent" id="d-burn"></span></div>
    <div class="drow"><span class="dlabel">GS est.</span><span class="dval" id="d-gs"></span></div>
    <div class="drow"><span class="dlabel">VS est.</span><span class="dval" id="d-vs"></span></div>
    <div class="drow"><span class="dlabel">Origin elev</span><span class="dval" id="d-elev"></span></div>
    <div class="drow"><span class="dlabel">Airborne</span><span class="dval accent" id="d-air"></span></div>
    <div class="drow"><span class="dlabel">Flight mode</span><span class="dval accent" id="d-ap"></span></div>
  `;

  function onKey(e: KeyboardEvent): void {
    if (e.key.toLowerCase() === 'h') {
      el.classList.toggle('visible');
    }
  }
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

function main(): void {
  const root = document.getElementById('app-root');
  if (!root) throw new Error('#app-root missing');

  mountUi(root);

  const airports = getAirports();
  const canvas = document.getElementById('sim') as HTMLCanvasElement;
  const canvas2d = canvas.getContext('2d');
  if (canvas2d === null) throw new Error('2D context unavailable');
  const renderCtx: CanvasRenderingContext2D = canvas2d;

  const flightMapEl = document.getElementById('flight-map')!;
  let liveMap: LiveOsmMapController | null = null;
  let mapVisible = false;

  const planPanel = document.getElementById('plan-panel')!;
  const togglePlan = document.getElementById('toggle-plan')!;
  const cruiseSlider = document.getElementById('cruise-alt') as HTMLInputElement;
  const cruiseLabel = document.getElementById('cruise-alt-label')!;
  const fromInput = document.getElementById('from-input') as HTMLInputElement;
  const toInput = document.getElementById('to-input') as HTMLInputElement;
  const fromSuggest = document.getElementById('from-suggest')!;
  const toSuggest = document.getElementById('to-suggest')!;
  const btnDepart = document.getElementById('btn-depart')!;
  const btnReset = document.getElementById('btn-reset')!;
  const btnModeAp = document.getElementById('btn-mode-ap')!;
  const btnModeManual = document.getElementById('btn-mode-manual')!;
  const btnEngineOff = document.getElementById('btn-engine-off')!;
  const btnEngineOn = document.getElementById('btn-engine-on')!;
  const btnViewCockpit = document.getElementById('btn-view-cockpit')!;
  const btnViewChase = document.getElementById('btn-view-chase')!;
  const planNoticeEl = document.getElementById('plan-notice')!;
  const planMeta = document.getElementById('plan-meta')!;
  const presetsEl = document.getElementById('presets')!;
  const detailHud = document.getElementById('detail-hud')!;
  const teardownDetail = setupDetailedHud(detailHud);
  const pilotChatEl = document.getElementById('pilot-chat')!;
  const pilotChatLog = document.getElementById('pilot-chat-log')!;
  const pilotChatForm = document.getElementById('pilot-chat-form') as HTMLFormElement;
  const pilotChatInput = document.getElementById('pilot-chat-input') as HTMLInputElement;
  const pilotChatSub = pilotChatEl.querySelector('.pilot-chat-sub');
  if (pilotChatSub && hasOpenAiCopilotConfigured()) {
    pilotChatSub.textContent = 'OpenAI phrasing on — restart dev server if you just edited .env';
  }

  let origin = airports.find((a) => a.iata === 'KEF') ?? airports[0]!;
  let destination = airports.find((a) => a.iata === 'JFK') ?? airports[Math.min(500, airports.length - 1)]!;

  let plan: FlightPlan = {
    origin,
    destination,
    cruiseAltFt: Number(cruiseSlider.value) * 100,
  };

  let plane: AircraftState = createAircraftAtAirport(plan.origin);
  let runwayHeadingRad = runwayYawRad(plan.origin, plan.destination);
  plane.yawRad = runwayHeadingRad;

  let airborne = false;
  let departNoticeText = '';
  let departNoticeUntil = 0;
  const camera: Camera = {
    position: { x: 0, y: 10, z: 0 },
    mode: 'third',
    yawRad: 0,
    pitchRad: 0,
  };
  let simPaused = true;
  let copilotIntroDone = false;
  let lookYawRad = 0;
  let lookPitchRad = 0;

  const keyTr = createKeyTracker();
  const detachKeys = keyTr.attach();

  function resize(): void {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    if (mapVisible) liveMap?.notifyShown();
  }
  resize();
  window.addEventListener('resize', resize);

  function syncPlanMeta(): void {
    const nm = haversineNm(plan.origin, plan.destination);
    planMeta.textContent = `${airportLabel(plan.origin)} → ${airportLabel(plan.destination)} · Great-circle ${nm.toFixed(1)} NM`;
    cruiseLabel.textContent = cruiseSlider.value;
    plan.cruiseAltFt = Number(cruiseSlider.value) * 100;
  }

  syncPlanMeta();
  planNoticeEl.textContent = 'Engine is OFF. Press Space to play/pause simulation and use Engine ON to start rolling.';

  const presets: [string, string, string][] = [
    ['KEF → JFK', 'KEF', 'JFK'],
    ['LHR → DXB', 'LHR', 'DXB'],
    ['SFO → NRT', 'SFO', 'NRT'],
    ['SYD → LAX', 'SYD', 'LAX'],
    ['CDG → JNB', 'CDG', 'JNB'],
  ];

  for (const [label, fromC, toC] of presets) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => {
      const a0 = airports.find((x) => x.iata === fromC || x.icao === fromC);
      const a1 = airports.find((x) => x.iata === toC || x.icao === toC);
      if (a0 && a1) {
        origin = a0;
        destination = a1;
        fromInput.value = airportLabel(origin);
        toInput.value = airportLabel(destination);
        plan.origin = origin;
        plan.destination = destination;
        runwayHeadingRad = runwayYawRad(plan.origin, plan.destination);
        syncPlanMeta();
        liveMap?.setRoute(plan.origin, plan.destination);
      }
    });
    presetsEl.appendChild(b);
  }

  function bindSuggest(
    input: HTMLInputElement,
    listEl: HTMLElement,
    onPick: (a: Airport) => void,
  ): void {
    let active = -1;
    const render = (items: Airport[]): void => {
      listEl.innerHTML = '';
      active = -1;
      if (items.length === 0) {
        listEl.setAttribute('hidden', '');
        return;
      }
      listEl.removeAttribute('hidden');
      items.forEach((a) => {
        const li = document.createElement('li');
        li.textContent = airportLabel(a);
        li.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          onPick(a);
          input.value = airportLabel(a);
          listEl.setAttribute('hidden', '');
        });
        listEl.appendChild(li);
      });
    };

    input.addEventListener('input', () => {
      render(searchAirports(airports, input.value));
    });
    input.addEventListener('focus', () => {
      render(searchAirports(airports, input.value));
    });
    input.addEventListener('blur', () => {
      setTimeout(() => listEl.setAttribute('hidden', ''), 160);
    });
    input.addEventListener('keydown', (e) => {
      const lis = [...listEl.querySelectorAll('li')];
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        active = Math.min(active + 1, lis.length - 1);
        lis.forEach((li, i) => li.classList.toggle('active', i === active));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        active = Math.max(active - 1, 0);
        lis.forEach((li, i) => li.classList.toggle('active', i === active));
      } else if (e.key === 'Enter' && active >= 0 && lis[active]) {
        e.preventDefault();
        (lis[active] as HTMLElement).dispatchEvent(new MouseEvent('mousedown'));
      }
    });
  }

  bindSuggest(fromInput, fromSuggest, (a) => {
    origin = a;
    plan.origin = origin;
    runwayHeadingRad = runwayYawRad(plan.origin, plan.destination);
    syncPlanMeta();
    liveMap?.setRoute(plan.origin, plan.destination);
  });
  bindSuggest(toInput, toSuggest, (a) => {
    destination = a;
    plan.destination = destination;
    runwayHeadingRad = runwayYawRad(plan.origin, plan.destination);
    syncPlanMeta();
    liveMap?.setRoute(plan.origin, plan.destination);
  });

  fromInput.value = airportLabel(origin);
  toInput.value = airportLabel(destination);

  cruiseSlider.addEventListener('input', () => syncPlanMeta());

  togglePlan.addEventListener('click', () => {
    planPanel.classList.toggle('collapsed');
    togglePlan.textContent = planPanel.classList.contains('collapsed') ? 'Plan' : 'Hide';
  });

  function destOffset(): { e: number; n: number } {
    const o = offsetNmFromOrigin(plan.origin.lat, plan.origin.lon, plan.destination.lat, plan.destination.lon);
    return { e: o.eastNm, n: o.northNm };
  }

  function resetFlightAtRunway(): void {
    const keepAutoPilot = plane.autoPilot;
    const keepEngineOn = plane.engineOn;
    plan.cruiseAltFt = Number(cruiseSlider.value) * 100;
    plane = createAircraftAtAirport(plan.origin);
    plane.yawRad = runwayHeadingRad;
    plane.autoPilot = keepAutoPilot;
    plane.engineOn = keepEngineOn;
    airborne = false;
    plane.flightTimeSec = 0;
  }

  /** Re-parse origin/destination from the text fields, apply route, then spawn on runway. */
  function departRunway(): boolean {
    const parsedO = airportFromPlanInput(airports, fromInput.value);
    const parsedD = airportFromPlanInput(airports, toInput.value);
    if (!parsedO || !parsedD) {
      departNoticeText = !parsedO && !parsedD
        ? 'Cannot depart: type a valid airport code in both fields (or pick from the list).'
        : !parsedO
          ? 'Origin not recognized — try KEF, LHR, or pick from suggestions.'
          : 'Destination not recognized — try JFK, DXB, or pick from suggestions.';
      departNoticeUntil = performance.now() + 6000;
      planNoticeEl.textContent = departNoticeText;
      return false;
    }
    origin = parsedO;
    destination = parsedD;
    plan.origin = origin;
    plan.destination = destination;
    fromInput.value = airportLabel(origin);
    toInput.value = airportLabel(destination);
    runwayHeadingRad = runwayYawRad(plan.origin, plan.destination);
    resetFlightAtRunway();
    if (plane.autoPilot) {
      plane.engineOn = true;
    }
    departNoticeText = `Cleared — rolling from ${plan.origin.iata || plan.origin.icao}. Autopilot applies thrust; liftoff ~105 kt then runway heading until ~2000 ft above field.`;
    departNoticeUntil = performance.now() + 5500;
    planNoticeEl.textContent = departNoticeText;
    syncPlanMeta();
    liveMap?.setRoute(plan.origin, plan.destination);
    return true;
  }

  /** Same airports / route from the plan panel — reposition only (does not re-read fuzzy names). */
  function resetPosition(): void {
    runwayHeadingRad = runwayYawRad(plan.origin, plan.destination);
    resetFlightAtRunway();
    planNoticeEl.textContent = 'Position reset on runway.';
    departNoticeUntil = performance.now() + 3200;
    syncPlanMeta();
    liveMap?.setRoute(plan.origin, plan.destination);
  }

  function appendPilotChat(role: 'pilot' | 'ai', text: string): void {
    const row = document.createElement('div');
    row.className = `pilot-chat-row ${role}`;
    row.textContent = `${role === 'pilot' ? 'You' : 'Copilot'} · ${text}`;
    pilotChatLog.appendChild(row);
    pilotChatLog.scrollTop = pilotChatLog.scrollHeight;
  }

  function runPilotCommand(raw: string): void {
    void runPilotCommandAsync(raw);
  }

  async function runPilotCommandAsync(raw: string): Promise<void> {
    if (!plane.autoPilot) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    appendPilotChat('pilot', trimmed);
    let cmd = parsePilotCommand(trimmed, airports);
    if (cmd.kind === 'unknown' && cmd.hint !== 'empty') {
      const normalized = await normalizePilotLineViaOpenAI(trimmed);
      if (normalized) {
        cmd = parsePilotCommand(normalized, airports);
      }
    }
    let reply = formatCmdAck(cmd);
    if (cmd.kind === 'unknown') {
      reply =
        cmd.hint === 'empty'
          ? reply
          : hasOpenAiCopilotConfigured()
            ? `Unable to match "${cmd.hint}". Try rephrasing or type help.`
            : `Unable to match "${cmd.hint}". Try a city, IATA, ICAO, type help, or add VITE_OPENAI_API_KEY in .env for looser phrasing.`;
    }

    switch (cmd.kind) {
      case 'set_destination':
        destination = cmd.airport;
        plan.destination = destination;
        toInput.value = airportLabel(destination);
        runwayHeadingRad = runwayYawRad(plan.origin, plan.destination);
        syncPlanMeta();
        liveMap?.setRoute(plan.origin, plan.destination);
        break;
      case 'set_origin':
        origin = cmd.airport;
        plan.origin = origin;
        fromInput.value = airportLabel(origin);
        runwayHeadingRad = runwayYawRad(plan.origin, plan.destination);
        syncPlanMeta();
        liveMap?.setRoute(plan.origin, plan.destination);
        if (!airborne) resetFlightAtRunway();
        break;
      case 'takeoff_depart': {
        const ok = departRunway();
        if (ok) {
          plane.engineOn = true;
          simPaused = false;
        } else {
          reply = 'Unable to depart — fix origin and destination in the flight plan, then try again.';
        }
        break;
      }
      case 'approach_land': {
        const flApr = Math.round((plan.destination.altitudeFt + 1800) / 100);
        const clamped = Math.max(30, Math.min(430, flApr));
        cruiseSlider.value = String(clamped);
        syncPlanMeta();
        break;
      }
      case 'set_cruise_fl': {
        const clamped = Math.max(30, Math.min(430, cmd.fl));
        cruiseSlider.value = String(clamped);
        syncPlanMeta();
        break;
      }
      case 'engine':
        plane.engineOn = cmd.on;
        if (!cmd.on) plane.afterburner = false;
        break;
      case 'pause':
        simPaused = true;
        break;
      case 'resume':
        simPaused = false;
        break;
      default:
        break;
    }

    appendPilotChat('ai', reply);
    pilotChatInput.value = '';
  }

  pilotChatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runPilotCommand(pilotChatInput.value);
  });

  btnDepart.addEventListener('click', (ev) => {
    ev.preventDefault();
    departRunway();
  });
  btnReset.addEventListener('click', (ev) => {
    ev.preventDefault();
    resetPosition();
  });

  btnModeAp.addEventListener('click', () => {
    plane.autoPilot = true;
  });
  btnModeManual.addEventListener('click', () => {
    plane.autoPilot = false;
  });
  btnEngineOff.addEventListener('click', () => {
    plane.engineOn = false;
    plane.afterburner = false;
  });
  btnEngineOn.addEventListener('click', () => {
    plane.engineOn = true;
  });
  btnViewCockpit.addEventListener('click', () => {
    camera.mode = 'first';
  });
  btnViewChase.addEventListener('click', () => {
    camera.mode = 'third';
  });

  window.addEventListener('keydown', (e) => {
    if (isTypingInField()) {
      return;
    }
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      simPaused = !simPaused;
    }
    if (e.code === 'Tab') {
      e.preventDefault();
      if (!e.repeat) plane.autoPilot = !plane.autoPilot;
    }
    const k = e.key.toLowerCase();
    if (k === 'm' && !e.repeat) {
      e.preventDefault();
      mapVisible = !mapVisible;
      flightMapEl.classList.toggle('hidden', !mapVisible);
      flightMapEl.setAttribute('aria-hidden', mapVisible ? 'false' : 'true');
      if (mapVisible) {
        requestAnimationFrame(() => liveMap?.notifyShown());
      }
    }
    if (e.key === 'Escape') {
      mapVisible = false;
      flightMapEl.classList.add('hidden');
      flightMapEl.setAttribute('aria-hidden', 'true');
    }
    if (k === 'v') {
      camera.mode = camera.mode === 'first' ? 'third' : 'first';
    }
    if (k === 'g') {
      if (!airborne && plane.speedKts > 40) airborne = true;
    }
  });

  let last = performance.now();

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (!airborne && plane.speedKts > 105) airborne = true;

    const { e: destE, n: destN } = destOffset();

    const aglFt = plane.altitudeFt - plan.origin.altitudeFt;
    const holdRunwayCourse =
      plane.autoPilot && airborne && aglFt >= 0 && aglFt < 2200;

    if (!simPaused) {
      tickFlight(plane, keyTr.keys, dt, {
        destEastNm: destE,
        destNorthNm: destN,
        cruiseAltFt: plan.cruiseAltFt,
        originElevFt: plan.origin.altitudeFt,
        grounded: !airborne,
        runwayHeadingRad,
        holdRunwayCourse,
      });
    }

    const curPos = latLonFromOffsetNm(plan.origin.lat, plan.origin.lon, plane.eastNm, plane.northNm);
    const distNm = haversineNm(
      { lat: curPos.lat, lon: curPos.lon },
      { lat: plan.destination.lat, lon: plan.destination.lon },
    );
    const legNm = haversineNm(plan.origin, plan.destination);
    const brg = bearingDeg({ lat: curPos.lat, lon: curPos.lon }, plan.destination);
    const hdg = ((plane.yawRad / DEG) % 360 + 360) % 360;

    const gs = plane.speedKts * Math.cos(plane.pitchRad);
    const vs = (plane.speedKts * 6076.12 / 60) * Math.sin(plane.pitchRad);

    if (mapVisible) {
      const host = document.getElementById('map-leaflet');
      if (host && !liveMap) {
        liveMap = createLiveOsmMap(host, plan.origin, plan.destination);
        requestAnimationFrame(() => liveMap?.notifyShown());
      }
      liveMap?.updatePlane(curPos.lat, curPos.lon, hdg);
    }

    lookYawRad *= 0.84;
    lookPitchRad *= 0.84;
    if (Math.abs(lookYawRad) < 0.001) lookYawRad = 0;
    if (Math.abs(lookPitchRad) < 0.001) lookPitchRad = 0;
    updateCamera(camera, plane, lookYawRad, lookPitchRad);
    renderScene(
      renderCtx,
      canvas.width,
      canvas.height,
      plane,
      camera,
      destE,
      destN,
      plan.destination.altitudeFt,
      plan.origin.altitudeFt,
      runwayHeadingRad,
    );

    const q = (id: string) => document.getElementById(id);
    q('h-spd')!.textContent = String(Math.round(plane.speedKts));
    q('h-alt')!.textContent = String(Math.round(plane.altitudeFt));
    q('h-g')!.textContent = plane.gLoad.toFixed(1);
    q('h-hdg')!.textContent = Math.round(hdg).toString().padStart(3, '0');
    q('h-lat')!.textContent = curPos.lat.toFixed(4);
    q('h-lon')!.textContent = curPos.lon.toFixed(4);
    q('h-dist')!.textContent = distNm.toFixed(1);
    q('h-brg')!.textContent = Math.round(brg).toString().padStart(3, '0');
    q('h-leg')!.textContent = legNm.toFixed(1);
    q('h-eta')!.textContent =
      gs > 30 ? fmtTime((distNm / gs) * 3600) : '—';

    const phase = simPaused
      ? 'SIM PAUSED — press Space to play'
      : !airborne
        ? plane.engineOn
          ? plane.speedKts < 18
            ? 'GROUND — engine ON · W/Shift thrust · A/D steer nose'
            : 'GROUND — rolling · G early rotate or accelerate · Tab AP'
          : 'GROUND — engine OFF · use Engine ON button, then Space to run'
        : plane.autoPilot
          ? `AIRBORNE — AUTOPILOT · ${plane.engineOn ? 'ENG ON' : 'GLIDE (ENG OFF)'}`
          : `AIRBORNE — MANUAL · ${plane.engineOn ? 'W/S thrust · A/D roll · Q/E pitch' : 'GLIDE MODE · Engine OFF'}`;
    q('h-phase')!.textContent = phase;

    if (performance.now() > departNoticeUntil) {
      planNoticeEl.textContent = '';
    }

    btnModeAp.classList.toggle('selected', plane.autoPilot);
    btnModeManual.classList.toggle('selected', !plane.autoPilot);
    btnEngineOff.classList.toggle('selected', !plane.engineOn);
    btnEngineOn.classList.toggle('selected', plane.engineOn);
    btnViewCockpit.classList.toggle('selected', camera.mode === 'first');
    btnViewChase.classList.toggle('selected', camera.mode === 'third');

    pilotChatEl.classList.toggle('hidden', !plane.autoPilot);
    pilotChatEl.setAttribute('aria-hidden', plane.autoPilot ? 'false' : 'true');
    if (plane.autoPilot && !copilotIntroDone) {
      copilotIntroDone = true;
      appendPilotChat('ai', 'Autopilot engaged. Try: "head to London", "take off", "land", "FL 350", "help".');
    }

    const modeBadge = q('hud-mode-badge')!;
    modeBadge.textContent = plane.autoPilot ? 'AUTOPILOT' : 'MANUAL';
    modeBadge.className = `mode-pill ${plane.autoPilot ? 'state-auto' : 'state-manual'}`;

    const viewBadge = q('hud-view-badge')!;
    viewBadge.textContent = camera.mode === 'first' ? 'COCKPIT' : 'CHASE CAM';
    viewBadge.className = `mode-pill view-pill ${camera.mode === 'first' ? 'view-cockpit' : 'view-chase'}`;

    q('mission-line')!.textContent = simPaused
      ? 'SIMULATION PAUSED · PRESS SPACE TO PLAY'
      : airborne
        ? `${plan.destination.city.toUpperCase()} · ${distNm.toFixed(0)} NM TO GO`
        : `${plan.origin.city.toUpperCase()} · DEPARTURE`;

    q('waypoint-line')!.textContent = `${plan.destination.iata || plan.destination.icao} elev ${plan.destination.altitudeFt} ft · cruise ${plan.cruiseAltFt} ft`;

    const setTxt = (id: string, v: string) => {
      const n = q(id);
      if (n) n.textContent = v;
    };
    setTxt('d-pitch', `${((plane.pitchRad / DEG).toFixed(1))}°`);
    setTxt('d-roll', `${((plane.rollRad / DEG).toFixed(1))}°`);
    setTxt('d-yaw', `${((plane.yawRad / DEG).toFixed(1))}°`);
    setTxt('d-burn', plane.afterburner ? 'ON' : 'OFF');
    setTxt('d-gs', `${Math.round(gs)} KTS`);
    setTxt('d-vs', `${Math.round(vs)} FPM`);
    setTxt('d-elev', `${plan.origin.altitudeFt} FT`);
    setTxt('d-air', airborne ? 'YES' : 'NO');
    setTxt('d-ap', plane.autoPilot ? 'AUTOPILOT' : 'MANUAL');
  }

  requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    detachKeys();
    teardownDetail();
    liveMap?.destroy();
    liveMap = null;
  });
}

main();
