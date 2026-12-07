const canvas = document.getElementById("snowCanvas");
const ctx = canvas.getContext("2d");
const resetBtn = document.getElementById("resetBtn");

let width = window.innerWidth;
let height = window.innerHeight;

let snowflakes = [];
let snowSurface = [];
let spawnAccumulator = 0;

const MAX_FLAKES = 260;
const SPAWN_RATE = 5; // flakes per frame burst influence
const GRAVITY = 0.018;
const BASE_WIND_EASE = 0.02;
const SURFACE_SMOOTHING = 0.2;

// Mouse controls wind
const mouse = {
  x: width * 0.5,
  y: height * 0.35,
  prevX: width * 0.5,
  prevY: height * 0.35,
  vx: 0,
  vy: 0,
  active: false
};

let wind = {
  x: 0,
  y: 0
};

function resize() {
  width = window.innerWidth;
  height = window.innerHeight;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  initSnowSurface();
}

window.addEventListener("resize", resize);

function initSnowSurface() {
  snowSurface = new Array(width).fill(height);
}

resize();

window.addEventListener("pointermove", (e) => {
  mouse.prevX = mouse.x;
  mouse.prevY = mouse.y;
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  mouse.vx = mouse.x - mouse.prevX;
  mouse.vy = mouse.y - mouse.prevY;
  mouse.active = true;
});

window.addEventListener("pointerleave", () => {
  mouse.active = false;
  mouse.vx = 0;
  mouse.vy = 0;
});

class Snowflake {
  constructor() {
    this.reset(true);
  }

  reset(initial = false) {
    this.x = Math.random() * width;
    this.y = initial ? Math.random() * height : -20 - Math.random() * 60;

    this.vx = (Math.random() - 0.5) * 0.6;
    this.vy = Math.random() * 0.7 + 0.5;

    this.size = Math.random() * 2.5 + 1.2;
    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 0.03;

    this.driftOffset = Math.random() * Math.PI * 2;
    this.opacity = Math.random() * 0.35 + 0.45;
  }

  update(time) {
    // soft natural side-to-side drift
    const naturalDrift = Math.sin(time * 0.001 + this.driftOffset) * 0.015;

    // wind influence based on cursor speed and position
    const dx = this.x - mouse.x;
    const dy = this.y - mouse.y;
    const dist = Math.hypot(dx, dy);

    let localWindX = 0;
    let localWindY = 0;

    if (mouse.active && dist < 220) {
      const strength = (220 - dist) / 220;
      localWindX = wind.x * strength * 1.35;
      localWindY = wind.y * strength * 0.25;
    }

    this.vx += naturalDrift + localWindX;
    this.vy += GRAVITY + localWindY;

    // friction / easing
    this.vx *= 0.992;
    this.vy *= 0.998;

    // clamp speeds
    this.vx = Math.max(-2.5, Math.min(2.5, this.vx));
    this.vy = Math.max(0.3, Math.min(3.2, this.vy));

    this.x += this.vx;
    this.y += this.vy;

    this.rotation += this.rotationSpeed;

    // wrap sides gently
    if (this.x < -30) this.x = width + 30;
    if (this.x > width + 30) this.x = -30;

    // settle on snow surface
    const ix = Math.max(0, Math.min(width - 1, Math.round(this.x)));
    const surfaceY = snowSurface[ix];

    if (this.y + this.size >= surfaceY) {
      settleSnow(ix, this.size);
      this.reset(false);
    }

    // if somehow too low
    if (this.y > height + 40) {
      this.reset(false);
    }
  }

  draw() {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);

    // tiny snowflake cross/star
    ctx.strokeStyle = `rgba(255,255,255,${this.opacity})`;
    ctx.lineWidth = 1;

    const s = this.size;

