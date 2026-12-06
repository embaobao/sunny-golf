import { createRng } from "@sunny-golf/core";
import * as THREE from "three";
import { CameraController } from "./camera";
import { Config } from "./config";
import { CourseBuilder, type GameCourse } from "./course/index";
import { getTheme, type Theme } from "./course/themes";
import { Effects } from "./effects";
import { type PostMode, RenderPipeline } from "./render-pipeline";

/* =========================================================
 * 5. SceneManager —— 场景 / 渲染器 / 相机 / 天空与远景
 *    只负责"画"，不含任何玩法逻辑。
 *    云朵与远山各自合成一个 InstancedMesh：远景的绘制调用从几十次降到两次。
 * ========================================================= */

/** 云朵的漂移参数 */
interface CloudData {
  angle: number;
  /** 初始角度：渲染基线复位用 */
  angle0: number;
  radius: number;
  height: number;
  speed: number;
}

/** 远山的位置与尺寸 */
interface HillData {
  angle: number;
  radius: number;
  sx: number;
  sy: number;
  sz: number;
}

const CLOUD_COUNT = 11;
const HILL_COUNT = 18;

export const SceneManager = (() => {
  let renderer!: THREE.WebGLRenderer;
  let scene!: THREE.Scene;
  let camera!: THREE.PerspectiveCamera;
  let pipeline!: RenderPipeline;
  let sky!: THREE.Mesh;
  let cloudMesh!: THREE.InstancedMesh;
  let hillMesh!: THREE.InstancedMesh;
  let ballMesh!: THREE.Mesh;
  let ballShadow!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  let course: GameCourse | null = null;
  let sunDir!: THREE.Vector3;
  let hemi!: THREE.HemisphereLight;
  let sun!: THREE.DirectionalLight;
  let skyCtx!: CanvasRenderingContext2D;
  let skyTex!: THREE.CanvasTexture;
  let groundMat!: THREE.MeshLambertMaterial;
  let cloudMat!: THREE.MeshLambertMaterial;
  let hillMat!: THREE.MeshLambertMaterial;
  let fog!: THREE.Fog;
  let center!: THREE.Vector3; // 延迟到 init() 中创建
  let pixelRatioScale = 1;
  /** 实时阴影是否开着（关的时候阴影强度为 0） */
  let shadowsOn = false;
  let cloudMatrix!: THREE.Matrix4;
  let worldMatrix!: THREE.Matrix4;
  let dummy!: THREE.Object3D;
  const clouds: CloudData[] = [];
  const cloudScale: number[] = [];
  const cloudStart: number[] = []; // 每朵云第一个团块在实例数组里的下标
  const puffLocal: THREE.Matrix4[] = []; // 团块相对云心的本地矩阵
  const hills: HillData[] = [];

  function init(canvas: HTMLCanvasElement): void {
    sunDir = new THREE.Vector3();
    center = new THREE.Vector3();
    cloudMatrix = new THREE.Matrix4();
    worldMatrix = new THREE.Matrix4();
    dummy = new THREE.Object3D();
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      throw new Error("无法创建 WebGL 画面：当前浏览器或设备可能不支持 WebGL。");
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    fog = new THREE.Fog(Config.COLORS.fog, Config.RENDER.fogNear, Config.RENDER.fogFar);
    scene.fog = fog;

    camera = new THREE.PerspectiveCamera(
      Config.CAMERA.fovPortrait,
      1,
      Config.CAMERA.near,
      Config.CAMERA.far,
    );

    sunDir.fromArray(Config.RENDER.sunDirection).normalize();

    // 半球光提供柔和的环境光（天空偏蓝、地面反光偏绿），平行光充当太阳
    hemi = new THREE.HemisphereLight(0xeaf7ff, 0x8fc873, 1.9);
    sun = new THREE.DirectionalLight(0xfff2d2, 1.6);
    sun.position.copy(sunDir).multiplyScalar(100);
    scene.add(hemi, sun);

    // 实时阴影：阴影贴图始终开着，关的时候把强度调成 0。
    // 这样开关不会重编译着色器——shadow.intensity 每帧上传，不用改 defines。
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -58;
    sun.shadow.camera.right = 58;
    sun.shadow.camera.top = 58;
    sun.shadow.camera.bottom = -58;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 300;
    // 改了正交相机的边界要重算投影矩阵，否则还是默认的 ±5 米
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.05;
    sun.shadow.intensity = 0;
    scene.add(sun.target);
    // 首帧渲一次阴影贴图：提前编译阴影深度材质，开局不会卡一下
    renderer.shadowMap.needsUpdate = true;

    buildSky();
    buildGround();
    buildClouds();
    buildHills();
    buildBall();
    pipeline = new RenderPipeline(renderer, scene, camera);
    resize();
    // 初始主题：菜单渲染的是第 1 洞（meadow）
    setTheme(getTheme("meadow"));
  }

  /**
   * 切换主题：天空渐变、雾、半球光与太阳光、远山与云朵、外围大地面。
   * 切洞时调用（setCourse），主题的每个值都来自 course/themes 里的参数表。
   */
  function setTheme(theme: Theme): void {
    const P = theme.palette;
    // 天空渐变贴图：重画一遍画布，贴图本身复用
    const top = "#" + new THREE.Color(P.skyTop).getHexString();
    const horizon = "#" + new THREE.Color(P.skyHorizon).getHexString();
    const g = skyCtx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, top);
    g.addColorStop(0.36, top);
    g.addColorStop(0.5, horizon);
    g.addColorStop(1, horizon);
    skyCtx.fillStyle = g;
    skyCtx.fillRect(0, 0, 4, 256);
    skyTex.needsUpdate = true;

    // 雾
    fog.color.setHex(P.fog);
    fog.near = theme.light.fogNear;
    fog.far = theme.light.fogFar;

    // 光照
    hemi.color.setHex(theme.light.hemiSky);
    hemi.groundColor.setHex(theme.light.hemiGround);
    hemi.intensity = theme.light.hemiIntensity;
    sun.color.setHex(theme.light.sunColor);
    sun.intensity = theme.light.sunIntensity;
    sunDir.fromArray(theme.light.sunDirection).normalize();
    sun.position.copy(sunDir).multiplyScalar(100);

    // 远景与外围大地面
    hillMat.color.setHex(P.hill);
    cloudMat.color.setHex(P.cloud);
    groundMat.color.setHex(P.ob);
  }

  /** 渐变天空球：顶点朝上的方向颜色更深，地平线与雾同色（颜色由 setTheme 决定） */
  function buildSky(): void {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    skyCtx = ctx;
    skyTex = tex;

    const geo = new THREE.SphereGeometry(2000, 24, 16);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    sky = new THREE.Mesh(geo, mat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    scene.add(sky);
  }

  /** 地形之外的大地面：配合雾效，让远处自然融入地平线 */
  function buildGround(): void {
    const geo = new THREE.CircleGeometry(2600, 48);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({ color: Config.COLORS.ob });
    groundMat = mat;
    const ground = new THREE.Mesh(geo, mat);
    ground.position.y = Config.TERRAIN.edgeY;
    scene.add(ground);
  }

  /** 云朵：几个压扁的球体组成一朵，绕场地中心缓慢漂移。全部团块合成一个 InstancedMesh */
  function buildClouds(): void {
    const geo = new THREE.SphereGeometry(1, 10, 8);
    const mat = new THREE.MeshLambertMaterial({
      color: Config.COLORS.cloud,
      emissive: 0xcfe4f7,
      emissiveIntensity: 0.45,
      fog: false,
    });
    cloudMat = mat;
    const rng = createRng(99);
    const puff = new THREE.Object3D();
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const puffs = 4 + Math.floor(rng() * 3);
      cloudStart.push(puffLocal.length);
      for (let k = 0; k < puffs; k++) {
        const s = 6 + rng() * 6;
        puff.position.set(
          (k - (puffs - 1) / 2) * 9 + (rng() - 0.5) * 4,
          (rng() - 0.5) * 3,
          (rng() - 0.5) * 7,
        );
        puff.scale.set(s * 1.25, s * 0.72, s);
        puff.updateMatrix();
        puffLocal.push(puff.matrix.clone());
      }
      cloudScale.push(0.8 + rng() * 1.1);
      const angle = rng() * Math.PI * 2;
      clouds.push({
        angle: angle,
        angle0: angle,
        radius: 220 + rng() * 520,
        height: 85 + rng() * 70,
        speed: 1.4 + rng() * 1.6,
      });
    }
    cloudMesh = new THREE.InstancedMesh(geo, mat, puffLocal.length);
    cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cloudMesh.frustumCulled = false; // 远景环绕全场，整批绘制比逐个剔除更省
    scene.add(cloudMesh);
  }

  /** 远山：围在场地外围的一圈压扁球体，被雾染成淡蓝绿色。全部合成一个 InstancedMesh */
  function buildHills(): void {
    const geo = new THREE.SphereGeometry(1, 14, 8);
    const mat = new THREE.MeshLambertMaterial({ color: Config.COLORS.hill });
    hillMat = mat;
    const rng = createRng(5);
    for (let i = 0; i < HILL_COUNT; i++) {
      hills.push({
        angle: (i / HILL_COUNT) * Math.PI * 2 + rng() * 0.2,
        radius: 820 + rng() * 260,
        sx: 150 + rng() * 130,
        sy: 38 + rng() * 55,
        sz: 150 + rng() * 130,
      });
    }
    hillMesh = new THREE.InstancedMesh(geo, mat, HILL_COUNT);
    hillMesh.frustumCulled = false;
    scene.add(hillMesh);
  }

  /** 高尔夫球：带凹点纹理（滚动时能看出旋转）和一块贴地阴影 */
  function buildBall(): void {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = "rgba(110,135,150,0.22)";
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.beginPath();
        ctx.arc(x * 16 + (y % 2 ? 12 : 4), y * 16 + 8, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = "#ff5a4a";
    ctx.beginPath();
    ctx.arc(64, 64, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3f8cff";
    ctx.beginPath();
    ctx.arc(192, 64, 11, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const geo = new THREE.SphereGeometry(Config.PHYSICS.ballRadius, 28, 20);
    const mat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      map: tex,
      shininess: 70,
      specular: 0x555555,
    });
    ballMesh = new THREE.Mesh(geo, mat);
    scene.add(ballMesh);

    const shadowGeo = new THREE.CircleGeometry(1, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    ballShadow = new THREE.Mesh(shadowGeo, CourseBuilder.createShadowMaterial());
    ballShadow.renderOrder = 3;
    scene.add(ballShadow);
  }

  /** 云朵绕场地中心漂移；每帧重算全部团块的世界矩阵（几十个矩阵，开销可忽略） */
  function updateClouds(dt: number): void {
    let n = 0;
    for (let i = 0; i < clouds.length; i++) {
      const u = clouds[i];
      u.angle += (u.speed * dt) / u.radius;
      const scale = cloudScale[i];
      cloudMatrix.makeScale(scale, scale, scale);
      cloudMatrix.setPosition(
        center.x + Math.cos(u.angle) * u.radius,
        u.height,
        center.z + Math.sin(u.angle) * u.radius,
      );
      const end = i + 1 < clouds.length ? cloudStart[i + 1] : puffLocal.length;
      for (let k = cloudStart[i]; k < end; k++) {
        worldMatrix.multiplyMatrices(cloudMatrix, puffLocal[k]);
        cloudMesh.setMatrixAt(n++, worldMatrix);
      }
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
  }

  /** 把远景摆到当前球场周围（云的角度不变） */
  function layoutScenery(): void {
    updateClouds(0);
    for (let i = 0; i < hills.length; i++) {
      const h = hills[i];
      dummy.position.set(
        center.x + Math.cos(h.angle) * h.radius,
        Config.TERRAIN.edgeY - 6,
        center.z + Math.sin(h.angle) * h.radius,
      );
      dummy.scale.set(h.sx, h.sy, h.sz);
      dummy.updateMatrix();
      hillMesh.setMatrixAt(i, dummy.matrix);
    }
    hillMesh.instanceMatrix.needsUpdate = true;
  }

  /** 切换球洞：移除旧球场，挂上新球场，并把远景移到新球场周围 */
  function setCourse(next: GameCourse | null): void {
    if (course) scene.remove(course.group);
    course = next;
    if (!course) return;
    scene.add(course.group);
    // 主题决定天空、雾、光照与远景：切洞时一起换掉
    setTheme(course.theme);
    center.set(
      (course.bounds.minX + course.bounds.maxX) / 2,
      0,
      (course.bounds.minZ + course.bounds.maxZ) / 2,
    );
    layoutScenery();
  }

  function resize(): void {
    const w = Math.max(1, window.innerWidth),
      h = Math.max(1, window.innerHeight);
    const pixelRatio =
      Math.min(window.devicePixelRatio || 1, Config.RENDER.maxPixelRatio) * pixelRatioScale;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    pipeline.setSize(w, h, pixelRatio);
    camera.aspect = w / h;
    camera.fov = w >= h ? Config.CAMERA.fovLandscape : Config.CAMERA.fovPortrait;
    camera.updateProjectionMatrix();
    Effects.resize(renderer.domElement.height, camera.fov);
    // 视场角变了要同步给相机控制器（它按基础视场角做蓄力拉宽）
    CameraController.setBaseFov(camera.fov);
  }

  /** 设置后期模式与像素比系数（自动降档用），立即生效 */
  function setQuality(post: PostMode, scale: number): void {
    pipeline.setMode(post);
    pixelRatioScale = scale;
    resize();
  }

  /**
   * 实时阴影开关：关的时候把阴影强度调成 0，
   * 不改 shadowMap.enabled，就不会重编译着色器。
   */
  function setShadows(on: boolean): void {
    shadowsOn = on;
    sun.shadow.intensity = on ? 1 : 0;
    renderer.shadowMap.autoUpdate = on;
    if (on) renderer.shadowMap.needsUpdate = true;
  }

  /** 把随时间累积的量复位（渲染基线用） */
  function resetMotion(): void {
    for (let i = 0; i < clouds.length; i++) clouds[i].angle = clouds[i].angle0;
    updateClouds(0);
  }

  function update(dt: number): void {
    updateClouds(dt);
    sky.position.copy(camera.position);
    // 实时阴影开着时，阴影相机跟着注视点走（太阳方向不变）
    if (shadowsOn) {
      sun.target.position.set(CameraController.lookX, 0, CameraController.lookZ);
      sun.position.copy(sunDir).multiplyScalar(100).add(sun.target.position);
    }
  }

  function render(): void {
    pipeline.render();
  }

  /** 渲染一帧并返回本帧的绘制调用数（调试 / 测试用） */
  function countDrawCalls(): number {
    pipeline.render();
    return renderer.info.render.calls;
  }

  return {
    init: init,
    resize: resize,
    update: update,
    render: render,
    setCourse: setCourse,
    setTheme: setTheme,
    setQuality: setQuality,
    setShadows: setShadows,
    resetMotion: resetMotion,
    countDrawCalls: countDrawCalls,
    get scene(): THREE.Scene {
      return scene;
    },
    get camera(): THREE.PerspectiveCamera {
      return camera;
    },
    get renderer(): THREE.WebGLRenderer {
      return renderer;
    },
    get ballMesh(): THREE.Mesh {
      return ballMesh;
    },
    get ballShadow(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
      return ballShadow;
    },
    get sunDir(): THREE.Vector3 {
      return sunDir;
    },
    get postMode(): PostMode {
      return pipeline.postMode;
    },
    setBallVisible(visible: boolean): void {
      ballMesh.visible = visible;
      ballShadow.visible = visible;
    },
  };
})();
