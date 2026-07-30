// ─── Charge management ────────────────────────────────────────────────────
// Add/remove/edit charges, load presets (dipole, quadrupole, capacitors),
// picking charges with the mouse, and undo history.

function rebuildCharges() {
  const showHalos = document.getElementById("showChargeLabels").checked;
  Object.values(views).forEach(view => clearGroup(view.chargeGroup));

  for (const view of Object.values(views)) {
    charges.forEach((charge, idx) => {
      const radius = 0.065 + Math.min(0.035, Math.abs(charge.q) * 0.01);
      const color = charge.q >= 0 ? 0xdc2626 : 0x2563eb;
      const isSelected = idx === selectedIndex;

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 24, 24),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: isSelected ? 0.7 : 0.22,
          roughness: 0.35,
          metalness: 0.08
        })
      );
      core.position.set(charge.x, charge.y, charge.z);
      view.chargeGroup.add(core);

      if (isSelected) {
        // selection ring
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(radius * 2.2, radius * 0.22, 8, 32),
          new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 })
        );
        ring.position.copy(core.position);
        view.chargeGroup.add(ring);
      }

      if (showHalos) {
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.85, 18, 18),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: isSelected ? 0.18 : 0.08,
            depthWrite: false
          })
        );
        halo.position.copy(core.position);
        view.chargeGroup.add(halo);
      }
    });
  }
}


function addCharge() {
  resetPlateMode();
  const x = clamp(parseFloat(document.getElementById("cX").value), -DOMAIN_LIMIT, DOMAIN_LIMIT);
  const y = clamp(parseFloat(document.getElementById("cY").value), -DOMAIN_LIMIT, DOMAIN_LIMIT);
  const z = clamp(parseFloat(document.getElementById("cZ").value), -DOMAIN_LIMIT, DOMAIN_LIMIT);
  const q = parseFloat(document.getElementById("cQ").value);

  if ([x, y, z, q].some(value => Number.isNaN(value))) {
    notify("Please enter valid numeric charge values");
    return;
  }

  pushUndo();
  charges.push({ x, y, z, q });
  document.getElementById("cX").value = x.toFixed(2);
  document.getElementById("cY").value = y.toFixed(2);
  document.getElementById("cZ").value = z.toFixed(2);
  document.getElementById("cZSlider").value = z.toFixed(2);
  syncPlacementPlane();
  rebuildAll();
  notify(`Added charge at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`);
}

function removeCharge(index) {
  pushUndo();
  if (selectedIndex === index) selectedIndex = -1;
  else if (selectedIndex > index) selectedIndex--;
  charges.splice(index, 1);
  rebuildAll();
}

function editChargeQ(index, value) {
  const q = parseFloat(value);
  if (isNaN(q)) return;
  pushUndo();
  charges[index].q = q;
  rebuildAll();
  notify(`Charge ${index} updated to Q=${formatSigned(q)}`);
}

function clearCharges() {
  resetPlateMode();
  charges.length = 0;
  rebuildAll();
  notify("Cleared all charges");
}

function loadDipole() {
  resetPlateMode();
  charges.length = 0;
  charges.push(
    { x: -0.55, y: 0.00, z: 0.00, q: 1.80 },
    { x: 0.55, y: 0.00, z: 0.00, q: -1.80 }
  );
  rebuildAll();
  notify("Loaded dipole preset");
}

function loadQuadrupole() {
  resetPlateMode();
  charges.length = 0;
  charges.push(
    { x: -0.45, y: 0.45, z: 0.00, q: 1.60 },
    { x: 0.45, y: 0.45, z: 0.00, q: -1.60 },
    { x: -0.45, y: -0.45, z: 0.00, q: -1.60 },
    { x: 0.45, y: -0.45, z: 0.00, q: 1.60 }
  );
  rebuildAll();
  notify("Loaded quadrupole preset");
}

function mirrorLastCharge() {
  if (!charges.length) {
    notify("Add a charge first so it can be mirrored");
    return;
  }
  const last = charges[charges.length - 1];
  charges.push({
    x: -last.x,
    y: -last.y,
    z: -last.z,
    q: -last.q
  });
  rebuildAll();
  notify("Mirrored the last charge through the origin");
}

function syncPlacementPlane() {
  const z = clamp(parseFloat(document.getElementById("cZSlider").value), -DOMAIN_LIMIT, DOMAIN_LIMIT);
  document.getElementById("cZSlider").value = z.toFixed(2);
  if (!plateCapacitorMode) {
    document.getElementById("cZ").value = z.toFixed(2);
  }
  document.getElementById("cZVal").textContent = z.toFixed(2);
  updatePlaneLabels();
  updateHelpers();
}


function loadCapacitor() {
  resetPlateMode();
  charges.length = 0;
  // Parallel plate capacitor: two flat plates at z=±0.45
  const side = 6;
  const xs = linspace(-0.55, 0.55, side);
  const ys = linspace(-0.55, 0.55, side);
  xs.forEach(x => ys.forEach(y => {
    charges.push({ x, y, z: -0.45, q: -1.0 });
    charges.push({ x, y, z:  0.45, q:  1.0 });
  }));
  rebuildAll();
  notify("Loaded parallel plate capacitor");
}

