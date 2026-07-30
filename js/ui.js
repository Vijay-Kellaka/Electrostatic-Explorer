// ─── UI glue ───────────────────────────────────────────────────────────────
// Status pill + charge list rendering, notifications, slider bindings,
// the render loop, keyboard shortcuts, and app initialisation.

function updateStatus() {
  const pill = document.getElementById("statusPill");
  document.getElementById("statCharges").textContent = plateCapacitorMode ? "∞" : String(charges.length);

  if (!charges.length && !plateCapacitorMode) {
    pill.textContent = "Idle · add a charge";
    pill.className = "status-pill idle";
    return;
  }

  if (plateCapacitorMode) {
    pill.textContent = "Live · plate capacitor";
    pill.className = "status-pill live";
    return;
  }

  pill.textContent = `Live · ${charges.length} charge${charges.length === 1 ? "" : "s"}`;
  pill.className = "status-pill live";
}

function updateChargeList() {
  const list = document.getElementById("chargeList");
  list.innerHTML = "";

  if (plateCapacitorMode && plateCapParams) {
    const { axis, d, sigma, fringe } = plateCapParams;
    const E = sigma;
    const V = sigma * d;
    const uE = 0.5 * sigma * sigma;
    list.innerHTML = `<div class="lede" style="font-size:12px;line-height:1.7">
      <b style="color:var(--accent)">Analytic Plate Mode</b><br>
      Axis: <b>${axis.toUpperCase()}</b> · Sep: <b>d = ${d.toFixed(2)} m</b> · σ: <b>${sigma.toFixed(2)} C/m²</b><br>
      E = σ/ε₀ = <b>${E.toFixed(2)} V/m</b> · V = E·d = <b>${V.toFixed(2)} V</b><br>
      u_E = ε₀E²/2 = <b>${uE.toFixed(4)} J/m³</b> · Fringe: <b>${fringe.toFixed(2)}</b><br>
      <span style="color:#157347">Physics: analytic parallel-plate model</span>
    </div>`;
    return;
  }

  if (!charges.length) {
    list.innerHTML = '<div class="lede" style="font-size:12px">No charges yet. Add one numerically or double-click a plot.</div>';
    return;
  }

  charges.forEach((charge, index) => {
    const row = document.createElement("div");
    row.className = "charge-chip";
    row.style.flexWrap = "wrap";
    row.style.gap = "6px";
    const dotColor = charge.q >= 0 ? "#dc2626" : "#2563eb";
    row.innerHTML = `
      <div class="charge-dot" style="background:${dotColor}"></div>
      <span style="flex:1;min-width:0;font-size:10px">(${charge.x.toFixed(2)}, ${charge.y.toFixed(2)}, ${charge.z.toFixed(2)})</span>
      <span style="display:flex;align-items:center;gap:4px;font-size:10px">
        Q=<input type="number" value="${charge.q.toFixed(2)}" step="0.1"
          data-idx="${index}"
          style="width:60px;padding:2px 5px;font-size:10px;border:1px solid var(--border);
                 border-radius:6px;background:var(--panel);color:var(--accent);
                 font-family:'DM Mono',monospace;"
          title="Edit charge magnitude"
          onchange="editChargeQ(${index}, this.value)"
          onclick="event.stopPropagation()"
        />
      </span>
      <button onclick="removeCharge(${index})" aria-label="Remove charge" style="margin-left:2px">×</button>
    `;
    list.appendChild(row);
  });
}

function scheduleRebuild(delay = 40) {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(rebuildAll, delay);
}

function rebuildAll() {
  updateHelpers();
  rebuildShapeGuide();
  rebuildCharges();
  rebuildPotentialPlot();
  rebuildFieldPlot();
  rebuildEnergyDensity();
  rebuildHeatmap();
  rebuildContours();
  rebuildStreamlines();
  computePhysicsStats();
  updateChargeList();
  updateStatus();
  tooltipGrid = null;
}


