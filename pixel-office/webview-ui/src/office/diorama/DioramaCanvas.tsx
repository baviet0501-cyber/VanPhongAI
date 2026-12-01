import { useEffect, useRef } from 'react';
import * as THREE from 'three';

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
import type { OfficeState } from '../engine/officeState.js';
import { getPetSprites } from '../sprites/petSpriteData.js';
import { CharacterState, TILE_SIZE } from '../types.js';
import { DioramaCharacterManager } from './dioramaCharacters.js';
import {
  buildRoomDioramaShell,
  type PcScreenBinding,
  populateVolumetricFurniture,
} from './dioramaFurniture.js';
import { VoxelGeometryCache } from './voxelMesher.js';

export type StationDrawerTab = 'ceo' | 'tasks' | 'memory' | 'finance';

export type DioramaProjectFn = (
  worldX: number,
  worldY: number,
  liftPx?: number,
) => { x: number; y: number; visible: boolean };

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

  const orbitRef = useRef({
    azimuth: -0.56,
    polar: 0.84,
    distance: 29.0,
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
    orbitRef.current.polar = 0.84;
    orbitRef.current.distance = 29.0;
    orbitRef.current.targetX = layout.cols * 0.5;
    orbitRef.current.targetZ = layout.rows * 0.5;
  }, [officeState, resetCameraSeq]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      stencil: true,
      powerPreference: 'default',
    });
    const glInit = renderer.getContext();
    const dbgInfo = glInit?.getExtension('WEBGL_debug_renderer_info');
    const glRendererName = dbgInfo
      ? String(glInit.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL))
      : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(glRendererName);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = isSoftwareGl ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(DIORAMA_FOV_DEG, 1, 0.25, 180);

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

    // Cozy Sunlit Diorama 3-Point + Desk Lamp Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xd6cab8, 1.45);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff7e8, 2.05);
    dirLight.castShadow = true;
    const shadowSize = isSoftwareGl ? 512 : 1536;
    dirLight.shadow.mapSize.set(shadowSize, shadowSize);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 80;
    dirLight.shadow.camera.left = -18;
    dirLight.shadow.camera.right = 18;
    dirLight.shadow.camera.top = 16;
    dirLight.shadow.camera.bottom = -16;
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.normalBias = 0.02;
    scene.add(dirLight);
    scene.add(dirLight.target);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
    fillLight.position.set(-16, 14, -12);
    scene.add(fillLight);

    const workstationLights: THREE.PointLight[] = [];
    for (let i = 0; i < 8; i++) {
      const pl = new THREE.PointLight(DIORAMA_DESK_LAMP_WARM_HEX, 0, 5.4, 1.7);
      pl.castShadow = false;
      scene.add(pl);
      workstationLights.push(pl);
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
    let lastPlacedFurnitureRef: unknown = null;

    const rebuildFurniture3D = (): void => {
      const built = populateVolumetricFurniture(
        officeState.getLayout(),
        furnitureGroup,
        shellHandle.northWallAttachmentGroup,
        pickableGroup,
        LAYER_PICKABLE,
        (uid) => officeState.getStationTabForUid(uid),
        voxelCache,
        furniturePoolRef as Parameters<typeof populateVolumetricFurniture>[7],
      );
      pcScreens = built.pcScreens;

      for (let i = 0; i < workstationLights.length; i++) {
        const pl = workstationLights[i]!;
        const pos = built.deskLightPositions[i];
        if (pos) {
          pl.position.set(pos[0], pos[1], pos[2]);
          pl.intensity = DIORAMA_MOOD_PRESETS[moodRef.current].deskLampIntensity;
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
      shellHandle.lawnMaterial.color.setHex(preset.lawnHex);
      hemiLight.color.setHex(preset.hemiSkyHex);
      hemiLight.groundColor.setHex(preset.hemiGroundHex);
      hemiLight.intensity = preset.hemiIntensity;
      dirLight.color.setHex(preset.dirHex);
      dirLight.intensity = preset.dirIntensity;

      const curLayout = officeState.getLayout();
      const cx = curLayout.cols * 0.5;
      const cz = curLayout.rows * 0.5;
      dirLight.target.position.set(cx, 0, cz);
      dirLight.position.set(cx + preset.dirPos[0], preset.dirPos[1], cz + preset.dirPos[2]);

      fillLight.color.setHex(preset.fillHex);
      fillLight.intensity = preset.fillIntensity;
      dustMat.opacity = preset.dustOpacity;
      renderer.toneMappingExposure = preset.exposure;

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
      camera.aspect = widthCss / heightCss;
      camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    };

    syncViewportSize();
    const resizeObs = new ResizeObserver(syncViewportSize);
    if (canvas.parentElement) resizeObs.observe(canvas.parentElement);

    const projVec = new THREE.Vector3();
    projectionRef.current = (worldX: number, worldY: number, liftPx = 25) => {
      const wx = worldX / TILE_SIZE;
      const wz = worldY / TILE_SIZE;
      const wy = liftPx / TILE_SIZE;
      projVec.set(wx, wy, wz).project(camera);
      if (projVec.z < -1 || projVec.z > 1) {
        return { x: -9999, y: -9999, visible: false };
      }
      const rawX = (projVec.x * 0.5 + 0.5) * widthCss;
      const rawY = (-projVec.y * 0.5 + 0.5) * heightCss;
      return {
        x: Math.round(rawX * dpr) / dpr,
        y: Math.round(rawY * dpr) / dpr,
        visible: true,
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
      orbitRef.current.isPanning = e.button === 1 || e.button === 2 || e.shiftKey;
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

      // Rebuild shell if layout or Area visibility changed
      if (officeState.getLayout() !== lastLayoutRef || showAreasRef.current !== lastShowAreas) {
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

      // Smooth Dynamic Camera-Facing Wall Cutaway!
      if (shellHandle.updateWallCutaway(azimuth, Math.max(dt, 0.03))) {
        renderer.shadowMap.needsUpdate = true;
      }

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
          ? baseGlow + 0.45
          : occupiedPcUids.has(pc.uid)
            ? baseGlow + 0.18
            : baseGlow * 0.4;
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

      // Sync 9 Characters + Subagents + Pets in Chibi 3D or GazPrash QUAD Voxel 3D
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

      renderer.render(scene, camera);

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
