// ─── Hover tooltips ───────────────────────────────────────────────────────
// A precomputed potential grid for fast cursor look-ups, plus the hover
// tooltips shown on the potential and field canvases.

// ─── Grid-based tooltip system ───────────────────────────────────────────────
// We maintain a precomputed 2D grid of potential values on the XY slice at
// the current placement plane Z, used for fast cursor potential look-up.
const TOOLTIP_GRID_N = 64; // 64×64 grid per plane
let tooltipGrid = null; // Float32Array, populated on rebuildAll
let tooltipGridZ = null; // Z value when grid was built

function buildTooltipGrid() {
  if (!charges.length && !plateCapacitorMode) { tooltipGrid = null; return; }
  const n = TOOLTIP_GRID_N;
  const planeZ = currentPlaneZ();
  tooltipGridZ = planeZ;
  tooltipGrid = new Float32Array(n * n);
  for (let iy = 0; iy < n; iy++) {
    const y = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iy) / (n - 1);
    for (let ix = 0; ix < n; ix++) {
      const x = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * ix) / (n - 1);
      tooltipGrid[iy * n + ix] = potentialAt(x, y, planeZ);
    }
  }
}

function sampleTooltipGrid(wx, wy) {
  // wx, wy in world coords [-1,1]
  if (!tooltipGrid) return null;
  const n = TOOLTIP_GRID_N;
  const fx = ((wx + DOMAIN_LIMIT) / (2 * DOMAIN_LIMIT)) * (n - 1);
  const fy = ((wy + DOMAIN_LIMIT) / (2 * DOMAIN_LIMIT)) * (n - 1);
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  if (ix < 0 || iy < 0 || ix >= n - 1 || iy >= n - 1) return null;
  const tx = fx - ix;
  const ty = fy - iy;
  // bilinear interpolation
  const v00 = tooltipGrid[iy * n + ix];
  const v10 = tooltipGrid[iy * n + (ix + 1)];
  const v01 = tooltipGrid[(iy + 1) * n + ix];
  const v11 = tooltipGrid[(iy + 1) * n + (ix + 1)];
  return v00 * (1 - tx) * (1 - ty) +
         v10 * tx * (1 - ty) +
         v01 * (1 - tx) * ty +
         v11 * tx * ty;
}

function attachTooltip(view) {
  const { canvas } = view;
  const tooltip = document.getElementById("potTooltip");
  const ttPhi = document.getElementById("ttPhi");
  const ttXYZ = document.getElementById("ttXYZ");
  const wrap = document.getElementById("potentialWrap");

  canvas.addEventListener("mousemove", event => {
    if (!charges.length && !plateCapacitorMode) { tooltip.style.display = "none"; return; }

    const rect = canvas.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera({ x: nx, y: ny }, view.camera);

    let phi, wx, wy, wz;

    // Use a camera-facing plane through the origin so the tooltip always fires.
    // This gives a meaningful world position under the cursor regardless of view angle.
    const camDir = new THREE.Vector3();
    view.camera.getWorldDirection(camDir);
    const billboardPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      camDir, new THREE.Vector3(0, 0, 0)
    );
    const hitPt = raycaster.ray.intersectPlane(billboardPlane, new THREE.Vector3());

    if (!hitPt) { tooltip.style.display = "none"; return; }
    wx = clamp(hitPt.x, -DOMAIN_LIMIT, DOMAIN_LIMIT);
    wy = clamp(hitPt.y, -DOMAIN_LIMIT, DOMAIN_LIMIT);
    wz = clamp(hitPt.z, -DOMAIN_LIMIT, DOMAIN_LIMIT);

    phi = potentialAt(wx, wy, wz);

    ttPhi.textContent = (phi >= 0 ? "+" : "") + phi.toFixed(3) + " V";
    ttPhi.className = "tt-phi " + (phi > 0.01 ? "pos" : phi < -0.01 ? "neg" : "zero");
    ttXYZ.textContent = `(${wx.toFixed(2)}, ${wy.toFixed(2)}, ${wz.toFixed(2)}) m`;

    const wrapRect = wrap.getBoundingClientRect();
    let left = event.clientX - wrapRect.left + 14;
    let top  = event.clientY - wrapRect.top  - 10;
    tooltip.style.display = "block";
    const tw = tooltip.offsetWidth || 130;
    if (left + tw > wrapRect.width - 4) left = event.clientX - wrapRect.left - tw - 14;
    tooltip.style.left = left + "px";
    tooltip.style.top  = Math.max(0, top) + "px";
  });

  canvas.addEventListener("mouseleave", () => {
    tooltip.style.display = "none";
  });
}

// ─── Field tooltip (hover on field canvas) ───────────────────────────────────
function attachFieldTooltip(view) {
  const { canvas } = view;
  const tooltip = document.getElementById("fieldTooltip");
  const ttField = document.getElementById("ttField");
  const ttFieldXYZ = document.getElementById("ttFieldXYZ");
  const wrap = document.getElementById("fieldWrap");

  canvas.addEventListener("mousemove", event => {
    if (!charges.length && !plateCapacitorMode) { tooltip.style.display = "none"; return; }

    const rect = canvas.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera({ x: nx, y: ny }, view.camera);

    // Camera-facing plane through origin — always hits, gives a sensible world point
    const camDir = new THREE.Vector3();
    view.camera.getWorldDirection(camDir);
    const billboardPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      camDir, new THREE.Vector3(0, 0, 0)
    );
    const hitPt = raycaster.ray.intersectPlane(billboardPlane, new THREE.Vector3());
    if (!hitPt) { tooltip.style.display = "none"; return; }

    const wx = clamp(hitPt.x, -DOMAIN_LIMIT, DOMAIN_LIMIT);
    const wy = clamp(hitPt.y, -DOMAIN_LIMIT, DOMAIN_LIMIT);
    const wz = clamp(hitPt.z, -DOMAIN_LIMIT, DOMAIN_LIMIT);

    const f = fieldAt(wx, wy, wz);
    ttField.textContent = f.mag.toFixed(3) + " V/m";
    ttField.className = "tt-phi " + (f.mag > 0.1 ? "pos" : "zero");
    ttFieldXYZ.textContent = `(${wx.toFixed(2)}, ${wy.toFixed(2)}, ${wz.toFixed(2)}) m`;

    const wrapRect = wrap.getBoundingClientRect();
    let left = event.clientX - wrapRect.left + 14;
    let top  = event.clientY - wrapRect.top  - 10;
    tooltip.style.display = "block";
    const tw = tooltip.offsetWidth || 130;
    if (left + tw > wrapRect.width - 4) left = event.clientX - wrapRect.left - tw - 14;
    tooltip.style.left = left + "px";
    tooltip.style.top  = Math.max(0, top) + "px";
  });

  canvas.addEventListener("mouseleave", () => {
    tooltip.style.display = "none";
  });
}