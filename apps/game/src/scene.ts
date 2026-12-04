import { createRng } from "@sunny-golf/core";
import * as THREE from "three";
import { Config } from "./config";
import { CourseBuilder, type GameCourse } from "./course/index";
import { Effects } from "./effects";

/* =========================================================
 * 5. SceneManager —— 场景 / 渲染器 / 相机 / 天空与远景
 *    只负责"画"，不含任何玩法逻辑。
 * ========================================================= */

/** 云朵的漂移参数 */
interface CloudData {
  angle: number;
  radius: number;
  height: number;
  speed: number;
}

/** 远山的位置参数 */
interface HillData {
  angle: number;
  radius: number;
}

export const SceneManager = (() => {
  let renderer!: THREE.WebGLRenderer;
  let scene!: THREE.Scene;
  let camera!: THREE.PerspectiveCamera;
  let sky!: THREE.Mesh;
  let cloudGroup!: THREE.Group;
  let hillGroup!: THREE.Group;
  let ballMesh!: THREE.Mesh;
  let ballShadow!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  let course: GameCourse | null = null;
  let sunDir!: THREE.Vector3;
  let center!: THREE.Vector3; // 延迟到 init() 中创建（那时 THREE 才加载完成）
  const clouds: THREE.Group[] = [];

  function init(canvas: HTMLCanvasElement): void {
    sunDir = new THREE.Vector3();
    center = new THREE.Vector3();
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
    scene.fog = new THREE.Fog(Config.COLORS.fog, Config.RENDER.fogNear, Config.RENDER.fogFar);

    camera = new THREE.PerspectiveCamera(
      Config.CAMERA.fovPortrait,
      1,
      Config.CAMERA.near,
      Config.CAMERA.far,
    );

    sunDir.fromArray(Config.RENDER.sunDirection).normalize();

    // 半球光提供柔和的环境光（天空偏蓝、地面反光偏绿），平行光充当太阳
    const hemi = new THREE.HemisphereLight(0xeaf7ff, 0x8fc873, 1.9);
    const sun = new THREE.DirectionalLight(0xfff2d2, 1.6);
    sun.position.copy(sunDir).multiplyScalar(100);
    scene.add(hemi, sun);

    buildSky();
    buildGround();
    buildClouds();
    buildHills();
    buildBall();
    resize();
  }

  /** 渐变天空球：顶点朝上的方向颜色更深，地平线与雾同色 */
  function buildSky(): void {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 Canvas 2D 上下文");
    const top = "#" + new THREE.Color(Config.COLORS.skyTop).getHexString();
    const horizon = "#" + new THREE.Color(Config.COLORS.skyHorizon).getHexString();
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, top);
    g.addColorStop(0.36, top);
    g.addColorStop(0.5, horizon);
    g.addColorStop(1, horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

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
    const ground = new THREE.Mesh(geo, mat);
    ground.position.y = Config.TERRAIN.edgeY;
    scene.add(ground);
  }

  /** 云朵：几个压扁的球体组成一朵，绕场地中心缓慢漂移 */
  function buildClouds(): void {
    cloudGroup = new THREE.Group();
    scene.add(cloudGroup);
    const geo = new THREE.SphereGeometry(1, 10, 8);
    const mat = new THREE.MeshLambertMaterial({
      color: Config.COLORS.cloud,
      emissive: 0xcfe4f7,
      emissiveIntensity: 0.45,
      fog: false,
    });
    const rng = createRng(99);
    for (let i = 0; i < 11; i++) {
      const cloud = new THREE.Group();
      const puffs = 4 + Math.floor(rng() * 3);
      for (let k = 0; k < puffs; k++) {
        const puff = new THREE.Mesh(geo, mat);
        const s = 6 + rng() * 6;
        puff.position.set(
          (k - (puffs - 1) / 2) * 9 + (rng() - 0.5) * 4,
          (rng() - 0.5) * 3,
          (rng() - 0.5) * 7,
        );
        puff.scale.set(s * 1.25, s * 0.72, s);
        cloud.add(puff);
      }
      cloud.scale.setScalar(0.8 + rng() * 1.1);
      cloud.userData = {
        angle: rng() * Math.PI * 2,
        radius: 220 + rng() * 520,
        height: 85 + rng() * 70,
        speed: 1.4 + rng() * 1.6,
      };
      clouds.push(cloud);
      cloudGroup.add(cloud);
    }
  }

  /** 远山：围在场地外围的一圈压扁球体，被雾染成淡蓝绿色 */
  function buildHills(): void {
    hillGroup = new THREE.Group();
    scene.add(hillGroup);
    const geo = new THREE.SphereGeometry(1, 14, 8);
    const mat = new THREE.MeshLambertMaterial({ color: Config.COLORS.hill });
    const rng = createRng(5);
    for (let i = 0; i < 18; i++) {
      const hill = new THREE.Mesh(geo, mat);
      hill.userData = { angle: (i / 18) * Math.PI * 2 + rng() * 0.2, radius: 820 + rng() * 260 };
      hill.scale.set(150 + rng() * 130, 38 + rng() * 55, 150 + rng() * 130);
      hillGroup.add(hill);
    }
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

  function layoutScenery(): void {
    for (let i = 0; i < clouds.length; i++) {
      const u = clouds[i].userData as CloudData;
      clouds[i].position.set(
        center.x + Math.cos(u.angle) * u.radius,
        u.height,
        center.z + Math.sin(u.angle) * u.radius,
      );
    }
    for (let i = 0; i < hillGroup.children.length; i++) {
      const hill = hillGroup.children[i],
        u = hill.userData as HillData;
      hill.position.set(
        center.x + Math.cos(u.angle) * u.radius,
        Config.TERRAIN.edgeY - 6,
        center.z + Math.sin(u.angle) * u.radius,
      );
    }
  }

  /** 切换球洞：移除旧球场，挂上新球场，并把远景移到新球场周围 */
  function setCourse(next: GameCourse | null): void {
    if (course) scene.remove(course.group);
    course = next;
    if (!course) return;
    scene.add(course.group);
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Config.RENDER.maxPixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w >= h ? Config.CAMERA.fovLandscape : Config.CAMERA.fovPortrait;
    camera.updateProjectionMatrix();
    Effects.resize(renderer.domElement.height, camera.fov);
  }

  function update(dt: number): void {
    for (let i = 0; i < clouds.length; i++) {
      const cloud = clouds[i],
        u = cloud.userData as CloudData;
      u.angle += (u.speed * dt) / u.radius;
      cloud.position.x = center.x + Math.cos(u.angle) * u.radius;
      cloud.position.z = center.z + Math.sin(u.angle) * u.radius;
    }
    sky.position.copy(camera.position);
  }

  function render(): void {
    renderer.render(scene, camera);
  }

  return {
    init: init,
    resize: resize,
    update: update,
    render: render,
    setCourse: setCourse,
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
    setBallVisible(visible: boolean): void {
      ballMesh.visible = visible;
      ballShadow.visible = visible;
    },
  };
})();
