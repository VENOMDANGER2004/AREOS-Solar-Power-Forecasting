// One day at a solar plant, rendered with Three.js.
// The page scroll sets the time of day; real held-out irradiance from that 15-minute slot sets how
// strong the sun is, so a passing cloud in the data dims the light here too.
//
// Rendering is on demand: a frame is drawn when the time changes, the camera is still easing,
// or the opening shot is on screen. Nothing runs while the tab is hidden.
import * as THREE from "three";

const SUNRISE = 340; // minutes after midnight, mid-June
const SUNSET = 1145;

// Sky palette through the day (sRGB). [minutes, zenith, horizon, glow, stars]
const SKY = [
  [240, "#04060f", "#0c1129", "#1c1838", 1],
  [315, "#070b1c", "#1a1d40", "#3c2a55", 0.9],
  [345, "#0f1736", "#4a3562", "#e0704a", 0.55],
  [375, "#1d2f63", "#cf8566", "#ff9a52", 0.1],
  [420, "#2a4d94", "#e3b08c", "#ffc27a", 0],
  [540, "#2f63b8", "#a9c6e6", "#ffe2b0", 0],
  [735, "#2c6dcf", "#cddff2", "#fff2d6", 0],
  [900, "#2b5fb6", "#bcd2ea", "#ffe0b0", 0],
  [1035, "#2a4a8c", "#e6ae7c", "#ff9a4a", 0],
  [1110, "#1b2552", "#d46e4c", "#ff6a3a", 0.05],
  [1160, "#0c1230", "#47304f", "#a04a4a", 0.5],
  [1215, "#060918", "#141a3a", "#2a1f44", 1],
];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;

