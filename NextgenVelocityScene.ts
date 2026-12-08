import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  applyDistanceScore,
  applyHazardCollision,
  applyOrbPickup,
  checkHazardOverlap,
  checkOrbOverlap,
  createInitialVelocityState,
  laneToX,
  phaseToDatasetState,
  queueLaneShift,
  stepPlayerJump,
  triggerJump,
  type HazardKind,
  type LaneIndex,
  type NeonVelocityState,
} from './neonVelocityLogic.ts';
import { velocitySfx } from './soundFx.ts';

interface PooledHazard {
  group: THREE.Group;
  gatePart: THREE.Group;
  dronePart: THREE.Group;
  droneRing: THREE.Mesh;
  active: boolean;
  kind: HazardKind;
  lane: LaneIndex;
  z: number;
}

interface PooledOrb {
  mesh: THREE.Mesh;
  active: boolean;
  lane: LaneIndex;
  y: number;
  z: number;
  phaseOffset: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

// Pre-allocated math helpers (zero per-frame GC allocations)
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createHighwayTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Deep asphalt carbon deck
  ctx.fillStyle = '#090e20';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle longitudinal brushed grid lines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 2;
  for (let x = 32; x < 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Horizontal distance chevrons / expansion joints
  ctx.strokeStyle = 'rgba(139, 92, 246, 0.22)';
  ctx.lineWidth = 3;
  for (let y = 0; y < 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Brighter lane divider strips (3 lanes)
  ctx.fillStyle = 'rgba(34, 211, 238, 0.65)';
  ctx.fillRect(170, 12, 5, 34);
  ctx.fillRect(170, 140, 5, 34);
  ctx.fillRect(170, 268, 5, 34);
  ctx.fillRect(170, 396, 5, 34);

  ctx.fillRect(337, 12, 5, 34);
  ctx.fillRect(337, 140, 5, 34);
  ctx.fillRect(337, 268, 5, 34);
  ctx.fillRect(337, 396, 5, 34);

  // Outer shoulder glow lines
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(10, 0, 8, 512);
  ctx.fillStyle = '#a855f7';
  ctx.fillRect(494, 0, 8, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 16);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(2, 6, 20, 0.85)');
  grad.addColorStop(0.55, 'rgba(6, 12, 32, 0.42)');
  grad.addColorStop(1, 'rgba(6, 12, 32, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export class NextgenVelocityScene {
  private container: HTMLElement;
  private onHudChange: (state: NeonVelocityState) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRT: THREE.WebGLRenderTarget;

  private trackTexture: THREE.CanvasTexture;
  private shadowTexture: THREE.CanvasTexture;

  private playerGroup: THREE.Group;
  private hullMat: THREE.MeshStandardMaterial;
  private thrusterLeft: THREE.Mesh;
  private thrusterRight: THREE.Mesh;
  private contactShadow: THREE.Mesh;

  private pylons: THREE.Group[] = [];
  private hazards: PooledHazard[] = [];
  private orbs: PooledOrb[] = [];
  private sparks: SparkParticle[] = [];
  private sparkMesh: THREE.InstancedMesh;

  private state: NeonVelocityState;
  private spawnZ = -48;
  private lastHudPushAt = 0;
  private lastPushedScore = -1;
  private lastPushedPhase = '';
  private lastPushedShields = -1;
  private lastPushedOrbs = -1;
  private lastPushedCombo = -1;

  private lastFrameTs = 0;
  private elapsed = 0;
  private frameId = 0;
  private timerId = 0;
  private disposed = false;

  private heldLeft = false;
  private heldRight = false;

  constructor(
    container: HTMLElement,
    bestScore: number,
    autostart: boolean,
    onHudChange: (state: NeonVelocityState) => void
  ) {
    this.container = container;
    this.onHudChange = onHudChange;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.state = createInitialVelocityState(bestScore, autostart ? 'PLAYING' : 'TITLE');

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050816);
    this.scene.fog = new THREE.FogExp2(0x050816, 0.0135);

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 220);
    this.camera.position.set(0, 4.4, 9.2);
    this.camera.lookAt(0, 1.0, -14);

    // Mandatory studio environment reflections (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Warm/Cool Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x5eead4, 0x0b1026, 0.95);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(10, 18, 12);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 1.3);
    rimLight.position.set(-10, 8, -22);
    this.scene.add(rimLight);

    // Track Deck + Outer Horizon Floor
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.trackTexture = createHighwayTexture(maxAniso);
    const trackGeo = new THREE.PlaneGeometry(11.4, 170);
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.trackTexture,
      roughness: 0.38,
      metalness: 0.45,
    });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.rotation.x = -Math.PI / 2;
    trackMesh.position.set(0, 0, -68);
    trackMesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(trackMesh);

