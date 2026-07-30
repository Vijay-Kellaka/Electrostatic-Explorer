// ─── Plot rendering ───────────────────────────────────────────────────────
// Builds the potential and field 3D plots: the point charges themselves,
// the potential heatmap + contour lines, and the field-energy density view.

function rebuildPotentialPlot() {
  const view = views.potential;
  clearGroup(view.plotGroup);

  if (!charges.length && !plateCapacitorMode) {
    cachedMinPhi = 0; cachedMaxPhi = 0;
    document.getElementById("statPhi").textContent = "-";
    view.emptyEl.classList.remove("hidden");
    return;
  }

  const density = parseInt(document.getElementById("potentialDensity").value, 10);
  const cutoff = parseFloat(document.getElementById("potentialCutoff").value);
  const positions = [];
  const potentials = [];

  let minPhi = Infinity, maxPhi = -Infinity, maxAbsPhi = 0;

  if (plateCapacitorMode && plateCapParams) {
    // For analytic plate mode: sample on a 3D grid but color by analytic phi
    for (let iz = 0; iz < density; iz++) {
      const z = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iz) / (density - 1);
      for (let iy = 0; iy < density; iy++) {
        const y = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iy) / (density - 1);
        for (let ix = 0; ix < density; ix++) {
          const x = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * ix) / (density - 1);
          const phi = potentialAt(x, y, z);
          minPhi = Math.min(minPhi, phi);
          maxPhi = Math.max(maxPhi, phi);
          maxAbsPhi = Math.max(maxAbsPhi, Math.abs(phi));
          positions.push(x, y, z);
          potentials.push(phi);
        }
      }
    }

    const drawPositions = [], drawColors = [];
    for (let i = 0; i < potentials.length; i++) {
      // For plate mode: always draw — filter only points with exactly zero phi
      // in regions far from plates (skip mid-line noise)
      if (Math.abs(potentials[i]) < EPSILON * 10) continue;
      const pIndex = i * 3;
      drawPositions.push(positions[pIndex], positions[pIndex + 1], positions[pIndex + 2]);
      const color = potentialColor(potentials[i], maxAbsPhi);
      drawColors.push(color[0] / 255, color[1] / 255, color[2] / 255);
    }

    if (drawPositions.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(drawPositions, 3));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(drawColors, 3));
      const material = new THREE.PointsMaterial({
        size: 0.065, sizeAttenuation: true, transparent: true,
        opacity: 0.80, depthWrite: false, vertexColors: true
      });
      view.plotGroup.add(new THREE.Points(geometry, material));
    }

    cachedMinPhi = minPhi; cachedMaxPhi = maxPhi;
    document.getElementById("statPhi").textContent = `${minPhi.toFixed(2)} .. ${maxPhi.toFixed(2)} V`;
    view.emptyEl.classList.add("hidden");
    return;
  }

  // ── Point charge mode ─────────────────────────────────────────────────────
  for (let iz = 0; iz < density; iz++) {
    const z = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iz) / (density - 1);
    for (let iy = 0; iy < density; iy++) {
      const y = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iy) / (density - 1);
      for (let ix = 0; ix < density; ix++) {
        const x = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * ix) / (density - 1);
        const phi = potentialAt(x, y, z);
        minPhi = Math.min(minPhi, phi);
        maxPhi = Math.max(maxPhi, phi);
        maxAbsPhi = Math.max(maxAbsPhi, Math.abs(phi));
        positions.push(x, y, z);
        potentials.push(phi);
      }
    }
  }

  const drawPositions = [], drawColors = [];
  for (let i = 0; i < potentials.length; i++) {
    const magnitude = maxAbsPhi > EPSILON
      ? Math.log1p(Math.abs(potentials[i])) / Math.log1p(maxAbsPhi + EPSILON)
      : 0;
    if (magnitude < cutoff) continue;
    const pIndex = i * 3;
    drawPositions.push(positions[pIndex], positions[pIndex + 1], positions[pIndex + 2]);
    const color = potentialColor(potentials[i], maxAbsPhi);
    drawColors.push(color[0] / 255, color[1] / 255, color[2] / 255);
  }

  if (drawPositions.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(drawPositions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(drawColors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.07, sizeAttenuation: true, transparent: true,
      opacity: 0.82, depthWrite: false, vertexColors: true
    });
    view.plotGroup.add(new THREE.Points(geometry, material));
  }

  cachedMinPhi = minPhi; cachedMaxPhi = maxPhi;
  document.getElementById("statPhi").textContent = `${minPhi.toFixed(2)} .. ${maxPhi.toFixed(2)} V`;
  view.emptyEl.classList.add("hidden");
}

