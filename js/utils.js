// ─── Math + DOM helpers ───────────────────────────────────────────────────
// Small, dependency-free utility functions used throughout the app.

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function mixColor(c1, c2, t) {
  return [
    mix(c1[0], c2[0], t),
    mix(c1[1], c2[1], t),
    mix(c1[2], c2[2], t)
  ];
}

function formatSigned(value) {
  return value >= 0 ? `+${value.toFixed(2)}` : value.toFixed(2);
}

function softening() {
  return parseFloat(document.getElementById("softening").value);
}


function linspace(start, end, count) {
  if (count <= 1) {
    return [(start + end) * 0.5];
  }
  const values = [];
  for (let i = 0; i < count; i++) {
    values.push(start + (end - start) * (i / (count - 1)));
  }
  return values;
}