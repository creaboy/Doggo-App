const assert = require('assert/strict');
const path = require('path');
const vm = require('vm');
const { makeLoader } = require('./ts_loader.cjs');

const { buildMapDocument, DEFAULT_REGION } = makeLoader().load(path.join(__dirname, '../src/maps/leafletDocument.ts'));

// Hermes reports native-code placeholders instead of JavaScript function bodies.
// Document generation must work even when serializing a function is forbidden.
const originalFunctionToString = Function.prototype.toString;
try {
  Function.prototype.toString = function () { throw new Error('Hermes cannot return function source'); };
  const html = buildMapDocument(DEFAULT_REGION);
  assert.ok(html.includes('function installPinchZoom('));
  assert.ok(!html.includes('[native code]'));
  for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(match[1]);
} finally { Function.prototype.toString = originalFunctionToString; }
console.log('PASS: map document generates valid JavaScript without function serialization (Hermes regression)');

function startMap(native = false, apiKey = 'test-key') {
  const saved = process.env.EXPO_PUBLIC_CARTO_API_KEY;
  if (apiKey) process.env.EXPO_PUBLIC_CARTO_API_KEY = apiKey;
  else delete process.env.EXPO_PUBLIC_CARTO_API_KEY;
  const html = buildMapDocument(DEFAULT_REGION);
  if (saved === undefined) delete process.env.EXPO_PUBLIC_CARTO_API_KEY;
  else process.env.EXPO_PUBLIC_CARTO_API_KEY = saved;
  const messages = [], layers = [], fits = [], views = [], removed = [], listeners = {};
  const timers = new Map(); let timerId = 0;
  const canvas = { attributes: {}, events: {}, setAttribute(k, v) { this.attributes[k] = v; }, addEventListener(k, cb) { this.events[k] = cb; } };
  const map = {
    zoom: 12, getZoom() { return this.zoom; },
    setView(p, zoom) { views.push({ p, zoom }); return this; },
    createPane() { return { style: {} }; }, on(event, cb) { listeners[event] = cb; },
    fire(event, data) { listeners[event]?.({ type: event, ...data }); },
    mouseEventToLatLng(e) { return { lat: e.clientY, lng: e.clientX }; },
    removeLayer(layer) { removed.push(layer); }, fitBounds(bounds) { fits.push(bounds); }, invalidateSize() {},
  };
  function layer(kind, points, options) {
    const value = { kind, points, options, events: {}, addTo() { layers.push(this); return this; },
      on(event, cb) { this.events[event] = cb; return this; }, bindTooltip(label) { this.label = label; return this; },
      setLatLng(p) { this.points = p; return this; }, setStyle(options) { Object.assign(this.options, options); return this; },
      setRadius(radius) { this.radius = radius; return this; }, bringToBack() { return this; }, bringToFront() { this.raised = true; return this; },
    };
    return value;
  }
  const window = { location: { origin: 'https://doggo.test' }, parent: { postMessage(message) { messages.push(message); } },
    addEventListener(event, cb) { listeners[event] = cb; },
  };
  if (native) window.ReactNativeWebView = { postMessage(message) { messages.push(JSON.parse(message)); } };
  window.parent.location = window.location;
  // An iframe srcdoc inherits the parent's security origin, but Location.origin is "null".
  if (!native) window.location = { origin: 'null' };
  const L = { map: () => map, tileLayer: (url, options) => layer('tiles', url, options),
    polyline: (pts, opts) => layer('line', pts, opts), marker: (pts, opts) => layer('marker', pts, opts),
    circleMarker: (pts, opts) => layer('user', pts, opts), circle: (pts, opts) => layer('accuracy', pts, opts),
    maplibreGL: opts => {
      const base = layer('liberty', opts.style, opts);
      base.gl = { events: {}, cameraZoom: 0, on(event, cb) { this.events[event] = cb; return this; }, loaded: () => true };
      base.getMaplibreMap = () => base.gl;
      base._pinchZoom = () => { base.gl.cameraZoom = map.getZoom() - 1; };
      const addTo = base.addTo;
      base.addTo = function () { map.on('zoom', event => this._pinchZoom(event)); return addTo.call(this); };
      return base;
    },
    divIcon: opts => opts, latLngBounds: pts => pts, DomEvent: { stopPropagation() {} },
  };
  window.L = L;
  const createElement = () => ({
    style: {}, textContent: '', attributes: {}, children: [],
    setAttribute(key, value) { this.attributes[key] = value; },
    appendChild(child) { this.children.push(child); },
  });
  const context = vm.createContext({ window, L, setTimeout(cb) { timers.set(++timerId, cb); return timerId; }, clearTimeout(id) { timers.delete(id); }, document: { getElementById: () => canvas,
    createElement, createElementNS: createElement } });
  // Execute the exact inline scripts shipped to both iframe and WebView.
  for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(match[1], context);
  return { window, messages, layers, fits, views, removed, listeners, canvas, map, timers };
}

