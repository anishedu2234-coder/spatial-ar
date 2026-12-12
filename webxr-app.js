import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js';

const overlay = document.querySelector('#xr-overlay');
const stage = document.querySelector('[data-xr-stage]');
const controlBar = document.querySelector('[data-xr-controls]');
const statusNode = document.querySelector('[data-xr-status]');
const fpsNode = document.querySelector('[data-xr-fps]');
const modeNode = document.querySelector('[data-xr-mode-label]');
const hintNode = document.querySelector('[data-xr-hint]');
const readout = document.querySelector('[data-xr-readout]');
const toast = document.querySelector('[data-xr-toast]');
const launchButton = document.querySelector('[data-feature-cta]');
const exitButton = document.querySelector('[data-xr-exit]');

const colors = { tape: 0x35d6ff, draw: 0x9b7bff, trail: 0xffc857 };
const labels = { tape: 'AR TAPE', draw: 'AIR DRAW', trail: 'STARDUST TRAIL' };
let renderer;
let scene;
let camera;
let session;
let hitSource;
let reticle;
let activeMode = 'tape';
let latestHitMatrix = null;
let latestHitResult = null;
let placedPoints = [];
let measurementObjects = [];
let airLines = [];
let activeAirLine = null;
let drawing = false;
let airLastPoint = null;
let trailPoints = [];
let trailDistance = 0;
let trailLastPoint = null;
let trailEnabled = false;
let trailMesh;
let trailLine;
let fpsFrames = 0;
let fpsStart = 0;
let toastTimer;

