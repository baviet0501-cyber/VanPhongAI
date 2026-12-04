import * as THREE from 'three';

import { FACE_EXPRESSION_COLORS, formatFaceBlushInnerColor } from '../../constants.js';

export type FaceExpressionState = 'working' | 'idle' | 'walking' | 'waiting' | 'done';

export interface FaceOverlayHandle {
  mesh: THREE.Mesh;
  currentState: FaceExpressionState;
  currentBlink: boolean;
  updateExpression: (state: FaceExpressionState, blinking: boolean) => void;
  dispose: () => void;
}

const FACE_TEX_SIZE = 128;

interface CanvasGradientLike {
  addColorStop(offset: number, color: string): void;
}

interface Canvas2DLike {
  fillStyle: string | CanvasGradientLike;
  strokeStyle: string | CanvasGradientLike;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  clearRect(x: number, y: number, w: number, h: number): void;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradientLike;
  beginPath(): void;
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
  ): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise?: boolean,
  ): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  fill(): void;
  stroke(): void;
}

interface CanvasElementLike {
  width: number;
  height: number;
  getContext(type: '2d'): Canvas2DLike | null;
}

function drawExpressionToContext(
  ctx: Canvas2DLike,
  state: FaceExpressionState,
  blinking: boolean,
  skinHex: string,
): void {
  const s = FACE_TEX_SIZE;
  ctx.clearRect(0, 0, s, s);

  // 1. Soft Cozy Pastel Rosy Cheeks (present on all states, warmer on done/walking)
  const blushAlpha = state === 'done' ? 0.62 : state === 'walking' ? 0.5 : 0.42;
  const drawBlush = (cx: number, cy: number) => {
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 17);
    grad.addColorStop(0, formatFaceBlushInnerColor(blushAlpha));
    grad.addColorStop(1, FACE_EXPRESSION_COLORS.blushOuter);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 17, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBlush(28, 82);
  drawBlush(100, 82);

  // 2. Eye Highlights / Blinking Eyelids / Happy ^ ^ Arcs
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (blinking) {
    // Soft skin-toned cover + cute closed curved lash line
    ctx.fillStyle = skinHex;
    ctx.beginPath();
    ctx.ellipse(42, 66, 12, 11, 0, 0, Math.PI * 2);
    ctx.ellipse(86, 66, 12, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = FACE_EXPRESSION_COLORS.lashStroke;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(42, 68, 8, Math.PI * 0.12, Math.PI * 0.88, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(86, 68, 8, Math.PI * 0.12, Math.PI * 0.88, false);
    ctx.stroke();
  } else if (state === 'done') {
    // Joyful ^ ^ smiling eyes + twin golden sparkles
    ctx.fillStyle = skinHex;
    ctx.beginPath();
    ctx.ellipse(42, 66, 12, 11, 0, 0, Math.PI * 2);
    ctx.ellipse(86, 66, 12, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = FACE_EXPRESSION_COLORS.lashStroke;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(42, 70, 8.5, Math.PI * 1.15, Math.PI * 1.85, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(86, 70, 8.5, Math.PI * 1.15, Math.PI * 1.85, false);
    ctx.stroke();

    // Cheerful sparkle star near temple
    ctx.fillStyle = FACE_EXPRESSION_COLORS.sparkleFill;
    ctx.beginPath();
    ctx.arc(108, 34, 6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Subtle glossy white eye catchlights overlaid on Kenney's cute dark pupils
    ctx.fillStyle = FACE_EXPRESSION_COLORS.catchlightFill;
    const shiftX = state === 'working' ? 2 : 0;
    ctx.beginPath();
    ctx.arc(44 + shiftX, 62, 3.2, 0, Math.PI * 2);
    ctx.arc(88 + shiftX, 62, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. State-specific expressive eyebrows / mood cues
  if (state === 'working') {
    // Cute focused brows angled gently inward
    ctx.strokeStyle = FACE_EXPRESSION_COLORS.browWorking;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(32, 47);
    ctx.lineTo(50, 51);
    ctx.moveTo(96, 47);
    ctx.lineTo(78, 51);
    ctx.stroke();
  } else if (state === 'waiting') {
    // Surprised raised brows + light blue teardrop cue
    ctx.strokeStyle = FACE_EXPRESSION_COLORS.browWaiting;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(42, 52, 9, Math.PI * 1.15, Math.PI * 1.85, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(86, 52, 9, Math.PI * 1.15, Math.PI * 1.85, false);
    ctx.stroke();

    ctx.fillStyle = FACE_EXPRESSION_COLORS.teardropFill;
    ctx.beginPath();
    ctx.moveTo(110, 32);
    ctx.quadraticCurveTo(118, 46, 110, 50);
    ctx.quadraticCurveTo(102, 46, 110, 32);
    ctx.fill();
  } else if (state === 'walking') {
    // Cheerful uplifted brows
    ctx.strokeStyle = FACE_EXPRESSION_COLORS.browWalking;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(42, 50, 8, Math.PI * 1.2, Math.PI * 1.8, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(86, 50, 8, Math.PI * 1.2, Math.PI * 1.8, false);
    ctx.stroke();
  }
}

/**
 * Creates a lightweight transparent dynamic facial expression overlay mounted on a character's
 * head bone so all 5 OfficeState moods + blinking read crisply on any CC0 GLB or fallback head.
 */
export function createCharacterFaceOverlay(skinHexNum = 0xf1c29b): FaceOverlayHandle {
  const skinHex = `#${skinHexNum.toString(16).padStart(6, '0')}`;
  let canvas: CanvasElementLike | null = null;
  let ctx: Canvas2DLike | null = null;
  let texture: THREE.Texture;

  const doc = (globalThis as { document?: { createElement: (tag: string) => CanvasElementLike } })
    .document;
  if (doc) {
    canvas = doc.createElement('canvas');
    canvas.width = FACE_TEX_SIZE;
    canvas.height = FACE_TEX_SIZE;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
  }

  if (canvas && ctx) {
    drawExpressionToContext(ctx, 'idle', false, skinHex);
    const cTex = new THREE.CanvasTexture(
      canvas as unknown as ConstructorParameters<typeof THREE.CanvasTexture>[0],
    );
    cTex.colorSpace = THREE.SRGBColorSpace;
    cTex.magFilter = THREE.LinearFilter;
    cTex.minFilter = THREE.LinearFilter;
    cTex.needsUpdate = true;
    texture = cTex;
  } else {
    // Headless Node / Vitest fallback texture (zero crash without DOM 2D canvas)
    const empty = new Uint8Array(4 * 4 * 4);
    const dTex = new THREE.DataTexture(empty, 4, 4, THREE.RGBAFormat);
    dTex.colorSpace = THREE.SRGBColorSpace;
    dTex.needsUpdate = true;
    texture = dTex;
  }

  const geo = new THREE.PlaneGeometry(0.28, 0.22);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'vn-face-overlay';
  // Positioned flush on front of Kenney Mini Character head (head bone at y=0.343, face front z≈+0.172)
  mesh.position.set(0, 0.138, 0.178);
  mesh.renderOrder = 14;

  const handle: FaceOverlayHandle = {
    mesh,
    currentState: 'idle',
    currentBlink: false,
    updateExpression(state: FaceExpressionState, blinking: boolean) {
      if (handle.currentState === state && handle.currentBlink === blinking) return;
      handle.currentState = state;
      handle.currentBlink = blinking;
      if (ctx) {
        drawExpressionToContext(ctx, state, blinking, skinHex);
        texture.needsUpdate = true;
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      texture.dispose();
    },
  };

  return handle;
}