function rebuildFieldPlot() {
  const view = views.field;
  clearGroup(view.plotGroup);

  if (!charges.length && !plateCapacitorMode) {
    cachedMaxField = 0;
    document.getElementById("statField").textContent = "-";
    view.emptyEl.classList.remove("hidden");
    return;
  }

  const density = parseInt(document.getElementById("fieldDensity").value, 10);
  const arrowScale = parseFloat(document.getElementById("vectorScale").value);
  const samples = [];
  let maxField = 0;

  if (plateCapacitorMode && plateCapParams) {
    const { axis, d, sigma, fringe } = plateCapParams;
    const half = d / 2;
    // Full 3D grid sample — same approach as point-charge mode for visual consistency
    for (let iz = 0; iz < density; iz++) {
      const z = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iz) / (density - 1);
      for (let iy = 0; iy < density; iy++) {
        const y = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iy) / (density - 1);
        for (let ix = 0; ix < density; ix++) {
          const x = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * ix) / (density - 1);
          // Get axial coordinate
          let u;
          if (axis === 'z') u = z;
          else if (axis === 'x') u = x;
          else u = y;
          // Skip outside plates when fringe=0 (field is zero there)
          if (fringe <= 0 && Math.abs(u) >= half) continue;
          const field = fieldAt(x, y, z);
          if (field.mag > EPSILON) {
            maxField = Math.max(maxField, field.mag);
            samples.push({ x, y, z, ...field });
          }
        }
      }
    }
    if (maxField < EPSILON) maxField = sigma;
  } else {
    for (let iz = 0; iz < density; iz++) {
      const z = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iz) / (density - 1);
      for (let iy = 0; iy < density; iy++) {
        const y = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iy) / (density - 1);
        for (let ix = 0; ix < density; ix++) {
          const x = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * ix) / (density - 1);
          let nearest = Infinity;
          for (const charge of charges) {
            const dx = x - charge.x;
            const dy = y - charge.y;
            const dz = z - charge.z;
            nearest = Math.min(nearest, Math.sqrt(dx * dx + dy * dy + dz * dz));
          }
          if (nearest < softening() * 1.2) continue;
          const field = fieldAt(x, y, z);
          maxField = Math.max(maxField, field.mag);
          samples.push({ x, y, z, ...field });
        }
      }
    }
  }

  // Use same arrow style for both modes — consistent look
  const useCurvedArrows = true;

  const addPlateArrow = (origin, direction, length, t) => {
    const shaftLen = length * 0.68;
    const headLen = length * 0.32;
    const shaftEnd = origin.clone().addScaledVector(direction, shaftLen);
    const rgb = fieldColor(t);
    const color = new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);

    const shaftGeo = new THREE.BufferGeometry().setFromPoints([origin.clone(), shaftEnd]);
    const shaftMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.88 });
    view.plotGroup.add(new THREE.Line(shaftGeo, shaftMat));

    const coneGeo = new THREE.ConeGeometry(length * 0.09, headLen, 8);
    const coneMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.copy(shaftEnd).addScaledVector(direction, headLen * 0.5);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    view.plotGroup.add(cone);
  };

  for (const sample of samples) {
    if (maxField <= EPSILON || sample.mag < maxField * 0.04) continue;
    const direction = new THREE.Vector3(sample.ex, sample.ey, sample.ez).normalize();
    const origin = new THREE.Vector3(sample.x, sample.y, sample.z);
    const t = clamp(sample.mag / (maxField + EPSILON), 0, 1);
    const rgb = fieldColor(t);
    const color = new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
    const length = useCurvedArrows
      ? 0.14 + arrowScale * t
      : 0.10 + 0.14 * arrowScale;

    if (useCurvedArrows) {
      const up = Math.abs(direction.y) < 0.9 ? new THREE.Vector3(0,1,0) : new THREE.Vector3(1,0,0);
      const perp = new THREE.Vector3().crossVectors(direction, up).normalize();
      const start = origin.clone();
      const end = origin.clone().addScaledVector(direction, length);
      const bendAmt = length * 0.18;
      const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5)
        .addScaledVector(perp, bendAmt);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const pts = curve.getPoints(12);
      const curvePts = pts.map(p => new THREE.Vector3(p.x, p.y, p.z));

      const shaftGeo = new THREE.BufferGeometry().setFromPoints(curvePts);
      const shaftMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.80 });
      const shaft = new THREE.Line(shaftGeo, shaftMat);
      view.plotGroup.add(shaft);

      const tangent = new THREE.Vector3().subVectors(end, mid).normalize();
      const headLen = length * 0.30;
      const headR   = length * 0.10;
      const coneGeo = new THREE.ConeGeometry(headR, headLen, 8);
      const coneMat = new THREE.MeshBasicMaterial({ color });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.copy(end);
      const axis2 = new THREE.Vector3(0, 1, 0);
      cone.quaternion.setFromUnitVectors(axis2, tangent);
      cone.translateY(headLen * 0.5);
      view.plotGroup.add(cone);
    } else {
      addPlateArrow(origin, direction, length, t);
    }
  }

  cachedMaxField = maxField;
  document.getElementById("statField").textContent = `${maxField.toFixed(2)} V/m`;
  view.emptyEl.classList.add("hidden");
}


