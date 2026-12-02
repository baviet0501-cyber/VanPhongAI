import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

import type { DioramaCharacterStyle, DioramaMoodId } from '../../constants.js';
import {
  CAMERA_FOLLOW_LERP,
  DIORAMA_CANVAS_TEST_ID,
  DIORAMA_CEO_BEACON_HEX,
  DIORAMA_DESK_LAMP_WARM_HEX,
  DIORAMA_DUST_MOTE_HEX,
  DIORAMA_FOV_DEG,
  DIORAMA_MEMORY_GLOW_HEX,
  DIORAMA_MOOD_PRESETS,
  DIORAMA_SELECTION_RING_HEX,
} from '../../constants.js';
import { compute3DLabelDepthScale } from '../components/agentOverlayLayout.js';
import type { OfficeState } from '../engine/officeState.js';
import { getPetSprites } from '../sprites/petSpriteData.js';
import { CharacterState, TILE_SIZE } from '../types.js';
import { subscribeCharacterAssetsReady } from './characterAssetRegistry.js';
import { DioramaCharacterManager } from './dioramaCharacters.js';
import {
  buildRoomDioramaShell,
  type PcScreenBinding,
  populateVolumetricFurniture,
} from './dioramaFurniture.js';
import { preloadAllPlantGlbs, subscribePlantAssetsReady } from './plantAssetRegistry.js';
import { VoxelGeometryCache } from './voxelMesher.js';
import {
  computeWorkstationErgonomics,
  type WorkstationErgonomicsMap,
} from './workstationErgonomics.js';

export type StationDrawerTab = 'ceo' | 'tasks' | 'memory' | 'finance';

export type DioramaProjectFn = (
  worldX: number,
  worldY: number,
  liftPx?: number,
) => { x: number; y: number; visible: boolean; depthScale?: number };

export interface DioramaStatsSnapshot {
  triangles: number;
  drawCalls: number;
  fpsTier: 0 | 2 | 12 | 60;
  mood: DioramaMoodId;
  characterStyle: DioramaCharacterStyle;
  glError: number;
  azimuthDeg: number;
}

declare global {
  interface Window {
    __vnDioramaStats?: DioramaStatsSnapshot;
    __vnDioramaOrbitBy?: (deltaAzimuthRad: number, deltaPolarRad?: number) => void;
  }
}

export interface DioramaCanvasProps {
  officeState: OfficeState;
  mood: DioramaMoodId;
  characterStyle?: DioramaCharacterStyle;
  showAreas: boolean;
  pendingRedLaneCount: number;
  resetCameraSeq: number;
  projectionRef: React.MutableRefObject<DioramaProjectFn | null>;
  onCharacterClick: (agentId: number) => void;
  onStationClick: (tab: StationDrawerTab) => void;
  tapSelectsFirst?: boolean;
  /** Default left-mouse drag behavior ('orbit' in full screen, 'pan' in Mini PiP). */
  leftDragMode?: 'orbit' | 'pan';
  /** Optional starting camera distance (e.g. wider bird's-eye view in Mini PiP). */
  initialDistance?: number;
}

const LAYER_PICKABLE = 1;
const DUST_MOTE_COUNT = 36;

