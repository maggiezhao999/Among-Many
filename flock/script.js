
const canvas = document.getElementById("flockCanvas");
const ctx = canvas.getContext("2d");

const intro = document.getElementById("intro");
const startBtn = document.getElementById("startBtn");
const resetBtn = document.getElementById("resetBtn");
const saveBtn = document.getElementById("saveBtn");

const modeButtons = document.querySelectorAll(".mode-btn");
const stats = document.getElementById("stats");

const timeValue = document.getElementById("timeValue");
const influencedValue = document.getElementById("influencedValue");
const alignmentValue = document.getElementById("alignmentValue");

const recordPanel = document.getElementById("recordPanel");
const recordContent = document.getElementById("recordContent");
const closePanel = document.getElementById("closePanel");

const instructions = document.getElementById("instructions");

// SETTINGS

const BIRD_COUNT = 60;

const SETTINGS = {
  perception: 85,
  separation: 24,
  influenceRadius: 155,
  maxSpeed: 2.5,
  maxForce: 0.045
};

let width = window.innerWidth;
let height = window.innerHeight;

let birds = [];
let player;

let started = false;
let mode = "follow";

let elapsedTime = 0;
let lastFrameTime = 0;
let influencedBirds = new Set();
let alignment = 0;

let lastSavedElapsed = -1;
let savedRecords = [];

const STORAGE_KEY = "archive-of-influence-flock";

try {
  savedRecords = JSON.parse(
    localStorage.getItem(STORAGE_KEY) || "[]"
  );

  if (!Array.isArray(savedRecords)) savedRecords = [];
} catch {
  savedRecords = [];
}

const mouse = {
  x: width / 2,
  y: height / 2,
  active: false
};

// CANVAS SIZE