// ─── Energy density visualisation ─────────────────────────────────────────────
// Physical meaning: u_E = (ε₀/2)|E|²  — the energy stored per unit volume in
// the electric field.  In our simulation units (ε₀ = 1 for display) this is
// simply |E|²/2.  The visualisation shows a volumetric point cloud in the
// FIELD view: black/invisible where E≈0, rising through deep red → orange →
// yellow → white-hot where the field is strongest (near charges or between
// capacitor plates).  Points are sized proportional to u_E so the "glow"
// naturally concentrates at high-energy regions.
//
// We also integrate u_E over the domain volume to give the total stored field
// energy (shown in Stats), which for a parallel-plate capacitor equals
// (ε₀/2)E²·A·d = ½CV² — a result students can verify analytically.

let energyDensityObjects = [];

function energyColor(t) {
  // Fire colormap: black → deep red → red → orange → yellow → white
  // t ∈ [0,1]
  const stops = [
    [0,   0,   0],    // 0.00 — black (zero energy)
    [60,  0,   0],    // 0.10 — deep red
    [180, 10,  0],    // 0.28 — red
    [220, 80,  0],    // 0.46 — orange-red
    [255, 160,  0],   // 0.64 — orange
    [255, 230, 30],   // 0.80 — yellow
    [255, 255, 200],  // 0.92 — pale yellow
    [255, 255, 255]   // 1.00 — white-hot
  ];
  const n = stops.length - 1;
  const pos = clamp(t, 0, 1) * n;
  const i = Math.min(Math.floor(pos), n - 1);
  return mixColor(stops[i], stops[i + 1], pos - i);
}