    const groundVoidGeo = new THREE.PlaneGeometry(240, 240);
    const groundVoidMat = new THREE.MeshStandardMaterial({
      color: 0x060919,
      roughness: 0.92,
      metalness: 0.08,
    });
    const groundVoid = new THREE.Mesh(groundVoidGeo, groundVoidMat);
    groundVoid.rotation.x = -Math.PI / 2;
    groundVoid.position.set(0, -0.04, -70);
    this.scene.add(groundVoid);

    // Distant Starfield (InstancedMesh)
    this.buildStarfield();

    // Roadside Neon Pylons
    this.buildRoadsidePylons();

    // Composite 7-Part Hovercraft + Grounded Contact Shadow
    this.shadowTexture = createContactShadowTexture();
    const built = this.buildHovercraft();
    this.playerGroup = built.group;
    this.hullMat = built.hullMat;
    this.thrusterLeft = built.thrusterLeft;
    this.thrusterRight = built.thrusterRight;
    this.contactShadow = built.contactShadow;
    this.scene.add(this.playerGroup);
    this.scene.add(this.contactShadow);

    // Pooled Hazards & Orbs
    this.initPools();

    // Pooled Spark Particles (InstancedMesh)
    const sparkGeo = new THREE.OctahedronGeometry(0.14, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, 48);
    this.sparkMesh.frustumCulled = false;
    for (let i = 0; i < 48; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
      });
      _mat4.makeScale(0, 0, 0);
      this.sparkMesh.setMatrixAt(i, _mat4);
      _color.setHex(0x22d3ee);
      this.sparkMesh.setColorAt(i, _color);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.sparkMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    if (autostart) {
      this.resetWavePopulation();
    }

    this.syncBodyDataset();
    this.onHudChange({ ...this.state });

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.lastFrameTs = performance.now();
    this.scheduleNextFrame();
  }

  private buildStarfield() {
    const count = 90;
    const starGeo = new THREE.OctahedronGeometry(0.22, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xcffafe });
    const stars = new THREE.InstancedMesh(starGeo, starMat, count);
    stars.frustumCulled = false;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const sx = side * (16 + ((i * 19) % 68));
      const sy = 5 + ((i * 13) % 34);
      const sz = -20 - ((i * 29) % 130);
      const s = 0.6 + (i % 5) * 0.22;
      _pos.set(sx, sy, sz);
      _quat.identity();
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      stars.setMatrixAt(i, _mat4);
      _color.setHex(i % 3 === 0 ? 0xa78bfa : i % 2 === 0 ? 0x22d3ee : 0xe0f2fe);
      stars.setColorAt(i, _color);
    }
    stars.instanceMatrix.needsUpdate = true;
    if (stars.instanceColor) stars.instanceColor.needsUpdate = true;
    this.scene.add(stars);
  }

  private buildRoadsidePylons() {
    const postGeo = new THREE.BoxGeometry(0.32, 3.6, 0.32);
    const capGeo = new THREE.BoxGeometry(0.46, 0.42, 0.6);
    const baseGeo = new THREE.BoxGeometry(0.7, 0.35, 0.7);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.85,
    });
    const cyanGlowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const violetGlowMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });

    for (let i = 0; i < 12; i++) {
      const pair = new THREE.Group();
      const zPos = -i * 12;
      pair.position.set(0, 0, zPos);

      for (const side of [-1, 1] as const) {
        const pylon = new THREE.Group();
        pylon.position.set(side * 6.5, 0, 0);

        const base = new THREE.Mesh(baseGeo, postMat);
        base.position.y = 0.175;
        pylon.add(base);

        const post = new THREE.Mesh(postGeo, postMat);
        post.position.y = 1.8;
        pylon.add(post);

        const cap = new THREE.Mesh(capGeo, side < 0 ? cyanGlowMat : violetGlowMat);
        cap.position.y = 3.65;
        pylon.add(cap);

        pair.add(pylon);
      }
      this.pylons.push(pair);
      this.scene.add(pair);
    }
  }

  private buildHovercraft() {
    const group = new THREE.Group();

    // 1. Primary bevelled hull (ExtrudeGeometry)
    const shape = new THREE.Shape();
    shape.moveTo(0, 1.35);
    shape.lineTo(0.62, -0.4);
    shape.lineTo(0.44, -1.1);
    shape.lineTo(-0.44, -1.1);
    shape.lineTo(-0.62, -0.4);
    shape.closePath();

    const hullGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 2,
    });
    hullGeo.rotateX(Math.PI / 2);
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.86,
      roughness: 0.2,
    });
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.set(0, 0.56, 0);
    hull.castShadow = !this.isSoftwareGl;
    group.add(hull);

    // 2. Swept wing pods
    const wingGeo = new THREE.BoxGeometry(2.15, 0.14, 0.72);
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.65,
      roughness: 0.5,
    });
    const wings = new THREE.Mesh(wingGeo, wingMat);
    wings.position.set(0, 0.42, 0.38);
    wings.castShadow = !this.isSoftwareGl;
    group.add(wings);

    // 3. Tinted glass cockpit canopy
    const canopyGeo = new THREE.BoxGeometry(0.56, 0.28, 0.96);
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x0891b2,
      metalness: 0.25,
      roughness: 0.08,
      emissive: 0x0e7490,
      emissiveIntensity: 0.35,
    });
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, 0.66, -0.04);
    group.add(canopy);

    // 4. Dorsal violet fin
    const finGeo = new THREE.BoxGeometry(0.1, 0.36, 0.78);
    const finMat = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.45,
      metalness: 0.4,
      roughness: 0.3,
    });
    const fin = new THREE.Mesh(finGeo, finMat);
    fin.position.set(0, 0.76, 0.65);
    group.add(fin);

    // 5 & 6. Twin rear thruster pods + glowing cyan nozzle cores
    const podGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.52, 12);
    podGeo.rotateX(Math.PI / 2);
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.9,
      roughness: 0.18,
    });
    const glowGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.18, 10);
    glowGeo.rotateX(Math.PI / 2);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });

    const leftPod = new THREE.Mesh(podGeo, podMat);
    leftPod.position.set(-0.42, 0.44, 0.96);
    group.add(leftPod);

    const rightPod = new THREE.Mesh(podGeo, podMat);
    rightPod.position.set(0.42, 0.44, 0.96);
    group.add(rightPod);

    const thrusterLeft = new THREE.Mesh(glowGeo, glowMat);
    thrusterLeft.position.set(-0.42, 0.44, 1.2);
    group.add(thrusterLeft);

    const thrusterRight = new THREE.Mesh(glowGeo, glowMat);
    thrusterRight.position.set(0.42, 0.44, 1.2);
    group.add(thrusterRight);

    // 7. Grounded Contact Shadow
    const shadowGeo = new THREE.CircleGeometry(1.45, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.025, 0);

    return { group, hullMat, thrusterLeft, thrusterRight, contactShadow };
  }

  private initPools() {
    const stanchionGeo = new THREE.BoxGeometry(0.28, 2.15, 0.34);
    const beamGeo = new THREE.BoxGeometry(2.55, 0.36, 0.24);
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.82,
      roughness: 0.32,
    });
    const laserMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });

    const droneBodyGeo = new THREE.OctahedronGeometry(0.68, 0);
    const droneRingGeo = new THREE.TorusGeometry(0.92, 0.08, 8, 20);
    const droneMat = new THREE.MeshStandardMaterial({
      color: 0x312e81,
      metalness: 0.88,
      roughness: 0.22,
      emissive: 0x991b1b,
      emissiveIntensity: 0.38,
    });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

    for (let i = 0; i < 12; i++) {
      const group = new THREE.Group();
      group.visible = false;

      // Laser Gate sub-group
      const gatePart = new THREE.Group();
      const leftPost = new THREE.Mesh(stanchionGeo, darkMetal);
      leftPost.position.set(-1.18, 1.075, 0);
      gatePart.add(leftPost);
      const rightPost = new THREE.Mesh(stanchionGeo, darkMetal);
      rightPost.position.set(1.18, 1.075, 0);
      gatePart.add(rightPost);
      const topBeam = new THREE.Mesh(beamGeo, laserMat);
      topBeam.position.set(0, 1.68, 0);
      gatePart.add(topBeam);
      const lowBeam = new THREE.Mesh(beamGeo, laserMat);
      lowBeam.position.set(0, 0.85, 0);
      gatePart.add(lowBeam);
      group.add(gatePart);

      // Void Drone sub-group
      const dronePart = new THREE.Group();
      const body = new THREE.Mesh(droneBodyGeo, droneMat);
      body.position.y = 1.05;
      dronePart.add(body);
      const droneRing = new THREE.Mesh(droneRingGeo, ringMat);
      droneRing.position.y = 1.05;
      droneRing.rotation.x = Math.PI / 2;
      dronePart.add(droneRing);
      group.add(dronePart);

      this.scene.add(group);
      this.hazards.push({
        group,
        gatePart,
        dronePart,
        droneRing,
        active: false,
        kind: 'gate',
        lane: 0,
        z: -100,
      });
    }

    const orbGeo = new THREE.OctahedronGeometry(0.46, 0);
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.85,
      roughness: 0.15,
      metalness: 0.6,
    });
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(orbGeo, orbMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.orbs.push({
        mesh,
        active: false,
        lane: 0,
        y: 0.85,
        z: -100,
        phaseOffset: i * 0.7,
      });
    }
  }

  private resetWavePopulation() {
    for (const h of this.hazards) {
      h.active = false;
      h.group.visible = false;
    }
    for (const o of this.orbs) {
      o.active = false;
      o.mesh.visible = false;
    }
    this.spawnZ = -42;
    for (let i = 0; i < 5; i++) {
      this.spawnSectionAt(this.spawnZ);
      this.spawnZ -= 24;
    }
  }

  private spawnSectionAt(zPos: number) {
    const lanes: LaneIndex[] = [-1, 0, 1];
    const openLane = lanes[Math.floor(Math.random() * lanes.length)];
    const blockedCount = this.state.distance > 250 && Math.random() < 0.48 ? 2 : 1;

    let spawned = 0;
    for (const lane of lanes) {
      if (lane === openLane || spawned >= blockedCount) continue;
      const slot = this.hazards.find((h) => !h.active);
      if (!slot) break;
      slot.active = true;
      slot.lane = lane;
      slot.z = zPos;
      slot.kind = Math.random() < 0.55 ? 'gate' : 'drone';
      slot.gatePart.visible = slot.kind === 'gate';
      slot.dronePart.visible = slot.kind === 'drone';
      slot.group.position.set(laneToX(lane), 0, zPos);
      slot.group.visible = true;
      spawned += 1;
    }

    // Spawn 1-2 energy orbs in the open lane (or elevated jump arc over a gate)
    const orbSlot = this.orbs.find((o) => !o.active);
    if (orbSlot) {
      orbSlot.active = true;
      orbSlot.lane = openLane;
      orbSlot.y = 0.88;
      orbSlot.z = zPos - 4;
      orbSlot.mesh.position.set(laneToX(openLane), orbSlot.y, orbSlot.z);
      orbSlot.mesh.visible = true;
    }
  }

  private emitSparks(x: number, y: number, z: number, colorHex: number, count = 12) {
    let emitted = 0;
    for (let i = 0; i < this.sparks.length && emitted < count; i++) {
      const s = this.sparks[i];
      if (s.active) continue;
      s.active = true;
      s.x = x;
      s.y = y;
      s.z = z;
      s.vx = (Math.random() - 0.5) * 9;
      s.vy = 2 + Math.random() * 6;
      s.vz = (Math.random() - 0.5) * 6;
      s.life = 0.36;
      s.maxLife = 0.36;
      _color.setHex(colorHex);
      this.sparkMesh.setColorAt(i, _color);
      emitted += 1;
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  private syncBodyDataset() {
    if (typeof document !== 'undefined') {
      document.body.dataset.state = phaseToDatasetState(this.state.phase);
    }
  }

  private pushHud(force = false) {
    const now = performance.now();
    const scoreInt = Math.round(this.state.score);
    const changed =
      force ||
      this.state.phase !== this.lastPushedPhase ||
      scoreInt !== this.lastPushedScore ||
      this.state.shields !== this.lastPushedShields ||
      this.state.orbsCollected !== this.lastPushedOrbs ||
      this.state.combo !== this.lastPushedCombo;

    if (!changed && now - this.lastHudPushAt < 100) return;
    if (!force && now - this.lastHudPushAt < 85 && this.state.phase === this.lastPushedPhase) {
      return;
    }

    this.lastHudPushAt = now;
    this.lastPushedPhase = this.state.phase;
    this.lastPushedScore = scoreInt;
    this.lastPushedShields = this.state.shields;
    this.lastPushedOrbs = this.state.orbsCollected;
    this.lastPushedCombo = this.state.combo;
    this.syncBodyDataset();
    this.onHudChange({ ...this.state });
  }

  public startGame() {
    this.heldLeft = false;
    this.heldRight = false;
    this.state = createInitialVelocityState(this.state.bestScore, 'PLAYING');
    this.resetWavePopulation();
    velocitySfx.playStart();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.renderer.domElement.focus();
    this.pushHud(true);
  }

  public togglePause() {
    if (this.state.phase === 'PLAYING') {
      this.state = { ...this.state, phase: 'PAUSED' };
      this.pushHud(true);
    } else if (this.state.phase === 'PAUSED') {
      this.state = { ...this.state, phase: 'PLAYING' };
      this.lastFrameTs = performance.now();
      this.pushHud(true);
    }
  }

  public shiftLane(delta: -1 | 1) {
    const prev = this.state.targetLane;
    this.state = queueLaneShift(this.state, delta);
    if (this.state.targetLane !== prev) {
      velocitySfx.playShift();
    }
  }

  public triggerJumpInput() {
    if (this.state.phase === 'TITLE') {
      this.startGame();
      return;
    }
    const wasGrounded = this.state.grounded || this.state.coyoteTimer > 0;
    this.state = triggerJump(this.state);
    if (wasGrounded && this.state.phase === 'PLAYING') {
      velocitySfx.playJump();
    }
  }

  private handleResize = () => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;

    if (this.state.phase === 'TITLE' && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (this.state.phase === 'PLAYING' || this.state.phase === 'PAUSED') {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyR' && (this.state.phase === 'PLAYING' || this.state.phase === 'GAME_OVER')) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if (this.state.phase !== 'PLAYING') return;

    if (code === 'ArrowLeft' || code === 'KeyA') {
      e.preventDefault();
      if (!this.heldLeft) {
        this.heldLeft = true;
        this.shiftLane(-1);
      }
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      e.preventDefault();
      if (!this.heldRight) {
        this.heldRight = true;
        this.shiftLane(1);
      }
    } else if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      e.preventDefault();
      this.triggerJumpInput();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.heldLeft = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.heldRight = false;
  };

  private handleWindowBlur = () => {
    this.heldLeft = false;
    this.heldRight = false;
  };

  private handleVisibilityChange = () => {
    if (document.hidden) {
      this.heldLeft = false;
      this.heldRight = false;
    }
  };

  private updateScene(dt: number) {
    this.elapsed += dt;

    // Showcase live highway flyover on TITLE, active run on PLAYING
    if (this.state.phase === 'TITLE') {
      const hoverX = Math.sin(this.elapsed * 0.9) * 2.2;
      const hoverY = Math.sin(this.elapsed * 2.8) * 0.08;
      this.trackTexture.offset.y -= dt * 1.45;
      this.playerGroup.position.set(hoverX, hoverY, 0);
      this.playerGroup.rotation.z = -Math.cos(this.elapsed * 0.9) * 0.16;
      this.playerGroup.rotation.x = 0;
      this.contactShadow.position.set(hoverX, 0.025, 0);
      this.contactShadow.scale.setScalar(1);
      this.camera.position.set(hoverX * 0.35, 4.3, 8.8);
      this.camera.lookAt(hoverX * 0.4, 1.0, -14);
      this.scrollPylons(22, dt);
      return;
    }

    if (this.state.phase === 'PAUSED' || this.state.phase === 'GAME_OVER') {
      return;
    }

    if (this.state.hitstopTimer > 0) {
      this.state = {
        ...this.state,
        hitstopTimer: Math.max(0, this.state.hitstopTimer - dt),
        trauma: Math.max(0, this.state.trauma - dt * 1.5),
      };
      this.applyCameraShake();
      return;
    }

    this.state = stepPlayerJump(this.state, dt);
    this.state = applyDistanceScore(this.state, dt);

    const speed = this.state.speed;
    this.trackTexture.offset.y -= (speed * dt) / 10.6;
    this.scrollPylons(speed, dt);

    // Update hovercraft kinematics & bank tilt
    const targetX = laneToX(this.state.targetLane);
    const bank = THREE.MathUtils.clamp((this.state.x - targetX) * 0.24, -0.38, 0.38);
    const pitch = THREE.MathUtils.clamp(this.state.vy * 0.022, -0.22, 0.28);
    this.playerGroup.position.set(
      this.state.x,
      this.state.y + Math.sin(this.elapsed * 6) * 0.04,
      0
    );
    this.playerGroup.rotation.z = bank;
    this.playerGroup.rotation.x = pitch;

    const thrusterPulse = 0.85 + Math.sin(this.elapsed * 26) * 0.2;
    this.thrusterLeft.scale.set(1, 1, thrusterPulse);
    this.thrusterRight.scale.set(1, 1, thrusterPulse);

    // Invulnerability blink & grounded shadow fade
    const flashOff =
      this.state.invulnTimer > 0 && Math.floor(this.state.invulnTimer * 18) % 2 === 0;
    this.hullMat.emissive.setHex(flashOff ? 0xf43f5e : 0x000000);
    this.hullMat.emissiveIntensity = flashOff ? 0.65 : 0;

    const shadowScale = Math.max(0.45, 1 - this.state.y * 0.14);
    this.contactShadow.position.set(this.state.x, 0.025, 0);
    this.contactShadow.scale.setScalar(shadowScale);

    // Advance Hazards
    let furthestZ = -20;
    for (const h of this.hazards) {
      if (!h.active) continue;
      h.z += speed * dt;
      h.group.position.z = h.z;
      if (h.kind === 'drone') {
        h.droneRing.rotation.z += dt * 4.2;
        h.dronePart.position.y = Math.sin(this.elapsed * 5 + h.z * 0.1) * 0.14;
      }
      if (h.z < furthestZ) furthestZ = h.z;

      if (
        checkHazardOverlap(this.state.x, this.state.y, 0, laneToX(h.lane), h.z, h.kind)
      ) {
        const prevShields = this.state.shields;
        this.state = applyHazardCollision(this.state);
        if (this.state.shields < prevShields) {
          this.emitSparks(this.state.x, this.state.y + 0.6, 0, 0xf43f5e, 16);
          if (this.state.phase === 'GAME_OVER') {
            velocitySfx.playGameOver();
          } else {
            velocitySfx.playCrash();
          }
          this.pushHud(true);
        }
      }

      if (h.z > 12) {
        h.active = false;
        h.group.visible = false;
      }
    }

    // Advance Orbs
    for (const o of this.orbs) {
      if (!o.active) continue;
      o.z += speed * dt;
      o.mesh.position.z = o.z;
      o.mesh.rotation.y += dt * 3.2;
      o.mesh.position.y = o.y + Math.sin(this.elapsed * 4.5 + o.phaseOffset) * 0.14;

      if (checkOrbOverlap(this.state.x, this.state.y, 0, laneToX(o.lane), o.y, o.z)) {
        o.active = false;
        o.mesh.visible = false;
        this.state = applyOrbPickup(this.state);
        velocitySfx.playOrb(this.state.combo);
        this.emitSparks(laneToX(o.lane), o.y, o.z, 0x22d3ee, 10);
        this.pushHud(true);
      } else if (o.z > 12) {
        o.active = false;
        o.mesh.visible = false;
      }
    }

    // Spawn upcoming track wave continuously
    if (furthestZ > -96) {
      this.spawnSectionAt(-120);
    }

    // Update Spark Particles (InstancedMesh zero-GC)
    let dirtySparks = false;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      dirtySparks = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        _mat4.makeScale(0, 0, 0);
        this.sparkMesh.setMatrixAt(i, _mat4);
      } else {
        s.vy -= 18 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        const scl = Math.max(0.01, (s.life / s.maxLife) * 1.15);
        _pos.set(s.x, s.y, s.z);
        _quat.identity();
        _scale.set(scl, scl, scl);
        _mat4.compose(_pos, _quat, _scale);
        this.sparkMesh.setMatrixAt(i, _mat4);
      }
    }
    if (dirtySparks) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
    }

    // Smooth follow camera + trauma shake
    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      this.state.x * 0.55,
      8,
      dt
    );
    this.camera.position.y = THREE.MathUtils.damp(
      this.camera.position.y,
      4.25 + this.state.y * 0.45,
      8,
      dt
    );
    this.camera.position.z = 8.9;
    this.applyCameraShake();
    this.camera.lookAt(this.state.x * 0.35, 1.0 + this.state.y * 0.25, -15);
    this.pushHud(false);
  }

  private applyCameraShake() {
    if (this.state.trauma <= 0.001) return;
    const shake = this.state.trauma * this.state.trauma * 0.35;
    this.camera.position.x += (Math.random() - 0.5) * shake;
    this.camera.position.y += (Math.random() - 0.5) * shake;
  }

  private scrollPylons(speed: number, dt: number) {
    for (const pair of this.pylons) {
      pair.position.z += speed * dt;
      if (pair.position.z > 12) {
        pair.position.z -= 144;
      }
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const started = performance.now();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED && performance.now() - started < 120) {
          this.timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.timerId = window.setTimeout(cb, 65);
        }
      };
      this.timerId = window.setTimeout(poll, 5);
    } else {
      this.timerId = window.setTimeout(cb, 75);
    }
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
    this.lastFrameTs = now;

    this.updateScene(dt);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.timerId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    if (typeof document !== 'undefined') {
      delete document.body.dataset.state;
    }

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.trackTexture.dispose();
    this.shadowTexture.dispose();
    this.envRT.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
