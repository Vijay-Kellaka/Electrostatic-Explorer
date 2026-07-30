// ─── Charge-shape generator ───────────────────────────────────────────────
// Builds preset point clouds (ring, sphere, line, etc.), the wireframe
// preview guide, and the logic that turns a shape into real charges.

function shapeConfig() {
  return {
    type: document.getElementById("shapeType").value,
    count: clamp(parseInt(document.getElementById("shapeCount").value, 10) || 24, 2, 150),
    q: parseFloat(document.getElementById("shapeQ").value) || 0,
    sx: clamp(parseFloat(document.getElementById("shapeSizeX").value) || 0.65, 0.05, 1),
    sy: clamp(parseFloat(document.getElementById("shapeSizeY").value) || 0.65, 0.05, 1),
    sz: clamp(parseFloat(document.getElementById("shapeSizeZ").value) || 0.65, 0.05, 1)
  };
}

function uniquePoints(points) {
  const seen = new Set();
  return points.filter(point => {
    const key = [point.x, point.y, point.z].map(value => value.toFixed(3)).join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function createShellPoints(count, rx, ry, rz) {
  const points = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const y = 1 - 2 * t;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    points.push({
      x: rx * radius * Math.cos(theta),
      y: ry * y,
      z: rz * radius * Math.sin(theta)
    });
  }
  return points;
}

function generateShapePoints(type, count, sx, sy, sz) {
  const points = [];

  if (type === "line") {
    linspace(-sx, sx, count).forEach(x => points.push({ x, y: 0, z: 0 }));
  } else if (type === "circle") {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      points.push({ x: sx * Math.cos(a), y: sy * Math.sin(a), z: 0 });
    }
  } else if (type === "sphere") {
    const radius = (sx + sy + sz) / 3;
    return createShellPoints(count, radius, radius, radius);
  } else if (type === "ellipsoid") {
    return createShellPoints(count, sx, sy, sz);
  } else if (type === "cube") {
    const n = Math.max(2, Math.round(Math.cbrt(count)));
    const xs = linspace(-sx, sx, n);
    const ys = linspace(-sy, sy, n);
    const zs = linspace(-sz, sz, n);
    xs.forEach(x => ys.forEach(y => zs.forEach(z => points.push({ x, y, z }))));
  } else if (type === "lshape") {
    const arm = Math.max(2, Math.ceil(count / 3));
    const ox = -sx;
    const oy = -sy;
    const oz = -sz;
    linspace(ox, sx, arm).forEach(x => points.push({ x, y: oy, z: oz }));
    linspace(oy, sy, arm).forEach(y => points.push({ x: ox, y, z: oz }));
    linspace(oz, sz, arm).forEach(z => points.push({ x: ox, y: oy, z }));
  } else if (type === "helix") {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1);
      const a = t * Math.PI * 4;
      points.push({
        x: sx * Math.cos(a),
        y: sy * Math.sin(a),
        z: mix(-sz, sz, t)
      });
    }
  } else if (type === "plate") {
    // Flat rectangular plate in XY plane at z=0
    const side = Math.max(2, Math.round(Math.sqrt(count)));
    const xs = linspace(-sx, sx, side);
    const ys = linspace(-sy, sy, side);
    xs.forEach(x => ys.forEach(y => points.push({ x, y, z: 0 })));
  } else if (type === "cuboid") {
    // Filled cuboid lattice (like cube but with independent x/y/z sizes)
    const n = Math.max(2, Math.round(Math.cbrt(count)));
    const nx = Math.max(2, Math.round(n * sx / ((sx + sy + sz) / 3)));
    const ny = Math.max(2, Math.round(n * sy / ((sx + sy + sz) / 3)));
    const nz = Math.max(2, Math.round(n * sz / ((sx + sy + sz) / 3)));
    const xs2 = linspace(-sx, sx, nx);
    const ys2 = linspace(-sy, sy, ny);
    const zs2 = linspace(-sz, sz, nz);
    xs2.forEach(x => ys2.forEach(y => zs2.forEach(z => points.push({ x, y, z }))));
  } else if (type === "cone") {
    // Cone surface, apex at top (z=sz), base circle at z=-sz
    const rings = Math.max(3, Math.round(Math.sqrt(count)));
    for (let ir = 0; ir < rings; ir++) {
      const t = ir / (rings - 1);
      const z = mix(sz, -sz, t);
      const r = t; // radius grows from 0 at apex to 1 at base
      const nCirc = Math.max(4, Math.round(count * t / rings) + 3);
      for (let ic = 0; ic < nCirc; ic++) {
        const a = (ic / nCirc) * Math.PI * 2;
        points.push({ x: sx * r * Math.cos(a), y: sy * r * Math.sin(a), z });
      }
    }
  }

  return uniquePoints(points);
}

