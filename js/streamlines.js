// ─── Field streamlines ────────────────────────────────────────────────────
// RK4 integration of electric field lines, seeded from positive charges or
// (in plate-capacitor mode) from the plate faces.

// ─── Field streamlines (RK4 integration) ─────────────────────────────────────
let streamlineObjects = [];

function integrateStreamline(sx, sy, sz, forward, maxSteps = 300, dt = 0.018) {
  // Analytic plate mode: draw exact straight field lines between plates
  if (plateCapacitorMode && plateCapParams) {
    const { axis, d, fringe } = plateCapParams;
    const half = d / 2;
    let u;
    if (axis === 'z') u = sz;
    else if (axis === 'x') u = sx;
    else u = sy;

    if (fringe <= 0 && Math.abs(u) <= half) {
      // Ideal uniform field: straight line from the positive plate to the negative plate
      const nPts = 20;
      const pts = [];
      for (let i = 0; i <= nPts; i++) {
        const t = i / nPts;
        const uCoord = half - t * d;
        let px, py, pz;
        if (axis === 'z')      { px = sx; py = sy; pz = uCoord; }
        else if (axis === 'x') { px = uCoord; py = sy; pz = sz; }
        else                   { px = sx; py = uCoord; pz = sz; }
        pts.push(new THREE.Vector3(px, py, pz));
      }
      return pts;
    }
    // Fringe case: fall through to RK4 below
  }

  const pts = [new THREE.Vector3(sx, sy, sz)];
  let x = sx, y = sy, z = sz;
  const sign = forward ? 1 : -1;

  for (let s = 0; s < maxSteps; s++) {
    const f0 = fieldAt(x, y, z);
    if (f0.mag < EPSILON) break;
    const inv = sign / (f0.mag + EPSILON);
    const dx1 = f0.ex * inv, dy1 = f0.ey * inv, dz1 = f0.ez * inv;

    const f1 = fieldAt(x + dx1*dt*0.5, y + dy1*dt*0.5, z + dz1*dt*0.5);
    const inv1 = sign / (f1.mag + EPSILON);
    const dx2 = f1.ex * inv1, dy2 = f1.ey * inv1, dz2 = f1.ez * inv1;

    const f2 = fieldAt(x + dx2*dt*0.5, y + dy2*dt*0.5, z + dz2*dt*0.5);
    const inv2 = sign / (f2.mag + EPSILON);
    const dx3 = f2.ex * inv2, dy3 = f2.ey * inv2, dz3 = f2.ez * inv2;

    const f3 = fieldAt(x + dx3*dt, y + dy3*dt, z + dz3*dt);
    const inv3 = sign / (f3.mag + EPSILON);
    const dx4 = f3.ex * inv3, dy4 = f3.ey * inv3, dz4 = f3.ez * inv3;

    x += dt * (dx1 + 2*dx2 + 2*dx3 + dx4) / 6;
    y += dt * (dy1 + 2*dy2 + 2*dy3 + dy4) / 6;
    z += dt * (dz1 + 2*dz2 + 2*dz3 + dz4) / 6;

    if (Math.abs(x) > DOMAIN_LIMIT + 0.05 ||
        Math.abs(y) > DOMAIN_LIMIT + 0.05 ||
        Math.abs(z) > DOMAIN_LIMIT + 0.05) break;

    // check if we've hit another charge
    let tooClose = false;
    for (const c of charges) {
      const d = Math.sqrt((x-c.x)**2 + (y-c.y)**2 + (z-c.z)**2);
      if (d < 0.06) { tooClose = true; break; }
    }
    if (tooClose) break;

    pts.push(new THREE.Vector3(x, y, z));
  }
  return pts;
}

function rebuildStreamlines() {
  streamlineObjects.forEach(o => {
    Object.values(views).forEach(view => {
      view.plotGroup.remove(o);
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  });
  streamlineObjects = [];

  const showLines = document.getElementById("showStreamlines").checked;
  if (!showLines) return;

  // In plate mode, seed field lines from the positive plate face so they follow E.
  let seeds = [];
  if (plateCapacitorMode && plateCapParams) {
    const { axis, d, fringe } = plateCapParams;
    const half = d / 2;
    const nGrid = 5;
    const gridCoords = linspace(-0.65, 0.65, nGrid);
    for (const a of gridCoords) {
      for (const b of gridCoords) {
        let sx, sy, sz;
        if (axis === 'z')      { sx = a; sy = b; sz = half - 0.001; }
        else if (axis === 'x') { sx = half - 0.001; sy = a; sz = b; }
        else                   { sx = a; sy = half - 0.001; sz = b; }
        seeds.push([sx, sy, sz]);
      }
    }
    // Fringe seeds at plate edges
    if (fringe > 0) {
      const nFringe = 12;
      for (let i = 0; i < nFringe; i++) {
        const angle = (i / nFringe) * Math.PI * 2;
        const edgeR = 0.75;
        let sx, sy, sz;
        if (axis === 'z')      { sx = edgeR * Math.cos(angle); sy = edgeR * Math.sin(angle); sz = 0; }
        else if (axis === 'x') { sx = 0; sy = edgeR * Math.cos(angle); sz = edgeR * Math.sin(angle); }
        else                   { sx = edgeR * Math.cos(angle); sy = 0; sz = edgeR * Math.sin(angle); }
        seeds.push([sx, sy, sz]);
      }
    }
  } else {
    if (!charges.length) return;
    const posCharges = charges.filter(c => c.q > 0 && !c._plateMark);
    if (!posCharges.length) return;
    const nLines = Math.min(10, Math.ceil(18 / posCharges.length));
    const offsets = [];
    for (let i = 0; i < nLines; i++) {
      const a = (i / nLines) * Math.PI * 2;
      const b = (i / nLines) * Math.PI;
      offsets.push([
        0.08 * Math.sin(b) * Math.cos(a),
        0.08 * Math.sin(b) * Math.sin(a),
        0.08 * Math.cos(a)
      ]);
    }
    for (const charge of posCharges) {
      for (const [ox, oy, oz] of offsets) {
        seeds.push([charge.x + ox, charge.y + oy, charge.z + oz]);
      }
    }
  }

  for (const [sx, sy, sz] of seeds) {
    const pts = integrateStreamline(sx, sy, sz, true);
    if (pts.length < 3) continue;

    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const colors = [];
    pts.forEach((_, i) => {
      const t = i / (pts.length - 1);
      const rgb = fieldColor(t);
      colors.push(rgb[0]/255, rgb[1]/255, rgb[2]/255);
    });
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const mat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.65, vertexColors: true, depthWrite: false });
    const line = new THREE.Line(geo, mat);

    Object.values(views).forEach(view => {
      const clone = line.clone();
      view.plotGroup.add(clone);
      streamlineObjects.push(clone);
    });
    line.geometry.dispose();
    line.material.dispose();
  }
}