const scene = () => ({ revision: 1, segmentEditable: true, fitToRoute: true, fitRevision: 1,
  selectedSegmentIndex: 0, selectedPointIndex: 1,
  segments: [{ freedom: 'free', coordinates: [{ latitude: 48.85, longitude: 2.35 }, { latitude: 48.86, longitude: 2.36 }] }],
  markers: [{ id: 'point-1', pointIndex: 1, coordinate: { latitude: 48.86, longitude: 2.36 }, badge: '<b>1</b>', label: '<img src=x>' }],
});

const iconMap = startMap();
const iconCases = [
  { kind: 'walk' },
  { kind: 'poi', type: 'water' },
  { kind: 'poi', type: 'swimming' },
  { kind: 'hazard', type: 'crossing' },
  { kind: 'hazard', type: 'cars' },
  { kind: 'hazard', type: '__proto__' },
];
iconMap.window.__doggoUpdate({ basemap: 'liberty', scene: {
  markers: iconCases.map((icon, i) => ({ id: String(i), icon, coordinate: { latitude: 48.85, longitude: 2.35 }, color: '#60A5FA' })),
} });
const pictograms = iconMap.layers.filter(l => l.kind === 'marker').map(l => l.options.icon.html.children[0].children[0].attributes);
assert.equal(pictograms[0].fill, '#000');
assert.equal(pictograms[1].stroke, '#fff');
assert.equal(new Set(pictograms.map(p => p.d)).size, iconCases.length);
assert.ok(pictograms.every(p => p.d.startsWith('M')));

const verificationMap = startMap();
verificationMap.window.__doggoUpdate({ basemap: 'liberty', scene: {
  markers: ['unverified', 'verified'].map(verification => ({
    id: verification, verification, icon: { kind: 'walk' }, coordinate: { latitude: 48.85, longitude: 2.35 },
  })),
} });
const [unverified, verified] = verificationMap.layers.filter(l => l.kind === 'marker');
assert.ok(unverified.options.opacity > 0 && unverified.options.opacity < verified.options.opacity);
assert.ok(unverified.options.icon.iconSize[0] < verified.options.icon.iconSize[0]);
assert.ok(unverified.options.zIndexOffset < verified.options.zIndexOffset);
assert.equal(verified.options.icon.html.children[1].textContent, '✓');
unverified.events.click({});
assert.equal(verificationMap.messages.at(-1).id, 'unverified');
console.log('PASS: verified walks stand out and unverified markers remain clickable');