function notify(message) {
  const el = document.getElementById("notif");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

function bindSlider(id, formatter = value => value) {
  const input = document.getElementById(id);
  const output = document.getElementById(`${id}Val`);
  const apply = () => {
    output.textContent = formatter(input.value);
    scheduleRebuild();
  };
  input.addEventListener("input", apply);
  output.textContent = formatter(input.value);
}

function animate() {
  requestAnimationFrame(animate);
  Object.values(views).forEach(view => {
    syncRendererSize(view);
    applyCamera(view);
    view.renderer.render(view.scene, view.camera);
  });
}

function init() {
  views.potential = createView("potential", "potentialCanvas", "potentialEmpty", 0.72, 1.03);
  views.field = createView("field", "fieldCanvas", "fieldEmpty", -0.42, 0.98);

  bindSlider("potentialDensity", value => String(value));
  bindSlider("potentialCutoff", value => Number(value).toFixed(2));
  bindSlider("fieldDensity", value => String(value));
  bindSlider("vectorScale", value => Number(value).toFixed(2));
  bindSlider("softening", value => Number(value).toFixed(2));

  document.getElementById("cZSlider").addEventListener("input", () => {
    syncPlacementPlane();
    scheduleRebuild(0);
  });

  document.getElementById("cZ").addEventListener("input", () => {
    if (plateCapacitorMode) return;
    const z = clamp(parseFloat(document.getElementById("cZ").value || "0"), -DOMAIN_LIMIT, DOMAIN_LIMIT);
    document.getElementById("cZSlider").value = z.toFixed(2);
    syncPlacementPlane();
    scheduleRebuild(0);
  });

  ["showPlane", "showCube", "showAxes", "showChargeLabels", "showShapeGuide"].forEach(id => {
    document.getElementById(id).addEventListener("change", () => {
      if (id === "showChargeLabels") {
        rebuildCharges();
      }
      if (id === "showShapeGuide") {
        rebuildShapeGuide();
      }
      updateHelpers();
    });
  });

  ["shapeType", "shapeCount", "shapeQ", "shapeSizeX", "shapeSizeY", "shapeSizeZ"].forEach(id => {
    document.getElementById(id).addEventListener("input", rebuildShapeGuide);
    document.getElementById(id).addEventListener("change", rebuildShapeGuide);
  });

  ["cX", "cY", "cZ", "cQ"].forEach(id => {
    document.getElementById(id).addEventListener("keydown", event => {
      if (event.key === "Enter") addCharge();
    });
  });

  syncPlacementPlane();
  loadInfinitePlateCapacitor();
  attachTooltip(views.potential);
  attachFieldTooltip(views.field);

  // New visualization toggle bindings
  ["showHeatmap", "showContours", "showStreamlines", "showEnergyViz"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", () => {
      if (id === "showEnergyViz") rebuildEnergyDensity();
      else scheduleRebuild();
    });
  });
  bindSlider("contourLevels", v => String(v));

  // Fringe slider display
  const frEl = document.getElementById("capFringe");
  const frVal = document.getElementById("capFringeVal");
  if (frEl && frVal) {
    frEl.addEventListener("input", () => { frVal.textContent = parseFloat(frEl.value).toFixed(2); });
    frVal.textContent = parseFloat(frEl.value).toFixed(2);
  }

  attachKeyboard();
  animate();
}


// ─── Snapshot / PNG export ────────────────────────────────────────────────────
function snapshotView(id) {
  const view = views[id];
  if (!view) return;
  view.renderer.render(view.scene, view.camera);
  const url = view.canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = `electrostatic_${id}_${Date.now()}.png`;
  a.click();
  notify(`Saved ${id} view as PNG`);
}


// ─── Keyboard shortcuts ───────────────────────────────────────────────────────
function attachKeyboard() {
  document.addEventListener("keydown", event => {
    // Don't fire when typing in inputs
    if (["INPUT","SELECT","TEXTAREA"].includes(event.target.tagName)) return;

    if ((event.key === "z" || event.key === "Z") && !event.ctrlKey && !event.metaKey) {
      undo(); return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "z") {
      undo(); event.preventDefault(); return;
    }
    if (event.key === "r" || event.key === "R") {
      resetViewCamera("potential");
      resetViewCamera("field");
      notify("Views reset"); return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      if (charges.length) {
        pushUndo();
        if (selectedIndex === charges.length - 1) selectedIndex = -1;
        charges.pop();
        rebuildAll();
        notify("Removed last charge");
      }
      return;
    }
    if (selectedIndex >= 0 && selectedIndex < charges.length) {
      const step = 0.04;
      const c = charges[selectedIndex];
      if (event.key === "ArrowLeft")  { pushUndo(); c.x -= step; rebuildAll(); event.preventDefault(); }
      if (event.key === "ArrowRight") { pushUndo(); c.x += step; rebuildAll(); event.preventDefault(); }
      if (event.key === "ArrowUp")    { pushUndo(); c.y += step; rebuildAll(); event.preventDefault(); }
      if (event.key === "ArrowDown")  { pushUndo(); c.y -= step; rebuildAll(); event.preventDefault(); }
      if (event.key === "Escape")     { selectedIndex = -1; rebuildCharges(); notify("Deselected"); }
    }
  });
}