function rebuildEnergyDensity() {
  // Clean up previous objects (they live in the FIELD view helperGroup)
  energyDensityObjects.forEach(o => {
    const v = views.field;
    if (v) { v.helperGroup.remove(o); }
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  energyDensityObjects = [];

  // Show / hide legend and stat card
  const showEnergy = document.getElementById("showEnergyViz") &&
                     document.getElementById("showEnergyViz").checked;
  const legendRow = document.getElementById("energyLegendRow");
  const statCard  = document.getElementById("statUfieldCard");
  if (legendRow) legendRow.style.display = showEnergy ? "" : "none";
  if (statCard)  statCard.style.display  = showEnergy ? "" : "none";

  if (!showEnergy || (!charges.length && !plateCapacitorMode)) return;

  const view = views.field;

  // Sample density — use field density setting but boost it for a richer cloud
  const baseDensity = parseInt(document.getElementById("fieldDensity").value, 10);
  const density = Math.min(baseDensity + 4, 18); // cap to avoid lag

  const positions = [];
  const colors    = [];

  let maxUe = 0;
  const soft = softening ? softening() : 0.10;

  // First pass: compute u_E = ε₀|E|²/2 at every grid point (ε₀=1 in sim units)
  // For plate capacitor: u_E = σ²/2 between plates, 0 outside (ideal parallel plate)
  const grid = [];
  for (let iz = 0; iz < density; iz++) {
    const z = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iz) / (density - 1);
    for (let iy = 0; iy < density; iy++) {
      const y = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iy) / (density - 1);
      for (let ix = 0; ix < density; ix++) {
        const x = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * ix) / (density - 1);

        let ue;
        if (plateCapacitorMode && plateCapParams) {
          // Analytic: energy density is σ²/2 only between the plates (ideal capacitor)
          // With fringe field, use actual computed |E|² for physical accuracy
          const { axis, d, sigma, fringe } = plateCapParams;
          let u;
          if (axis === 'z') u = z;
          else if (axis === 'x') u = x;
          else u = y;
          const half = d / 2;
          const inside = Math.abs(u) < half;
          if (fringe > 0) {
            // Use computed field which includes fringe contributions
            const f = fieldAt(x, y, z);
            ue = 0.5 * f.mag * f.mag;
          } else {
            // Ideal: uniform field only inside, zero outside
            ue = inside ? 0.5 * sigma * sigma : 0;
          }
        } else {
          const f = fieldAt(x, y, z);
          ue = 0.5 * f.mag * f.mag;
        }

        maxUe = Math.max(maxUe, ue);
        grid.push({ x, y, z, ue });
      }
    }
  }

  if (maxUe < EPSILON) return;

  // Log-scale normalisation: makes both weak and strong regions visible
  const logScale = 12;

  let totalUe = 0; // numerical integral for stats
  const cellVol = Math.pow(2 * DOMAIN_LIMIT / (density - 1), 3);

  for (const pt of grid) {
    totalUe += pt.ue * cellVol;

    const tLinear = pt.ue / maxUe;
    const t = Math.log(1 + tLinear * logScale) / Math.log(1 + logScale);

    if (t < 0.04) continue;

    // Skip points inside softening radius of point charges
    let tooClose = false;
    for (const c of charges) {
      const dx = pt.x - c.x, dy = pt.y - c.y, dz = pt.z - c.z;
      if (Math.sqrt(dx*dx + dy*dy + dz*dz) < soft * 1.4) { tooClose = true; break; }
    }
    if (tooClose) continue;

    positions.push(pt.x, pt.y, pt.z);
    const rgb = energyColor(t);
    colors.push(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  }

  if (!positions.length) return;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color",    new THREE.Float32BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.09,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending
  });
  const pts = new THREE.Points(geo, mat);
  view.helperGroup.add(pts);
  energyDensityObjects.push(pts);

  // Second pass: add a smaller denser inner layer for the high-energy core
  const innerPos = [], innerCol = [];
  for (let i = 0; i < grid.length; i++) {
    const pt = grid[i];
    const tLinear = pt.ue / maxUe;
    const t = Math.log(1 + tLinear * logScale) / Math.log(1 + logScale);
    if (t < 0.50) continue;
    let tooClose = false;
    for (const c of charges) {
      const dx = pt.x - c.x, dy = pt.y - c.y, dz = pt.z - c.z;
      if (Math.sqrt(dx*dx + dy*dy + dz*dz) < soft * 1.4) { tooClose = true; break; }
    }
    if (tooClose) continue;
    innerPos.push(pt.x, pt.y, pt.z);
    const rgb = energyColor(Math.min(t * 1.3, 1.0));
    innerCol.push(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  }
  if (innerPos.length) {
    const geo2 = new THREE.BufferGeometry();
    geo2.setAttribute("position", new THREE.Float32BufferAttribute(innerPos, 3));
    geo2.setAttribute("color",    new THREE.Float32BufferAttribute(innerCol, 3));
    const mat2 = new THREE.PointsMaterial({
      size: 0.055, sizeAttenuation: true, transparent: true,
      opacity: 0.90, depthWrite: false, vertexColors: true,
      blending: THREE.AdditiveBlending
    });
    const pts2 = new THREE.Points(geo2, mat2);
    view.helperGroup.add(pts2);
    energyDensityObjects.push(pts2);
  }

  // Update stat card with total stored energy and peak density
  const statEl = document.getElementById("statUfield");
  if (statEl) {
    if (plateCapacitorMode && plateCapParams) {
      const { sigma, d } = plateCapParams;
      const peakUe = 0.5 * sigma * sigma; // J/m³ (ε₀=1)
      const plateArea = (2 * PLATE_HALF_SPAN) * (2 * PLATE_HALF_SPAN);
      const totalAnalytic = peakUe * plateArea * d; // J/m (per unit depth)
      statEl.textContent = peakUe.toFixed(4);
    } else {
      statEl.textContent = totalUe.toFixed(4);
    }
  }
}



