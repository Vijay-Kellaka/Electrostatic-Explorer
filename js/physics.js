// ─── Electrostatics ───────────────────────────────────────────────────────
// Coulomb potential/field superposition, the analytic infinite-plate model,
// colour mapping for both quantities, and the summary stat calculations.

function potentialAt(x, y, z) {
  if (typeof plateCapacitorMode !== 'undefined' && plateCapacitorMode) return platePotentialAt(x, y, z);
  const soft = softening();
  let phi = 0;
  for (const charge of charges) {
    if (charge._plateMark) continue;
    const dx = x - charge.x;
    const dy = y - charge.y;
    const dz = z - charge.z;
    const r = Math.sqrt(dx * dx + dy * dy + dz * dz + soft * soft);
    phi += charge.q / r;
  }
  return phi;
}

function fieldAt(x, y, z) {
  if (typeof plateCapacitorMode !== 'undefined' && plateCapacitorMode) return plateFieldAt(x, y, z);
  const soft = softening();
  let ex = 0;
  let ey = 0;
  let ez = 0;
  for (const charge of charges) {
    if (charge._plateMark) continue;
    const dx = x - charge.x;
    const dy = y - charge.y;
    const dz = z - charge.z;
    const r2 = dx * dx + dy * dy + dz * dz + soft * soft;
    const inv = 1 / Math.pow(r2, 1.5);
    ex += charge.q * dx * inv;
    ey += charge.q * dy * inv;
    ez += charge.q * dz * inv;
  }
  const mag = Math.sqrt(ex * ex + ey * ey + ez * ez);
  return { ex, ey, ez, mag };
}

function potentialColor(value, maxAbs) {
  // Jet/scientific colormap: blue → cyan → green → yellow → red
  // Matches the reference image style for electrostatic potential plots
  if (maxAbs <= EPSILON) return [0, 128, 255];
  // Normalize to [0,1]: 0 = most negative, 0.5 = zero, 1 = most positive
  const signed = Math.sign(value) * Math.log1p(Math.abs(value)) / Math.log1p(maxAbs + EPSILON);
  const t = clamp((signed + 1) * 0.5, 0, 1); // remap [-1,1] → [0,1]

  // Jet colormap stops: t=0 (blue), t=0.25 (cyan), t=0.5 (green), t=0.75 (yellow), t=1 (red)
  const stops = [
    [0,   0,   0, 180],   // deep blue (most negative)
    [0,  80, 220],        // blue
    [0, 200, 255],        // cyan
    [0, 220, 100],        // green-cyan
    [60, 220,  0],        // green
    [200, 230,  0],       // yellow-green
    [255, 200,  0],       // yellow
    [255, 100,  0],       // orange
    [220,  10,  0],       // red
    [160,   0,  40]       // deep red (most positive)
  ];
  const n = stops.length - 1;
  const pos2 = t * n;
  const i = Math.min(Math.floor(pos2), n - 1);
  const f = pos2 - i;
  return mixColor(stops[i], stops[i + 1], f);
}

function fieldColor(t) {
  const low = [34, 135, 192];
  const mid = [245, 189, 65];
  const high = [220, 38, 38];
  const clamped = clamp(t, 0, 1);
  if (clamped < 0.5) {
    return mixColor(low, mid, clamped * 2);
  }
  return mixColor(mid, high, (clamped - 0.5) * 2);
}


// ─── Infinite Plate Capacitor (analytic direct model) ────────────────────────
// When active, we replace the point-charge physics with an analytic model:
//   - Uniform field E = sigma between plates (region |u| < d/2)
//   - Potential: linear ramp between plates, saturated outside
//   - Optional Gaussian fringe field at edges

// Analytic plate capacitor potential
function platePotentialAt(x, y, z) {
  if (!plateCapParams) return 0;
  const { axis, d, sigma, fringe } = plateCapParams;

  // u = coordinate along field axis, v1/v2 = lateral coordinates
  let u, v1, v2;
  if (axis === 'z') { u = z; v1 = x; v2 = y; }
  else if (axis === 'x') { u = x; v1 = y; v2 = z; }
  else { u = y; v1 = x; v2 = z; }

  const half = d / 2;
  // Potential: phi = sigma * u between plates (linear ramp)
  // Outside plates: constant (conductor boundary condition)
  let phi;
  if (u >= half) {
    phi = sigma * half;    // outside + plate side: high potential
  } else if (u <= -half) {
    phi = -sigma * half;   // outside - plate side: low potential
  } else {
    phi = sigma * u;       // between plates: linear gradient
  }

  // Fringe correction: small perturbation near plate edges
  // Physically, the potential "bends" around the edges — we model this as a
  // correction that reduces the sharp discontinuity at the plate boundary.
  if (fringe > 0) {
    const edgeStrength = plateEdgeStrength(v1, v2, fringe);
    // Axial decay: correction peaks at the plate edge plane (|u| = half)
    const axialBand = Math.exp(-Math.pow(Math.abs(u) - half, 2) / (0.03 + fringe * 0.18));
    // The fringe bends field lines outward, so potential varies smoothly there
    phi += sigma * fringe * 0.15 * edgeStrength * axialBand * Math.sign(u || 1);
  }

  return phi;
}

