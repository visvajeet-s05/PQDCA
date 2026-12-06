import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { QueueROIConfig } from '../core/queueRoi';
import type { TrackedEntitySnapshot } from '../services/imageProcessor';

export type TwinCameraPreset = 'perspective' | 'top' | 'front' | 'camera_pov';
export type HeatmapLayerMode = 'live' | 'historical' | 'predicted' | 'flow';

export interface TwinSelectionPayload {
  kind: 'counter' | 'waiting_zone' | 'person';
  id: string;
  title: string;
  details: Record<string, string | number>;
}

export interface TwinProjectedLabel {
  trackId: number;
  role: string;
  x: number;
  y: number;
  color: string;
}

export interface TwinSceneInput {
  entities: TrackedEntitySnapshot[];
  roiConfig: QueueROIConfig;
  activeCounters: number;
  maxCounters: number;
  recommendedCounters: number;
  compareRecommended: boolean;
  utilizationRho: number;
  congestionLevel: string;
  showMarkers: boolean;
  showHeatmap: boolean;
  showTrails: boolean;
  showCameraFrustum: boolean;
  heatmapMode: HeatmapLayerMode;
  heatmapGrid?: number[]; // 24x16 = 384 normalized [0..1]
  flowGrid?: Array<{ u: number; v: number; dx: number; dz: number; mag: number }>;
}

const HALL_WIDTH = 18;
const HALL_DEPTH = 12;
const MAX_PEOPLE = 256;
const GRID_COLS = 24;
const GRID_ROWS = 16;

// Pre-allocated zero-GC math helpers
const _vec3 = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

function mapNormToWorld(nx: number, ny: number): [number, number] {
  const x = (Math.max(0, Math.min(1, nx)) - 0.5) * HALL_WIDTH;
  const z = (Math.max(0, Math.min(1, ny)) - 0.5) * HALL_DEPTH;
  return [x, z];
}

export function probeWebGLRenderer(): { isSoftware: boolean; renderer: string } {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return { isSoftware: true, renderer: 'WebGL2 Unavailable' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? 'Unknown WebGL2 GPU');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return {
      isSoftware: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
      renderer: gpu,
    };
  } catch {
    return { isSoftware: true, renderer: 'WebGL2 Probe Failed' };
  }
}

export function detectSoftwareWebGL(): boolean {
  return probeWebGLRenderer().isSoftware;
}

function createFloorGridTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    const pos = (512 / 8) * i;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(512, pos);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(54, 214, 196, 0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1, 1, 510, 510);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 4);
  tex.anisotropy = anisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(2, 6, 14, 0.72)');
  grad.addColorStop(0.55, 'rgba(2, 6, 14, 0.28)');
  grad.addColorStop(1, 'rgba(2, 6, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildAnonymousPersonGeometry(): THREE.BufferGeometry {
  // Part 1: Beveled bottom plinth flush with floor
  const baseRing = new THREE.CylinderGeometry(0.22, 0.25, 0.05, 16);
  baseRing.translate(0, 0.025, 0);

  // Part 2 & 3: Twin stance legs
  const legL = new THREE.CylinderGeometry(0.055, 0.05, 0.34, 10);
  legL.translate(-0.07, 0.21, 0);
  const legR = new THREE.CylinderGeometry(0.055, 0.05, 0.34, 10);
  legR.translate(0.07, 0.21, 0);

  // Part 4: Sculpted LatheGeometry torso profile
  const torsoProfile = [
    new THREE.Vector2(0.08, 0.34),
    new THREE.Vector2(0.16, 0.42),
    new THREE.Vector2(0.18, 0.74),
    new THREE.Vector2(0.19, 0.92),
    new THREE.Vector2(0.09, 1.02),
  ];
  const torso = new THREE.LatheGeometry(torsoProfile, 16);

  // Part 5: Shoulder collar + head silhouette
  const collar = new THREE.CylinderGeometry(0.12, 0.16, 0.06, 14);
  collar.translate(0, 1.03, 0);
  const head = new THREE.SphereGeometry(0.125, 16, 12);
  head.translate(0, 1.2, 0);

  const merged = mergeGeometries([baseRing, legL, legR, torso, collar, head], false);
  baseRing.dispose();
  legL.dispose();
  legR.dispose();
  torso.dispose();
  collar.dispose();
  head.dispose();
  return merged ?? new THREE.CapsuleGeometry(0.18, 0.7, 6, 12);
}

