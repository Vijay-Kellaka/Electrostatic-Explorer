// ─── Placement plane / slice geometry ────────────────────────────────────
// Maps the 2D plane the user is placing charges on to 3D world coordinates,
// and keeps the on-screen plane labels in sync.

function currentPlaneZ() {
  return clamp(parseFloat(document.getElementById("cZSlider").value), -DOMAIN_LIMIT, DOMAIN_LIMIT);
}

function getSliceSpec() {
  const offset = currentPlaneZ();
  if (!(plateCapacitorMode && plateCapParams)) {
    return {
      label: "Placement plane Z",
      statLabel: "Plane Z",
      axisName: "Z",
      offset,
      normal: new THREE.Vector3(0, 0, 1),
      position: new THREE.Vector3(0, 0, offset),
      toWorld: (u, v, extra = 0) => ({ x: u, y: v, z: offset + extra }),
      fromWorld: point => ({ u: point.x, v: point.y })
    };
  }

  if (plateCapParams.axis === "z") {
    return {
      label: "Slice plane Y",
      statLabel: "Slice Y",
      axisName: "Y",
      offset,
      normal: new THREE.Vector3(0, 1, 0),
      position: new THREE.Vector3(0, offset, 0),
      toWorld: (u, v, extra = 0) => ({ x: u, y: offset + extra, z: v }),
      fromWorld: point => ({ u: point.x, v: point.z })
    };
  }

  if (plateCapParams.axis === "x") {
    return {
      label: "Slice plane Z",
      statLabel: "Slice Z",
      axisName: "Z",
      offset,
      normal: new THREE.Vector3(0, 0, 1),
      position: new THREE.Vector3(0, 0, offset),
      toWorld: (u, v, extra = 0) => ({ x: u, y: v, z: offset + extra }),
      fromWorld: point => ({ u: point.x, v: point.y })
    };
  }

  return {
    label: "Slice plane X",
    statLabel: "Slice X",
    axisName: "X",
    offset,
    normal: new THREE.Vector3(1, 0, 0),
    position: new THREE.Vector3(offset, 0, 0),
    toWorld: (u, v, extra = 0) => ({ x: offset + extra, y: u, z: v }),
    fromWorld: point => ({ u: point.y, v: point.z })
  };
}

function makeSlicePlane(spec) {
  return new THREE.Plane().setFromNormalAndCoplanarPoint(spec.normal.clone(), spec.position.clone());
}

function applySliceTransform(object, spec) {
  object.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    spec.normal.clone().normalize()
  );
  object.position.copy(spec.position);
}

function updatePlaneLabels() {
  const spec = getSliceSpec();
  const controlLabel = document.getElementById("planeControlLabel");
  const statLabel = document.getElementById("statPlaneLabel");
  if (controlLabel) controlLabel.textContent = spec.label;
  if (statLabel) statLabel.textContent = spec.statLabel;
}

// Fringe field: strength peaks at the plate edge (|v| ≈ PLATE_HALF_SPAN)
// and decays both inward (inside the plate) and outward (far outside).
function plateEdgeStrength(v1, v2, fringe) {
  // Distance from plate edge: positive = inside plate, negative = outside
  const r = Math.sqrt(v1 * v1 + v2 * v2);
  const edgeDist = PLATE_HALF_SPAN - r; // negative if outside plate
  // Gaussian peak at edgeDist = 0 (the plate edge)
  const scale = 0.10 + fringe * 0.20;
  return Math.exp(-(edgeDist * edgeDist) / (scale * scale + EPSILON));
}

function plateEdgeDirection(v1, v2) {
  // Fringe field component: points radially outward from plate center in lateral plane
  const r = Math.sqrt(v1 * v1 + v2 * v2) + EPSILON;
  return { dv1: v1 / r, dv2: v2 / r };
}