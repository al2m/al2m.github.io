import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

// Touch-friendly first-tap reveal for project rows on devices without hover.
const supportsHover = window.matchMedia('(hover: hover)').matches;
const projectItems = Array.from(document.querySelectorAll('.project-item'));
let hoverBoostTarget = 0;

if (!supportsHover) {
  projectItems.forEach((item) => {
    item.addEventListener('click', (event) => {
      if (!item.classList.contains('is-open')) {
        event.preventDefault();
        projectItems.forEach((other) => other.classList.remove('is-open'));
        item.classList.add('is-open');
      }
    });
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.project-item')) {
      projectItems.forEach((item) => item.classList.remove('is-open'));
    }
  });
} else {
  projectItems.forEach((item) => {
    item.addEventListener('pointerenter', () => { hoverBoostTarget = 1; });
    item.addEventListener('pointerleave', () => { hoverBoostTarget = 0; });
    item.addEventListener('focus', () => { hoverBoostTarget = 1; });
    item.addEventListener('blur', () => { hoverBoostTarget = 0; });
  });
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function initScene() {
  const canvas = document.getElementById('bg-canvas');
  if (!canvas) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x080a0d, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x080a0d, 0.018);

  const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    100
  );
  camera.position.set(0, 0, 14.5);
  camera.lookAt(0, 0, 0);

  // Soft circular glow sprite for particles
  const spriteCanvas = document.createElement('canvas');
  spriteCanvas.width = 64;
  spriteCanvas.height = 64;
  const ctx = spriteCanvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.65)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const spriteTex = new THREE.CanvasTexture(spriteCanvas);

  // Sparse distant background dust
  const dustCount = 140;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 44;
    dustPos[i * 3 + 1] = (Math.random() - 0.5) * 28;
    dustPos[i * 3 + 2] = -Math.random() * 20 - 4;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    size: 0.09,
    map: spriteTex,
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  const deepSlate = new THREE.Color(0x52647e);
  const coolSlate = new THREE.Color(0x94a3b8);
  const accentColor = new THREE.Color(0x7dd3fc);
  const tempColor = new THREE.Color();

  function createOrbitRing(ringRadius, segments, colorHex, opacity) {
    const pts = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * ringRadius, 0, Math.sin(a) * ringRadius));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    return new THREE.LineLoop(geo, mat);
  }

  let planet = null;

  function disposePlanet() {
    if (!planet) return;
    scene.remove(planet.group);
    planet.disposables.forEach((d) => d.dispose());
    planet = null;
  }

  function buildPlanet() {
    disposePlanet();

    const disposables = [];
    const group = new THREE.Group();
    scene.add(group);

    // 1. Random particle density (~700..2200) & proportional dot size (0.15 -> 0.10)
    const particleCount = Math.round(rand(700, 2200));
    const densityT = (particleCount - 700) / (2200 - 700);
    const pointSize = 0.15 - densityT * 0.05;
    const baseShellOpacity = 0.62 - densityT * 0.08;

    // 3. Random radius & safe right-side framing
    const radius = rand(4.3, 5.3);
    const desktopPos = {
      x: rand(2.6, 4.4),
      y: rand(-0.9, 0.5),
      z: rand(-7.6, -5.6),
    };
    const mobilePos = {
      x: 0,
      y: rand(-0.6, 0.2),
      z: -7.8,
    };

    // 4. Random behavior mode
    const mode = pick(['breathe', 'attract', 'repel', 'pulse']);
    const spinSpeedY = rand(0.045, 0.085) * (Math.random() < 0.5 ? 1 : -1);
    const wobbleAmpX = rand(0.08, 0.18);

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const baseDirs = new Float32Array(particleCount * 3);
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const phases = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const y = 1 - (i / (particleCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const dx = Math.cos(theta) * r;
      const dz = Math.sin(theta) * r;

      baseDirs[i * 3] = dx;
      baseDirs[i * 3 + 1] = y;
      baseDirs[i * 3 + 2] = dz;

      positions[i * 3] = dx * radius;
      positions[i * 3 + 1] = y * radius;
      positions[i * 3 + 2] = dz * radius;

      phases[i] = i * 0.037;

      const shade = (y + 1) * 0.5;
      tempColor.copy(deepSlate).lerp(coolSlate, shade);
      colors[i * 3] = tempColor.r;
      colors[i * 3 + 1] = tempColor.g;
      colors[i * 3 + 2] = tempColor.b;
    }

    const shellGeo = new THREE.BufferGeometry();
    shellGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    shellGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const shellMat = new THREE.PointsMaterial({
      size: pointSize,
      map: spriteTex,
      transparent: true,
      opacity: baseShellOpacity,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const shellPoints = new THREE.Points(shellGeo, shellMat);
    group.add(shellPoints);
    disposables.push(shellGeo, shellMat);

    // Delicate geodesic wireframe scaled to radius
    const wireDetail = particleCount < 1100 ? 1 : 2;
    const icoGeo = new THREE.IcosahedronGeometry(radius - 0.03, wireDetail);
    const wireGeo = new THREE.WireframeGeometry(icoGeo);
    icoGeo.dispose();
    const baseWireOpacity = wireDetail === 1 ? 0.14 : 0.11;
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: baseWireOpacity,
      depthWrite: false,
    });
    const wireMesh = new THREE.LineSegments(wireGeo, wireMat);
    group.add(wireMesh);
    disposables.push(wireGeo, wireMat);

    // 2. Random orbital rings: 0, 1, 2, or 3 with random tilt, radius & spin
    const ringCount = pick([0, 1, 1, 2, 2, 3]);
    const rings = [];
    for (let rIdx = 0; rIdx < ringCount; rIdx++) {
      const ringRadius = radius + 0.95 + rIdx * rand(0.65, 1.05) + rand(0, 0.35);
      const ringOpacity = Math.max(0.06, 0.15 - rIdx * 0.03);
      const mesh = createOrbitRing(ringRadius, 128, 0x7dd3fc, ringOpacity);
      mesh.rotation.set(rand(-0.85, 0.85), rand(-0.6, 0.6), rand(-0.55, 0.55));
      group.add(mesh);
      disposables.push(mesh.geometry, mesh.material);
      rings.push({
        mesh,
        speed: rand(0.025, 0.065) * (rIdx % 2 === 0 ? 1 : -1),
      });
    }

    planet = {
      group,
      particleCount,
      radius,
      desktopPos,
      mobilePos,
      mode,
      spinSpeedY,
      wobbleAmpX,
      baseDirs,
      phases,
      shellGeo,
      shellMat,
      baseShellOpacity,
      wireMat,
      baseWireOpacity,
      rings,
      disposables,
    };

    applyPlanetPosition();
  }

  function applyPlanetPosition() {
    if (!planet) return;
    if (window.innerWidth < 768) {
      planet.group.position.set(planet.mobilePos.x, planet.mobilePos.y, planet.mobilePos.z);
      planet.group.scale.setScalar(0.84);
    } else {
      planet.group.position.set(planet.desktopPos.x, planet.desktopPos.y, planet.desktopPos.z);
      planet.group.scale.setScalar(1);
    }
  }

  buildPlanet();

  // Pointer tracking with smooth damping
  const targetNDC = new THREE.Vector2(0, 0);
  const currentNDC = new THREE.Vector2(0, 0);
  const cursorDirWorld = new THREE.Vector3(0, 0, 1);
  const cursorDirLocal = new THREE.Vector3(0, 0, 1);
  const invQuat = new THREE.Quaternion();
  let hoverBoost = 0;

  function updatePointer(clientX, clientY) {
    targetNDC.x = (clientX / window.innerWidth) * 2 - 1;
    targetNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  }

  window.addEventListener('pointermove', (e) => {
    updatePointer(e.clientX, e.clientY);
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
      updatePointer(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });

  // Hidden easter egg: press R or double-click empty space to generate a new planet
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'r' || e.key === 'R') {
      buildPlanet();
      if (prefersReduced) {
        planet.group.rotation.set(0.22, -0.35, 0);
        updateShell(0);
        renderer.render(scene, camera);
      }
    }
  });

  window.addEventListener('dblclick', (e) => {
    if (e.target.closest('a, button, .hero-logo')) return;
    buildPlanet();
    if (prefersReduced) {
      planet.group.rotation.set(0.22, -0.35, 0);
      updateShell(0);
      renderer.render(scene, camera);
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyPlanetPosition();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    if (prefersReduced) {
      renderer.render(scene, camera);
    }
  });

  function updateShell(timeSec) {
    if (!planet) return;
    const {
      particleCount,
      radius,
      mode,
      baseDirs,
      phases,
      shellGeo,
      group,
    } = planet;

    const posAttr = shellGeo.attributes.position;
    const colAttr = shellGeo.attributes.color;
    const posArr = posAttr.array;
    const colArr = colAttr.array;

    invQuat.copy(group.quaternion).invert();
    cursorDirLocal.copy(cursorDirWorld).applyQuaternion(invQuat).normalize();

    const cx = cursorDirLocal.x;
    const cy = cursorDirLocal.y;
    const cz = cursorDirLocal.z;
    const boost = hoverBoost;

    for (let i = 0; i < particleCount; i++) {
      const dx = baseDirs[i * 3];
      const dy = baseDirs[i * 3 + 1];
      const dz = baseDirs[i * 3 + 2];

      const dot = dx * cx + dy * cy + dz * cz;
      let influence = 0;
      if (dot > 0.35) {
        const s = (dot - 0.35) / 0.65;
        influence = s * s * (3 - 2 * s);
      }

      let offset = 0;
      let extraCyan = 0;

      if (mode === 'breathe') {
        const breathe = Math.sin(timeSec * 0.7 + phases[i]) * 0.04;
        const ripple = influence * (0.24 + boost * 0.08 + Math.sin(timeSec * 2.2 - dot * 6) * 0.04);
        offset = breathe + ripple;
      } else if (mode === 'attract') {
        const breathe = Math.sin(timeSec * 0.55 + phases[i]) * 0.03;
        offset = breathe + influence * (0.44 + boost * 0.14);
      } else if (mode === 'repel') {
        const breathe = Math.sin(timeSec * 0.6 + phases[i]) * 0.035;
        offset = breathe - influence * (0.48 + boost * 0.14);
      } else {
        // 'pulse': slow traveling wave pole-to-pole
        const wave = Math.sin(dy * 5.2 - timeSec * 1.85);
        const crest = Math.max(0, wave);
        offset = wave * 0.13 + influence * (0.18 + boost * 0.08);
        extraCyan = crest * crest * 0.38;
      }

      const r = radius + offset;
      let px = dx * r;
      let py = dy * r;
      let pz = dz * r;

      // Subtle tangential spread: points gently part around the cursor direction
      if (influence > 0) {
        const tx = dx - dot * cx;
        const ty = dy - dot * cy;
        const tz = dz - dot * cz;
        const tLen = Math.hypot(tx, ty, tz);
        if (tLen > 0.001) {
          const spread = influence * (1 - influence * 0.55) * (0.42 + boost * 0.14);
          const invLen = spread / tLen;
          px += tx * invLen;
          py += ty * invLen;
          pz += tz * invLen;
        }
      }

      posArr[i * 3] = px;
      posArr[i * 3 + 1] = py;
      posArr[i * 3 + 2] = pz;

      const shade = (dy + 1) * 0.5;
      const cyanMix = Math.min(1, influence * (0.68 + boost * 0.25) + extraCyan);
      tempColor.copy(deepSlate).lerp(coolSlate, shade).lerp(accentColor, cyanMix);
      colArr[i * 3] = tempColor.r;
      colArr[i * 3 + 1] = tempColor.g;
      colArr[i * 3 + 2] = tempColor.b;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  if (prefersReduced) {
    planet.group.rotation.set(0.22, -0.35, 0);
    updateShell(0);
    renderer.render(scene, camera);
    return;
  }

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();

    currentNDC.x += (targetNDC.x - currentNDC.x) * 0.045;
    currentNDC.y += (targetNDC.y - currentNDC.y) * 0.045;
    hoverBoost += (hoverBoostTarget - hoverBoost) * 0.045;

    camera.position.x = currentNDC.x * 0.65;
    camera.position.y = currentNDC.y * 0.45;
    camera.lookAt(0, 0, -2);

    if (planet) {
      planet.group.rotation.y = t * planet.spinSpeedY + currentNDC.x * 0.42;
      planet.group.rotation.x = Math.sin(t * 0.05) * planet.wobbleAmpX - currentNDC.y * 0.32;

      for (let i = 0; i < planet.rings.length; i++) {
        planet.rings[i].mesh.rotation.y = t * planet.rings[i].speed;
      }

      planet.wireMat.opacity = planet.baseWireOpacity + hoverBoost * 0.04;
      planet.shellMat.opacity = planet.baseShellOpacity + hoverBoost * 0.12;
    }

    dust.rotation.y = t * 0.008;
    cursorDirWorld.set(currentNDC.x * 0.85, currentNDC.y * 0.85, 1.1).normalize();

    updateShell(t);
    renderer.render(scene, camera);
  }

  animate();
}

try {
  initScene();
} catch (err) {
  console.warn('WebGL background unavailable:', err);
}