function plateFieldAt(x, y, z) {
  if (!plateCapParams) return { ex: 0, ey: 0, ez: 0, mag: 0 };
  const { axis, d, sigma, fringe } = plateCapParams;

  let u, v1, v2;
  if (axis === 'z') { u = z; v1 = x; v2 = y; }
  else if (axis === 'x') { u = x; v1 = y; v2 = z; }
  else { u = y; v1 = x; v2 = z; }

  const half = d / 2;
  const inside = Math.abs(u) < half;

  // Main E-field: E = -∇φ = -sigma * û_hat between plates
  // phi = sigma*u  →  E_u = -∂phi/∂u = -sigma (points in -u direction)
  // Field goes from + plate (high phi) to - plate (low phi)
  let eu = inside ? -sigma : 0;
  let ev1 = 0, ev2 = 0;

  if (fringe > 0) {
    // Fringe field: curved field lines bending around the plate edges
    // — Radially outward component in the lateral plane (fringe spreading)
    // — Axial component that decays outside the plates
    const edgeStrength = plateEdgeStrength(v1, v2, fringe);
    const edgeDir = plateEdgeDirection(v1, v2); // radially outward in v1/v2 plane

    // Axial decay factor: fringe is strongest near the plate edge plane
    const axialNear = Math.exp(-Math.pow(Math.abs(u) - half, 2) / (0.03 + fringe * 0.18));
    // Outside-plate exponential decay
    const outsideDecay = inside ? 1.0 : Math.exp(-Math.max(Math.abs(u) - half, 0) / (0.15 + fringe * 0.30));

    // Lateral fringe component (bends field lines outward)
    const lateralAmp = sigma * fringe * edgeStrength * axialNear * outsideDecay * 0.55;
    ev1 += lateralAmp * edgeDir.dv1;
    ev2 += lateralAmp * edgeDir.dv2;

    // Axial continuation outside the plates (fringe field extends beyond plates)
    // This axial component satisfies ∇·E ≈ 0 by matching the lateral spread
    if (!inside) {
      eu += -Math.sign(u) * sigma * fringe * edgeStrength * outsideDecay * 0.35;
    }
  }

  let ex = 0, ey = 0, ez = 0;
  if (axis === 'z') { ez = eu; ex = ev1; ey = ev2; }
  else if (axis === 'x') { ex = eu; ey = ev1; ez = ev2; }
  else { ey = eu; ex = ev1; ez = ev2; }

  const mag = Math.sqrt(ex*ex + ey*ey + ez*ez);
  return { ex, ey, ez, mag };
}


function computePhysicsStats() {
  const n = charges.length;
  const energyLabel = document.getElementById("statEnergyLabel");
  const dipoleLabel = document.getElementById("statDipoleLabel");

  if (plateCapacitorMode && plateCapParams) {
    // Physics of an ideal parallel-plate capacitor (ε₀ = 1 in sim units):
    //   E = σ         (field between plates, V/m)
    //   u_E = σ²/2    (energy density, J/m³)
    //   V = E · d     (voltage across plates, V)
    const { sigma, d } = plateCapParams;
    const U_density = 0.5 * sigma * sigma;
    const V = sigma * d;
    if (energyLabel) energyLabel.textContent = "u_E = ε₀E²/2 (J/m³)";
    if (dipoleLabel) dipoleLabel.textContent = "Voltage V = E·d (V)";
    document.getElementById("statEnergy").textContent = U_density.toFixed(4) + " J/m³";
    document.getElementById("statDipole").textContent = V.toFixed(3) + " V";
    return;
  }

  if (energyLabel) energyLabel.textContent = "Energy U (eV)";
  if (dipoleLabel) dipoleLabel.textContent = "Dipole |p| (C·m)";

  if (!n) {
    document.getElementById("statEnergy").textContent = "-";
    document.getElementById("statDipole").textContent = "-";
    return;
  }

  // Electrostatic potential energy: U = k * Σ_{i<j} q_i q_j / r_ij (k=1 for sim)
  let U = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = charges[i].x - charges[j].x;
      const dy = charges[i].y - charges[j].y;
      const dz = charges[i].z - charges[j].z;
      const r = Math.sqrt(dx*dx + dy*dy + dz*dz + EPSILON);
      U += charges[i].q * charges[j].q / r;
    }
  }

  // Dipole moment: p = Σ q_i r_i (relative to charge centroid)
  let cx = 0, cy = 0, cz = 0;
  charges.forEach(c => { cx += c.x; cy += c.y; cz += c.z; });
  cx /= n; cy /= n; cz /= n;
  let px = 0, py = 0, pz = 0;
  charges.forEach(c => {
    px += c.q * (c.x - cx);
    py += c.q * (c.y - cy);
    pz += c.q * (c.z - cz);
  });
  const dipole = Math.sqrt(px*px + py*py + pz*pz);

  document.getElementById("statEnergy").textContent = U.toFixed(3) + " eV";
  document.getElementById("statDipole").textContent = dipole.toFixed(3) + " C·m";
}