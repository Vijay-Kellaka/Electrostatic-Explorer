// ─── Three.js scene setup ─────────────────────────────────────────────────
// Creates and manages the two linked 3D views (potential + field): cameras,
// orbit controls, resize handling, and the raycasting helpers they share.

function clearGroup(group) {
  while (group.children.length) {
    const child = group.children.pop();
    group.remove(child);
    child.traverse(node => {
      if (node.geometry) node.geometry.dispose();
      if (node.material) {
        if (Array.isArray(node.material)) {
          node.material.forEach(material => material.dispose());
        } else {
          node.material.dispose();
        }
      }
    });
  }
}

function createView(id, canvasId, emptyId, theta, phi) {
  const canvas = document.getElementById(canvasId);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf7f5ef);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.01, 100);
  camera.up.set(0, 1, 0);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;

  const rootGroup = new THREE.Group();
  const plotGroup = new THREE.Group();
  const chargeGroup = new THREE.Group();
  const shapeGroup = new THREE.Group();
  const helperGroup = new THREE.Group();
  scene.add(rootGroup);
  rootGroup.add(helperGroup);
  rootGroup.add(shapeGroup);
  rootGroup.add(plotGroup);
  rootGroup.add(chargeGroup);

  const ambient = new THREE.AmbientLight(0xffffff, 0.76);
  scene.add(ambient);

  const mainLight = new THREE.DirectionalLight(0xffffff, 0.95);
  mainLight.position.set(3.4, 4.8, 3.2);
  scene.add(mainLight);

  const fillLight = new THREE.DirectionalLight(0xa8c2ff, 0.45);
  fillLight.position.set(-2.8, 2.2, -2.4);
  scene.add(fillLight);

  const cube = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(2, 2, 2)),
    new THREE.LineBasicMaterial({ color: 0xcfcab9, transparent: true, opacity: 0.95 })
  );
  helperGroup.add(cube);

  const grid = new THREE.GridHelper(2, 10, 0xd1ccc1, 0xe6e2d8);
  grid.rotation.x = Math.PI / 2;
  helperGroup.add(grid);

  const axes = new THREE.AxesHelper(1.35);
  helperGroup.add(axes);

  const planeMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({
      color: 0x7ea3f8,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  helperGroup.add(planeMesh);

  const planeEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.PlaneGeometry(2, 2)),
    new THREE.LineBasicMaterial({ color: 0x6f97ef, transparent: true, opacity: 0.55 })
  );
  helperGroup.add(planeEdges);

  const view = {
    id,
    canvas,
    emptyEl: document.getElementById(emptyId),
    scene,
    camera,
    renderer,
    plotGroup,
    chargeGroup,
    shapeGroup,
    helperGroup,
    cube,
    grid,
    axes,
    planeMesh,
    planeEdges,
    controls: {
      theta,
      phi,
      radius: 4.6,
      target: new THREE.Vector3(0, 0, 0),
      dragging: false,
      mode: "orbit",
      lastX: 0,
      lastY: 0
    }
  };

  attachControls(view);
  resetViewCamera(id);
  return view;
}