const skyFragment = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uStars;
  uniform float uGlowAmt;
  uniform float uCloud;
  varying vec3 vDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.42));
    col = mix(col, uHorizon * 0.55, smoothstep(0.0, -0.08, d.y));

    vec3 hd = normalize(vec3(d.x, 0.0, d.z) + 1e-5);
    vec3 hs = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + 1e-5);
    float az = max(dot(hd, hs), 0.0);
    col += uGlow * uGlowAmt * pow(az, 5.0) * exp(-h * 5.0);

    float sd = max(dot(d, normalize(uSunDir)), 0.0);
    float visible = smoothstep(-0.04, 0.02, uSunDir.y) * (1.0 - uCloud * 0.75);
    col += uSunColor * visible * (pow(sd, 1400.0) * 14.0 + pow(sd, 90.0) * 0.45 + pow(sd, 10.0) * 0.1);

    float s = hash(floor(d * 280.0));
    col += vec3(smoothstep(0.9972, 1.0, s) * uStars * smoothstep(0.04, 0.3, d.y));

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function cellTexture(maxAniso) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#9aa2b4";
  g.fillRect(0, 0, c.width, c.height);
  const cols = 6;
  const rows = 12;
  const pad = 3;
  const cw = (c.width - pad) / cols;
  const ch = (c.height - pad) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = pad + i * cw;
      const y = pad + j * ch;
      const grd = g.createLinearGradient(x, y, x + cw, y + ch);
      grd.addColorStop(0, "#16306f");
      grd.addColorStop(1, "#0a163d");
      g.fillStyle = grd;
      g.fillRect(x, y, cw - pad, ch - pad);
      g.fillStyle = "rgba(190,200,220,0.35)";
      g.fillRect(x + cw * 0.33, y, 1, ch - pad);
      g.fillRect(x + cw * 0.66, y, 1, ch - pad);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function hillsGeometry(radius, segments) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const hgt =
      8 +
      9 * Math.max(0, Math.sin(a * 3.0 + 1.1)) +
      5 * Math.sin(a * 7.0 + 0.4) +
      3 * Math.sin(a * 17.0 + 2.0);
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    positions.push(x, -2, z, x, Math.max(3, hgt), z);
    if (i < segments) {
      const k = i * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createDayScene(canvas, { lite = false, reducedMotion = false } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !lite,
    alpha: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const maxDpr = lite ? 1.25 : 1.75;
  let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.setPixelRatio(dpr);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x1a1d40, 30, 235);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 1200);

  // Sky dome, shared with a small scene used to build reflections for the glass.
  const skyUniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, -0.1, -1) },
    uSunColor: { value: new THREE.Color("#ffd9a6") },
    uStars: { value: 1 },
    uGlowAmt: { value: 1 },
    uCloud: { value: 0 },
  };
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyGeometry = new THREE.SphereGeometry(800, 48, 24);
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(skyGeometry, skyMaterial));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envCache = new Map();

  // Lights
  const hemi = new THREE.HemisphereLight(0x8fa8d8, 0x2a221c, 0.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b8, 1);
  sun.castShadow = !lite;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34;
  sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 160;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.5;
  scene.add(sun);
  scene.add(sun.target);

  // Ground and horizon
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x3a342e, roughness: 1, metalness: 0 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = !lite;
  scene.add(ground);

  const hillsMat = new THREE.MeshStandardMaterial({ color: 0x2b2a33, roughness: 1 });
  const hills = new THREE.Mesh(hillsGeometry(205, 160), hillsMat);
  scene.add(hills);

  // Single-axis trackers: rows run north-south (along z) and tilt east to west with the sun.
  const rows = lite ? 7 : 11;
  const perRow = lite ? 12 : 18;
  const rowGap = 4.6;
  const panelLen = 2.05;
  const panelWid = 1.15;
  const pivotY = 1.45;
  const count = rows * perRow;

  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const cells = cellTexture(anisotropy);
  const glass = new THREE.MeshPhysicalMaterial({
    map: cells,
    roughness: 0.32,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 0.75,
  });
  const alu = new THREE.MeshStandardMaterial({ color: 0xa9b0bd, metalness: 0.75, roughness: 0.38 });
  const backsheet = new THREE.MeshStandardMaterial({ color: 0xc4c8d0, roughness: 0.75 });
  // Box faces: +x, -x, +y (cells), -y (back), +z, -z
  const panelGeo = new THREE.BoxGeometry(panelWid, 0.045, panelLen);
  const panels = new THREE.InstancedMesh(panelGeo, [alu, alu, glass, backsheet, alu, alu], count);
  panels.castShadow = !lite;
  panels.receiveShadow = false;
  scene.add(panels);

  const rowXs = [];
  for (let r = 0; r < rows; r++) rowXs.push((r - (rows - 1) / 2) * rowGap);
  const zStart = 6;
  const panelZ = (i) => zStart - i * (panelLen + 0.08);

  const tubeGeo = new THREE.CylinderGeometry(0.06, 0.06, perRow * (panelLen + 0.08), 8);
  tubeGeo.rotateX(Math.PI / 2);
  const tubes = new THREE.InstancedMesh(tubeGeo, alu, rows);
  const postGeo = new THREE.BoxGeometry(0.12, pivotY, 0.12);
  postGeo.translate(0, pivotY / 2, 0);
  const postsPerRow = Math.ceil(perRow / 3);
  const posts = new THREE.InstancedMesh(postGeo, alu, rows * postsPerRow);
  const m4 = new THREE.Matrix4();
  const zMid = (panelZ(0) + panelZ(perRow - 1)) / 2;
  rowXs.forEach((x, r) => {
    tubes.setMatrixAt(r, m4.makeTranslation(x, pivotY - 0.08, zMid));
    for (let p = 0; p < postsPerRow; p++) {
      posts.setMatrixAt(r * postsPerRow + p, m4.makeTranslation(x, 0, panelZ(p * 3 + 1)));
    }
  });
  posts.castShadow = !lite;
  scene.add(tubes, posts);

  const q = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  let lastTilt = null;
  function setTilt(tilt) {
    if (lastTilt !== null && Math.abs(tilt - lastTilt) < 0.002) return;
    lastTilt = tilt;
    q.setFromAxisAngle(zAxis, tilt);
    let k = 0;
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < perRow; i++) {
        pos.set(rowXs[r], pivotY, panelZ(i));
        m4.compose(pos, q, one);
        panels.setMatrixAt(k++, m4);
      }
    }
    panels.instanceMatrix.needsUpdate = true;
  }

  // The sensor mast at the end of the camera's aisle: enclosure, light sensor and decision LEDs.
  const mast = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x30343e, metalness: 0.6, roughness: 0.5 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.2, 10), darkMetal);
  pole.position.y = 1.1;
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.3, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.6 })
  );
  box.position.set(0, 1.55, 0.08);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0.6, thickness: 0.05 })
  );
  dome.position.set(0, 2.22, 0);
  const ledColors = [0xff4b3e, 0xffb020, 0x37d67a];
  const leds = ledColors.map((c, i) => {
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 12, 8),
      new THREE.MeshBasicMaterial({ color: c, toneMapped: false })
    );
    led.position.set(-0.1 + i * 0.1, 1.5, 0.165);
    return led;
  });
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.3, "rgba(255,255,255,0.35)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const ledGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    })
  );
  ledGlow.scale.set(0.5, 0.5, 1);
  mast.add(pole, box, dome, ...leds, ledGlow);
  mast.position.set(rowXs[Math.floor(rows / 2)] + rowGap / 2 + 0.6, 0, 3.2);
  mast.rotation.y = -0.35;
  scene.add(mast);

  // Dust caught in low sun.
  const dustCount = lite ? 160 : 420;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSeed = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 30;
    dustPos[i * 3 + 1] = Math.random() * 7 + 0.3;
    dustPos[i * 3 + 2] = -Math.random() * 40 + 8;
    dustSeed[i] = Math.random() * 100;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute("seed", new THREE.BufferAttribute(dustSeed, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color("#ffd2a0") },
      uScale: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float uTime;
      uniform float uScale;
      varying float vTw;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.11 + seed) * 0.9;
        p.y += sin(uTime * 0.07 + seed * 1.7) * 0.5;
        p.z += cos(uTime * 0.09 + seed * 0.6) * 0.7;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * (18.0 / -mv.z);
        vTw = 0.55 + 0.45 * sin(uTime * 0.8 + seed * 3.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vTw;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * uOpacity * vTw;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  // ----- state -----
  const tmpA = new THREE.Color();
  const tmpB = new THREE.Color();
  const sunDir = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const camPosTarget = new THREE.Vector3();
  const camLookTarget = new THREE.Vector3();
  let minutes = 315;
  let irr = 0;
  let decision = 0;
  let width = 0;
  let height = 0;
  let raf = 0;
  let continuous = false;
  let visible = !document.hidden;
  let disposed = false;
  let elapsed = 0;
  let lastT = 0;
  const frameTimes = [];
  let envKey = null;
  let firstFrame = true;
  let onFirstFrame = null;

  function mixHex(out, a, b, t) {
    tmpA.set(a);
    tmpB.set(b);
    return out.copy(tmpA).lerp(tmpB, t);
  }

  function skyAt(m) {
    let i = 0;
    while (i < SKY.length - 2 && m > SKY[i + 1][0]) i++;
    const a = SKY[i];
    const b = SKY[i + 1];
    const t = smooth(clamp01((m - a[0]) / (b[0] - a[0])));
    mixHex(skyUniforms.uZenith.value, a[1], b[1], t);
    mixHex(skyUniforms.uHorizon.value, a[2], b[2], t);
    mixHex(skyUniforms.uGlow.value, a[3], b[3], t);
    skyUniforms.uStars.value = lerp(a[4], b[4], t);
  }

  function sunAt(m) {
    const phase = (m - SUNRISE) / (SUNSET - SUNRISE);
    // June path in the tropics: rises east-north-east, passes just north of overhead, sets west-north-west.
    const elev = Math.sin(clamp01(phase) * Math.PI) * 1.43 - 0.05 + Math.min(0, phase) * 0.6 + Math.min(0, 1 - phase) * 0.6;
    // Azimuth from north, compressed toward the camera's view so the sun is in frame at both ends of the day.
    const az = THREE.MathUtils.degToRad(38 - phase * 76);
    sunDir.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev));
    return { elev, phase, az };
  }

  function updateEnv() {
    const key = Math.round(minutes / 30);
    if (key === envKey) return;
    envKey = key;
    let target = envCache.get(key);
    if (!target) {
      target = pmrem.fromScene(envScene, 0.02, 0.1, 1000);
      envCache.set(key, target);
    }
    scene.environment = target.texture;
  }

  function apply() {
    skyAt(minutes);
    const { elev, phase, az } = sunAt(minutes);
    skyUniforms.uSunDir.value.copy(sunDir);

    const day = clamp01((elev + 0.08) / 0.45);
    const golden = clamp01(1 - Math.abs(elev - 0.12) / 0.3) * (elev > -0.05 ? 1 : 0);
    const clearSky = Math.max(0.05, Math.sin(Math.max(elev, 0)) * 1.08);
    const cloud = elev > 0.2 ? clamp01(1 - irr / clearSky) : 0;
    skyUniforms.uCloud.value = cloud;
    skyUniforms.uGlowAmt.value = 0.35 + golden * 0.9;
    mixHex(skyUniforms.uSunColor.value, "#ff8a3c", "#fff4e0", clamp01(elev / 0.6));

    // Directional light follows the measured irradiance; hemisphere light follows the sky.
    sun.color.copy(skyUniforms.uSunColor.value);
    const measured = Math.max(irr, elev > 0 ? 0.02 : 0);
    sun.intensity = elev > -0.03 ? 0.25 + measured * 3.4 : 0;
    sun.position.copy(sunDir).multiplyScalar(80).add(camLook);
    sun.target.position.copy(camLook);
    hemi.color.copy(skyUniforms.uZenith.value).lerp(skyUniforms.uHorizon.value, 0.35);
    hemi.intensity = 0.18 + day * 1.05 * (1 - cloud * 0.3);
    scene.fog.color.copy(skyUniforms.uHorizon.value);
    renderer.toneMappingExposure = lerp(0.95, 1.05, day);

    // Trackers tilt toward the sun around their north-south axis, limited to ±55°.
    const tilt = THREE.MathUtils.clamp(-Math.atan2(sunDir.x, Math.max(sunDir.y, 0.05)), -0.96, 0.96);
    setTilt(elev > -0.06 ? tilt : 0);

    // LEDs on the mast show the decision for this slot.
    leds.forEach((led, i) => {
      led.material.color.setHex(ledColors[i]).multiplyScalar(i === decision ? 1.6 : 0.12);
    });
    ledGlow.position.copy(leds[decision].position);
    ledGlow.material.color.setHex(ledColors[decision]);
    ledGlow.material.opacity = lerp(0.9, 0.35, day);

    dustMat.uniforms.uOpacity.value = reducedMotion ? 0 : golden * 0.55 + day * 0.06;
    dustMat.uniforms.uColor.value.copy(skyUniforms.uSunColor.value);

    // Camera: low in the aisle before sunrise, rising and drifting toward the sun as the day goes on.
    const rise = smooth(clamp01((minutes - 315) / 120));
    const late = smooth(clamp01((minutes - 1020) / 160));
    const aisleX = rowXs[Math.floor(rows / 2)] + rowGap / 2;
    const portrait = camera.aspect < 0.8;
    const follow = lerp(portrait ? 0.85 : 0.62, 0.12, day);
    const yaw = THREE.MathUtils.clamp(az * follow, -0.7, 0.7);
    camPosTarget.set(
      aisleX + Math.sin(yaw) * 3,
      lerp(1.7, 5.6, rise) - late * 2.2,
      lerp(13, 15.5, rise) + late * 2
    );
    const pitchY = (lerp(2.7, 0.2, rise) + late * 1.4) * (portrait ? 0.55 : 1);
    camLookTarget.set(
      camPosTarget.x + Math.sin(yaw) * 40,
      camPosTarget.y + pitchY - camPosTarget.y * 0.55,
      camPosTarget.z - Math.cos(yaw) * 40
    );
    if (Number.isFinite(phase)) updateEnv();
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w === width && Math.abs(h - height) < 120 && height !== 0) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Portrait screens get a wider lens so the rows stay in frame.
    camera.fov = camera.aspect < 0.8 ? 58 : camera.aspect < 1.2 ? 48 : 38;
    camera.updateProjectionMatrix();
    dustMat.uniforms.uScale.value = h * dpr * 0.0045;
    invalidate();
  }

  function render() {
    if (firstFrame) {
      camPos.copy(camPosTarget);
      camLook.copy(camLookTarget);
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    renderer.render(scene, camera);
    if (firstFrame) {
      firstFrame = false;
      onFirstFrame?.();
    }
  }

  function loop(t) {
    raf = 0;
    if (disposed || !visible) return;
    const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0.016;
    lastT = t;
    elapsed += dt;

    // Ease the camera toward its target (a damped follow, frame-rate independent).
    const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 3.2);
    camPos.lerp(camPosTarget, k);
    camLook.lerp(camLookTarget, k);
    if (continuous && !reducedMotion) {
      camPos.y += Math.sin(elapsed * 0.35) * 0.004;
      camLook.x += Math.sin(elapsed * 0.21) * 0.004;
    }
    dustMat.uniforms.uTime.value = elapsed;
    render();

    if (continuous) {
      frameTimes.push(dt);
      if (frameTimes.length >= 45) {
        const sorted = [...frameTimes].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        frameTimes.length = 0;
        if (median > 0.026 && dpr > 0.8) {
          dpr = Math.max(0.75, dpr - 0.25);
          renderer.setPixelRatio(dpr);
          renderer.setSize(width, height, false);
        }
      }
    }

    const moving = camPos.distanceToSquared(camPosTarget) > 1e-5 || camLook.distanceToSquared(camLookTarget) > 1e-5;
    if (continuous || moving) {
      raf = requestAnimationFrame(loop);
    } else {
      lastT = 0;
    }
  }

  function invalidate() {
    if (!raf && !disposed && visible) raf = requestAnimationFrame(loop);
  }

  const onVisibility = () => {
    visible = !document.hidden;
    if (visible) {
      lastT = 0;
      invalidate();
    } else if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  let resizeTimer = 0;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  };
  window.addEventListener("resize", onResize);

  resize();
  apply();
  setTilt(0);

  return {
    /** minutes: time of day; slot: { irr, decision } from the held-out data. */
    setTime(m, slot) {
      minutes = m;
      irr = slot?.irr ?? 0;
      decision = slot?.decision ?? 0;
      apply();
      invalidate();
    },
    /** Continuous rendering (camera drift, dust) only while the opening shot is on screen. */
    setContinuous(on) {
      continuous = on && !reducedMotion;
      frameTimes.length = 0;
      invalidate();
    },
    onFirstFrame(fn) {
      onFirstFrame = fn;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(resizeTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onResize);
      envCache.forEach((t) => t.dispose());
      pmrem.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        mats.forEach((mat) => mat.dispose());
      });
      cells.dispose();
      glowTex.dispose();
      renderer.dispose();
    },
  };
}
