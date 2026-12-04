import { clamp, createRng, DEG } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "./config";

/* =========================================================
 * 9.5 Wind —— 风粒子（环境氛围）
 *     · 60 个柔和光点，在以镜头注视点为中心的 40×12×40 m 盒子里随风漂移并循环；
 *     · 靠近盒子边缘淡出；风向风速固定，带轻微阵风起伏；
 *     · 只在开局后的对局状态显示，菜单画面必须逐像素不变。
 * ========================================================= */

export const Wind = (() => {
  const F = Config.FEEL.fx.wind;
  const COUNT = F.count;
  const FEEL = Config.FEEL;

  let points: THREE.Points | null = null;
  let geometry!: THREE.BufferGeometry;
  let material!: THREE.ShaderMaterial;
  let local!: Float32Array; // 盒子内的局部坐标
  let alphaAttr!: Float32Array;
  const phase = new Float32Array(COUNT);

  let windX = 0;
  let windZ = 0;
  let playing = false;
  let count = COUNT;
  let budget = 1;
  let time = 0;
  let rng: ReturnType<typeof createRng> = createRng(0x77ad00);

  function init(scene: THREE.Scene): void {
    local = new Float32Array(COUNT * 3);
    alphaAttr = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      phase[i] = rng() * Math.PI * 2;
      local[i * 3] = (rng() - 0.5) * F.boxX;
      local[i * 3 + 1] = (rng() - 0.5) * F.boxY;
      local[i * 3 + 2] = (rng() - 0.5) * F.boxZ;
    }

    geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(local, 3));
    geometry.setAttribute("aAlpha", new THREE.BufferAttribute(alphaAttr, 1));

    material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: [
        "attribute float aAlpha;",
        "uniform float uScale;",
        "varying float vAlpha;",
        "void main() {",
        "  vAlpha = aAlpha;",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_PointSize = " + F.size.toFixed(3) + " * uScale / max(0.1, -mv.z);",
        "  gl_Position = projectionMatrix * mv;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "varying float vAlpha;",
        "void main() {",
        "  float d = length(gl_PointCoord - 0.5);",
        "  if (d > 0.5) discard;",
        "  gl_FragColor = vec4(1.0, 1.0, 1.0, vAlpha * (1.0 - smoothstep(0.0, 0.5, d)));",
        "  #include <colorspace_fragment>",
        "}",
      ].join("\n"),
      transparent: true,
      depthWrite: false,
    });

    points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 3;
    points.visible = false;
    scene.add(points);
  }

  /** 画质预算：粒子数按预算缩放（至少 1 个） */
  function setBudget(fx: number): void {
    budget = fx > 0 ? (fx > 1 ? 1 : fx) : 0.05;
    count = Math.max(1, Math.round(COUNT * budget));
    if (points) {
      geometry.setDrawRange(0, count);
    }
  }

  /** 设置真实风矢量 (m/s)：粒子跟着风走 */
  function set(x: number, z: number): void {
    windX = x;
    windZ = z;
  }

  /** 只在对局状态显示；菜单状态必须完全隐藏 */
  function setPlaying(on: boolean): void {
    playing = on;
    if (points) points.visible = on;
  }

  /** 重新设种子：随机数可复现（测试用） */
  function reseed(seed: number): void {
    rng = createRng(seed);
  }

  /** 清空风粒子（切洞 / 复位时用） */
  function clear(): void {
    time = 0;
    for (let i = 0; i < COUNT; i++) {
      local[i * 3] = (rng() - 0.5) * F.boxX;
      local[i * 3 + 1] = (rng() - 0.5) * F.boxY;
      local[i * 3 + 2] = (rng() - 0.5) * F.boxZ;
      alphaAttr[i] = 0;
    }
    if (points) points.visible = playing;
  }

  /**
   * 每帧推进风粒子（走游戏时间）。
   *   · 盒子跟着注视点移动，粒子在盒内漂移并循环；
   *   · 靠近盒子边缘时淡出。
   */
  function update(
    simDt: number,
    camera: THREE.PerspectiveCamera,
    pixelHeight: number,
    cx: number,
    cy: number,
    cz: number,
  ): void {
    if (!points) return;
    if (!playing) {
      points.visible = false;
      return;
    }
    points.visible = true;
    time += simDt;
    material.uniforms.uScale.value = pixelHeight / (2 * Math.tan((camera.fov * DEG) / 2));

    // 真实风矢量（来自关卡数据），带轻微阵风起伏
    const gust = 1 + FEEL.windGust * Math.sin(time * 0.7);
    const speed = Math.hypot(windX, windZ) * gust;
    const dx = windX * gust * simDt;
    const dz = windZ * gust * simDt;
    // 风太小就淡出：无风的洞看不到风粒子
    const fade = clamp((speed - Config.WIND.particleFadeSpeed) / 0.6, 0, 1);
    const halfX = F.boxX * 0.5;
    const halfY = F.boxY * 0.5;
    const halfZ = F.boxZ * 0.5;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      let x = local[i3] + dx;
      let y = local[i3 + 1] + Math.sin(time * 0.9 + phase[i]) * 0.12 * simDt;
      let z = local[i3 + 2] + dz;
      // 在盒子里循环
      if (x > halfX) x -= F.boxX;
      else if (x < -halfX) x += F.boxX;
      if (z > halfZ) z -= F.boxZ;
      else if (z < -halfZ) z += F.boxZ;
      if (y > halfY) y -= F.boxY;
      else if (y < -halfY) y += F.boxY;
      local[i3] = x;
      local[i3 + 1] = y;
      local[i3 + 2] = z;
      // 靠近边缘淡出
      const ex = 1 - Math.abs(x) / halfX;
      const ey = 1 - Math.abs(y) / halfY;
      const ez = 1 - Math.abs(z) / halfZ;
      const edge = Math.min(ex, Math.min(ey, ez));
      alphaAttr[i] = clamp(edge / 0.25, 0, 1) * F.alpha * fade;
    }
    points.position.set(cx, cy, cz);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aAlpha.needsUpdate = true;
  }

  return {
    init: init,
    update: update,
    clear: clear,
    set: set,
    setPlaying: setPlaying,
    setBudget: setBudget,
    reseed: reseed,
    /** 当前是否显示风粒子（调试 / 自动化测试用） */
    get active(): boolean {
      return playing;
    },
    /** 正在显示的粒子数 */
    get count(): number {
      return count;
    },
  };
})();