function makeLineObject(points, closeLoop = false) {
  const vectors = points.map(point => new THREE.Vector3(point[0], point[1], point[2]));
  const geometry = new THREE.BufferGeometry().setFromPoints(vectors);
  const material = new THREE.LineBasicMaterial({
    color: 0x6d8ff0,
    transparent: true,
    opacity: 0.85
  });
  return closeLoop ? new THREE.LineLoop(geometry, material) : new THREE.Line(geometry, material);
}

function rebuildShapeGuide() {
  const showGuide = document.getElementById("showShapeGuide").checked;
  const { type, sx, sy, sz } = shapeConfig();
  const radius = (sx + sy + sz) / 3;

  Object.values(views).forEach(view => {
    clearGroup(view.shapeGroup);
    if (!showGuide) return;

    let guide = null;

    if (type === "line") {
      guide = makeLineObject([[-sx, 0, 0], [sx, 0, 0]]);
    } else if (type === "circle") {
      const ring = [];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        ring.push([sx * Math.cos(a), sy * Math.sin(a), 0]);
      }
      guide = makeLineObject(ring, true);
    } else if (type === "sphere") {
      guide = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(radius, 18, 12)),
        new THREE.LineBasicMaterial({ color: 0x6d8ff0, transparent: true, opacity: 0.75 })
      );
    } else if (type === "ellipsoid") {
      guide = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(1, 18, 12)),
        new THREE.LineBasicMaterial({ color: 0x6d8ff0, transparent: true, opacity: 0.75 })
      );
      guide.scale.set(sx, sy, sz);
    } else if (type === "cube") {
      guide = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(sx * 2, sy * 2, sz * 2)),
        new THREE.LineBasicMaterial({ color: 0x6d8ff0, transparent: true, opacity: 0.8 })
      );
    } else if (type === "lshape") {
      guide = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-sx, -sy, -sz),
          new THREE.Vector3(sx, -sy, -sz),
          new THREE.Vector3(-sx, -sy, -sz),
          new THREE.Vector3(-sx, sy, -sz),
          new THREE.Vector3(-sx, -sy, -sz),
          new THREE.Vector3(-sx, -sy, sz)
        ]),
        new THREE.LineBasicMaterial({ color: 0x6d8ff0, transparent: true, opacity: 0.85 })
      );
    } else if (type === "helix") {
      const helix = [];
      for (let i = 0; i < 72; i++) {
        const t = i / 71;
        const a = t * Math.PI * 4;
        helix.push([sx * Math.cos(a), sy * Math.sin(a), mix(-sz, sz, t)]);
      }
      guide = makeLineObject(helix);
    } else if (type === "plate") {
      // Flat plate outline
      guide = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.PlaneGeometry(sx * 2, sy * 2)),
        new THREE.LineBasicMaterial({ color: 0x6d8ff0, transparent: true, opacity: 0.85 })
      );
    } else if (type === "cuboid") {
      guide = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(sx * 2, sy * 2, sz * 2)),
        new THREE.LineBasicMaterial({ color: 0x6d8ff0, transparent: true, opacity: 0.85 })
      );
    } else if (type === "cone") {
      guide = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.ConeGeometry((sx + sy) / 2, sz * 2, 20)),
        new THREE.LineBasicMaterial({ color: 0x6d8ff0, transparent: true, opacity: 0.8 })
      );
      guide.rotation.x = Math.PI / 2;
    }

    if (guide) {
      view.shapeGroup.add(guide);
    }
  });
}


function generateShape(replaceExisting) {
  const { type, count, q, sx, sy, sz } = shapeConfig();
  const points = generateShapePoints(type, count, sx, sy, sz);

  if (!points.length) {
    notify("That shape did not generate any charge points");
    return;
  }

  if (replaceExisting) {
    charges.length = 0;
  }

  points.forEach(point => {
    charges.push({
      x: clamp(point.x, -DOMAIN_LIMIT, DOMAIN_LIMIT),
      y: clamp(point.y, -DOMAIN_LIMIT, DOMAIN_LIMIT),
      z: clamp(point.z, -DOMAIN_LIMIT, DOMAIN_LIMIT),
      q
    });
  });

  rebuildAll();
  notify(`${type} shape generated with ${points.length} charges`);
}