for (const native of [false, true]) {
  const m = startMap(native);
  assert.equal(m.messages.at(-1).type, 'ready');
  const data = { basemap: 'liberty', scene: scene(), userCoordinate: { latitude: 48.85, longitude: 2.35 }, userAccuracy: 12,
    locationFocus: { id: 1, coordinate: { latitude: 48.85, longitude: 2.35 }, zoom: 17 } };
  m.window.__doggoUpdate(data);
  assert.ok(m.layers.some(l => l.kind === 'line' && l.options.color === '#E600C8' && l.raised), 'selected segment has a bright border above other routes');
  const liberty = m.layers.find(l => l.kind === 'liberty');
  assert.equal(liberty.points, 'https://tiles.openfreemap.org/styles/liberty');
  assert.equal(liberty.options.attributionControl, false, 'use one shared compact attribution');
  assert.match(m.canvas.innerHTML, /OpenMapTiles/);
  assert.match(m.canvas.innerHTML, /openstreetmap.org\/copyright/);
  assert.match(m.canvas.innerHTML, /fixthemap/);
  liberty.gl.events.idle();
  assert.equal(m.messages.at(-1).type, 'tilesLoaded');
  m.map.zoom = 15;
  m.map.fire('zoom', { pinch: true });
  assert.equal(liberty.gl.cameraZoom, 14, 'update the vector camera during the gesture');
  m.map.zoom = 15.4;
  m.map.fire('zoom', { pinch: true });
  assert.equal(liberty.gl.cameraZoom, 14.4, 'keep rendering fractional pinch/inertia frames before zoomend');
  assert.equal(m.fits.length, 1);
  assert.equal(m.views.length, 2);
  const linesBefore = m.layers.filter(l => l.kind === 'line').length;
  // GPS-only updates must not rebuild route layers or reset a user's pan/zoom.
  m.window.__doggoUpdate({ ...data, userCoordinate: { latitude: 48.851, longitude: 2.351 } });
  assert.equal(m.layers.filter(l => l.kind === 'line').length, linesBefore);
  assert.equal(m.fits.length, 1);
  assert.equal(m.views.length, 2);
  const marker = m.layers.find(l => l.kind === 'marker');
  assert.equal(marker.options.icon.html.textContent, '<b>1</b>');
  assert.equal(marker.options.icon.iconSize[0], 30);
  assert.equal(marker.label.textContent, '<img src=x>');
  marker.events.click({});
  assert.equal(m.messages.at(-1).id, 'point-1');
  m.layers.find(l => l.kind === 'line' && l.options.opacity === 0).events.click({ latlng: { lat: 48.85, lng: 2.35 } });
  assert.equal(m.messages.at(-1).type, 'segmentPress');
  assert.equal(m.messages.at(-1).index, 0);
  m.listeners.click({ latlng: { lat: 48.852, lng: 2.352 } });
  assert.equal(m.messages.at(-1).type, 'press');
  m.window.__doggoUpdate({ scene: { ...data.scene, revision: 2, selectedPointIndex: undefined } });
  assert.equal(m.fits.length, 1, 'editing must not recenter the camera');
  assert.ok(m.removed.some(l => l.kind === 'marker' && l.options.pane === 'doggo-user-location'), 'missing GPS clears its marker');
  m.window.__doggoUpdate({ scene: { ...data.scene, revision: 3, fitRevision: 2 } });
  assert.equal(m.fits.length, 2);
  const count = m.messages.length;
  m.listeners.message({ source: {}, origin: 'https://doggo.test', data: { doggoMap: true, payload: data, requestReady: true } });
  assert.equal(m.messages.length, count, 'reject messages from unrelated windows');
  m.listeners.message({ source: m.window.parent, origin: 'https://other.test', data: { doggoMap: true, payload: data, requestReady: true } });
  assert.equal(m.messages.length, count, 'reject messages from other origins');
  m.listeners.message({ source: m.window.parent, origin: 'https://doggo.test', data: { doggoMap: true, payload: data, requestReady: true } });
  assert.equal(m.messages.at(-1).type, 'ready', 'late host listeners can repeat the handshake');
  const priorViews = m.views.length;
  const priorFits = m.fits.length;
  m.window.__doggoUpdate({ ...data, basemap: 'voyager' });
  const tiles = m.layers.find(l => l.kind === 'tiles');
  assert.match(tiles.points, /cartocdn\.com\/rastertiles\/voyager\/.*\?key=test-key$/);
  assert.match(m.canvas.innerHTML, /OpenStreetMap/);
  assert.match(m.canvas.innerHTML, /CARTO/);
  assert.ok(m.removed.includes(liberty));
  assert.equal(m.views.length, priorViews, 'switching backgrounds must not recenter');
  assert.equal(m.fits.length, priorFits);
  const messagesBefore = m.messages.length;
  liberty.gl.events.error();
  assert.equal(m.messages.length, messagesBefore, 'ignore late errors from an inactive background');
  tiles.events.tileerror();
  assert.equal(m.messages.at(-1).type, 'error');
  tiles.events.load();
  assert.equal(m.messages.at(-1).type, 'error', 'completing a failed tile batch must not hide the error');
  tiles.events.loading();
  tiles.events.load();
  assert.equal(m.messages.at(-1).type, 'tilesLoaded');
  console.log(`PASS: shared Leaflet editing, camera, GPS, attribution and transport (${native ? 'native' : 'web'})`);
}