export class DigitalTwinEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private floorTexture: THREE.CanvasTexture;
  private contactShadowTexture: THREE.CanvasTexture;

  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;
  private lastTickMs = performance.now();
  private fpsSamples: number[] = [];

  // Camera transition targets
  private camGoalPos = new THREE.Vector3(0, 10.5, 13.5);
  private camGoalTarget = new THREE.Vector3(0, 0.4, 0);
  private isTransitioningCam = false;

  // Dynamic Scene Groups & InstancedMeshes
  private waitingZoneGroup = new THREE.Group();
  private countersGroup = new THREE.Group();
  private portalsGroup = new THREE.Group();
  private cameraRigGroup = new THREE.Group();
  private cameraFrustumMesh: THREE.LineSegments;
  private waitingHitMesh: THREE.Mesh;

  private peopleMesh: THREE.InstancedMesh;
  private peopleShadowsMesh: THREE.InstancedMesh;
  private peopleRingsMesh: THREE.InstancedMesh;
  private trailsLines: THREE.LineSegments;
  private heatmapMesh: THREE.InstancedMesh;
  private flowArrowsMesh: THREE.InstancedMesh;

  private counterHitMeshes: THREE.Mesh[] = [];
  private clickableObjects: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  private latestInput: TwinSceneInput | null = null;
  private onSelectCallback?: (payload: TwinSelectionPayload | null) => void;
  private onMetricsCallback?: (fps: number, isSoftwareGl: boolean) => void;
  private onContextLostCallback?: (lost: boolean) => void;
  private onLabelsCallback?: (labels: TwinProjectedLabel[]) => void;
  private showLabels = false;
  private lastLabelEmitMs = 0;

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    callbacks: {
      onSelect?: (payload: TwinSelectionPayload | null) => void;
      onMetrics?: (fps: number, isSoftwareGl: boolean) => void;
      onContextLost?: (lost: boolean) => void;
      onLabels?: (labels: TwinProjectedLabel[]) => void;
    } = {}
  ) {
    this.container = container;
    this.onSelectCallback = callbacks.onSelect;
    this.onMetricsCallback = callbacks.onMetrics;
    this.onContextLostCallback = callbacks.onContextLost;
    this.onLabelsCallback = callbacks.onLabels;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(320, container.clientWidth || 800);
    const h = Math.max(240, container.clientHeight || 520);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x080d16);
    this.scene.fog = new THREE.FogExp2(0x080d16, 0.022);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 140);
    this.camera.position.copy(this.camGoalPos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 32;
    this.controls.target.copy(this.camGoalTarget);

    // Cancel camera tween immediately if user manually interacts
    this.controls.addEventListener('start', () => {
      this.isTransitioningCam = false;
    });

    // Studio environment reflection (PMREM + RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // Warm Key + Cool Hemisphere Fill + Rim Light
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.45);
    keyLight.position.set(10, 16, 10);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0x4ca6ff, 0x080d16, 0.72);
    this.scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x36d6c4, 0.55);
    rimLight.position.set(-10, 7, -9);
    this.scene.add(rimLight);

    // Service Hall Ground Floor (extends smoothly into horizon fog)
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.floorTexture = createFloorGridTexture(maxAniso);
    const outerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({
        color: 0x080d16,
        roughness: 0.92,
        metalness: 0.05,
      })
    );
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.02;
    outerFloor.receiveShadow = true;
    this.scene.add(outerFloor);

    const hallDeck = new THREE.Mesh(
      new THREE.BoxGeometry(HALL_WIDTH + 1.2, 0.14, HALL_DEPTH + 1.2),
      new THREE.MeshStandardMaterial({
        map: this.floorTexture,
        roughness: 0.72,
        metalness: 0.16,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    hallDeck.position.y = -0.07;
    hallDeck.receiveShadow = true;
    this.scene.add(hallDeck);

    // Architectural Zone Groups
    this.scene.add(this.waitingZoneGroup);
    this.scene.add(this.countersGroup);
    this.scene.add(this.portalsGroup);
    this.scene.add(this.cameraRigGroup);

    // Invisible waiting-zone raycast hit plane (Layer 1)
    this.waitingHitMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.waitingHitMesh.rotation.x = -Math.PI / 2;
    this.waitingHitMesh.position.y = 0.05;
    this.waitingHitMesh.layers.enable(1);
    this.scene.add(this.waitingHitMesh);

    // Composite 6-Part Overhead Camera Rig + Frustum Cone
    const gantryBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.3 })
    );
    gantryBase.position.set(-HALL_WIDTH / 2 - 0.3, 0.04, -HALL_DEPTH / 2 - 0.3);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.085, 4.6, 14),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.28 })
    );
    mast.position.set(-HALL_WIDTH / 2 - 0.3, 2.3, -HALL_DEPTH / 2 - 0.3);

    const boomArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.045, 0.55, 10),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.72, roughness: 0.32 })
    );
    boomArm.rotation.z = Math.PI / 2;
    boomArm.position.set(-HALL_WIDTH / 2 - 0.05, 4.55, -HALL_DEPTH / 2 - 0.2);

    const camHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.24, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x4ca6ff, metalness: 0.55, roughness: 0.32 })
    );
    camHead.position.set(-HALL_WIDTH / 2 + 0.15, 4.55, -HALL_DEPTH / 2 - 0.12);
    camHead.lookAt(0, 0, 0);

    const camLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.9, roughness: 0.18 })
    );
    camLens.rotation.x = Math.PI / 2;
    camLens.position.set(0, 0, 0.18);
    camHead.add(camLens);

    const coneGeo = new THREE.ConeGeometry(4.2, 7.5, 4, 1, true);
    coneGeo.translate(0, -3.75, 0);
    coneGeo.rotateX(Math.PI / 2);
    const frustumEdges = new THREE.EdgesGeometry(coneGeo);
    coneGeo.dispose();
    this.cameraFrustumMesh = new THREE.LineSegments(
      frustumEdges,
      new THREE.LineBasicMaterial({
        color: 0x4ca6ff,
        transparent: true,
        opacity: 0.32,
      })
    );
    this.cameraFrustumMesh.position.copy(camHead.position);
    this.cameraFrustumMesh.lookAt(1.5, 0, 0);
    this.cameraRigGroup.add(gantryBase, mast, boomArm, camHead, this.cameraFrustumMesh);

    // Soft Radial Contact Shadows + Privacy-Preserving Tracked People (InstancedMesh)
    this.contactShadowTexture = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(0.9, 0.9);
    shadowGeo.rotateX(-Math.PI / 2);
    shadowGeo.translate(0, 0.008, 0);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTexture,
      transparent: true,
      depthWrite: false,
    });
    this.peopleShadowsMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, MAX_PEOPLE);
    this.peopleShadowsMesh.count = 0;
    this.peopleShadowsMesh.frustumCulled = false;
    this.scene.add(this.peopleShadowsMesh);

    const personGeo = buildAnonymousPersonGeometry();
    const personMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.38,
      metalness: 0.15,
    });
    this.peopleMesh = new THREE.InstancedMesh(personGeo, personMat, MAX_PEOPLE);
    this.peopleMesh.count = 0;
    this.peopleMesh.castShadow = !this.isSoftwareGl;
    this.peopleMesh.frustumCulled = false;
    this.peopleMesh.layers.enable(1);
    this.scene.add(this.peopleMesh);

    // Uncertainty / Role Floor Rings under each tracked entity
    const ringGeo = new THREE.RingGeometry(0.28, 0.36, 20);
    ringGeo.rotateX(-Math.PI / 2);
    ringGeo.translate(0, 0.025, 0);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
    });
    this.peopleRingsMesh = new THREE.InstancedMesh(ringGeo, ringMat, MAX_PEOPLE);
    this.peopleRingsMesh.count = 0;
    this.peopleRingsMesh.frustumCulled = false;
    this.scene.add(this.peopleRingsMesh);

    // Movement Trail Segments
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(MAX_PEOPLE * 2 * 3), 3)
    );
    trailGeo.setDrawRange(0, 0);
    this.trailsLines = new THREE.LineSegments(
      trailGeo,
      new THREE.LineBasicMaterial({
        color: 0x36d6c4,
        transparent: true,
        opacity: 0.8,
      })
    );
    this.trailsLines.frustumCulled = false;
    this.scene.add(this.trailsLines);

    // 3D Queue Density Heatmap Cells (24x16 InstancedMesh)
    const cellW = (HALL_WIDTH / GRID_COLS) * 0.84;
    const cellD = (HALL_DEPTH / GRID_ROWS) * 0.84;
    const cellGeo = new THREE.BoxGeometry(cellW, 1, cellD);
    cellGeo.translate(0, 0.5, 0);
    const cellMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.12,
      transparent: true,
      opacity: 0.82,
    });
    this.heatmapMesh = new THREE.InstancedMesh(
      cellGeo,
      cellMat,
      GRID_COLS * GRID_ROWS
    );
    this.heatmapMesh.count = 0;
    this.heatmapMesh.frustumCulled = false;
    this.scene.add(this.heatmapMesh);

    // 3D Flow Arrows (InstancedMesh)
    const arrowCone = new THREE.ConeGeometry(0.14, 0.46, 8);
    arrowCone.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0x36d6c4,
      emissive: 0x103c38,
      roughness: 0.35,
    });
    this.flowArrowsMesh = new THREE.InstancedMesh(
      arrowCone,
      arrowMat,
      GRID_COLS * GRID_ROWS
    );
    this.flowArrowsMesh.count = 0;
    this.flowArrowsMesh.frustumCulled = false;
    this.scene.add(this.flowArrowsMesh);

    // Layer-filtered Raycaster
    this.raycaster.layers.set(1);

    // Bind DOM Pointer, Context & Resize Listeners
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.startLoop();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLostCallback?.(true);
  };

  private handleContextRestored = () => {
    this.onContextLostCallback?.(false);
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y
    );
    if (dist > 6) return; // Ignore orbit drags

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(this.clickableObjects, false);
    if (hits.length === 0) {
      this.onSelectCallback?.(null);
      return;
    }

    const hit = hits[0];
    if (hit.object === this.peopleMesh && hit.instanceId !== undefined && this.latestInput) {
      const entity = this.latestInput.entities[hit.instanceId];
      if (entity) {
        this.onSelectCallback?.({
          kind: 'person',
          id: `trk-${entity.trackId}`,
          title: `Anonymous Track #${entity.trackId}`,
          details: {
            Role: entity.role,
            Lane: entity.laneIndex + 1,
            'Detector Score': `${Math.round(entity.score * 100)}%`,
            'Low-Conf Recovered': entity.recoveredLowConf ? 'Yes (ByteTrack)' : 'No',
            'Velocity (px/f)': Math.hypot(entity.vx, entity.vy).toFixed(1),
          },
        });
      }
      return;
    }

    if (hit.object.userData?.selectionPayload) {
      this.onSelectCallback?.(hit.object.userData.selectionPayload as TwinSelectionPayload);
    }
  };

  setCameraPreset(preset: TwinCameraPreset) {
    this.isTransitioningCam = true;
    if (preset === 'perspective') {
      this.camGoalPos.set(0, 10.5, 13.5);
      this.camGoalTarget.set(0, 0.4, 0);
    } else if (preset === 'top') {
      this.camGoalPos.set(0, 18.5, 0.01);
      this.camGoalTarget.set(0, 0, 0);
    } else if (preset === 'front') {
      this.camGoalPos.set(-13.5, 4.8, 0);
      this.camGoalTarget.set(4, 0.7, 0);
    } else if (preset === 'camera_pov') {
      this.camGoalPos.set(-HALL_WIDTH / 2 - 0.1, 4.5, -HALL_DEPTH / 2 + 0.2);
      this.camGoalTarget.set(2.5, 0.4, 0.5);
    }
  }

  setShowLabels(show: boolean) {
    this.showLabels = show;
    if (!show) {
      this.onLabelsCallback?.([]);
    }
  }

  private getRoleHex(e: TrackedEntitySnapshot): number {
    if (e.role === 'unknown' || e.recoveredLowConf || e.score < 0.48) return 0xf4b860;
    if (e.role === 'being_served') return 0x4ca6ff;
    if (e.role === 'waiting') return 0x36d6c4;
    if (e.role === 'entering') return 0x38bdf8;
    if (e.role === 'exiting') return 0xa78bfa;
    return 0x64748b;
  }

  private emitProjectedLabels() {
    if (!this.onLabelsCallback || !this.showLabels || !this.latestInput || !this.latestInput.showMarkers) {
      return;
    }
    const width = this.renderer.domElement.clientWidth || 1;
    const height = this.renderer.domElement.clientHeight || 1;
    const projected: TwinProjectedLabel[] = [];
    for (const e of this.latestInput.entities.slice(0, 60)) {
      const [wx, wz] = mapNormToWorld(e.nx, e.ny);
      _vec3.set(wx, 1.55, wz);
      _vec3.project(this.camera);
      if (_vec3.z < -1 || _vec3.z > 1) continue;
      const sx = (_vec3.x * 0.5 + 0.5) * width;
      const sy = (-_vec3.y * 0.5 + 0.5) * height;
      if (sx < 16 || sx > width - 16 || sy < 16 || sy > height - 16) continue;
      const hex = this.getRoleHex(e);
      projected.push({
        trackId: e.trackId,
        role: e.role,
        x: Math.round(sx),
        y: Math.round(sy),
        color: `#${hex.toString(16).padStart(6, '0')}`,
      });
    }
    this.onLabelsCallback(projected);
  }

  updateState(input: TwinSceneInput) {
    this.latestInput = input;
    this.rebuildZoneArchitecture(input);
    this.updateTrackedPeople(input);
    this.updateHeatmapAndFlow(input);
    this.cameraFrustumMesh.visible = input.showCameraFrustum;
  }

  private clearGroup(group: THREE.Group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    }
  }

  private rebuildZoneArchitecture(input: TwinSceneInput) {
    this.clearGroup(this.waitingZoneGroup);
    this.clearGroup(this.countersGroup);
    this.clearGroup(this.portalsGroup);
    this.counterHitMeshes = [];

    const { roiConfig, activeCounters, maxCounters, recommendedCounters, compareRecommended } =
      input;

    // 1. Waiting ROI Floor Inlay + Multi-Lane Dividers
    const wx1 = (roiConfig.waitingArea.x - 0.5) * HALL_WIDTH;
    const wx2 = (roiConfig.waitingArea.x + roiConfig.waitingArea.w - 0.5) * HALL_WIDTH;
    const wz1 = (roiConfig.waitingArea.y - 0.5) * HALL_DEPTH;
    const wz2 = (roiConfig.waitingArea.y + roiConfig.waitingArea.h - 0.5) * HALL_DEPTH;
    const ww = Math.max(1, wx2 - wx1);
    const wd = Math.max(1, wz2 - wz1);
    const wcx = (wx1 + wx2) / 2;
    const wcz = (wz1 + wz2) / 2;

    const zoneColor =
      input.congestionLevel === 'Critical' || input.congestionLevel === 'High'
        ? 0xf16f78
        : input.congestionLevel === 'Moderate'
          ? 0xf4b860
          : 0x36d6c4;

    const zonePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(ww, wd),
      new THREE.MeshBasicMaterial({
        color: zoneColor,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      })
    );
    zonePlane.rotation.x = -Math.PI / 2;
    zonePlane.position.set(wcx, 0.015, wcz);
    this.waitingZoneGroup.add(zonePlane);

    const frameEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(ww, 0.04, wd));
    const frameLines = new THREE.LineSegments(
      frameEdges,
      new THREE.LineBasicMaterial({ color: zoneColor })
    );
    frameLines.position.set(wcx, 0.025, wcz);
    this.waitingZoneGroup.add(frameLines);

    // Dynamic Multi-Part Lane Stanchion Posts & Rails
    const lanes = Math.max(1, roiConfig.laneCount);
    for (let l = 1; l < lanes; l++) {
      const lz = wz1 + (wd * l) / lanes;
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(ww * 0.9, 0.06, 0.05),
        new THREE.MeshStandardMaterial({
          color: 0x4ca6ff,
          metalness: 0.55,
          roughness: 0.35,
        })
      );
      rail.position.set(wcx, 0.72, lz);
      this.waitingZoneGroup.add(rail);

      for (const frac of [-0.44, 0, 0.44]) {
        const px = wcx + ww * frac;
        const pBase = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.16, 0.04, 14),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 })
        );
        pBase.position.set(px, 0.02, lz);
        const pStem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.032, 0.76, 12),
          new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.22 })
        );
        pStem.position.set(px, 0.4, lz);
        const pCap = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0x4ca6ff, metalness: 0.6, roughness: 0.25 })
        );
        pCap.position.set(px, 0.8, lz);
        this.waitingZoneGroup.add(pBase, pStem, pCap);
      }
    }

    // Update Waiting Zone Raycast Proxy
    this.waitingHitMesh.scale.set(ww, wd, 1);
    this.waitingHitMesh.position.set(wcx, 0.03, wcz);
    this.waitingHitMesh.userData.selectionPayload = {
      kind: 'waiting_zone',
      id: 'waiting-roi',
      title: 'Configured Queue Waiting ROI',
      details: {
        'Tracked Waiting': input.entities.filter((e) => e.role === 'waiting').length,
        Lanes: lanes,
        'M/M/c Utilization': `${(input.utilizationRho * 100).toFixed(0)}%`,
        Congestion: input.congestionLevel,
      },
    } satisfies TwinSelectionPayload;

    // 2. Entrance & Exit Architectural Portals
    const [exX, exZ1] = mapNormToWorld(roiConfig.entranceLine.x1, roiConfig.entranceLine.y1);
    const [, exZ2] = mapNormToWorld(roiConfig.entranceLine.x2, roiConfig.entranceLine.y2);
    const entPortal = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.06, Math.max(1.2, Math.abs(exZ2 - exZ1))),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    entPortal.position.set(exX, 0.03, (exZ1 + exZ2) / 2);
    this.portalsGroup.add(entPortal);

    const [outX, outZ1] = mapNormToWorld(roiConfig.exitLine.x1, roiConfig.exitLine.y1);
    const [, outZ2] = mapNormToWorld(roiConfig.exitLine.x2, roiConfig.exitLine.y2);
    const exitPortal = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.06, Math.max(1.2, Math.abs(outZ2 - outZ1))),
      new THREE.MeshBasicMaterial({ color: 0xa78bfa })
    );
    exitPortal.position.set(outX, 0.03, (outZ1 + outZ2) / 2);
    this.portalsGroup.add(exitPortal);

    // 3. Multi-Part Grounded Service Counters (7+ composite architectural parts)
    const sx = (roiConfig.serviceArea.x + roiConfig.serviceArea.w * 0.5 - 0.5) * HALL_WIDTH;
    const sz1 = (roiConfig.serviceArea.y - 0.5) * HALL_DEPTH;
    const sz2 = (roiConfig.serviceArea.y + roiConfig.serviceArea.h - 0.5) * HALL_DEPTH;
    const spanZ = Math.max(3, sz2 - sz1);
    const totalCounters = Math.max(1, maxCounters);

    for (let i = 0; i < totalCounters; i++) {
      const cz =
        totalCounters === 1
          ? (sz1 + sz2) / 2
          : sz1 + 0.6 + ((spanZ - 1.2) * i) / (totalCounters - 1);
      const isActive = i < activeCounters;
      const isProposedNew =
        compareRecommended && !isActive && i < recommendedCounters;

      const counterGroup = new THREE.Group();
      counterGroup.position.set(sx, 0, cz);

      // Part 1: Ground contact shadow
      const deskShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.1, 2.2),
        new THREE.MeshBasicMaterial({
          map: this.contactShadowTexture,
          transparent: true,
          depthWrite: false,
        })
      );
      deskShadow.rotation.x = -Math.PI / 2;
      deskShadow.position.y = 0.008;
      counterGroup.add(deskShadow);

      // Part 2: Base plinth
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.12, 1.38),
        new THREE.MeshStandardMaterial({ color: 0x172437, roughness: 0.72, metalness: 0.28 })
      );
      plinth.position.y = 0.06;
      counterGroup.add(plinth);

      // Part 3: Main Desk Hull
      const hullColor = isProposedNew
        ? 0x4c3575
        : isActive
          ? 0x1e334d
          : 0x141d2b;
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.92, 1.22),
        new THREE.MeshStandardMaterial({
          color: hullColor,
          roughness: 0.44,
          metalness: 0.52,
        })
      );
      hull.position.y = 0.58;
      hull.castShadow = !this.isSoftwareGl;
      hull.receiveShadow = true;
      counterGroup.add(hull);

      // Part 4: Brushed Countertop
      const topBar = new THREE.Mesh(
        new THREE.BoxGeometry(1.06, 0.08, 1.32),
        new THREE.MeshStandardMaterial({
          color: 0x64748b,
          roughness: 0.24,
          metalness: 0.82,
        })
      );
      topBar.position.y = 1.08;
      counterGroup.add(topBar);

      // Part 5: Translucent Acoustic / Sneeze Shield Partition
      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.52, 1.16),
        new THREE.MeshStandardMaterial({
          color: 0x93c5fd,
          roughness: 0.12,
          metalness: 0.1,
          transparent: true,
          opacity: 0.24,
        })
      );
      shield.position.set(-0.36, 1.38, 0);
      counterGroup.add(shield);

      // Part 6: Angled Operator Terminal Display
      const terminal = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.26, 0.36),
        new THREE.MeshStandardMaterial({
          color: isActive ? 0x36d6c4 : 0x334155,
          emissive: isActive ? 0x0e4440 : 0x000000,
          emissiveIntensity: 0.6,
          roughness: 0.2,
          metalness: 0.7,
        })
      );
      terminal.position.set(0.24, 1.26, 0.22);
      terminal.rotation.z = -0.35;
      counterGroup.add(terminal);

      // Part 7: Status Beacon + Collar (Active=Teal, Recommended=Violet, Inactive=Slate)
      const beaconColor = isProposedNew
        ? 0xa78bfa
        : isActive
          ? 0x36d6c4
          : 0x334155;
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.18, 16),
        new THREE.MeshStandardMaterial({
          color: beaconColor,
          emissive: isActive || isProposedNew ? beaconColor : 0x000000,
          emissiveIntensity: isActive || isProposedNew ? 0.85 : 0,
          roughness: 0.25,
        })
      );
      beacon.position.set(0, 1.38, -0.38);
      counterGroup.add(beacon);

      // 3-Part Staff Agent Silhouette behind active / recommended counter
      if (isActive || isProposedNew) {
        const staffColor = isProposedNew ? 0xa78bfa : 0x4ca6ff;
        const staffBase = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.2, 0.05, 12),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
        );
        staffBase.position.set(0.75, 0.025, 0);
        const staffBody = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.17, 0.78, 12),
          new THREE.MeshStandardMaterial({ color: staffColor, roughness: 0.42 })
        );
        staffBody.position.set(0.75, 0.46, 0);
        const staffHead = new THREE.Mesh(
          new THREE.SphereGeometry(0.12, 14, 10),
          new THREE.MeshStandardMaterial({ color: staffColor, roughness: 0.35 })
        );
        staffHead.position.set(0.75, 0.98, 0);
        counterGroup.add(staffBase, staffBody, staffHead);
      }

      // Clickable Proxy Box on Layer 1
      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 1.6, 1.45),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(0, 0.8, 0);
      hitBox.layers.enable(1);
      hitBox.userData.selectionPayload = {
        kind: 'counter',
        id: `C${i + 1}`,
        title: `Service Counter C${i + 1}`,
        details: {
          Status: isProposedNew
            ? 'Recommended Activation (Pending Approval)'
            : isActive
              ? 'Active & Staffed'
              : 'Inactive / Standby',
          Utilization: isActive ? `${Math.min(100, Math.round(input.utilizationRho * 100))}%` : '0%',
          'Served Entity Count': input.entities.filter((e) => e.role === 'being_served').length,
        },
      } satisfies TwinSelectionPayload;
      counterGroup.add(hitBox);
      this.counterHitMeshes.push(hitBox);

      this.countersGroup.add(counterGroup);
    }

    this.clickableObjects = [
      this.peopleMesh,
      this.waitingHitMesh,
      ...this.counterHitMeshes,
    ];
  }

  private updateTrackedPeople(input: TwinSceneInput) {
    const visible = input.showMarkers;
    this.peopleMesh.visible = visible;
    this.peopleShadowsMesh.visible = visible;
    this.peopleRingsMesh.visible = visible;

    const list = input.entities.slice(0, MAX_PEOPLE);
    this.peopleMesh.count = list.length;
    this.peopleShadowsMesh.count = list.length;
    this.peopleRingsMesh.count = list.length;

    const trailPositions = this.trailsLines.geometry.attributes
      .position as THREE.BufferAttribute;
    let trailVertCount = 0;

    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const [wx, wz] = mapNormToWorld(e.nx, e.ny);

      _vec3.set(wx, 0, wz);
      const yaw =
        Math.hypot(e.vx, e.vy) > 0.5 ? Math.atan2(e.vx, e.vy) : 0;
      _quat.setFromAxisAngle(_up, yaw);
      _scale.set(1, 1, 1);
      _mat4.compose(_vec3, _quat, _scale);
      this.peopleMesh.setMatrixAt(i, _mat4);
      this.peopleShadowsMesh.setMatrixAt(i, _mat4);
      this.peopleRingsMesh.setMatrixAt(i, _mat4);

      _color.setHex(this.getRoleHex(e));
      this.peopleMesh.setColorAt(i, _color);
      this.peopleRingsMesh.setColorAt(i, _color);

      if (input.showTrails && Math.hypot(e.vx, e.vy) > 0.2) {
        const tx = wx - Math.max(-2.2, Math.min(2.2, e.vx * 0.08));
        const tz = wz - Math.max(-2.2, Math.min(2.2, e.vy * 0.08));
        trailPositions.setXYZ(trailVertCount++, wx, 0.16, wz);
        trailPositions.setXYZ(trailVertCount++, tx, 0.16, tz);
      }
    }

    this.peopleMesh.instanceMatrix.needsUpdate = true;
    this.peopleShadowsMesh.instanceMatrix.needsUpdate = true;
    this.peopleRingsMesh.instanceMatrix.needsUpdate = true;
    if (this.peopleMesh.instanceColor) this.peopleMesh.instanceColor.needsUpdate = true;
    if (this.peopleRingsMesh.instanceColor)
      this.peopleRingsMesh.instanceColor.needsUpdate = true;

    this.trailsLines.visible = input.showTrails && trailVertCount > 0;
    trailPositions.needsUpdate = true;
    this.trailsLines.geometry.setDrawRange(0, trailVertCount);
  }

  private updateHeatmapAndFlow(input: TwinSceneInput) {
    const showCols = input.showHeatmap && input.heatmapMode !== 'flow';
    const showFlow = input.showHeatmap && input.heatmapMode === 'flow';

    this.heatmapMesh.visible = showCols;
    this.flowArrowsMesh.visible = showFlow;

    if (showCols) {
      const grid =
        input.heatmapGrid && input.heatmapGrid.length === GRID_COLS * GRID_ROWS
          ? input.heatmapGrid
          : this.computeDensityGrid(input.entities);

      let count = 0;
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          const val = grid[r * GRID_COLS + c] ?? 0;
          if (val <= 0.03) continue;
          const wx = ((c + 0.5) / GRID_COLS - 0.5) * HALL_WIDTH;
          const wz = ((r + 0.5) / GRID_ROWS - 0.5) * HALL_DEPTH;
          const height = 0.08 + val * 2.2;

          _vec3.set(wx, 0.02, wz);
          _quat.identity();
          _scale.set(1, height, 1);
          _mat4.compose(_vec3, _quat, _scale);
          this.heatmapMesh.setMatrixAt(count, _mat4);

          if (val > 0.72) _color.setHex(0xf16f78);
          else if (val > 0.42) _color.setHex(0xf4b860);
          else if (input.heatmapMode === 'predicted') _color.setHex(0xa78bfa);
          else _color.setHex(0x36d6c4);

          this.heatmapMesh.setColorAt(count, _color);
          count++;
        }
      }
      this.heatmapMesh.count = count;
      this.heatmapMesh.instanceMatrix.needsUpdate = true;
      if (this.heatmapMesh.instanceColor)
        this.heatmapMesh.instanceColor.needsUpdate = true;
    }

    if (showFlow) {
      const vectors =
        input.flowGrid && input.flowGrid.length > 0
          ? input.flowGrid
          : input.entities
              .filter((e) => Math.hypot(e.vx, e.vy) > 0.15)
              .map((e) => ({
                u: e.nx,
                v: e.ny,
                dx: e.vx,
                dz: e.vy,
                mag: Math.min(1, Math.hypot(e.vx, e.vy) / 12),
              }));

      let count = 0;
      for (let i = 0; i < Math.min(vectors.length, GRID_COLS * GRID_ROWS); i++) {
        const fv = vectors[i];
        const [wx, wz] = mapNormToWorld(fv.u, fv.v);
        const angle = Math.atan2(fv.dx, fv.dz);
        _vec3.set(wx, 0.28, wz);
        _quat.setFromAxisAngle(_up, angle);
        const s = 0.8 + fv.mag * 1.1;
        _scale.set(s, s, s * 1.35);
        _mat4.compose(_vec3, _quat, _scale);
        this.flowArrowsMesh.setMatrixAt(count, _mat4);
        count++;
      }
      this.flowArrowsMesh.count = count;
      this.flowArrowsMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private computeDensityGrid(entities: TrackedEntitySnapshot[]): number[] {
    const grid = new Array<number>(GRID_COLS * GRID_ROWS).fill(0);
    if (entities.length === 0) return grid;

    for (const e of entities) {
      const cx = e.nx * GRID_COLS;
      const cz = e.ny * GRID_ROWS;
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          const d2 = (c + 0.5 - cx) ** 2 + (r + 0.5 - cz) ** 2;
          if (d2 < 9) {
            grid[r * GRID_COLS + c] += Math.exp(-d2 / 2.2);
          }
        }
      }
    }
    const maxV = Math.max(1, ...grid);
    return grid.map((v) => Math.min(1, v / maxV));
  }

  private startLoop() {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0.001, (now - this.lastTickMs) / 1000));
      this.lastTickMs = now;

      if (this.isTransitioningCam) {
        const lambda = 7.5;
        this.camera.position.x = THREE.MathUtils.damp(
          this.camera.position.x,
          this.camGoalPos.x,
          lambda,
          dt
        );
        this.camera.position.y = THREE.MathUtils.damp(
          this.camera.position.y,
          this.camGoalPos.y,
          lambda,
          dt
        );
        this.camera.position.z = THREE.MathUtils.damp(
          this.camera.position.z,
          this.camGoalPos.z,
          lambda,
          dt
        );
        this.controls.target.x = THREE.MathUtils.damp(
          this.controls.target.x,
          this.camGoalTarget.x,
          lambda,
          dt
        );
        this.controls.target.y = THREE.MathUtils.damp(
          this.controls.target.y,
          this.camGoalTarget.y,
          lambda,
          dt
        );
        this.controls.target.z = THREE.MathUtils.damp(
          this.controls.target.z,
          this.camGoalTarget.z,
          lambda,
          dt
        );
        if (this.camera.position.distanceTo(this.camGoalPos) < 0.05) {
          this.isTransitioningCam = false;
        }
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);

      if (this.showLabels && now - this.lastLabelEmitMs >= 65) {
        this.lastLabelEmitMs = now;
        this.emitProjectedLabels();
      }

      const instFps = 1 / dt;
      this.fpsSamples.push(instFps);
      if (this.fpsSamples.length >= 15) {
        const avg =
          this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
        this.fpsSamples = [];
        this.onMetricsCallback?.(Math.round(avg), this.isSoftwareGl);
      }

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    this.floorTexture.dispose();
    this.contactShadowTexture.dispose();
    this.envRT?.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