function resize() {
  width = window.innerWidth;
  height = window.innerHeight;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener("resize", resize);
resize();

// VECTOR UTILITIES

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function magnitude(x, y) {
  return Math.hypot(x, y);
}

function limitVector(x, y, max) {
  const length = magnitude(x, y);

  if (length > max && length > 0) {
    return {
      x: x / length * max,
      y: y / length * max
    };
  }

  return { x, y };
}

function steerTowards(bird, x, y) {
  const length = magnitude(x, y);

  if (length === 0) {
    return { x: 0, y: 0 };
  }

  const desiredX = x / length * SETTINGS.maxSpeed;
  const desiredY = y / length * SETTINGS.maxSpeed;

  return limitVector(
    desiredX - bird.vx,
    desiredY - bird.vy,
    SETTINGS.maxForce
  );
}

// BIRD

class Bird {
  constructor(id, x, y, isPlayer = false) {
    this.id = id;

    this.x = x;
    this.y = y;

    const angle = Math.random() * Math.PI * 2;

    this.vx = Math.cos(angle) * 1.5;
    this.vy = Math.sin(angle) * 1.5;

    this.isPlayer = isPlayer;

    this.size = isPlayer ? 9 : 5 + Math.random() * 2;

    this.influenced = false;
    this.wingOffset = Math.random() * Math.PI * 2;
  }

  update(dt) {
    if (this.isPlayer) {
      this.updatePlayer(dt);
    } else {
      this.updateFlock(dt);
    }

    // Move

    const step = dt * 60;

    this.x += this.vx * step;
    this.y += this.vy * step;

    // Screen wrapping

    if (this.x < -20) this.x = width + 20;
    if (this.x > width + 20) this.x = -20;

    if (this.y < -20) this.y = height + 20;
    if (this.y > height + 20) this.y = -20;
  }

  updatePlayer(dt) {
    if (!started || !mouse.active) {
      this.vx *= 0.99;
      this.vy *= 0.99;
      return;
    }

    const dx = mouse.x - this.x;
    const dy = mouse.y - this.y;

    const d = Math.hypot(dx, dy);

    if (d > 5) {
      const speed = Math.min(4.2, d * 0.055);

      const targetVX = dx / d * speed;
      const targetVY = dy / d * speed;

      const smoothing = Math.min(1, 0.09 * dt * 60);

      this.vx += (targetVX - this.vx) * smoothing;
      this.vy += (targetVY - this.vy) * smoothing;
    } else {
      this.vx *= 0.93;
      this.vy *= 0.93;
    }
  }

  updateFlock(dt) {
    let separationX = 0;
    let separationY = 0;

    let alignmentX = 0;
    let alignmentY = 0;

    let cohesionX = 0;
    let cohesionY = 0;

    let neighbors = 0;
    let closeNeighbors = 0;

    // Examine nearby birds

    for (const other of birds) {
      if (other === this) continue;

      const d = distance(this, other);

      if (d < SETTINGS.perception && d > 0) {
        neighbors++;

        alignmentX += other.vx;
        alignmentY += other.vy;

        cohesionX += other.x;
        cohesionY += other.y;

        if (d < SETTINGS.separation) {
          separationX += (this.x - other.x) / (d * d);
          separationY += (this.y - other.y) / (d * d);
          closeNeighbors++;
        }
      }
    }

    let ax = 0;
    let ay = 0;

    if (neighbors > 0) {
      // Alignment

      const align = steerTowards(
        this,
        alignmentX / neighbors,
        alignmentY / neighbors
      );

      ax += align.x * 1.1;
      ay += align.y * 1.1;

      // Cohesion

      const centerX = cohesionX / neighbors;
      const centerY = cohesionY / neighbors;

      const cohesion = steerTowards(
        this,
        centerX - this.x,
        centerY - this.y
      );

      ax += cohesion.x * 0.65;
      ay += cohesion.y * 0.65;
    }

    if (closeNeighbors > 0) {
      const separation = steerTowards(
        this,
        separationX,
        separationY
      );

      ax += separation.x * 1.8;
      ay += separation.y * 1.8;
    }

    // PLAYER INFLUENCE

    const playerDistance = distance(this, player);

    if (started && playerDistance < SETTINGS.influenceRadius) {
      influencedBirds.add(this.id);

      this.influenced = true;

      const strength =
        1 - playerDistance / SETTINGS.influenceRadius;

      if (mode === "follow") {
        // Follow the player's heading and position

        const followDirection = steerTowards(
          this,
          player.vx,
          player.vy
        );

        const followPosition = steerTowards(
          this,
          player.x - this.x,
          player.y - this.y
        );

        ax += followDirection.x * strength * 2.5;
        ay += followDirection.y * strength * 2.5;

        ax += followPosition.x * strength * 1.4;
        ay += followPosition.y * strength * 1.4;
      }

      if (mode === "resist") {
        // Move away from player

        const avoid = steerTowards(
          this,
          this.x - player.x,
          this.y - player.y
        );

        ax += avoid.x * strength * 5;
        ay += avoid.y * strength * 5;
      }
    } else {
      this.influenced = false;
    }

    // Small natural variation

    const noise = Math.sin(
      performance.now() * 0.0005 + this.id * 7.3
    );

    ax += noise * 0.002;

    // Update velocity

    const step = dt * 60;

    this.vx += ax * step;
    this.vy += ay * step;

    const velocity = limitVector(
      this.vx,
      this.vy,
      SETTINGS.maxSpeed
    );

    this.vx = velocity.x;
    this.vy = velocity.y;

    // Maintain gentle movement

    const speed = magnitude(this.vx, this.vy);

    if (speed < 0.8 && speed > 0) {
      this.vx = this.vx / speed * 0.8;
      this.vy = this.vy / speed * 0.8;
    }
  }

  draw(time) {
    const angle = Math.atan2(this.vy, this.vx);

    const wing = Math.sin(
      time * 0.009 + this.wingOffset
    ) * 0.3;

    ctx.save();

    ctx.translate(this.x, this.y);
    ctx.rotate(angle);

    const size = this.size;

    // Player glow

    if (this.isPlayer && started) {
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.2)";
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    // Bird silhouette: flying V shape

    ctx.beginPath();

    ctx.moveTo(size, 0);

    ctx.quadraticCurveTo(
      -size * 0.15,
      -size * (0.65 + wing),
      -size,
      -size * 0.8
    );

    ctx.moveTo(size, 0);

    ctx.quadraticCurveTo(
      -size * 0.15,
      size * (0.65 + wing),
      -size,
      size * 0.8
    );

    ctx.strokeStyle = this.isPlayer
      ? "#ffffff"
      : "rgba(255,255,255,0.72)";

    ctx.lineWidth = this.isPlayer ? 2 : 1.2;
    ctx.lineCap = "round";
    ctx.stroke();

    ctx.restore();
  }
}

// CREATE FLOCK

function createFlock() {
  birds = [];

  const centerX = width / 2;
  const centerY = height / 2;

  player = new Bird(
    "player",
    centerX,
    centerY,
    true
  );

  for (let i = 0; i < BIRD_COUNT; i++) {
    const angle = Math.random() * Math.PI * 2;

    const radius = 100 + Math.random() * 220;

    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;

    birds.push(new Bird(i, x, y));
  }
}

createFlock();

// MOUSE INPUT

canvas.addEventListener("pointermove", (event) => {
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  mouse.active = true;
});

canvas.addEventListener("pointerdown", (event) => {
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  mouse.active = true;
});

canvas.addEventListener("pointerleave", () => {
  mouse.active = false;
});

// COLLECTIVE ALIGNMENT

function calculateAlignment() {
  if (birds.length === 0) return 0;

  let sumX = 0;
  let sumY = 0;
  let count = 0;

  for (const bird of birds) {
    const speed = magnitude(bird.vx, bird.vy);

    if (speed > 0) {
      sumX += bird.vx / speed;
      sumY += bird.vy / speed;
      count++;
    }
  }

  if (count === 0) return 0;

  const result = magnitude(sumX, sumY) / count;

  return Math.round(result * 100);
}

// STATS

function updateStats() {
  const seconds = Math.floor(elapsedTime);

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  timeValue.textContent =
    String(minutes).padStart(2, "0") + ":" +
    String(remainingSeconds).padStart(2, "0");

  influencedValue.textContent =
    `${influencedBirds.size} / ${BIRD_COUNT}`;

  alignment = calculateAlignment();

  alignmentValue.textContent = alignment + "%";
}

// ANIMATION

function animate(time) {
  const dt = lastFrameTime
    ? Math.min((time - lastFrameTime) / 1000, 0.033)
    : 1 / 60;

  lastFrameTime = time;

  ctx.clearRect(0, 0, width, height);

  if (started) {
    elapsedTime += dt;

    player.update(dt);

    for (const bird of birds) {
      bird.update(dt);
    }

    updateStats();
  } else {
    // Ambient movement before experiment begins

    for (const bird of birds) {
      bird.update(dt);
    }

    player.x = width / 2;
    player.y = height / 2;
  }

  // Draw flock

  for (const bird of birds) {
    bird.draw(time);
  }

  if (started) {
    player.draw(time);
  }

  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);

// START EXPERIMENT

startBtn.addEventListener("click", () => {
  started = true;

  elapsedTime = 0;
  influencedBirds.clear();
  lastSavedElapsed = -1;

  intro.classList.add("hidden");
  stats.classList.add("visible");

  instructions.textContent =
    "MOVE YOUR MOUSE TO INFLUENCE THE FISH";
});

// MODE BUTTONS

modeButtons.forEach(button => {
  button.addEventListener("click", () => {
    mode = button.dataset.mode;

    modeButtons.forEach(btn => {
      btn.classList.toggle(
        "active",
        btn.dataset.mode === mode
      );
    });

    instructions.textContent =
      mode === "follow"
        ? "GUIDE THE FLOCK"
        : "CREATE DISTANCE FROM THE FLOCK";
  });
});

// RESET EXPERIMENT

resetBtn.addEventListener("click", () => {
  createFlock();

  elapsedTime = 0;
  influencedBirds.clear();
  lastSavedElapsed = -1;

  started = false;
  mouse.active = false;

  mode = "follow";

  modeButtons.forEach(btn => {
    btn.classList.toggle(
      "active",
      btn.dataset.mode === "follow"
    );
  });

  stats.classList.remove("visible");
  intro.classList.remove("hidden");
  recordPanel.classList.remove("open");

  updateStats();
});

// SAVE ARCHIVE RECORD

saveBtn.addEventListener("click", () => {
  if (!started || elapsedTime < 1) {
    alert("Begin the experiment before saving a record.");
    return;
  }

  const currentSecond = Math.floor(elapsedTime);

  // Prevent duplicate saves at exactly the same moment

  if (currentSecond !== lastSavedElapsed) {
    const record = {
      id: Date.now(),
      type: "FLOCK",
      date: new Date().toISOString(),
      duration: Math.round(elapsedTime),
      influenced: influencedBirds.size,
      totalBirds: BIRD_COUNT,
      alignment: calculateAlignment(),
      behavior: mode
    };

    savedRecords.push(record);

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(savedRecords)
      );
    } catch (error) {
      console.warn("Unable to save record locally.", error);
    }

    lastSavedElapsed = currentSecond;
  }

  const latest = savedRecords[savedRecords.length - 1];

  if (!latest) return;

  const date = new Date(latest.date);

  recordContent.innerHTML = `
    <div class="record-item">
      <span class="label">DATE</span>
      <span class="value">${date.toLocaleDateString()}</span>
    </div>

    <div class="record-item">
      <span class="label">EXPERIMENT DURATION</span>
      <span class="value">${latest.duration} SECONDS</span>
    </div>

    <div class="record-item">
      <span class="label">BIRDS REACHED</span>
      <span class="value">
        ${latest.influenced} / ${latest.totalBirds}
      </span>
    </div>

    <div class="record-item">
      <span class="label">COLLECTIVE ALIGNMENT</span>
      <span class="value">${latest.alignment}%</span>
    </div>

    <div class="record-item">
      <span class="label">LAST BEHAVIOR</span>
      <span class="value">${latest.behavior.toUpperCase()}</span>
    </div>

    <div class="record-description">
      One individual entered a collective system.

      Through movement and proximity, its presence
      influenced the behavior of other individuals.

      The collective responded, but never became
      entirely controllable.
    </div>
  `;

  recordPanel.classList.add("open");
});

// CLOSE RECORD PANEL

closePanel.addEventListener("click", () => {
  recordPanel.classList.remove("open");
});