function attachControls(view) {
  const { canvas, controls } = view;

  canvas.addEventListener("contextmenu", event => event.preventDefault());

  canvas.addEventListener("pointerdown", event => {
    controls.dragging = true;
    controls.mode = event.button === 2 || event.shiftKey ? "pan" : "orbit";
    controls.lastX = event.clientX;
    controls.lastY = event.clientY;
    controls._downX = event.clientX;
    controls._downY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  canvas.addEventListener("pointermove", event => {
    if (!controls.dragging) return;
    const dx = event.clientX - controls.lastX;
    const dy = event.clientY - controls.lastY;
    controls.lastX = event.clientX;
    controls.lastY = event.clientY;

    if (controls.mode === "orbit") {
      controls.theta -= dx * 0.0105;
      controls.phi = clamp(controls.phi - dy * 0.0105, 0.18, Math.PI - 0.18);
    } else {
      const panScale = controls.radius * 0.0018;
      const forward = new THREE.Vector3();
      view.camera.getWorldDirection(forward);
      const right = new THREE.Vector3().crossVectors(forward, view.camera.up).normalize();
      const up = new THREE.Vector3().copy(view.camera.up).normalize();
      controls.target.addScaledVector(right, dx * panScale);
      controls.target.addScaledVector(up, -dy * panScale);
    }
  });

  const stopDrag = event => {
    if (!controls.dragging) return;
    const wasDragging = controls.dragging;
    controls.dragging = false;
    if (event && canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    // If barely moved, treat as a click -> try charge selection
    const dx = event ? event.clientX - controls._downX : 0;
    const dy = event ? event.clientY - controls._downY : 0;
    if (Math.sqrt(dx*dx + dy*dy) < 5) {
      pickCharge(view, event);
    }
  };

  canvas.addEventListener("pointerup", stopDrag);
  canvas.addEventListener("pointerleave", stopDrag);
  canvas.addEventListener("pointercancel", stopDrag);

  canvas.addEventListener("wheel", event => {
    controls.radius = clamp(controls.radius + event.deltaY * 0.004, 1.8, 10);
    event.preventDefault();
  }, { passive: false });

  canvas.addEventListener("dblclick", event => {
    const hit = intersectPlacementPlane(view, event);
    if (!hit) return;
    document.getElementById("cX").value = hit.x.toFixed(2);
    document.getElementById("cY").value = hit.y.toFixed(2);
    document.getElementById("cZ").value = hit.z.toFixed(2);
    document.getElementById("cZSlider").value = hit.z.toFixed(2);
    syncPlacementPlane();
    addCharge();
  });
}

function syncRendererSize(view) {
  const width = Math.max(1, Math.round(view.canvas.clientWidth));
  const height = Math.max(1, Math.round(view.canvas.clientHeight));
  if (view.canvas.width !== width || view.canvas.height !== height) {
    view.renderer.setSize(width, height, false);
    view.camera.aspect = width / height;
    view.camera.updateProjectionMatrix();
  }
}

function applyCamera(view) {
  const { theta, phi, radius, target } = view.controls;
  const sinPhi = Math.sin(phi);
  view.camera.position.set(
    target.x + radius * sinPhi * Math.cos(theta),
    target.y + radius * Math.cos(phi),
    target.z + radius * sinPhi * Math.sin(theta)
  );
  view.camera.lookAt(target);
}

function intersectPlacementPlane(view, event) {
  const rect = view.canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera({ x, y }, view.camera);
  const spec = getSliceSpec();
  const plane = makeSlicePlane(spec);
  const point = raycaster.ray.intersectPlane(plane, tempVec.clone());
  if (!point) return null;
  if (Math.abs(point.x) > DOMAIN_LIMIT || Math.abs(point.y) > DOMAIN_LIMIT || Math.abs(point.z) > DOMAIN_LIMIT) {
    notify("Placement missed the simulation cube");
    return null;
  }
  return {
    x: clamp(point.x, -DOMAIN_LIMIT, DOMAIN_LIMIT),
    y: clamp(point.y, -DOMAIN_LIMIT, DOMAIN_LIMIT),
    z: clamp(point.z, -DOMAIN_LIMIT, DOMAIN_LIMIT)
  };
}

function updateHelpers() {
  const showPlane = document.getElementById("showPlane").checked;
  const showCube = document.getElementById("showCube").checked;
  const showAxes = document.getElementById("showAxes").checked;
  const spec = getSliceSpec();

  updatePlaneLabels();
  document.getElementById("statPlane").textContent = spec.offset.toFixed(2);

  Object.values(views).forEach(view => {
    view.cube.visible = showCube;
    view.grid.visible = showPlane && !plateCapacitorMode;
    view.axes.visible = showAxes;
    view.planeMesh.visible = showPlane;
    view.planeEdges.visible = showPlane;
    applySliceTransform(view.planeMesh, spec);
    applySliceTransform(view.planeEdges, spec);
  });
}


function resetViewCamera(id) {
  const view = views[id];
  if (!view) return;
  if (id === "potential") {
    view.controls.theta = 0.72;
    view.controls.phi = 1.03;
  } else {
    view.controls.theta = -0.42;
    view.controls.phi = 0.98;
  }
  view.controls.radius = 4.6;
  view.controls.target.set(0, 0, 0);
}