const HEATMAP_N = 192;
let heatmapMeshes = {};
let heatmapExtraMeshes = []; // kept for cleanup safety only

// Build a 2-D texture by sampling potentialAt over an arbitrary plane spec.
// The texture pixel at (ix, iy) maps to world position spec.toWorld(u, v)
// where u = lerp(-DOMAIN_LIMIT, +DOMAIN_LIMIT, ix/(n-1))   [column → horizontal]
//       v = lerp(-DOMAIN_LIMIT, +DOMAIN_LIMIT, iy/(n-1))   [row    → vertical  ]
// PlaneGeometry UV convention: pixel (0,0) = bottom-left of plane,
// so we flip the row index when writing to the DataTexture.
function makeHeatmapTexture(spec) {
  const n = HEATMAP_N;
  const data = new Uint8Array(n * n * 4);
  let maxAbs = 0;
  const vals = new Float32Array(n * n);
  for (let iy = 0; iy < n; iy++) {
    const v = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iy) / (n - 1);
    for (let ix = 0; ix < n; ix++) {
      const u = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * ix) / (n - 1);
      const world = spec.toWorld(u, v);
      const phi = potentialAt(world.x, world.y, world.z);
      vals[iy * n + ix] = phi;
      maxAbs = Math.max(maxAbs, Math.abs(phi));
    }
  }
  if (maxAbs < EPSILON) return null;

  // Write texture with row-flip: DataTexture row 0 = bottom of plane
  for (let iy = 0; iy < n; iy++) {
    const texRow = n - 1 - iy; // flip Y so texture bottom = world -v
    for (let ix = 0; ix < n; ix++) {
      const i = texRow * n + ix;
      const src = iy * n + ix;
      const rgb = potentialColor(vals[src], maxAbs);
      data[i * 4]     = rgb[0];
      data[i * 4 + 1] = rgb[1];
      data[i * 4 + 2] = rgb[2];
      data[i * 4 + 3] = 210;
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return { tex, vals, maxAbs };
}

// Dispose a heatmap mesh cleanly (could be in helperGroup or plotGroup)
function disposeHeatmapMesh(m, view) {
  if (!m) return;
  if (view) {
    view.helperGroup.remove(m);
    view.plotGroup.remove(m);
  } else {
    Object.values(views).forEach(v => { v.helperGroup.remove(m); v.plotGroup.remove(m); });
  }
  if (m.geometry) m.geometry.dispose();
  if (m.material) { if (m.material.map) m.material.map.dispose(); m.material.dispose(); }
}

function rebuildHeatmap() {
  const showHeatmap = document.getElementById("showHeatmap").checked;

  // Clean up old meshes
  Object.values(views).forEach(view => {
    if (heatmapMeshes[view.id]) { disposeHeatmapMesh(heatmapMeshes[view.id], view); delete heatmapMeshes[view.id]; }
  });
  heatmapExtraMeshes.forEach(m => disposeHeatmapMesh(m));
  heatmapExtraMeshes = [];

  if (!showHeatmap || (!charges.length && !plateCapacitorMode)) return;

  const potView = views.potential;

  if (plateCapacitorMode && plateCapParams) {
    const { axis } = plateCapParams;

    // A THREE.PlaneGeometry(2,2) lies in local XY, normal = local +Z.
    // After rotation with setFromUnitVectors(localZ, worldNormal):
    //   axis='z': worldNormal=Y  → plane lies in world XZ
    //             local-X = world-X, local-Y = world-Z (after rotation)
    //             So texture columns (ix, u) → world-X, texture rows (iy, v) → world-Z
    //   axis='x': worldNormal=Z  → plane lies in world XY
    //             local-X = world-X, local-Y = world-Y
    //             So texture columns → world-X, texture rows → world-Y  
    //   axis='y': worldNormal=X  → plane lies in world YZ
    //             local-X = world-Z (three.js cross product convention), local-Y = world-Y... 
    //             Actually setFromUnitVectors(0,0,1)→(1,0,0) rotates around Y by -90°
    //             So local-X → world-Z, local-Y → world-Y
    //             Texture columns → world-Z, texture rows → world-Y
    //
    // We want the heatmap to show potential varying along the field axis:
    //   axis='z': field varies along Z → Z should be one of the texture axes
    //             Use worldNormal=Y, then Z is the row axis → toWorld(u,v): world=(u, 0, v)
    //             tex col u → world-X (lateral), tex row v → world-Z (axial) ✓
    //   axis='x': field varies along X → Use worldNormal=Z
    //             tex col u → world-X (axial), tex row v → world-Y (lateral) ✓
    //   axis='y': field varies along Y → Use worldNormal=X (setFromUnitVectors Z→X rotates -90° around Y)
    //             After that rotation: local-X → world-Z, local-Y → world-Y
    //             tex col u → world-Z (lateral), tex row v → world-Y (axial) ✓

    let toWorld, planeNormal, planePos;

    if (axis === 'z') {
      // Plates are horizontal (XY plane) at z=±half. Field runs along Z.
      // Cross-section plane should stand VERTICAL facing the viewer → use YZ plane (normal = X).
      // After setFromUnitVectors(localZ → worldX):
      //   rotation is -90° around Y, so local-X → world-Z, local-Y → world-Y
      //   texture cols (ix, u) → world-Z (field axis, left-right in texture)
      //   texture rows (iy, v) → world-Y (lateral, up-down in texture)
      // So toWorld: u→z (field axis), v→y (lateral)
      toWorld = (u, v) => ({ x: 0, y: v, z: u });
      planeNormal = new THREE.Vector3(1, 0, 0);
      planePos = new THREE.Vector3(0, 0, 0);
    } else if (axis === 'x') {
      // Plane lies in XY (normal=Z). Cols=X, rows=Y.
      // For the gradient to run along X (field axis), cols should be X:
      toWorld = (u, v) => ({ x: u, y: v, z: 0 });
      planeNormal = new THREE.Vector3(0, 0, 1);
      planePos = new THREE.Vector3(0, 0, 0);
    } else {
      // axis='y'. Plane lies in ZY (normal=X). After setFromUnitVectors(Z→X):
      // local-X → world-Z, local-Y → world-Y. Cols=Z, rows=Y.
      // For gradient along Y, rows=Y is correct:
      toWorld = (u, v) => ({ x: 0, y: v, z: u });
      planeNormal = new THREE.Vector3(1, 0, 0);
      planePos = new THREE.Vector3(0, 0, 0);
    }

    // Build texture: ix=column=u-axis, iy=row=v-axis
    // DataTexture row 0 = BOTTOM of rendered plane (OpenGL convention)
    // PlaneGeometry UV: (0,0)=bottom-left, (1,1)=top-right
    // So DataTexture pixel[row=0][col=0] → rendered at bottom-left of plane
    // Bottom of plane = smallest local-Y = smallest world-v
    // So we store: texel[iy][ix] maps to world at (u, v) where:
    //   u = -1 + 2*ix/(n-1), v = -1 + 2*iy/(n-1)  with NO row flip needed
    // because DataTexture row 0 IS bottom, which IS smallest-v.

    const n = HEATMAP_N;
    const data = new Uint8Array(n * n * 4);
    let maxAbs = 0;
    const vals = new Float32Array(n * n);

    for (let iy = 0; iy < n; iy++) {
      const v = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iy) / (n - 1);
      for (let ix = 0; ix < n; ix++) {
        const u = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * ix) / (n - 1);
        const world = toWorld(u, v);
        const phi = potentialAt(world.x, world.y, world.z);
        vals[iy * n + ix] = phi;
        maxAbs = Math.max(maxAbs, Math.abs(phi));
      }
    }

    if (maxAbs < EPSILON) return;

    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        const i = iy * n + ix;
        const rgb = potentialColor(vals[i], maxAbs);
        data[i * 4]     = rgb[0];
        data[i * 4 + 1] = rgb[1];
        data[i * 4 + 2] = rgb[2];
        data[i * 4 + 3] = 215;
      }
    }

    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    tex.needsUpdate = true;

    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0.85,
      side: THREE.DoubleSide, depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), planeNormal.normalize());
    mesh.position.copy(planePos);
    potView.plotGroup.add(mesh);
    heatmapMeshes[potView.id] = mesh;
    return;
  }

  // ── POINT CHARGE / GENERAL MODE ──
  // PlaneGeometry(2,2) default: local XY, normal=+Z
  // getSliceSpec for default Z mode: normal=(0,0,1), position=(0,0,offset)
  // applySliceTransform rotates plane so local-Z → spec.normal
  // For Z-plane: no rotation, plane stays in XY. Cols=X, rows=Y.
  // toWorld: (u,v) → (u, v, offset). So cols=X, rows=Y. ✓
  // Texture bottom (iy=0, v=-1) → rendered at bottom of plane (small Y) ✓
  const spec = getSliceSpec();
  const n = HEATMAP_N;
  const data = new Uint8Array(n * n * 4);
  let maxAbs = 0;
  const vals2 = new Float32Array(n * n);

  for (let iy = 0; iy < n; iy++) {
    const v = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * iy) / (n - 1);
    for (let ix = 0; ix < n; ix++) {
      const u = -DOMAIN_LIMIT + (2 * DOMAIN_LIMIT * ix) / (n - 1);
      const world = spec.toWorld(u, v);
      const phi = potentialAt(world.x, world.y, world.z);
      vals2[iy * n + ix] = phi;
      maxAbs = Math.max(maxAbs, Math.abs(phi));
    }
  }

  if (maxAbs < EPSILON) return;

  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const i = iy * n + ix;
      const rgb = potentialColor(vals2[i], maxAbs);
      data[i * 4]     = rgb[0];
      data[i * 4 + 1] = rgb[1];
      data[i * 4 + 2] = rgb[2];
      data[i * 4 + 3] = 215;
    }
  }

  const tex2 = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex2.needsUpdate = true;

  const geo2 = new THREE.PlaneGeometry(2, 2);
  const mat2 = new THREE.MeshBasicMaterial({
    map: tex2, transparent: true, opacity: 0.85,
    side: THREE.DoubleSide, depthWrite: false
  });
  const mesh2 = new THREE.Mesh(geo2, mat2);
  applySliceTransform(mesh2, spec);
  potView.plotGroup.add(mesh2);
  heatmapMeshes[potView.id] = mesh2;
}