    ctx.beginPath();
    ctx.moveTo(-s, 0);
    ctx.lineTo(s, 0);
    ctx.moveTo(0, -s);
    ctx.lineTo(0, s);
    ctx.moveTo(-s * 0.7, -s * 0.7);
    ctx.lineTo(s * 0.7, s * 0.7);
    ctx.moveTo(-s * 0.7, s * 0.7);
    ctx.lineTo(s * 0.7, -s * 0.7);
    ctx.stroke();

    ctx.restore();
  }
}

function settleSnow(x, size) {
  const pileAmount = Math.max(0.6, size * 0.55);

  for (let offset = -4; offset <= 4; offset++) {
    const index = x + offset;
    if (index < 0 || index >= snowSurface.length) continue;

    const falloff = 1 - Math.abs(offset) / 5;
    if (falloff > 0) {
      snowSurface[index] -= pileAmount * falloff;
    }
  }

  smoothSurfaceAround(x, 18);
}

function smoothSurfaceAround(center, radius) {
  const start = Math.max(1, center - radius);
  const end = Math.min(snowSurface.length - 2, center + radius);

  for (let i = start; i < end; i++) {
    const avg = (snowSurface[i - 1] + snowSurface[i] + snowSurface[i + 1]) / 3;
    snowSurface[i] += (avg - snowSurface[i]) * SURFACE_SMOOTHING;
  }

  // don't let snow go too high
  const minHeight = height * 0.38;
  for (let i = start; i < end; i++) {
    snowSurface[i] = Math.max(minHeight, snowSurface[i]);
  }
}

function createInitialFlakes() {
  snowflakes = [];
  for (let i = 0; i < MAX_FLAKES; i++) {
    snowflakes.push(new Snowflake());
  }
}

createInitialFlakes();

function resetScene() {
  initSnowSurface();
  createInitialFlakes();
  wind.x = 0;
  wind.y = 0;
  spawnAccumulator = 0;
}

resetBtn.addEventListener("click", resetScene);

function updateWind() {
  const targetWindX = mouse.active ? mouse.vx * 0.015 : 0;
  const targetWindY = mouse.active ? mouse.vy * 0.002 : 0;

  wind.x += (targetWindX - wind.x) * BASE_WIND_EASE;
  wind.y += (targetWindY - wind.y) * BASE_WIND_EASE;
}

function drawBackgroundGlow() {
  if (!mouse.active) return;

  const gradient = ctx.createRadialGradient(
    mouse.x, mouse.y, 0,
    mouse.x, mouse.y, 160
  );
  gradient.addColorStop(0, "rgba(255,255,255,0.05)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");

  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(mouse.x, mouse.y, 160, 0, Math.PI * 2);
  ctx.fill();
}

function drawSnowSurface() {
  ctx.beginPath();
  ctx.moveTo(0, height);

  for (let x = 0; x < snowSurface.length; x += 2) {
    ctx.lineTo(x, snowSurface[x]);
  }

  ctx.lineTo(width, height);
  ctx.closePath();

  const fill = ctx.createLinearGradient(0, height * 0.55, 0, height);
  fill.addColorStop(0, "rgba(255,255,255,0.72)");
  fill.addColorStop(1, "rgba(255,255,255,0.96)");
  ctx.fillStyle = fill;
  ctx.fill();

  // soft top edge
  ctx.beginPath();
  for (let x = 0; x < snowSurface.length; x += 2) {
    if (x === 0) ctx.moveTo(x, snowSurface[x]);
    else ctx.lineTo(x, snowSurface[x]);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawWindIndicator() {
  const label = `WIND ${wind.x > 0 ? "→" : wind.x < 0 ? "←" : "·"}`;
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.font = "10px Arial";
  ctx.letterSpacing = "2px";
  ctx.fillText(label, 24, height - 24);
}

function animate(time) {
  ctx.clearRect(0, 0, width, height);

  updateWind();
  drawBackgroundGlow();

  // Update flakes
  for (const flake of snowflakes) {
    flake.update(time);
    flake.draw();
  }

  drawSnowSurface();
  drawWindIndicator();

  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);