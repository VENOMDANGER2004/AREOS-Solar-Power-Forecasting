// The AREOS sensor node as an interactive Babylon.js model: ESP32, sensors, relay and LEDs on a
// bench mat, wired as in the README. Pulses run along the wires from the sensors into the board
// and from the board out to the relay and LEDs. Click a part to select it.
//
// Deep imports keep the bundle to the parts of Babylon this scene uses.
import { Engine } from "@babylonjs/core/Engines/engine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera.js";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight.js";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight.js";
import { PointLight } from "@babylonjs/core/Lights/pointLight.js";
import { Vector3, Matrix } from "@babylonjs/core/Maths/math.vector.js";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color.js";
import { Viewport } from "@babylonjs/core/Maths/math.viewport.js";
import { Curve3, Path3D } from "@babylonjs/core/Maths/math.path.js";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder.js";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder.js";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder.js";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder.js";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture.js";
import { GlowLayer } from "@babylonjs/core/Layers/glowLayer.js";
import { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer.js";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents.js";
import "@babylonjs/core/Culling/ray.js"; // enables scene.pick

const C = (hex) => Color3.FromHexString(hex);

export function createCircuitScene(canvas, { lite = false, reducedMotion = false, onPick, onLabels } = {}) {
  const engine = new Engine(canvas, !lite, {
    preserveDrawingBuffer: false,
    stencil: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2));
  // Let the page scroll vertically on touch; horizontal drags still turn the model.
  canvas.style.touchAction = "pan-y";

  const scene = new Scene(engine);
  scene.clearColor = new Color4(0, 0, 0, 0);
  scene.skipPointerMovePicking = true;

  const camera = new ArcRotateCamera("cam", -Math.PI / 2 - 0.3, 0.86, 15.5, new Vector3(0, 0.6, 0.2), scene);
  camera.lowerRadiusLimit = 9;
  camera.upperRadiusLimit = 26;
  camera.lowerBetaLimit = 0.45;
  camera.upperBetaLimit = 1.28;
  camera.panningSensibility = 0;
  camera.angularSensibilityX = 1400;
  camera.angularSensibilityY = 1400;
  camera.inertia = 0.88;
  camera.minZ = 0.1;
  camera.inputs.removeByType("ArcRotateCameraMouseWheelInput");
  camera.attachControl(true);

  const hemi = new HemisphericLight("hemi", new Vector3(0.2, 1, -0.3), scene);
  hemi.intensity = 0.55;
  hemi.diffuse = C("#c9d4f2");
  hemi.groundColor = C("#1a1530");
  const key = new DirectionalLight("key", new Vector3(-0.5, -1, 0.6), scene);
  key.intensity = 0.9;
  key.diffuse = C("#ffd7a8");
  const rim = new PointLight("rim", new Vector3(6, 6, 7), scene);
  rim.intensity = 0.55;
  rim.diffuse = C("#6e92f0");

  const glow = new GlowLayer("glow", scene, { mainTextureRatio: lite ? 0.35 : 0.5, blurKernelSize: lite ? 24 : 40 });
  glow.intensity = 0.9;
  const highlight = new HighlightLayer("hl", scene, { mainTextureRatio: lite ? 0.5 : 1 });
  highlight.innerGlow = false;
  highlight.outerGlow = true;

  // ---- materials ----
  const mat = (name, hex, opts = {}) => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = C(hex);
    m.specularColor = C(opts.spec || "#222222");
    m.specularPower = opts.power || 32;
    if (opts.emissive) m.emissiveColor = C(opts.emissive);
    return m;
  };
  const M = {
    pcbBlack: mat("pcbBlack", "#14161c", { spec: "#333333" }),
    pcbRed: mat("pcbRed", "#a5262a", { spec: "#444444" }),
    pcbBlue: mat("pcbBlue", "#1f4fa8", { spec: "#444444" }),
    pcbGreen: mat("pcbGreen", "#1d5b3a", { spec: "#333333" }),
    silver: mat("silver", "#c7ccd4", { spec: "#ffffff", power: 64 }),
    gold: mat("gold", "#d6a645", { spec: "#fff2c0", power: 64 }),
    plastic: mat("plastic", "#1b1d22"),
    relayBlue: mat("relayBlue", "#2a66c9", { spec: "#7799cc" }),
    dhtBlue: mat("dhtBlue", "#3a8ad8", { spec: "#99bbee" }),
    terminal: mat("terminal", "#2b74c9"),
    ldr: mat("ldr", "#c4512f", { spec: "#ffaa88" }),
    lead: mat("lead", "#b9bec7", { spec: "#ffffff" }),
    alu: mat("alu", "#aeb4bf", { spec: "#ffffff", power: 48 }),
    usb: mat("usb", "#9aa1ad", { spec: "#ffffff" }),
    resistor: mat("resistor", "#d9c39a"),
    breadboard: mat("breadboard", "#e8e6df"),
  };

  // Bench mat with a faint grid.
  const matTex = new DynamicTexture("matTex", { width: 512, height: 512 }, scene, true);
  {
    const g = matTex.getContext();
    g.fillStyle = "#11162a";
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = "rgba(140,160,220,0.10)";
    g.lineWidth = 1;
    for (let i = 0; i <= 512; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 512);
      g.moveTo(0, i);
      g.lineTo(512, i);
      g.stroke();
    }
    matTex.update();
  }
  const benchMat = new StandardMaterial("bench", scene);
  benchMat.diffuseTexture = matTex;
  benchMat.specularColor = C("#111111");
  const bench = CreateGround("bench", { width: 18, height: 12 }, scene);
  bench.material = benchMat;
  bench.position.y = -0.01;
  bench.isPickable = false;

  // Solar cell texture for the panel.
  const cellTex = new DynamicTexture("cells", { width: 512, height: 340 }, scene, true);
  {
    const g = cellTex.getContext();
    g.fillStyle = "#b9c0cc";
    g.fillRect(0, 0, 512, 340);
    const cols = 6;
    const rows = 4;
    const cw = 512 / cols;
    const ch = 340 / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const grd = g.createLinearGradient(i * cw, j * ch, (i + 1) * cw, (j + 1) * ch);
        grd.addColorStop(0, "#1b3a86");
        grd.addColorStop(1, "#0c1a46");
        g.fillStyle = grd;
        g.fillRect(i * cw + 3, j * ch + 3, cw - 6, ch - 6);
        g.fillStyle = "rgba(210,220,235,0.5)";
        g.fillRect(i * cw + cw * 0.33, j * ch + 3, 2, ch - 6);
        g.fillRect(i * cw + cw * 0.66, j * ch + 3, 2, ch - 6);
      }
    }
    cellTex.update();
  }
  const cellMat = new StandardMaterial("cellMat", scene);
  cellMat.diffuseTexture = cellTex;
  cellMat.specularColor = C("#9fb4ff");
  cellMat.specularPower = 96;

  // ---- parts ----
  const parts = {};
  const part = (id, position) => {
    const node = new TransformNode(id, scene);
    node.position = position;
    parts[id] = { node, meshes: [], anchor: new Vector3(0, 1.2, 0) };
    return node;
  };
  const add = (id, mesh, material) => {
    mesh.parent = parts[id].node;
    mesh.material = material;
    mesh.metadata = { part: id };
    parts[id].meshes.push(mesh);
    return mesh;
  };

  // ESP32 DevKit: board, RF shield, antenna, USB, two 15-pin headers.
  const espPins = { top: [], bottom: [] };
  {
    part("esp32", new Vector3(0, 0, 0));
    const board = add("esp32", CreateBox("espBoard", { width: 5.4, height: 0.16, depth: 2.6 }, scene), M.pcbBlack);
    board.position.y = 0.55;
    const shield = add("esp32", CreateBox("shield", { width: 1.9, height: 0.28, depth: 1.75 }, scene), M.silver);
    shield.position.set(-1.35, 0.77, 0);
    const antenna = add("esp32", CreateBox("ant", { width: 0.7, height: 0.03, depth: 1.75 }, scene), M.gold);
    antenna.position.set(-2.62, 0.645, 0);
    const usb = add("esp32", CreateBox("usb", { width: 0.55, height: 0.26, depth: 0.75 }, scene), M.usb);
    usb.position.set(2.62, 0.74, 0);
    for (const side of [-1, 1]) {
      const strip = add("esp32", CreateBox("hdr", { width: 4.4, height: 0.5, depth: 0.22 }, scene), M.plastic);
      strip.position.set(0.25, 0.25, side * 1.12);
      for (let i = 0; i < 15; i++) {
        const x = -1.9 + i * 0.3;
        const pin = add("esp32", CreateBox("pin", { width: 0.06, height: 0.22, depth: 0.06 }, scene), M.gold);
        pin.position.set(x + 0.15, 0.74, side * 1.12);
        (side < 0 ? espPins.bottom : espPins.top).push(new Vector3(x + 0.15, 0.85, side * 1.12));
      }
    }
    parts.esp32.anchor = new Vector3(0, 1.4, 0);
  }

  // Solar panel on a stand behind the board.
  {
    const node = part("panel", new Vector3(-4.6, 0, 3.4));
    node.rotation.y = 0.25;
    const frame = add("panel", CreateBox("pframe", { width: 6.2, height: 0.14, depth: 4.2 }, scene), M.alu);
    frame.position.y = 2.1;
    frame.rotation.x = -0.62;
    const face = add("panel", CreateBox("pface", { width: 5.95, height: 0.02, depth: 3.95 }, scene), cellMat);
    face.position.set(0, 2.1 + Math.cos(0.62) * 0.08, -Math.sin(0.62) * 0.08);
    face.rotation.x = -0.62;
    for (const sx of [-2.6, 2.6]) {
      const leg = add("panel", CreateCylinder("leg", { height: 2.6, diameter: 0.1 }, scene), M.alu);
      leg.position.set(sx, 1.1, 1.0);
      leg.rotation.x = 0.35;
    }
    parts.panel.anchor = new Vector3(0, 3.6, 0);
  }

  // LDR on its divider.
  {
    part("ldr", new Vector3(-3.0, 0, -3.1));
    const base = add("ldr", CreateBox("ldrPcb", { width: 1.3, height: 0.1, depth: 0.9 }, scene), M.pcbBlack);
    base.position.y = 0.05;
    for (const dx of [-0.08, 0.08]) {
      const leg = add("ldr", CreateCylinder("ldrLeg", { height: 0.7, diameter: 0.035 }, scene), M.lead);
      leg.position.set(dx, 0.45, 0);
    }
    const head = add("ldr", CreateCylinder("ldrHead", { height: 0.12, diameter: 0.5 }, scene), M.ldr);
    head.position.y = 0.85;
    const r = add("ldr", CreateCylinder("r330", { height: 0.55, diameter: 0.14 }, scene), M.resistor);
    r.rotation.z = Math.PI / 2;
    r.position.set(0.35, 0.2, 0.25);
    parts.ldr.anchor = new Vector3(0, 1.4, 0);
  }

  // DHT11 module.
  {
    part("dht11", new Vector3(-0.9, 0, -3.3));
    const pcb = add("dht11", CreateBox("dhtPcb", { width: 1.4, height: 0.1, depth: 1.0 }, scene), M.pcbBlack);
    pcb.position.y = 0.05;
    const body = add("dht11", CreateBox("dhtBody", { width: 1.0, height: 1.3, depth: 0.45 }, scene), M.dhtBlue);
    body.position.set(0, 0.75, 0);
    parts.dht11.anchor = new Vector3(0, 1.8, 0);
  }

  // Voltage divider: two resistors on a strip.
  {
    part("divider", new Vector3(1.2, 0, -3.2));
    const strip = add("divider", CreateBox("bb1", { width: 1.8, height: 0.16, depth: 0.9 }, scene), M.breadboard);
    strip.position.y = 0.08;
    [-0.25, 0.25].forEach((dz, i) => {
      const r = add("divider", CreateCylinder("rdiv" + i, { height: 0.75, diameter: 0.17 }, scene), M.resistor);
      r.rotation.z = Math.PI / 2;
      r.position.set(0, 0.32, dz);
    });
    parts.divider.anchor = new Vector3(0, 1.2, 0);
  }

  // ACS712 current sensor.
  {
    part("acs712", new Vector3(3.7, 0, -2.8));
    const pcb = add("acs712", CreateBox("acsPcb", { width: 1.9, height: 0.1, depth: 1.1 }, scene), M.pcbRed);
    pcb.position.y = 0.05;
    const ic = add("acs712", CreateBox("acsIc", { width: 0.45, height: 0.14, depth: 0.35 }, scene), M.plastic);
    ic.position.set(0.15, 0.17, 0);
    const term = add("acs712", CreateBox("acsTerm", { width: 0.55, height: 0.5, depth: 0.9 }, scene), M.terminal);
    term.position.set(-0.6, 0.35, 0);
    parts.acs712.anchor = new Vector3(0, 1.2, 0);
  }

  // Relay module.
  {
    part("relay", new Vector3(4.9, 0, 1.4));
    const pcb = add("relay", CreateBox("relPcb", { width: 2.3, height: 0.1, depth: 1.5 }, scene), M.pcbBlue);
    pcb.position.y = 0.05;
    const cube = add("relay", CreateBox("relCube", { width: 1.1, height: 0.95, depth: 0.95 }, scene), M.relayBlue);
    cube.position.set(0.1, 0.57, 0);
    const term = add("relay", CreateBox("relTerm", { width: 0.45, height: 0.5, depth: 1.1 }, scene), M.terminal);
    term.position.set(-0.85, 0.35, 0);
    parts.relay.anchor = new Vector3(0, 1.6, 0);
  }

  // Three decision LEDs on a strip.
  const ledColors = ["#ff4b3e", "#ffb020", "#37d67a"];
  const ledMats = ledColors.map((hex, i) => {
    const m = new StandardMaterial("led" + i, scene);
    m.diffuseColor = C(hex).scale(0.35);
    m.emissiveColor = C(hex).scale(0.15);
    m.specularColor = C("#ffffff");
    m.alpha = 0.95;
    return m;
  });
  {
    part("leds", new Vector3(2.2, 0, 3.1));
    const strip = add("leds", CreateBox("bb2", { width: 2.2, height: 0.16, depth: 0.9 }, scene), M.breadboard);
    strip.position.y = 0.08;
    ledMats.forEach((m, i) => {
      const x = -0.6 + i * 0.6;
      const body = add("leds", CreateCylinder("ledBody" + i, { height: 0.32, diameter: 0.26 }, scene), m);
      body.position.set(x, 0.42, 0);
      const cap = add("leds", CreateSphere("ledCap" + i, { diameter: 0.26, segments: 12 }, scene), m);
      cap.position.set(x, 0.58, 0);
    });
    parts.leds.anchor = new Vector3(0, 1.3, 0);
  }

  // ---- wires ----
  const wireMats = {};
  const wireMat = (hex) => {
    if (!wireMats[hex]) {
      const m = new StandardMaterial("w" + hex, scene);
      m.diffuseColor = C(hex);
      m.specularColor = C("#555555");
      wireMats[hex] = m;
    }
    return wireMats[hex];
  };
  const world = (id, local) => parts[id].node.position.add(local);
  const wires = [];
  const wire = (from, to, hex, dir, id) => {
    const lift = 1.1 + Math.random() * 0.5;
    const c1 = from.add(new Vector3(0, lift, 0));
    const c2 = to.add(new Vector3(0, lift, 0));
    const pts = Curve3.CreateCubicBezier(from, c1, c2, to, 36).getPoints();
    const tube = CreateTube("wire", { path: pts, radius: 0.045, tessellation: 8, cap: 0 }, scene);
    tube.material = wireMat(hex);
    tube.isPickable = false;
    wires.push({ path: new Path3D(pts), dir, id, hex });
  };
  // Header pins: index along the row (0..14). Top row faces the back (z > 0).
  const pinTop = (i) => espPins.top[i];
  const pinBot = (i) => espPins.bottom[i];
  wire(world("ldr", new Vector3(0, 0.12, -0.2)), pinBot(2), "#f4a23c", "in", "ldr");
  wire(world("dht11", new Vector3(0.3, 0.12, 0.3)), pinBot(5), "#6e92f0", "in", "dht11");
  wire(world("divider", new Vector3(0.6, 0.18, 0)), pinBot(3), "#b9a4e8", "in", "divider");
  wire(world("acs712", new Vector3(0.7, 0.12, 0.3)), pinBot(4), "#e7e2d6", "in", "acs712");
  wire(world("panel", new Vector3(2.3, 0.9, 0.9)), world("acs712", new Vector3(-0.6, 0.6, 0)), "#d8433b", "in", "panel");
  wire(world("panel", new Vector3(1.6, 0.9, 1.1)), world("divider", new Vector3(-0.7, 0.18, 0)), "#d8433b", "in", "panel");
  wire(pinTop(8), world("relay", new Vector3(0.9, 0.12, -0.4)), "#4cc38a", "out", "relay");
  wire(pinTop(10), world("leds", new Vector3(0.6, 0.2, -0.3)), "#4cc38a", "out", "leds");
  wire(pinTop(11), world("leds", new Vector3(0, 0.2, -0.3)), "#f0b429", "out", "leds");
  wire(pinTop(12), world("leds", new Vector3(-0.6, 0.2, -0.3)), "#e5534b", "out", "leds");
  wire(pinTop(1), world("dht11", new Vector3(-0.4, 0.12, 0.35)), "#d8433b", "out", "power");
  wire(pinTop(14), world("relay", new Vector3(0.9, 0.12, 0.4)), "#2b2b30", "out", "power");

  // Pulses travelling along signal wires.
  const pulseMat = new StandardMaterial("pulse", scene);
  pulseMat.emissiveColor = C("#ffd59a");
  pulseMat.disableLighting = true;
  const pulses = wires
    .filter((w) => w.id !== "power")
    .flatMap((w, wi) =>
      [0, 0.5].map((offset) => {
        const s = CreateSphere("pulse", { diameter: 0.13, segments: 6 }, scene);
        s.material = pulseMat;
        s.isPickable = false;
        return { mesh: s, wire: w, t: (offset + wi * 0.17) % 1 };
      })
    );

  // ---- selection, picking, labels ----
  let selected = null;
  const targetGoal = camera.target.clone();
  let radiusGoal = camera.radius;
  let lastInteraction = performance.now();

  function select(id) {
    highlight.removeAllMeshes();
    selected = id && parts[id] ? id : null;
    if (selected) {
      parts[selected].meshes.forEach((m) => highlight.addMesh(m, C("#f4a23c")));
      targetGoal.copyFrom(parts[selected].node.position.add(new Vector3(0, 0.6, 0)));
      radiusGoal = 11;
    } else {
      targetGoal.set(0, 0.6, 0.2);
      radiusGoal = 15.5;
    }
    if (!running) renderOnce();
  }

  scene.onPointerObservable.add((info) => {
    if (info.type === PointerEventTypes.POINTERDOWN) lastInteraction = performance.now();
    if (info.type !== PointerEventTypes.POINTERTAP) return;
    const hit = info.pickInfo?.hit ? info.pickInfo.pickedMesh : null;
    const id = hit?.metadata?.part ?? null;
    select(id);
    onPick?.(id);
  });

  let decision = 2;
  function applyDecision() {
    ledMats.forEach((m, i) => {
      const on = i === decision;
      m.emissiveColor = C(ledColors[i]).scale(on ? 1.25 : 0.08);
    });
  }
  applyDecision();

  const labelIds = Object.keys(parts);
  const tmp = new Vector3();
  function emitLabels() {
    if (!onLabels) return;
    const w = engine.getRenderWidth();
    const h = engine.getRenderHeight();
    const scale = engine.getHardwareScalingLevel();
    const vm = scene.getTransformMatrix();
    const vp = new Viewport(0, 0, w, h);
    const out = labelIds.map((id) => {
      const p = parts[id];
      p.node.position.addToRef(p.anchor, tmp);
      const s = Vector3.Project(tmp, Matrix.IdentityReadOnly, vm, vp);
      return { id, x: s.x * scale, y: s.y * scale, visible: s.z > 0 && s.z < 1 };
    });
    onLabels(out);
  }

  // ---- loop ----
  let running = false;
  let elapsed = 0;
  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.05, engine.getDeltaTime() / 1000);
    elapsed += dt;
    const k = 1 - Math.exp(-dt * 4);
    camera.target = Vector3.Lerp(camera.target, targetGoal, k);
    camera.radius += (radiusGoal - camera.radius) * k;
    if (!reducedMotion && !selected && performance.now() - lastInteraction > 3500) {
      camera.alpha = -Math.PI / 2 - 0.3 + Math.sin(elapsed * 0.12) * 0.3;
    }
    if (!reducedMotion) {
      for (const p of pulses) {
        p.t = (p.t + dt * 0.32) % 1;
        const u = p.wire.dir === "in" ? p.t : 1 - p.t;
        p.mesh.position.copyFrom(p.wire.path.getPointAt(u));
        const fade = Math.sin(p.t * Math.PI);
        p.mesh.scaling.setAll(0.4 + fade * 0.8);
      }
    } else {
      pulses.forEach((p) => p.mesh.setEnabled(false));
    }
  });
  scene.onAfterRenderObservable.add(emitLabels);

  function renderOnce() {
    scene.render();
  }

  function setRunning(on) {
    if (on === running) return;
    running = on;
    if (on) engine.runRenderLoop(() => scene.render());
    else engine.stopRenderLoop();
  }

  const onResize = () => {
    engine.resize();
    if (!running) renderOnce();
  };
  const ro = new ResizeObserver(onResize);
  ro.observe(canvas);

  return {
    ready: () => scene.whenReadyAsync(),
    select,
    setDecision(code) {
      if (code === decision) return;
      decision = code;
      applyDecision();
    },
    setRunning,
    dispose() {
      ro.disconnect();
      engine.stopRenderLoop();
      scene.dispose();
      engine.dispose();
    },
  };
}