// ─── Equipotential contour lines (marching squares) ───────────────────────────
let contourObjects = [];

function marchingSquaresIso(vals, n, level) {
  // returns array of [x0,y0,x1,y1] line segments in grid coords [0,n-1]
  const segs = [];
  const idx = (ix, iy) => vals[iy * n + ix];

  // linear interpolation helper
  const lerp = (a, b, va, vb, iso) => {
    const t = (iso - va) / (vb - va + EPSILON);
    return a + t * (b - a);
  };

  for (let iy = 0; iy < n - 1; iy++) {
    for (let ix = 0; ix < n - 1; ix++) {
      const v00 = idx(ix,   iy);
      const v10 = idx(ix+1, iy);
      const v01 = idx(ix,   iy+1);
      const v11 = idx(ix+1, iy+1);

      const b00 = v00 >= level ? 1 : 0;
      const b10 = v10 >= level ? 1 : 0;
      const b01 = v01 >= level ? 1 : 0;
      const b11 = v11 >= level ? 1 : 0;
      const code = b00 | (b10 << 1) | (b01 << 2) | (b11 << 3);
      if (code === 0 || code === 15) continue;

      // Edge midpoints
      const top    = [lerp(ix, ix+1, v00, v10, level), iy];
      const bottom = [lerp(ix, ix+1, v01, v11, level), iy+1];
      const left   = [ix,   lerp(iy, iy+1, v00, v01, level)];
      const right  = [ix+1, lerp(iy, iy+1, v10, v11, level)];

      const edges = {
        1: [top, left], 2: [top, right], 3: [left, right],
        4: [bottom, left], 5: [top, bottom], 6: [top, left, right, bottom],
        7: [bottom, right], 8: [bottom, right], 9: [top, left, right, bottom],
        10: [top, bottom], 11: [bottom, left], 12: [left, right],
        13: [top, right], 14: [top, left]
      };

      const e = edges[code];
      if (!e) continue;
      if (e.length === 2) {
        segs.push([e[0][0], e[0][1], e[1][0], e[1][1]]);
      } else {
        // ambiguous: two segments
        segs.push([e[0][0], e[0][1], e[1][0], e[1][1]]);
        segs.push([e[2][0], e[2][1], e[3][0], e[3][1]]);
      }
    }
  }
  return segs;
}