export function DioramaCanvas({
  officeState,
  mood,
  characterStyle = 'chibi',
  showAreas,
  pendingRedLaneCount,
  resetCameraSeq,
  projectionRef,
  onCharacterClick,
  onStationClick,
  tapSelectsFirst = false,
  leftDragMode = 'orbit',
  initialDistance = 30.8,
}: DioramaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const moodRef = useRef<DioramaMoodId>(mood);
  moodRef.current = mood;
  const charStyleRef = useRef<DioramaCharacterStyle>(characterStyle);
  charStyleRef.current = characterStyle;
  const showAreasRef = useRef<boolean>(showAreas);
  showAreasRef.current = showAreas;
  const pendingRedRef = useRef<number>(pendingRedLaneCount);
  pendingRedRef.current = pendingRedLaneCount;
  const onCharClickRef = useRef(onCharacterClick);
  onCharClickRef.current = onCharacterClick;
  const onStationClickRef = useRef(onStationClick);
  onStationClickRef.current = onStationClick;
  const tapFirstRef = useRef(tapSelectsFirst);
  tapFirstRef.current = tapSelectsFirst;
  const leftDragModeRef = useRef<'orbit' | 'pan'>(leftDragMode);
  leftDragModeRef.current = leftDragMode;

  const orbitRef = useRef({
    azimuth: -0.56,
    polar: 0.82,
    distance: initialDistance,
    targetX: 12,
    targetZ: 9.3,
    isDragging: false,
    isPanning: false,
    startX: 0,
    startY: 0,
    movedPx: 0,
  });

  useEffect(() => {
    const layout = officeState.getLayout();
    orbitRef.current.azimuth = -0.56;
    orbitRef.current.polar = 0.82;
    orbitRef.current.distance = initialDistance;
    orbitRef.current.targetX = layout.cols * 0.5;
    orbitRef.current.targetZ = layout.rows * 0.5;
  }, [officeState, resetCameraSeq, initialDistance]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      stencil: true,
      powerPreference: 'high-performance',
    });
    const glInit = renderer.getContext();
    const dbgInfo = glInit?.getExtension('WEBGL_debug_renderer_info');
    const glRendererName = dbgInfo
      ? String(glInit.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL))
      : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(glRendererName);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = isSoftwareGl ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(DIORAMA_FOV_DEG, 1, 0.25, 220);

    // Studio IBL via PMREM RoomEnvironment (baked once at startup -> realistic wood, ceramic & metal depth)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = DIORAMA_MOOD_PRESETS[moodRef.current].envIntensity;
    roomEnv.dispose();
    pmrem.dispose();

    // Atmospheric Gradient Sky Dome (HDR NaN-safe procedural sky + sun/moon halo)
    const skyUniforms = {
      uTop: { value: new THREE.Color(DIORAMA_MOOD_PRESETS.sunny_afternoon.skyTopHex) },
      uHorizon: { value: new THREE.Color(DIORAMA_MOOD_PRESETS.sunny_afternoon.skyHorizonHex) },
      uSunColor: { value: new THREE.Color(DIORAMA_MOOD_PRESETS.sunny_afternoon.sunGlowHex) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.55, 0.5).normalize() },
    };
    const skyGeo = new THREE.SphereGeometry(140, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position + vec3(1e-5));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldDir;
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        void main() {
          vec3 dir = normalize(vWorldDir + vec3(1e-5));
          float h = clamp(dir.y * 0.65 + 0.35, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(max(0.0001, h), 0.72));
          float sunDot = clamp(dot(dir, normalize(uSunDir + vec3(1e-5))), 0.0, 1.0);
          col += uSunColor * (pow(max(0.0001, sunDot), 360.0) * 0.55 + pow(max(0.0001, sunDot), 6.0) * 0.22);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.frustumCulled = false;
    skyDome.renderOrder = -10;
    scene.add(skyDome);

    const fog = new THREE.Fog(
      DIORAMA_MOOD_PRESETS.sunny_afternoon.fogHex,
      DIORAMA_MOOD_PRESETS.sunny_afternoon.fogNear,
      DIORAMA_MOOD_PRESETS.sunny_afternoon.fogFar,
    );
    scene.fog = fog;

    const initLayout = officeState.getLayout();
    orbitRef.current.targetX = initLayout.cols * 0.5;
    orbitRef.current.targetZ = initLayout.rows * 0.49;

    // Template wall material writing Stencil=1 for behind-wall silhouettes
    const wallStencilTemplate = new THREE.MeshStandardMaterial({
      roughness: 0.85,
      metalness: 0.04,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });

    // Selection Ring
    const ringGeo = new THREE.RingGeometry(0.36, 0.5, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: DIORAMA_SELECTION_RING_HEX,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const selectionRing = new THREE.Mesh(ringGeo, ringMat);
    selectionRing.visible = false;
    selectionRing.renderOrder = 5;
    scene.add(selectionRing);

    // Pulsing CEO Red-Lane Beacon + Memory Cabinet Indicator
    const beaconGeo = new THREE.OctahedronGeometry(0.2, 0);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: DIORAMA_CEO_BEACON_HEX,
      emissive: new THREE.Color(DIORAMA_CEO_BEACON_HEX),
      emissiveIntensity: 1.15,
      roughness: 0.25,
    });
    const ceoBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    ceoBeacon.visible = false;
    scene.add(ceoBeacon);

    const memGlowGeo = new THREE.BoxGeometry(1.55, 0.06, 0.12);
    const memGlowMat = new THREE.MeshBasicMaterial({
      color: DIORAMA_MEMORY_GLOW_HEX,
      transparent: true,
      opacity: 0.72,
    });
    const memoryStrip = new THREE.Mesh(memGlowGeo, memGlowMat);
    scene.add(memoryStrip);

    // Cozy Sunlit Diorama 3-Point + Rim + Desk Lamp Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xfffaf0, 0x8f7a62, 0.72);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffe8c2, 2.35);
    dirLight.castShadow = true;
    const shadowSize = isSoftwareGl ? 512 : 2048;
    dirLight.shadow.mapSize.set(shadowSize, shadowSize);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 72;
    dirLight.shadow.camera.left = -16;
    dirLight.shadow.camera.right = 16;
    dirLight.shadow.camera.top = 14;
    dirLight.shadow.camera.bottom = -14;
    dirLight.shadow.bias = -0.0003;
    dirLight.shadow.normalBias = 0.025;
    dirLight.shadow.radius = 2.6;
    dirLight.shadow.intensity = 0.72;
    scene.add(dirLight);
    scene.add(dirLight.target);

    const fillLight = new THREE.DirectionalLight(0x9ec5ff, 0.42);
    fillLight.position.set(-16, 13, -12);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffd7a8, 0.38);
    rimLight.position.set(-14, 9, 16);
    scene.add(rimLight);

    const workstationLights: THREE.PointLight[] = [];
    for (let i = 0; i < 8; i++) {
      const pl = new THREE.PointLight(DIORAMA_DESK_LAMP_WARM_HEX, 0, 5.6, 1.8);
      pl.castShadow = false;
      scene.add(pl);
      workstationLights.push(pl);
    }

    // HDR Selective Bloom + Subtle Vignette Post-Processing (hardware GPU only; software GL stays direct)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let vignettePass: ShaderPass | null = null;
    let outputPass: OutputPass | null = null;
    if (!isSoftwareGl) {
      const hdrTarget = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        samples: renderer.capabilities.isWebGL2 ? 4 : 0,
        stencilBuffer: true,
      });
      composer = new EffectComposer(renderer, hdrTarget);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(1, 1),
        DIORAMA_MOOD_PRESETS.sunny_afternoon.bloomStrength,
        DIORAMA_MOOD_PRESETS.sunny_afternoon.bloomRadius,
        DIORAMA_MOOD_PRESETS.sunny_afternoon.bloomThreshold,
      );
      composer.addPass(bloomPass);
      outputPass = new OutputPass();
      composer.addPass(outputPass);
      vignettePass = new ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          uStrength: { value: DIORAMA_MOOD_PRESETS.sunny_afternoon.vignetteStrength },
          uSize: { value: 0.84 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D tDiffuse;
          uniform float uStrength;
          uniform float uSize;
          varying vec2 vUv;
          void main() {
            vec4 c = texture2D(tDiffuse, vUv);
            float d = distance(vUv, vec2(0.5));
            c.rgb *= mix(1.0, smoothstep(uSize, uSize - 0.48, d), uStrength);
            gl_FragColor = c;
          }
        `,
      });
      composer.addPass(vignettePass);
    }

    // Floating Sunlit Dust Motes
    const dustPositions = new Float32Array(DUST_MOTE_COUNT * 3);
    const dustSeeds = new Float32Array(DUST_MOTE_COUNT);
    for (let i = 0; i < DUST_MOTE_COUNT; i++) {
      dustSeeds[i] = i * 1.6180339;
      dustPositions[i * 3] = 2 + ((i * 7) % 20);
      dustPositions[i * 3 + 1] = 0.5 + ((i * 3) % 14) * 0.1;
      dustPositions[i * 3 + 2] = 2 + ((i * 11) % 14);
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: DIORAMA_DUST_MOTE_HEX,
      size: 0.075,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    const voxelCache = new VoxelGeometryCache();
    const characterManager = new DioramaCharacterManager();
    const furniturePoolRef: { current: { dispose: () => void } | null } = { current: null };

    let shellHandle = buildRoomDioramaShell(
      officeState.getLayout(),
      wallStencilTemplate,
      showAreasRef.current,
    );
    scene.add(shellHandle.group);
    let lastLayoutRef = officeState.getLayout();
    let lastShowAreas = showAreasRef.current;
    let lastCharStyle = charStyleRef.current;

    const furnitureGroup = new THREE.Group();
    const charactersGroup = new THREE.Group();
    const pickableGroup = new THREE.Group();
    scene.add(furnitureGroup);
    scene.add(charactersGroup);
    scene.add(pickableGroup);

    let pcScreens: PcScreenBinding[] = [];
    let deskLampMaterials: THREE.MeshStandardMaterial[] = [];
    let lastPlacedFurnitureRef: unknown = null;
    let ergonomicsMap: WorkstationErgonomicsMap = computeWorkstationErgonomics(
      officeState.getLayout(),
      officeState.seats,
    );

    const rebuildFurniture3D = (): void => {
      ergonomicsMap = computeWorkstationErgonomics(officeState.getLayout(), officeState.seats);
      const built = populateVolumetricFurniture(
        officeState.getLayout(),
        furnitureGroup,
        shellHandle.northWallAttachmentGroup,
        pickableGroup,
        LAYER_PICKABLE,
        (uid) => officeState.getStationTabForUid(uid),
        voxelCache,
        furniturePoolRef as Parameters<typeof populateVolumetricFurniture>[7],
        ergonomicsMap,
      );
      pcScreens = built.pcScreens;
      deskLampMaterials = built.deskLampMaterials;

      const curPreset = DIORAMA_MOOD_PRESETS[moodRef.current];
      for (const m of deskLampMaterials) {
        m.emissiveIntensity = curPreset.deskLampEmissive;
      }

      for (let i = 0; i < workstationLights.length; i++) {
        const pl = workstationLights[i]!;
        const pos = built.deskLightPositions[i];
        if (pos) {
          pl.position.set(pos[0], pos[1], pos[2]);
          pl.intensity = curPreset.deskLampIntensity;
        } else {
          pl.position.set(0, 0, 0);
          pl.intensity = 0;
        }
      }

      if (built.ceoBeaconPos) {
        ceoBeacon.position.set(built.ceoBeaconPos[0], built.ceoBeaconPos[1], built.ceoBeaconPos[2]);
      }
      if (built.memoryStripPos) {
        memoryStrip.position.set(
          built.memoryStripPos[0],
          built.memoryStripPos[1],
          built.memoryStripPos[2],
        );
        memoryStrip.visible = true;
      } else {
        memoryStrip.visible = false;
      }
      renderer.shadowMap.needsUpdate = true;
    };

    const applyMoodLighting = (mId: DioramaMoodId): void => {
      const preset = DIORAMA_MOOD_PRESETS[mId];
      scene.background = new THREE.Color(preset.bgHex);
      scene.environmentIntensity = preset.envIntensity;

      skyUniforms.uTop.value.setHex(preset.skyTopHex);
      skyUniforms.uHorizon.value.setHex(preset.skyHorizonHex);
      skyUniforms.uSunColor.value.setHex(preset.sunGlowHex);
      skyUniforms.uSunDir.value.set(preset.dirPos[0], preset.dirPos[1], preset.dirPos[2]).normalize();

      fog.color.setHex(preset.fogHex);
      fog.near = preset.fogNear;
      fog.far = preset.fogFar;

      shellHandle.lawnMaterial.color.setHex(preset.lawnHex);
      for (const gm of shellHandle.windowGlowMaterials) {
        gm.emissiveIntensity = preset.deskLampEmissive * 0.9;
      }
      for (const lm of deskLampMaterials) {
        lm.emissiveIntensity = preset.deskLampEmissive;
      }

      hemiLight.color.setHex(preset.hemiSkyHex);
      hemiLight.groundColor.setHex(preset.hemiGroundHex);
      hemiLight.intensity = preset.hemiIntensity;
      dirLight.color.setHex(preset.dirHex);
      dirLight.intensity = preset.dirIntensity;
      dirLight.shadow.intensity = preset.shadowIntensity;

      const curLayout = officeState.getLayout();
      const cx = curLayout.cols * 0.5;
      const cz = curLayout.rows * 0.5;
      dirLight.target.position.set(cx, 0, cz);
      dirLight.position.set(cx + preset.dirPos[0], preset.dirPos[1], cz + preset.dirPos[2]);

      fillLight.color.setHex(preset.fillHex);
      fillLight.intensity = preset.fillIntensity;
      rimLight.color.setHex(preset.rimHex);
      rimLight.intensity = preset.rimIntensity;
      dustMat.opacity = preset.dustOpacity;
      renderer.toneMappingExposure = preset.exposure;

      if (bloomPass) {
        bloomPass.strength = preset.bloomStrength;
        bloomPass.radius = preset.bloomRadius;
        bloomPass.threshold = preset.bloomThreshold;
      }
      if (vignettePass?.uniforms?.uStrength) {
        vignettePass.uniforms.uStrength.value = preset.vignetteStrength;
      }

      for (const pl of workstationLights) {
        if (pl.position.lengthSq() > 0.1) {
          pl.intensity = preset.deskLampIntensity;
        }
      }
      renderer.shadowMap.needsUpdate = true;
    };

    let activeMood: DioramaMoodId | null = null;
    let widthCss = 1;
    let heightCss = 1;
    let dpr = 1;

    let orbitDirty = true;
    let plantsDirty = false;
    preloadAllPlantGlbs();
    const unsubscribeGlbReady = subscribeCharacterAssetsReady(() => {
      orbitDirty = true;
      renderer.shadowMap.needsUpdate = true;
    });
    const unsubscribePlantsReady = subscribePlantAssetsReady(() => {
      plantsDirty = true;
      orbitDirty = true;
      renderer.shadowMap.needsUpdate = true;
    });
    const syncViewportSize = (): void => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      widthCss = rect.width;
      heightCss = rect.height;
      dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(widthCss, heightCss, false);
      if (composer) {
        composer.setPixelRatio(dpr);
        composer.setSize(widthCss, heightCss);
      }
      if (bloomPass) {
        bloomPass.resolution.set(widthCss, heightCss);
      }
      camera.aspect = widthCss / heightCss;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      orbitDirty = true;
      renderer.shadowMap.needsUpdate = true;
    };

    syncViewportSize();
    const resizeObs = new ResizeObserver(syncViewportSize);
    if (canvas.parentElement) resizeObs.observe(canvas.parentElement);

    const projVec = new THREE.Vector3();
    const worldAnchor = new THREE.Vector3();
    projectionRef.current = (worldX: number, worldY: number, liftPx = 25) => {
      const wx = worldX / TILE_SIZE;
      const wz = worldY / TILE_SIZE;
      const wy = liftPx / TILE_SIZE;
      worldAnchor.set(wx, wy, wz);
      const camDist = camera.position.distanceTo(worldAnchor);
      projVec.copy(worldAnchor).project(camera);
      if (projVec.z < -1 || projVec.z > 1) {
        return { x: -9999, y: -9999, visible: false, depthScale: 1 };
      }
      const rawX = (projVec.x * 0.5 + 0.5) * widthCss;
      const rawY = (-projVec.y * 0.5 + 0.5) * heightCss;
      const depthScale = compute3DLabelDepthScale(camDist);
      return {
        x: Math.round(rawX * dpr) / dpr,
        y: Math.round(rawY * dpr) / dpr,
        visible: true,
        depthScale,
      };
    };

    window.__vnDioramaOrbitBy = (dAz: number, dPol = 0) => {
      orbitRef.current.azimuth += dAz;
      orbitRef.current.polar = Math.max(0.35, Math.min(1.3, orbitRef.current.polar + dPol));
      orbitDirty = true;
      renderer.shadowMap.needsUpdate = true;
    };

    // Pointer / Wheel / Raycaster Interactions
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(LAYER_PICKABLE);
    const ndc = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const groundHit = new THREE.Vector3();

    const pickAtClient = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(pickableGroup.children, false);
      return hits.length > 0 ? hits[0]!.object.userData : null;
    };

    const onPointerDown = (e: PointerEvent): void => {
      orbitRef.current.isDragging = true;
      if (leftDragModeRef.current === 'pan') {
        orbitRef.current.isPanning = (e.button === 0 && !e.shiftKey) || e.button === 1;
      } else {
        orbitRef.current.isPanning = e.button === 1 || e.button === 2 || e.shiftKey;
      }
      orbitRef.current.startX = e.clientX;
      orbitRef.current.startY = e.clientY;
      orbitRef.current.movedPx = 0;
      canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent): void => {
      if (!orbitRef.current.isDragging) {
        const hit = pickAtClient(e.clientX, e.clientY);
        officeState.hoveredAgentId =
          hit?.pickKind === 'character' ? (hit.agentId as number) : null;
        canvas.style.cursor = hit ? 'pointer' : 'grab';
        return;
      }
      const dx = e.clientX - orbitRef.current.startX;
      const dy = e.clientY - orbitRef.current.startY;
      orbitRef.current.startX = e.clientX;
      orbitRef.current.startY = e.clientY;
      orbitRef.current.movedPx += Math.abs(dx) + Math.abs(dy);

      if (orbitRef.current.isPanning) {
        officeState.cameraFollowId = null;
        const panScale = orbitRef.current.distance * 0.0022;
        const cosA = Math.cos(orbitRef.current.azimuth);
        const sinA = Math.sin(orbitRef.current.azimuth);
        orbitRef.current.targetX -= (dx * cosA + dy * sinA) * panScale;
        orbitRef.current.targetZ -= (-dx * sinA + dy * cosA) * panScale;
      } else {
        orbitRef.current.azimuth -= dx * 0.0075;
        orbitRef.current.polar = Math.max(0.35, Math.min(1.3, orbitRef.current.polar - dy * 0.006));
      }
      renderer.shadowMap.needsUpdate = true;
    };

    const onPointerUp = (e: PointerEvent): void => {
      if (!orbitRef.current.isDragging) return;
      orbitRef.current.isDragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }

      if (orbitRef.current.movedPx > 6 || e.button !== 0) return;

      const hit = pickAtClient(e.clientX, e.clientY);
      if (hit?.pickKind === 'character') {
        const id = hit.agentId as number;
        officeState.dismissBubble(id);
        if (tapFirstRef.current) {
          if (officeState.selectedAgentId === id) {
            onCharClickRef.current(id);
          } else {
            officeState.selectedAgentId = id;
            officeState.cameraFollowId = id;
          }
          return;
        }
        officeState.selectedAgentId = id;
        officeState.cameraFollowId = id;
        onCharClickRef.current(id);
        return;
      }

      if (hit?.pickKind === 'pet') {
        const petId = hit.petId as string;
        officeState.showPetBubble(petId);
        return;
      }

      if (hit?.pickKind === 'station') {
        onStationClickRef.current(hit.stationTab as StationDrawerTab);
        return;
      }

      const rect = canvas.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(groundPlane, groundHit)) {
        const col = Math.floor(groundHit.x);
        const row = Math.floor(groundHit.z);
        const stTab = officeState.getStationAt(col * TILE_SIZE + 8, row * TILE_SIZE + 8);
        if (stTab) {
          onStationClickRef.current(stTab);
          return;
        }
      }
      officeState.selectedAgentId = null;
      officeState.cameraFollowId = null;
    };

    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      orbitRef.current.distance = Math.max(
        8.5,
        Math.min(44, orbitRef.current.distance + e.deltaY * 0.018),
      );
    };

    const onContextMenu = (e: MouseEvent): void => e.preventDefault();

    let contextLost = false;
    const onContextLost = (e: Event): void => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = (): void => {
      contextLost = false;
      lastPlacedFurnitureRef = null;
      renderer.shadowMap.needsUpdate = true;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    // 4-Tier Adaptive Render & Simulation Loop
    let rafId = 0;
    let lastSimTime = performance.now();
    let lastDrawTime = 0;

    const loop = (now: number): void => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min((now - lastSimTime) / 1000, 0.1);
      lastSimTime = now;

      if (document.visibilityState === 'hidden' || contextLost) {
        window.__vnDioramaStats = {
          triangles: 0,
          drawCalls: 0,
          fpsTier: 0,
          mood: moodRef.current,
          characterStyle: charStyleRef.current,
          glError: 0,
          azimuthDeg: Math.round((orbitRef.current.azimuth * 180) / Math.PI),
        };
        return;
      }

      officeState.update(dt);

      const chars = officeState.getCharacters();
      let anyWalking = false;
      let anyActiveTyping = false;
      for (const ch of chars) {
        if (ch.state === CharacterState.WALK || ch.matrixEffect !== null) anyWalking = true;
        if (ch.isActive || ch.blinkShut > 0) anyActiveTyping = true;
      }
      for (const pet of officeState.pets) {
        if (pet.path.length > 0) anyWalking = true;
      }

      const styleChanged = lastCharStyle !== charStyleRef.current;
      if (styleChanged) lastCharStyle = charStyleRef.current;
      const moodChanged = activeMood !== moodRef.current;
      const urgentRedraw = styleChanged || moodChanged || orbitDirty;

      const fpsTier: 2 | 12 | 60 =
        orbitRef.current.isDragging ||
        anyWalking ||
        officeState.cameraFollowId !== null ||
        urgentRedraw
          ? 60
          : anyActiveTyping || pendingRedRef.current > 0
            ? 12
            : 2;

      const baseInterval = fpsTier === 60 ? 0 : fpsTier === 12 ? 78 : 480;
      const minFrameIntervalMs =
        isSoftwareGl && !orbitRef.current.isDragging ? Math.max(baseInterval, 260) : baseInterval;
      if (!urgentRedraw && now - lastDrawTime < minFrameIntervalMs) return;
      orbitDirty = false;
      lastDrawTime = now;

      // Rebuild shell if layout, Area visibility, or newly-loaded CC0 botanical GLBs changed
      if (
        officeState.getLayout() !== lastLayoutRef ||
        showAreasRef.current !== lastShowAreas ||
        plantsDirty
      ) {
        plantsDirty = false;
        scene.remove(shellHandle.group);
        shellHandle.dispose();
        shellHandle = buildRoomDioramaShell(
          officeState.getLayout(),
          wallStencilTemplate,
          showAreasRef.current,
        );
        scene.add(shellHandle.group);
        lastLayoutRef = officeState.getLayout();
        lastShowAreas = showAreasRef.current;
        lastPlacedFurnitureRef = null;
        activeMood = null;
      }

      if (officeState.getLayout().furniture !== lastPlacedFurnitureRef) {
        rebuildFurniture3D();
        lastPlacedFurnitureRef = officeState.getLayout().furniture;
      }

      if (activeMood !== moodRef.current) {
        activeMood = moodRef.current;
        applyMoodLighting(activeMood);
      }

      // Camera Follow & Spherical Orbit Position
      if (officeState.cameraFollowId !== null) {
        const followCh = officeState.characters.get(officeState.cameraFollowId);
        if (followCh) {
          orbitRef.current.targetX +=
            (followCh.x / TILE_SIZE - orbitRef.current.targetX) * CAMERA_FOLLOW_LERP;
          orbitRef.current.targetZ +=
            (followCh.y / TILE_SIZE - orbitRef.current.targetZ) * CAMERA_FOLLOW_LERP;
        }
      }

      const { azimuth, polar, distance, targetX, targetZ } = orbitRef.current;
      const sinP = Math.sin(polar);
      camera.position.set(
        targetX + distance * sinP * Math.sin(azimuth),
        distance * Math.cos(polar),
        targetZ + distance * sinP * Math.cos(azimuth),
      );
      camera.lookAt(targetX, 0.5, targetZ);
      camera.updateMatrixWorld();

      // Smooth Dynamic Camera-Facing Wall Cutaway + Gentle Exterior Tree Breeze
      if (shellHandle.updateWallCutaway(azimuth, Math.max(dt, 0.03))) {
        renderer.shadowMap.needsUpdate = true;
      }
      shellHandle.updateAmbient(now * 0.001);
      skyDome.position.copy(camera.position);

      // Update PC Monitor Emissive Screens based on seated/active staff
      const baseGlow = DIORAMA_MOOD_PRESETS[moodRef.current].pcScreenGlow;
      const activePcUids = new Set<string>();
      const occupiedPcUids = new Set<string>();
      for (const ch of chars) {
        if (!ch.seatId) continue;
        const pcUid = officeState.seatWorkstations.get(ch.seatId);
        if (!pcUid) continue;
        occupiedPcUids.add(pcUid);
        if (ch.isActive || ch.state === CharacterState.TYPE) {
          activePcUids.add(pcUid);
        }
      }
      for (const pc of pcScreens) {
        pc.screenMaterial.emissiveIntensity = activePcUids.has(pc.uid)
          ? baseGlow + 0.85
          : occupiedPcUids.has(pc.uid)
            ? baseGlow + 0.35
            : baseGlow * 0.45;
      }

      // Animate Floating Sunlit Dust Motes
      const curCols = Math.max(8, officeState.getLayout().cols - 2);
      const curRows = Math.max(8, officeState.getLayout().rows - 2);
      const posAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < DUST_MOTE_COUNT; i++) {
        const s = dustSeeds[i]!;
        const x = 1.5 + (((s * 5.3 + now * 0.00018) % curCols) + curCols) % curCols;
        const y = 0.45 + Math.sin(now * 0.0008 + s) * 0.35 + (i % 5) * 0.24;
        const z = 1.5 + (((s * 3.7 + Math.cos(now * 0.0004 + s) * 0.6) % curRows) + curRows) % curRows;
        posAttr.setXYZ(i, x, y, z);
      }
      posAttr.needsUpdate = true;

      // Update CEO Red-Lane Beacon
      if (pendingRedRef.current > 0) {
        ceoBeacon.visible = true;
        ceoBeacon.rotation.y = now * 0.0028;
        ceoBeacon.position.y = 1.56 + Math.sin(now * 0.005) * 0.09;
      } else {
        ceoBeacon.visible = false;
      }

      // Sync 9 Rigged CC0 GLB Cozy Clay Characters + Robot Subagents + Pets
      characterManager.syncCharacters(
        chars,
        charStyleRef.current,
        now,
        charactersGroup,
        pickableGroup,
        LAYER_PICKABLE,
        voxelCache,
        officeState.selectedAgentId,
        selectionRing,
        officeState.seats,
        ergonomicsMap,
        dt,
      );

      characterManager.syncPets(
        officeState.pets,
        getPetSprites,
        charStyleRef.current,
        now,
        charactersGroup,
        pickableGroup,
        LAYER_PICKABLE,
        voxelCache,
      );

      if (anyWalking || styleChanged) {
        renderer.shadowMap.needsUpdate = true;
      }

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      const gl = renderer.getContext();
      window.__vnDioramaStats = {
        triangles: renderer.info.render.triangles,
        drawCalls: renderer.info.render.calls,
        fpsTier,
        mood: moodRef.current,
        characterStyle: charStyleRef.current,
        glError: gl ? gl.getError() : 0,
        azimuthDeg: Math.round((azimuth * 180) / Math.PI),
      };
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      unsubscribeGlbReady();
      unsubscribePlantsReady();
      projectionRef.current = null;
      delete window.__vnDioramaOrbitBy;
      resizeObs.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      furniturePoolRef.current?.dispose();
      characterManager.dispose();
      shellHandle.dispose();
      voxelCache.disposeAll();
      envRT.dispose();
      skyGeo.dispose();
      skyMat.dispose();
      bloomPass?.dispose();
      outputPass?.dispose();
      vignettePass?.dispose();
      composer?.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
      memGlowGeo.dispose();
      memGlowMat.dispose();
      wallStencilTemplate.dispose();
      renderer.dispose();
    };
  }, [officeState, projectionRef]);

  return (
    <canvas
      ref={canvasRef}
      data-testid={DIORAMA_CANVAS_TEST_ID}
      className="block w-full h-full touch-none select-none"
    />
  );
}
