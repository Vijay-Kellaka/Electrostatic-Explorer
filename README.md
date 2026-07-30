# 3D Electrostatic Explorer

An interactive 3D visualizer for point charges, potential fields, and
electric field lines, built with Three.js.

## Structure

```
index.html          Page markup + script/style loading order
css/
  styles.css         All styling
js/
  state.js           Shared app state (charges, views, undo stack, ...)
  utils.js           Generic math/DOM helper functions
  slice.js           Placement-plane <-> world-space mapping
  physics.js         Coulomb + infinite-plate field/potential math, stats
  scene.js           Three.js scene/camera/controls setup for both views
  shapes.js          Preset charge-shape generator (ring, sphere, line, ...)
  charges.js         Add/remove/edit charges, presets, picking, undo
  plots.js           Potential heatmap, contours, field points, energy density
  streamlines.js      Electric field line integration (RK4)
  tooltip.js         Cursor hover readouts on the potential/field canvases
  ui.js              Status bar, notifications, sliders, keyboard, init
  main.js            Boots the app once every module above is loaded
```

## Running it

No build step — just open `index.html` in a browser. The scripts are loaded
in dependency order as plain `<script>` tags, so everything works straight
off the filesystem.

## Controls

- Double-click a plot to place a charge on the current slice plane
- Click a charge to select it, arrow keys to nudge it
- `Z` / `Ctrl+Z` to undo, `Delete` to remove the last charge, `R` to reset
  the camera views