function setStatus(message) { statusNode.textContent = message.toUpperCase(); }
function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
}
function makeButton(label, action, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `xr-action ${className}`.trim();
  button.textContent = label;
  button.addEventListener('click', action);
  return button;
}
function addControls() {
  controlBar.replaceChildren();
  if (activeMode === 'tape') {
    const nextLabel = placedPoints.length === 0 ? 'Place point A' : placedPoints.length === 1 ? 'Place point B' : 'Measure again';
    hintNode.textContent = 'Point at a surface, then place two points to measure.';
    controlBar.append(makeButton(nextLabel, placeMeasurementPoint, 'xr-action-primary'));
    if (placedPoints.length) controlBar.append(makeButton('Reset', clearMeasurement));
  } else if (activeMode === 'draw') {
    hintNode.textContent = 'Hold the button and move your phone to draw in 3D.';
    const drawButton = makeButton(drawing ? 'Drawing…' : 'Hold to draw', null, 'xr-action-primary xr-draw-hold');
    drawButton.addEventListener('pointerdown', (event) => { event.preventDefault(); drawButton.setPointerCapture?.(event.pointerId); drawing = true; startStroke(); drawButton.textContent = 'Drawing…'; });
    const stop = (event) => { event.preventDefault(); if (!drawing) return; drawing = false; activeAirLine = null; airLastPoint = null; setStatus('DRAW READY'); addControls(); };
    drawButton.addEventListener('pointerup', stop);
    drawButton.addEventListener('pointercancel', stop);
    drawButton.addEventListener('lostpointercapture', stop);
    controlBar.append(drawButton);
    if (airLines.length) controlBar.append(makeButton('Undo stroke', undoStroke));
    if (airLines.length) controlBar.append(makeButton('Clear', clearAirDraw));
  } else {
    hintNode.textContent = trailEnabled ? 'Keep walking. Your path is being traced in tracked space.' : 'Start a trail, then walk naturally with your phone.';
    controlBar.append(makeButton(trailEnabled ? 'Pause trail' : 'Start trail', toggleTrail, 'xr-action-primary'));
    if (trailPoints.length) controlBar.append(makeButton('Reset route', clearTrail));
  }
  controlBar.append(makeButton('Exit AR', endSession, 'xr-action-exit'));
}
function setupRenderer() {
  if (renderer) return;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera();
  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'xr-canvas';
  stage.prepend(renderer.domElement);
  const ambient = new THREE.HemisphereLight(0xc8ddff, 0x111426, 1.5);
  scene.add(ambient);
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.3);
  keyLight.position.set(1, 3, 2);
  scene.add(keyLight);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.092, 32), new THREE.MeshBasicMaterial({ color: colors.tape, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
  ring.matrixAutoUpdate = false;
  ring.visible = false;
  scene.add(ring);
  reticle = ring;
  window.addEventListener('resize', resizeRenderer);
}
function resizeRenderer() {
  if (!renderer) return;
  renderer.setSize(window.innerWidth, window.innerHeight);
}
function clearObjectList(list) {
  for (const object of list) {
    scene.remove(object);
    object.geometry?.dispose?.();
    if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
    else object.material?.dispose?.();
  }
  list.length = 0;
}
function resetModeState() {
  clearMeasurement();
  clearAirDraw();
  clearTrail();
  reticle.visible = activeMode === 'tape';
  reticle.material.color.setHex(colors[activeMode]);
  addControls();
  readout.hidden = true;
  readout.textContent = '';
}
function setReadout(text) {
  readout.hidden = !text;
  readout.textContent = text;
}
function placeMeasurementPoint() {
  if (!latestHitMatrix) {
    showToast('No surface found yet. Slowly move your phone to scan.');
    return;
  }
  if (placedPoints.length >= 2) clearMeasurement();
  const matrix = latestHitMatrix.clone();
  const position = new THREE.Vector3().setFromMatrixPosition(matrix);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 12), new THREE.MeshBasicMaterial({ color: colors.tape }));
  marker.position.copy(position);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshBasicMaterial({ color: colors.tape, transparent: true, opacity: 0.22 }));
  halo.position.copy(position);
  scene.add(marker, halo);
  measurementObjects.push(marker, halo);
  placedPoints.push(position);
  if (placedPoints.length === 2) {
    const a = placedPoints[0];
    const b = placedPoints[1];
    const distance = a.distanceTo(b);
    const beam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: colors.tape }));
    scene.add(beam);
    measurementObjects.push(beam);
    addMeasurementTicks(a, b);
    setReadout(`LIVE MEASUREMENT\n${distance.toFixed(2)} m  /  ${(distance * 100).toFixed(0)} cm`);
    setStatus('MEASURED');
  } else {
    setReadout('POINT A SET\nPlace point B on a surface.');
    setStatus('POINT A SET');
  }
  addControls();
}
function addMeasurementTicks(a, b) {
  const direction = new THREE.Vector3().subVectors(b, a).normalize();
  const up = Math.abs(direction.dot(new THREE.Vector3(0, 1, 0))) > 0.94 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(direction, up).normalize().multiplyScalar(0.025);
  const tickPoints = [];
  for (let i = 1; i < 12; i += 1) {
    const center = new THREE.Vector3().lerpVectors(a, b, i / 12);
    tickPoints.push(center.clone().add(side), center.clone().sub(side));
  }
  const ticks = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tickPoints), new THREE.LineBasicMaterial({ color: colors.tape, transparent: true, opacity: 0.78 }));
  scene.add(ticks);
  measurementObjects.push(ticks);
}
function clearMeasurement() {
  clearObjectList(measurementObjects);
  placedPoints = [];
  setReadout('');
  setStatus('SCANNING');
  if (activeMode === 'tape' && controlBar) addControls();
}
function startStroke() {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(3 * 1800);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setDrawRange(0, 0);
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: colors.draw, transparent: true, opacity: 0.96 }));
  line.frustumCulled = false;
  scene.add(line);
  airLines.push({ line, positions, count: 0 });
  activeAirLine = airLines[airLines.length - 1];
  airLastPoint = null;
  setStatus('DRAWING');
}
function updateAirStroke(frame) {
  if (!drawing || !activeAirLine || !frame) return;
  const refSpace = renderer.xr.getReferenceSpace();
  const pose = frame.getViewerPose(refSpace);
  if (!pose) return;
  const transform = pose.transform;
  const origin = new THREE.Vector3(transform.position.x, transform.position.y, transform.position.z);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(transform.orientation.x, transform.orientation.y, transform.orientation.z, transform.orientation.w));
  const point = origin.addScaledVector(forward, 1.15);
  if (airLastPoint && point.distanceTo(airLastPoint) < 0.018) return;
  if (activeAirLine.count >= 1800) { drawing = false; showToast('Stroke limit reached. Lift your finger to finish.'); return; }
  const offset = activeAirLine.count * 3;
  activeAirLine.positions[offset] = point.x;
  activeAirLine.positions[offset + 1] = point.y;
  activeAirLine.positions[offset + 2] = point.z;
  const attribute = activeAirLine.line.geometry.attributes.position;
  attribute.needsUpdate = true;
  activeAirLine.count += 1;
  activeAirLine.line.geometry.setDrawRange(0, activeAirLine.count);
  airLastPoint = point;
  setReadout(`AIR DRAW\n${activeAirLine.count} SPATIAL POINTS`);
}
function undoStroke() {
  const stroke = airLines.pop();
  if (!stroke) return;
  scene.remove(stroke.line);
  stroke.line.geometry.dispose();
  stroke.line.material.dispose();
  setReadout(airLines.length ? `AIR DRAW\n${airLines.length} STROKE${airLines.length === 1 ? '' : 'S'}` : '');
  addControls();
}
function clearAirDraw() {
  for (const stroke of airLines) {
    scene.remove(stroke.line);
    stroke.line.geometry.dispose();
    stroke.line.material.dispose();
  }
  airLines = [];
  activeAirLine = null;
  drawing = false;
  airLastPoint = null;
  setReadout('');
  if (activeMode === 'draw' && controlBar) addControls();
}
function ensureTrailMesh() {
  if (trailMesh) return trailMesh;
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(3 * 2400);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setDrawRange(0, 0);
  const material = new THREE.PointsMaterial({ color: colors.trail, size: 0.025, sizeAttenuation: true, transparent: true, opacity: 0.95 });
  trailMesh = new THREE.Points(geometry, material);
  trailLine = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: colors.trail, transparent: true, opacity: 0.62 }));
  trailMesh.frustumCulled = false;
  trailLine.frustumCulled = false;
  scene.add(trailMesh, trailLine);
  return trailMesh;
}
function recordTrailPoint(frame) {
  if (!trailEnabled || !frame) return;
  const pose = frame.getViewerPose(renderer.xr.getReferenceSpace());
  if (!pose) return;
  const p = pose.transform.position;
  const point = new THREE.Vector3(p.x, Math.max(0.04, p.y - 1.35), p.z);
  if (trailLastPoint) {
    const step = new THREE.Vector2(point.x - trailLastPoint.x, point.z - trailLastPoint.z).length();
    if (step < 0.07) return;
    trailDistance += step;
  }
  trailPoints.push(point);
  if (trailPoints.length > 2400) trailPoints.shift();
  const mesh = ensureTrailMesh();
  const attribute = mesh.geometry.attributes.position;
  for (let i = 0; i < trailPoints.length; i += 1) attribute.setXYZ(i, trailPoints[i].x, trailPoints[i].y, trailPoints[i].z);
  attribute.needsUpdate = true;
  mesh.geometry.setDrawRange(0, trailPoints.length);
  trailLastPoint = point;
  setReadout(`TRACKED MOVEMENT\n${trailDistance.toFixed(2)} m · ${trailPoints.length} TRAIL NODES`);
}
function toggleTrail() {
  trailEnabled = !trailEnabled;
  setStatus(trailEnabled ? 'TRAILING' : 'PAUSED');
  addControls();
  if (trailEnabled) showToast('Trail recording started. Move around naturally.');
}
function clearTrail() {
  trailEnabled = false;
  trailPoints = [];
  trailDistance = 0;
  trailLastPoint = null;
  if (trailMesh) {
    scene.remove(trailMesh, trailLine);
    trailMesh.geometry.dispose();
    trailMesh.material.dispose();
    trailLine.material.dispose();
    trailMesh = null;
    trailLine = null;
  }
  setReadout('');
  setStatus('READY');
  if (activeMode === 'trail' && controlBar) addControls();
}
function updateFps(timestamp) {
  fpsFrames += 1;
  if (!fpsStart) fpsStart = timestamp;
  const elapsed = timestamp - fpsStart;
  if (elapsed >= 1000) {
    const fps = Math.round(fpsFrames * 1000 / elapsed);
    const rate = session?.frameRate;
    fpsNode.textContent = `${fps} FPS${rate ? ` / ${Math.round(rate)} HZ` : ' / DEVICE RATE'}`;
    fpsFrames = 0;
    fpsStart = timestamp;
  }
}
function frameLoop(timestamp, frame) {
  if (frame && hitSource) {
    const hit = frame.getHitTestResults(hitSource)[0];
    const refSpace = renderer.xr.getReferenceSpace();
    const pose = hit?.getPose(refSpace);
    if (pose) {
      latestHitMatrix = new THREE.Matrix4().fromArray(pose.transform.matrix);
      latestHitResult = hit;
      reticle.matrix.copy(latestHitMatrix);
      reticle.visible = activeMode === 'tape';
    } else {
      latestHitMatrix = null;
      latestHitResult = null;
      if (activeMode === 'tape') reticle.visible = false;
    }
  }
  if (activeMode === 'draw') updateAirStroke(frame);
  if (activeMode === 'trail') recordTrailPoint(frame);
  updateFps(timestamp);
  renderer.render(scene, camera);
}
function showOverlay() {
  overlay.hidden = false;
  document.body.classList.add('xr-active');
  modeNode.textContent = labels[activeMode];
  fpsNode.textContent = 'WAITING FOR AR';
  setStatus('STARTING');
  setReadout('');
}
function hideOverlay() {
  overlay.hidden = true;
  document.body.classList.remove('xr-active');
  controlBar.replaceChildren();
  if (renderer) renderer.setAnimationLoop(null);
  session = null;
  hitSource = null;
  latestHitMatrix = null;
  latestHitResult = null;
  drawing = false;
  trailEnabled = false;
}
async function endSession() {
  if (session) await session.end().catch(() => {});
  hideOverlay();
}
async function launchAR() {
  activeMode = document.querySelector('.showcase')?.dataset.mode || 'tape';
  showOverlay();
  if (!window.isSecureContext) {
    setStatus('HTTPS REQUIRED');
    showToast('Open this site on HTTPS. Android Chrome blocks WebXR on ordinary file pages.');
    return;
  }
  if (!navigator.xr) {
    setStatus('WEBXR UNAVAILABLE');
    showToast('This browser does not expose WebXR. Use Chrome on an ARCore-supported Android phone.');
    return;
  }
  setupRenderer();
  resetModeState();
  const sessionOptions = { requiredFeatures: ['hit-test', 'dom-overlay'], optionalFeatures: ['local-floor'], domOverlay: { root: overlay } };
  try {
    // Request the XR session directly from the user click so Android Chrome keeps user activation.
    session = await navigator.xr.requestSession('immersive-ar', sessionOptions);
    session.addEventListener('end', hideOverlay, { once: true });
    await renderer.xr.setSession(session);
    const viewerSpace = await session.requestReferenceSpace('viewer');
    hitSource = await session.requestHitTestSource({ space: viewerSpace });
    if (session.supportedFrameRates?.includes(60) && typeof session.updateTargetFrameRate === 'function') {
      await session.updateTargetFrameRate(60).catch(() => {});
    }
    // The XR compositor chooses the actual cadence. Request 60 Hz when exposed; report measured FPS in the HUD.
    fpsFrames = 0;
    fpsStart = 0;
    addControls();
    setStatus('SCANNING');
    renderer.setAnimationLoop(frameLoop);
  } catch (error) {
    if (session) await session.end().catch(() => {});
    hideOverlay();
    const message = error?.name === 'NotAllowedError'
      ? 'Camera or AR access was denied. Allow camera access in Chrome site settings, then try again.'
      : error?.name === 'NotSupportedError'
        ? 'This phone or Chrome build does not support immersive AR hit testing.'
        : `Could not start AR: ${error?.message || 'check device support and permissions.'}`;
    showOverlay();
    setStatus('COULD NOT START');
    showToast(message);
  }
}

launchButton?.addEventListener('click', launchAR);
window.spatialPulseXRReady = Boolean(launchButton);
exitButton?.addEventListener('click', endSession);
overlay?.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') endSession();
});

// Keep a clear desktop/incompatible-device explanation available without opening the camera.
if (navigator.xr?.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-ar').then((supported) => {
    if (!supported) launchButton?.setAttribute('title', 'Use a supported Android phone with Chrome to enter AR');
  }).catch(() => {});
}