function loadCapacitorRound() {
  resetPlateMode();
  charges.length = 0;
  // Round disk capacitor
  const rings = 5;
  for (let ir = 0; ir <= rings; ir++) {
    const r = (ir / rings) * 0.55;
    const nCirc = Math.max(1, Math.round(ir * 8));
    for (let ic = 0; ic < nCirc; ic++) {
      const a = (ic / Math.max(1, nCirc)) * Math.PI * 2;
      charges.push({ x: r * Math.cos(a), y: r * Math.sin(a), z: -0.45, q: -0.8 });
      charges.push({ x: r * Math.cos(a), y: r * Math.sin(a), z:  0.45, q:  0.8 });
    }
  }
  rebuildAll();
  notify("Loaded round-plate capacitor");
}


function loadInfinitePlateCapacitor() {
  const d = clamp(parseFloat(document.getElementById("capSep").value) || 0.70, 0.10, 1.80);
  const sigma = clamp(parseFloat(document.getElementById("capSigma").value) || 1.0, 0.10, 5.00);
  const axis = document.getElementById("capAxis").value;
  const fringe = parseFloat(document.getElementById("capFringe").value) || 0;

  plateCapParams = { axis, d, sigma, fringe };
  plateCapacitorMode = true;
  charges.length = 0;

  rebuildAll();

  // Add visible conducting plates to both views
  Object.values(views).forEach(view => {
    // Remove old plate visuals if any
    const old = view.helperGroup.getObjectByName("plateCap");
    if (old) { view.helperGroup.remove(old); }

    const plateGroup = new THREE.Group();
    plateGroup.name = "plateCap";
    const half = d / 2;

    // Plate geometry
    const plGeo = new THREE.PlaneGeometry(1.8, 1.8);
    const posPlate = new THREE.Mesh(plGeo, new THREE.MeshStandardMaterial({
      color: 0xdc2626, transparent: true, opacity: 0.38, side: THREE.DoubleSide,
      emissive: 0xdc2626, emissiveIntensity: 0.12, roughness: 0.6, metalness: 0.4
    }));
    const negPlate = new THREE.Mesh(plGeo, new THREE.MeshStandardMaterial({
      color: 0x2563eb, transparent: true, opacity: 0.38, side: THREE.DoubleSide,
      emissive: 0x2563eb, emissiveIntensity: 0.12, roughness: 0.6, metalness: 0.4
    }));

    // Plate edges
    const edgeGeo = new THREE.EdgesGeometry(plGeo);
    const posEdge = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0xdc2626, opacity: 0.9, transparent: true }));
    const negEdge = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x2563eb, opacity: 0.9, transparent: true }));

    if (axis === 'z') {
      posPlate.position.z =  half; posEdge.position.z =  half;  // + plate at +half
      negPlate.position.z = -half; negEdge.position.z = -half;  // - plate at -half
    } else if (axis === 'x') {
      posPlate.rotation.y = Math.PI/2; posEdge.rotation.y = Math.PI/2;
      negPlate.rotation.y = Math.PI/2; negEdge.rotation.y = Math.PI/2;
      posPlate.position.x =  half; posEdge.position.x =  half;  // + plate at +half
      negPlate.position.x = -half; negEdge.position.x = -half;  // - plate at -half
    } else {
      posPlate.rotation.x = Math.PI/2; posEdge.rotation.x = Math.PI/2;
      negPlate.rotation.x = Math.PI/2; negEdge.rotation.x = Math.PI/2;
      posPlate.position.y =  half; posEdge.position.y =  half;  // + plate at +half
      negPlate.position.y = -half; negEdge.position.y = -half;  // - plate at -half
    }

    plateGroup.add(posPlate, negPlate, posEdge, negEdge);
    view.helperGroup.add(plateGroup);
  });

  notify(`Loaded analytic plate capacitor · d=${d.toFixed(2)} · \u03c3=${sigma.toFixed(2)} · ${axis}-axis`);
}

// Reset plate mode when user adds/clears charges manually
function resetPlateMode() {
  plateCapacitorMode = false;
  plateCapParams = null;
  // Remove plate visual meshes
  if (typeof views !== 'undefined') {
    Object.values(views).forEach(view => {
      const old = view.helperGroup.getObjectByName("plateCap");
      if (old) {
        old.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); });
        view.helperGroup.remove(old);
      }
    });
  }
}


// ─── Undo stack ──────────────────────────────────────────────────────────────
function pushUndo() {
  undoStack.push(charges.map(c => ({ ...c })));
  if (undoStack.length > 40) undoStack.shift();
}

function undo() {
  if (!undoStack.length) { notify("Nothing to undo"); return; }
  charges.length = 0;
  undoStack.pop().forEach(c => charges.push(c));
  selectedIndex = -1;
  rebuildAll();
  notify("Undo");
}


// ─── Charge selection ─────────────────────────────────────────────────────────
function pickCharge(view, event) {
  const rect = view.canvas.getBoundingClientRect();
  const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  const ny = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera({ x: nx, y: ny }, view.camera);

  let bestIdx = -1;
  let bestDist = 0.12; // max pick distance in world units
  charges.forEach((c, idx) => {
    const pt = new THREE.Vector3(c.x, c.y, c.z);
    const d = raycaster.ray.distanceToPoint(pt);
    if (d < bestDist) { bestDist = d; bestIdx = idx; }
  });

  if (bestIdx !== -1) {
    selectedIndex = (selectedIndex === bestIdx) ? -1 : bestIdx;
    rebuildCharges();
    if (selectedIndex !== -1) {
      const c = charges[selectedIndex];
      notify(`Selected charge ${selectedIndex} at (${c.x.toFixed(2)}, ${c.y.toFixed(2)}, ${c.z.toFixed(2)}) Q=${formatSigned(c.q)}`);
    } else {
      notify("Deselected");
    }
    return true;
  }
  return false;
}