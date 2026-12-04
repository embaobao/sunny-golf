import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

/* =========================================================
 * 渲染管线：直接渲染 / 调色 / 泛光
 *   off    直接渲染到画布（与 1.0 完全一致）
 *   grade  场景 → 离屏缓冲 → 调色（饱和度 + 暗角）→ 输出
 *   bloom  在 grade 之前加一层泛光，让白云、球和高光更通透
 *   离屏缓冲带多重采样抗锯齿，边缘质量与直接渲染一致；
 *   不支持半浮点渲染目标的设备上 bloom 自动回退到 grade。
 * ========================================================= */

export type PostMode = "off" | "grade" | "bloom";

/** 调色着色器：在线性空间里做饱和度与暗角，颜色空间转换交给 OutputPass */
const GradeShader = {
  name: "SunnyGolfGrade",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSaturation: { value: 1.08 },
    uVignette: { value: 0.22 },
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
    uniform float uSaturation;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      float luma = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 color = mix(vec3(luma), texel.rgb, uSaturation);
      vec2 d = vUv - 0.5;
      float edge = smoothstep(0.38, 0.92, length(d) * 1.3);
      color *= 1.0 - uVignette * edge;
      gl_FragColor = vec4(color, texel.a);
    }
  `,
};

export class RenderPipeline {
  private mode: PostMode = "off";
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private width = 1;
  private height = 1;
  /** 能否渲染到半浮点纹理：泛光与高质量离屏缓冲的前提 */
  private readonly halfFloat: boolean;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    const ext = renderer.extensions;
    this.halfFloat = ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float");
    // 一帧可能包含多个渲染通道，绘制统计由 render() 手动清零
    renderer.info.autoReset = false;
  }

  get postMode(): PostMode {
    return this.mode;
  }

  /** 切换后期模式；bloom 在不支持半浮点渲染目标的设备上回退到 grade */
  setMode(mode: PostMode): void {
    this.mode = mode === "bloom" && !this.halfFloat ? "grade" : mode;
    if (this.bloom) this.bloom.enabled = this.mode === "bloom";
  }

  /** 画布尺寸或像素比变化时调用（CSS 像素尺寸 × 像素比） */
  setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, Math.floor(width * pixelRatio));
    this.height = Math.max(1, Math.floor(height * pixelRatio));
    if (this.composer) {
      this.composer.setPixelRatio(1);
      this.composer.setSize(this.width, this.height);
    }
  }

  render(): void {
    this.renderer.info.reset();
    if (this.mode === "off") {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.ensureComposer().render();
  }

  /** 离屏缓冲与各个通道只在第一次用到后期处理时创建 */
  private ensureComposer(): EffectComposer {
    if (this.composer) return this.composer;
    const target = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: this.halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: Math.min(4, this.renderer.capabilities.maxSamples),
    });
    const composer = new EffectComposer(this.renderer, target);
    composer.setPixelRatio(1);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.halfFloat) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.3, 0.6, 0.9);
      this.bloom.enabled = this.mode === "bloom";
      composer.addPass(this.bloom);
    }
    composer.addPass(new ShaderPass(GradeShader));
    composer.addPass(new OutputPass());
    this.composer = composer;
    return composer;
  }
}
