// ─── Global state ─────────────────────────────────────────────────────────
// Charges, view registry, and the small bits of mutable state shared by
// every other module (undo stack, selection, cached stats, timers).

const DOMAIN_LIMIT = 1;
const EPSILON = 1e-6;
const PLATE_HALF_SPAN = 0.9;
const charges = [];
const views = {};
const raycaster = new THREE.Raycaster();
const tempVec = new THREE.Vector3();

// Plate capacitor mode
let plateCapacitorMode = false;
let plateCapParams = null;

// undo stack
const undoStack = [];
let selectedIndex = -1; // index into charges[] of selected charge

let cachedMinPhi = 0;
let cachedMaxPhi = 0;
let cachedMaxField = 0;
let rebuildTimer = null;
let notifyTimer = null;