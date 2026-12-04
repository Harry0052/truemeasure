import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { cssVar } from './ui';
import type { Photo, RealBench } from './data';

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Board fragment shader: works in board millimetres. Draws the ChArUco square pattern, a 10 mm
// grid, and each printed marker, coloured by whether the engine used it for the plane fit, kept
// it as the hold-out check, or did not see it in this photograph.
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform vec2 uSize; uniform float uSquare; uniform float uMarker;
uniform vec2 uMarkers[17]; uniform float uRole[17];
uniform vec3 uPaper; uniform vec3 uShade; uniform vec3 uGrid; uniform vec3 uFit; uniform vec3 uCheck; uniform vec3 uUnseen;
void main() {
  vec2 p = vec2(vUv.x * uSize.x, (1.0 - vUv.y) * uSize.y);
  vec2 sq = floor(p / uSquare);
  vec3 col = mix(uPaper, uShade, mod(sq.x + sq.y, 2.0) * 0.55);
  vec2 g = abs(fract(p / 10.0 - 0.5) - 0.5) / fwidth(p / 10.0);
  col = mix(col, uGrid, (1.0 - min(min(g.x, g.y), 1.0)) * 0.3);
  for (int i = 0; i < 17; i++) {
    vec2 d = p - uMarkers[i];
    if (d.x >= 0.0 && d.y >= 0.0 && d.x <= uMarker && d.y <= uMarker) {
      float r = uRole[i];
      vec3 c = r > 1.5 ? uCheck : (r > 0.5 ? uFit : uUnseen);
      float edge = max(abs(d.x / uMarker - 0.5), abs(d.y / uMarker - 0.5));
      col = edge > 0.36 ? vec3(0.07) : c;
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const rgb = (name: string): THREE.Color => new THREE.Color(cssVar(name) || '#888888');

export type SceneState = {
  photo: Photo;
  profile: 'bench' | 'strict';
  a: number;
  b: number;
  endpoints: number[] | null; // ax, ay, bx, by in board mm when measured
};

export class BoardScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private material: THREE.ShaderMaterial;
  private dynamic = new THREE.Group();
  private frame = 0;
  private bench: RealBench;

  constructor(private canvas: HTMLCanvasElement, bench: RealBench) {
    this.bench = bench;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const { width_mm: W, height_mm: H, markers, square_mm, marker_mm } = bench.board;
    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 20000);
    this.camera.position.set(W / 2 + 40, -H / 2 - 170, 330);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(W / 2, -H / 2, 0);
    this.controls.listenToKeyEvents(canvas);
    this.controls.update();
    this.controls.addEventListener('change', () => this.request());
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uSize: { value: new THREE.Vector2(W, H) },
        uSquare: { value: square_mm },
        uMarker: { value: marker_mm },
        uMarkers: { value: markers.map((m) => new THREE.Vector2(m.x_mm, m.y_mm)) },
        uRole: { value: markers.map(() => 0) },
        uPaper: { value: new THREE.Color() },
        uShade: { value: new THREE.Color() },
        uGrid: { value: new THREE.Color() },
        uFit: { value: new THREE.Color() },
        uCheck: { value: new THREE.Color() },
        uUnseen: { value: new THREE.Color() },
      },
      side: THREE.DoubleSide,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, H), this.material);
    plane.position.set(W / 2, -H / 2, 0);
    this.scene.add(plane, this.dynamic);
    this.recolor();
    window.addEventListener('themechange', () => {
      this.recolor();
      this.request();
    });
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement ?? canvas);
    this.resize();
  }

  private recolor(): void {
    const u = this.material.uniforms as Record<string, { value: THREE.Color }>;
    u.uPaper!.value = rgb('--surface');
    u.uShade!.value = rgb('--surface-2').lerp(rgb('--axis'), 0.35);
    u.uGrid!.value = rgb('--axis');
    u.uFit!.value = rgb('--series-3');
    u.uCheck!.value = rgb('--series-4');
    u.uUnseen!.value = rgb('--text-2');
  }

  private resize(): void {
    const box = this.canvas.parentElement ?? this.canvas;
    const w = Math.max(box.clientWidth, 200);
    const h = Math.max(box.clientHeight, 200);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.request();
  }

  private request(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.renderer.render(this.scene, this.camera);
    });
  }

  /** Board millimetres (x right, y down, z into the board) to three.js world (y up, z toward viewer). */
  private static w(x: number, y: number, z = 0): THREE.Vector3 {
    return new THREE.Vector3(x, -y, -z);
  }

  update(state: SceneState): void {
    const { photo, profile } = state;
    const prof = photo[profile];
    const roles = this.bench.board.markers.map((m) =>
      prof.check_ids.includes(m.id) ? 2 : prof.fit_ids.includes(m.id) ? 1 : 0,
    );
    this.material.uniforms.uRole!.value = roles;
    this.dynamic.clear();
    const accent = rgb('--accent');
    const text = rgb('--text');
    const ca = photo.charuco[state.a];
    const cb = photo.charuco[state.b];
    if (ca && cb) {
      const e = state.endpoints;
      const pa = BoardScene.w(e?.[0] ?? ca.x_mm, e?.[1] ?? ca.y_mm, 0);
      const pb = BoardScene.w(e?.[2] ?? cb.x_mm, e?.[3] ?? cb.y_mm, 0);
      for (const p of [pa, pb]) {
        const s = new THREE.Mesh(
          new THREE.SphereGeometry(3.2, 16, 12),
          new THREE.MeshBasicMaterial({ color: e ? accent : text }),
        );
        s.position.copy(p);
        this.dynamic.add(s);
      }
      this.dynamic.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([pa, pb]),
          new THREE.LineBasicMaterial({ color: e ? accent : text }),
        ),
      );
    }
    if (photo.pose) {
      const { R, camera_mm: C } = photo.pose;
      const { fx, fy, cx, cy } = this.bench.intrinsics;
      const depth = 0.2 * Math.hypot(C[0]!, C[1]!, C[2]!);
      const corner = (u: number, v: number): THREE.Vector3 => {
        const d = [((u - cx) / fx) * depth, ((v - cy) / fy) * depth, depth];
        // world = C + R^T d
        const wx = C[0]! + R[0]! * d[0]! + R[3]! * d[1]! + R[6]! * d[2]!;
        const wy = C[1]! + R[1]! * d[0]! + R[4]! * d[1]! + R[7]! * d[2]!;
        const wz = C[2]! + R[2]! * d[0]! + R[5]! * d[1]! + R[8]! * d[2]!;
        return BoardScene.w(wx, wy, wz);
      };
      const o = BoardScene.w(C[0]!, C[1]!, C[2]!);
      const cs = [corner(0, 0), corner(photo.width, 0), corner(photo.width, photo.height), corner(0, photo.height)];
      const pts: THREE.Vector3[] = [];
      cs.forEach((c, i) => {
        pts.push(o, c, c, cs[(i + 1) % 4]!);
      });
      this.dynamic.add(
        new THREE.LineSegments(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: rgb('--text-2') }),
        ),
      );
    }
    this.request();
  }

  dispose(): void {
    this.controls.dispose();
    this.renderer.dispose();
  }
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}