const missingKey = startMap(false, '');
missingKey.window.__doggoUpdate({ scene: scene(), basemap: 'liberty' });
assert.equal(missingKey.canvas.attributes['data-route-segments'], '1');
assert.equal(missingKey.canvas.attributes['data-basemap'], 'liberty');
assert.equal(missingKey.messages.some(m => m.type === 'error'), false, 'Liberty must load without a CARTO key');
const liberty = missingKey.layers.find(l => l.kind === 'liberty');
missingKey.window.__doggoUpdate({ scene: scene(), basemap: 'voyager' });
assert.equal(missingKey.canvas.attributes['data-basemap'], 'liberty', 'keep the working background if Voyager has no key');
assert.equal(missingKey.removed.includes(liberty), false);
assert.match(missingKey.messages.at(-1).message, /CARTO/);
console.log('PASS: default Liberty needs no key; unavailable Voyager preserves the existing map and overlays');

const held = startMap();
held.window.__doggoUpdate({ scene: { ...scene(), longPressEnabled: true } });
held.canvas.events.pointerdown({ pointerId: 1, button: 0, clientX: 2.35, clientY: 48.85 });
assert.equal(held.timers.size, 1);
held.canvas.events.pointermove({ clientX: 30, clientY: 48.85 });
assert.equal(held.timers.size, 0, 'panning cancels a long press');
held.canvas.events.pointerdown({ pointerId: 2, button: 0, clientX: 2.35, clientY: 48.85 });
assert.equal(held.timers.size, 0, 'a pinch never creates a report');
held.listeners.pointerup({ pointerId: 1 }); held.listeners.pointerup({ pointerId: 2 });
held.canvas.events.pointerdown({ pointerId: 3, button: 0, clientX: 2.35, clientY: 48.85 });
[...held.timers.values()][0]();
assert.equal(held.messages.at(-1).type, 'longPress');
const countAfterHold = held.messages.length;
held.listeners.click({ latlng: { lat: 48.85, lng: 2.35 } });
held.layers.find(l => l.kind === 'line' && l.options.opacity === 0).events.click({ latlng: { lat: 48.85, lng: 2.35 } });
assert.equal(held.messages.length, countAfterHold, 'long press must not add a route point or select a segment');
console.log('PASS: long press reports, pan/pinch cancellation and suppressed release clicks');

const location = startMap();
location.window.__doggoUpdate({ scene: scene(), userCoordinate: { latitude: 48.85, longitude: 2.35 } });
const dot = location.layers.find(l => l.options.pane === 'doggo-user-location');
assert.equal(dot.kind, 'marker', 'GPS uses a DOM marker rather than a scaled SVG path');
assert.deepEqual(Array.from(dot.options.icon.iconSize), [22, 22]);
assert.equal(dot.options.interactive, false);
console.log('PASS: GPS marker has a constant pixel size independent of SVG zoom scaling');

const direct = startMap();
direct.window.__doggoUpdate({ scene: { ...scene(), segments: [{ ...scene().segments[0], offPath: true }] } });
const freeLine = direct.layers.find(l => l.kind === 'line' && l.options.weight === 8);
assert.equal(freeLine.options.dashArray, '8 8');
assert.equal(freeLine.options.color, '#3A7D44', 'confirmed free segments retain their freedom color');
assert.doesNotMatch(direct.canvas.innerHTML, /fixthemap/, 'no routing credit for entirely free geometry');
console.log('PASS: confirmed free segments are dashed in the route color, with a single compact credit');

require('./pinch_zoom_runner.cjs');