function rebuildContours() {
  // clean up
  contourObjects.forEach(o => {
    views.potential.helperGroup.remove(o);
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  contourObjects = [];

  const showContours = document.getElementById("showContours").checked;
  if (!showContours || (!charges.length && !plateCapacitorMode)) return;

  const nLevels = parseInt(document.getElementById("contourLevels").value, 10);

  // In plate mode: use the same cross-section spec as the heatmap
  // so contours are drawn ON TOP of the heatmap plane.
  let spec;
  if (plateCapacitorMode && plateCapParams) {
    const { axis } = plateCapParams;
    if (axis === 'z') {
      // Match heatmap: YZ plane (normal=X). cols(u)→z (field), rows(v)→y (lateral)
      spec = {
        toWorld: (u, v, extra = 0) => ({ x: extra, y: v, z: u }),
        normal: new THREE.Vector3(1, 0, 0),
        position: new THREE.Vector3(0, 0, 0)
      };
    } else if (axis === 'x') {
      spec = {
        toWorld: (u, v, extra = 0) => ({ x: u, y: v, z: extra }),
        normal: new THREE.Vector3(0, 0, 1),
        position: new THREE.Vector3(0, 0, 0)
      };
    } else {
      spec = {
        toWorld: (u, v, extra = 0) => ({ x: extra, y: u, z: v }),
        normal: new THREE.Vector3(1, 0, 0),
        position: new THREE.Vector3(0, 0, 0)
      };
    }
  } else {
    spec = getSliceSpec();
  }

  const n = HEATMAP_N;

  // Build grid
  const vals = new Float32Array(n * n);
  let maxAbs = 0;
  let minV = Infinity, maxV = -Infinity;
  for (let iy = 0; iy < n; iy++) {
    const v = -DOMAIN_LIMIT + 2 * DOMAIN_LIMIT * iy / (n - 1);
    for (let ix = 0; ix < n; ix++) {
      const u = -DOMAIN_LIMIT + 2 * DOMAIN_LIMIT * ix / (n - 1);
      const world = spec.toWorld(u, v);
      const phi = potentialAt(world.x, world.y, world.z);
      vals[iy * n + ix] = phi;
      maxAbs = Math.max(maxAbs, Math.abs(phi));
      minV = Math.min(minV, phi);
      maxV = Math.max(maxV, phi);
    }
  }
  if (maxAbs < EPSILON) return;

  // Evenly spaced iso-levels between min and max
  const levels = [];
  for (let i = 1; i <= nLevels; i++) {
    levels.push(minV + (maxV - minV) * i / (nLevels + 1));
  }

  const gridToWorld = (gx, gy) => {
    const u = -DOMAIN_LIMIT + 2 * DOMAIN_LIMIT * gx / (n - 1);
    const v = -DOMAIN_LIMIT + 2 * DOMAIN_LIMIT * gy / (n - 1);
    // Offset slightly along the plane normal so contours render above heatmap
    const offsetAmt = 0.004;
    const world = spec.toWorld(u, v, offsetAmt);
    return { x: world.x, y: world.y, z: world.z };
  };

  levels.forEach(level => {
    if (level < minV || level > maxV) return;
    const segs = marchingSquaresIso(vals, n, level);
    if (!segs.length) return;

    const pts = [];
    segs.forEach(([x0, y0, x1, y1]) => {
      const p0 = gridToWorld(x0, y0);
      const p1 = gridToWorld(x1, y1);
      pts.push(new THREE.Vector3(p0.x, p0.y, p0.z));
      pts.push(new THREE.Vector3(p1.x, p1.y, p1.z));
    });

    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const rgb = potentialColor(level, maxAbs);
    // Darken the contour lines slightly so they're visible against the heatmap
    const col = new THREE.Color(rgb[0]/255 * 0.7, rgb[1]/255 * 0.7, rgb[2]/255 * 0.7);
    const mat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.92, linewidth: 1 });
    const lines = new THREE.LineSegments(geo, mat);

    views.potential.helperGroup.add(lines);
    contourObjects.push(lines);
  });
}