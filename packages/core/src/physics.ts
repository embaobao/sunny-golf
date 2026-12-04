import { MAGNET, PHYSICS, PREVIEW, SURFACES, surfaceParams } from "./config";
import type {
  BallBody,
  BallMode,
  Club,
  CourseModel,
  EventSink,
  Physics,
  PhysicsEvent,
  PhysicsEventType,
  Preview,
  ShotMods,
  SurfaceKey,
  SurfaceParams,
  Vec3Target,
} from "./types";
import { clamp, DEG } from "./utils";

/** 创建一个独立的物理实例：球、预览、事件队列都属于这个实例 */
export function createPhysics(): Physics {
  const P = PHYSICS;
  const R = P.ballRadius;
  let course: CourseModel | null = null;

  function requireCourse(): CourseModel {
    if (!course) throw new Error("物理实例尚未设置球场"); // alloc-ok: 仅在未设置球场的异常路径上分配
    return course;
  }

  /** 读取球的当前模式。单独取一次，避免被循环条件的类型收窄影响后续比较。 */
  function modeOf(s: BallBody): BallMode {
    return s.mode;
  }

  /** 球状态。mode: 'rest' 静止 | 'air' 飞行 | 'roll' 滚动 | 'dead' 已终止（进洞 / 落水 / 出界） */
  function createBody(): BallBody {
    return {
      x: 0,
      y: 0,
      z: 0, // 当前位置
      px: 0,
      py: 0,
      pz: 0, // 上一步位置（渲染插值用）
      vx: 0,
      vy: 0,
      vz: 0, // 速度
      mode: "rest",
      time: 0, // 本次击球已模拟的时间
      restTimer: 0, // 低速持续时间
      bounces: 0, // 已弹跳次数
      landed: false, // 是否已经落地过
      cupPass: false, // 本次经过洞口是否已"涮洞"
      inCanopy: false,
      rollKeep: 1, // 球杆的落地保留系数
      result: "", // 结束原因：stopped / holed / water / ob
    };
  }

  const ball = createBody();
  const ghost = createBody();
  // 预览用的风权重：0 表示预览忽略风（真实击球始终按 1 计算）
  let previewWindScale = 1;
  // 本杆的修正：hit() 写入，step() 一直用到这一杆结束
  let shotWindScale = 1;
  let shotMagnet = 0;
  const lastSafe = { x: 0, y: 0, z: 0 }; // 上一杆的位置（罚杆后回到这里）
  // 事件对象池：events 里前 eventCount 项是尚未消费的事件；对象只增不删，稳态下零分配
  const events: PhysicsEvent[] = [];
  for (let i = 0; i < 16; i++) {
    events.push({ type: "stopped", x: 0, y: 0, z: 0, surface: "", speed: 0 });
  }
  let eventCount = 0;
  const sink: EventSink = {
    push(event: PhysicsEvent): void {
      events[eventCount++] = event;
    },
  };

  /** 瞄准预览的结果（复用的缓冲区，避免每帧分配） */
  const preview: Preview = {
    count: 0,
    points: new Float32Array(PREVIEW.maxPoints * 3),
    landingIndex: -1, // 首次落地点在 points 中的索引（推杆为 -1）
    x: 0,
    y: 0,
    z: 0, // 预测的最终位置
    result: "",
  };

  function setCourse(c: CourseModel): void {
    course = c;
  }

  function emit(
    out: EventSink | null,
    type: PhysicsEventType,
    s: BallBody,
    surface = "",
    speed = 0,
  ): void {
    if (!out) return; // 预览路径不需要事件
    let e = events[eventCount];
    if (!e) {
      e = { type: type, x: 0, y: 0, z: 0, surface: "", speed: 0 };
      events.push(e);
    }
    e.type = type;
    e.x = s.x;
    e.y = s.y;
    e.z = s.z;
    e.surface = surface || "";
    e.speed = speed || 0;
    out.push(e);
  }

  /** 按球杆、方向、力度给球赋初速度；powerScale 是超级击球的速度倍率 */
  function launchInto(
    s: BallBody,
    yaw: number,
    power: number,
    club: Club,
    surfaceKey: SurfaceKey,
    powerScale: number,
  ): void {
    const surface = surfaceParams(surfaceKey);
    // powerScale 为 1 时乘上它不改变结果（×1 在 IEEE754 下是精确的），
    // 所以默认 mods 与加 mods 之前逐位相同
    const speed = club.maxSpeed * clamp(power, 0, 1) * surface.powerFactor * powerScale;
    const loft = club.loftDeg * DEG;
    const horiz = Math.cos(loft) * speed;
    s.vx = Math.sin(yaw) * horiz;
    s.vz = -Math.cos(yaw) * horiz;
    s.vy = Math.sin(loft) * speed;
    s.mode = club.loftDeg > 0 ? "air" : "roll";
    s.time = 0;
    s.restTimer = 0;
    s.bounces = 0;
    s.cupPass = false;
    s.inCanopy = false;
    s.landed = s.mode === "roll";
    s.rollKeep = club.rollKeep;
    s.result = "";
  }

  /**
   * 磁力进洞：球在果岭上、离洞够近且速度够慢时，被吸向洞心。
   * 飞行段与滚动段都生效——飞行时把水平速度往洞心拉，落地时正好落在洞杯附近。
   * 只在 magnet 非 0 时才走这条路径，默认的一杆完全不受影响。
   */
  function applyMagnet(s: BallBody, strength: number, dt: number): void {
    const c = requireCourse();
    const h = c.hole;
    const dx = h.x - s.x;
    const dz = h.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d > MAGNET.radius || d < 1e-4) return;
    // 只在果岭上生效：球道上的球不该被吸走
    if (c.surfaceAt(s.x, s.z) !== "green") return;
    // 太快就吸不住：与进洞判定用同一个速度上限
    if (Math.hypot(s.vx, s.vy, s.vz) > P.holeCaptureSpeed) return;
    const a = (MAGNET.accel * strength * dt) / d;
    s.vx += dx * a;
    s.vz += dz * a;
  }

  /**
   * 积分时取地面参数：水面与界外没有专属参数，与 1.0 一致按长草处理。
   * （击球时走 config 的 surfaceParams，未知地面按球道处理。）
   */
  function surfaceFor(key: SurfaceKey): SurfaceParams {
    if (key === "green") return SURFACES.green;
    if (key === "fairway") return SURFACES.fairway;
    if (key === "sand") return SURFACES.sand;
    return SURFACES.rough;
  }

  /** 树木碰撞：树干是竖直圆柱（反弹），树冠是球体（减速并向外推） */
  function collideTrees(s: BallBody, dt: number, out: EventSink | null): void {
    const trees = requireCourse().trees;
    if (!trees || !trees.length) return;
    let inAny = false;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const dx = s.x - t.x;
      const dz = s.z - t.z;
      const d2 = dx * dx + dz * dz;
      const reach = Math.max(t.canopyR, t.trunkR + R);
      if (d2 > reach * reach) continue;

      if (s.y - R < t.trunkH) {
        const rr = t.trunkR + R;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 1e-4;
          const nx = dx / d;
          const nz = dz / d;
          s.x = t.x + nx * rr; // 推出树干
          s.z = t.z + nz * rr;
          const vn = s.vx * nx + s.vz * nz;
          if (vn < 0) {
            s.vx -= (1 + P.treeRestitution) * vn * nx;
            s.vz -= (1 + P.treeRestitution) * vn * nz;
            emit(out, "tree", s, "", -vn);
          }
          continue;
        }
      }

      const dy = s.y - t.canopyY;
      const d3sq = d2 + dy * dy;
      if (d3sq < t.canopyR * t.canopyR) {
        const f = Math.exp(-P.canopyDrag * dt);
        s.vx *= f;
        s.vy *= f;
        s.vz *= f;
        const d3 = Math.sqrt(d3sq) || 1e-4;
        const push = (P.canopyPush * dt) / d3;
        s.vx += dx * push;
        s.vz += dz * push;
        if (!s.inCanopy) emit(out, "tree", s, "", 1);
        inAny = true;
      }
    }
    s.inCanopy = inAny;
  }

  /** 进洞判定：球心在洞杯半径内且速度足够低 */
  function tryHole(s: BallBody, out: EventSink | null, fromAir: boolean): boolean {
    const h = requireCourse().hole;
    const dx = s.x - h.x;
    const dz = s.z - h.z;
    const r = P.holeRadius;
    if (dx * dx + dz * dz > r * r) {
      s.cupPass = false;
      return false;
    }
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    if (speed <= P.holeCaptureSpeed * (fromAir ? 1.6 : 1)) {
      s.mode = "dead";
      s.result = "holed";
      s.vx = 0;
      s.vy = 0;
      s.vz = 0;
      emit(out, "holed", s);
      return true;
    }
    if (!s.cupPass) {
      // 太快：涮洞而出，损失一点速度
      s.cupPass = true;
      s.vx *= 0.82;
      s.vz *= 0.82;
      if (!fromAir) emit(out, "lipOut", s);
    }
    return false;
  }

  /**
   * 推进一步。这是整个物理的核心：飞行 / 弹跳 / 滚动 / 落水 / 出界 / 进洞都在这里。
   * s: 球状态；out: 事件收集器；windScale: 风的权重（0 = 无风，1 = 完整风）；
   * magnet: 磁力进洞的强度（0 = 不生效）
   */
  function integrate(
    s: BallBody,
    dt: number,
    out: EventSink | null,
    windScale: number,
    magnet: number,
  ): void {
    const c = requireCourse();
    s.px = s.x;
    s.py = s.y;
    s.pz = s.z;
    s.time += dt;

    if (s.mode === "air") {
      /* ----- 飞行：重力 + 空气阻力（按相对气流计算，风只影响飞行段） ----- */
      // 相对气流 = 球速 − 风速：风把球的水平路径吹偏，也顺带改变升阻
      const wx = c.wind.x * P.windFactor * windScale;
      const wz = c.wind.z * P.windFactor * windScale;
      const rx = s.vx - wx;
      const ry = s.vy;
      const rz = s.vz - wz;
      const speed = Math.hypot(rx, ry, rz);
      const k = P.airDrag * speed * dt;
      s.vx -= rx * k;
      s.vy -= P.gravity * dt + ry * k;
      s.vz -= rz * k;

      // 磁力进洞：飞行段也往洞心拉
      if (magnet !== 0) applyMagnet(s, magnet, dt);

      collideTrees(s, dt, out);

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const surf = c.surfaceAt(s.x, s.z);
      if (surf === "water" && s.y - R <= c.waterLevel) {
        s.y = c.waterLevel + R;
        s.mode = "dead";
        s.result = "water";
        emit(out, "water", s);
        return;
      }

      const ground = c.heightAt(s.x, s.z) + R;
      if (s.y <= ground) {
        s.y = ground;
        if (surf === "ob") {
          s.mode = "dead";
          s.result = "ob";
          emit(out, "ob", s);
          return;
        }
        if (tryHole(s, out, true)) return;

        // 用地面法线把速度分解为法向 / 切向
        const g = c.gradientAt(s.x, s.z);
        const inv = 1 / Math.hypot(g.x, 1, g.z);
        const nx = -g.x * inv;
        const ny = inv;
        const nz = -g.z * inv;
        const vn = s.vx * nx + s.vy * ny + s.vz * nz;
        const tx = s.vx - vn * nx;
        const ty = s.vy - vn * ny;
        const tz = s.vz - vn * nz;

        const S = surfaceFor(surf);
        const keep = S.landingKeep * s.rollKeep; // 落地时损失的切向速度

        if (vn < -P.bounceMinNormalSpeed && s.bounces < P.maxBounces) {
          /* ----- 弹跳 ----- */
          const e = S.restitution;
          s.vx = tx * keep - vn * e * nx;
          s.vy = ty * keep - vn * e * ny;
          s.vz = tz * keep - vn * e * nz;
          s.bounces++;
          if (!s.landed) {
            s.landed = true;
            emit(out, "land", s, surf, -vn);
          } else {
            emit(out, "bounce", s, surf, -vn);
          }
        } else {
          /* ----- 不再弹起，转为滚动 ----- */
          s.vx = tx * keep;
          s.vy = ty * keep;
          s.vz = tz * keep;
          if (!s.landed) {
            s.landed = true;
            emit(out, "land", s, surf, -vn);
          }
          s.mode = "roll";
        }
      }
      return;
    }

    if (s.mode === "roll") {
      /* ----- 滚动：坡度加速 + 滚动阻力 ----- */
      const surf = c.surfaceAt(s.x, s.z);
      if (surf === "water") {
        s.mode = "dead";
        s.result = "water";
        emit(out, "water", s);
        return;
      }
      if (surf === "ob") {
        s.mode = "dead";
        s.result = "ob";
        emit(out, "ob", s);
        return;
      }
      const S = surfaceFor(surf);

      const g = c.gradientAt(s.x, s.z);
      const acc = P.gravity * P.slopeFactor;
      s.vx -= acc * g.x * dt;
      s.vz -= acc * g.z * dt;

      // 洞口对慢球有"吸入"作用（让擦边球更容易进洞）
      const h = c.hole;
      const hx = h.x - s.x;
      const hz = h.z - s.z;
      const hd = Math.hypot(hx, hz);
      if (
        hd < P.holeRadius * 1.35 &&
        hd > 1e-4 &&
        Math.hypot(s.vx, s.vz) < P.holeCaptureSpeed * 0.6
      ) {
        const pull = (P.holeRimPull * dt) / hd;
        s.vx += hx * pull;
        s.vz += hz * pull;
      }

      // 磁力进洞：滚动段把球拉向洞心
      if (magnet !== 0) applyMagnet(s, magnet, dt);

      let speed = Math.hypot(s.vx, s.vz);
      if (speed > 0) {
        const dec = (S.rollingDecel + S.rollingDrag * speed) * dt;
        const next = speed > dec ? speed - dec : 0;
        s.vx *= next / speed;
        s.vz *= next / speed;
        speed = next;
      }

      collideTrees(s, dt, out);

      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.y = c.heightAt(s.x, s.z) + R;

      if (tryHole(s, out, false)) return;

      if (speed < P.stopSpeed) {
        s.restTimer += dt;
        if (s.restTimer >= P.stopDelay) {
          s.vx = 0;
          s.vy = 0;
          s.vz = 0;
          s.mode = "rest";
          s.result = "stopped";
          emit(out, "stopped", s, surf);
          return;
        }
      } else {
        s.restTimer = 0;
      }

      if (s.time > P.maxShotTime) {
        // 兜底：极端情况下强制停下
        s.vx = 0;
        s.vy = 0;
        s.vz = 0;
        s.mode = "rest";
        s.result = "stopped";
        emit(out, "stopped", s, surf);
      }
    }
  }

  /* ---------- 对外接口 ---------- */

  /** 把球静止地放在 (x, z) 上（发球台 / 罚杆复位） */
  function place(x: number, z: number): void {
    const c = requireCourse();
    ball.x = ball.px = lastSafe.x = x;
    ball.z = ball.pz = lastSafe.z = z;
    ball.y = ball.py = lastSafe.y = c.heightAt(x, z) + R;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.mode = "rest";
    ball.result = "";
    shotWindScale = 1;
    shotMagnet = 0;
    clearEvents();
  }

  /** 罚杆后回到上一杆的位置 */
  function resetToLastSafe(): void {
    ball.x = ball.px = lastSafe.x;
    ball.y = ball.py = lastSafe.y;
    ball.z = ball.pz = lastSafe.z;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.mode = "rest";
    ball.result = "";
    clearEvents();
  }

  /**
   * 击球：记录安全位置并给球赋初速度。
   * mods 可选：不传就是普通的一杆。传了就把风权重与磁力记到本杆上，
   * 之后的 step() 一直按这两个值计算，直到下一杆或 place()。
   */
  function hit(yaw: number, power: number, club: Club, mods?: ShotMods): void {
    const c = requireCourse();
    lastSafe.x = ball.x;
    lastSafe.y = ball.y;
    lastSafe.z = ball.z;
    shotWindScale = mods ? mods.windScale : 1;
    shotMagnet = mods ? mods.magnet : 0;
    launchInto(ball, yaw, power, club, c.surfaceAt(ball.x, ball.z), mods ? mods.powerScale : 1);
    ball.px = ball.x;
    ball.py = ball.y;
    ball.pz = ball.z;
    clearEvents();
  }

  /** 推进一个固定步长：按本杆的风权重与磁力计算 */
  function step(dt: number): void {
    if (ball.mode !== "air" && ball.mode !== "roll") return;
    integrate(ball, dt, sink, shotWindScale, shotMagnet);
  }

  /** 渲染插值位置：alpha ∈ [0,1) 表示当前帧落在上一步与这一步之间的位置 */
  function getRenderPosition<T extends Vec3Target>(alpha: number, target: T): T {
    target.set(
      ball.px + (ball.x - ball.px) * alpha,
      ball.py + (ball.y - ball.py) * alpha,
      ball.pz + (ball.z - ball.pz) * alpha,
    );
    return target;
  }

  /**
   * 瞄准预览：从当前球位出发，用同一套积分器把这一杆完整模拟一遍，
   * 返回轨迹采样点、首次落点、最终停球点。不会影响真实的球。
   */
  function simulate(yaw: number, power: number, club: Club, mods?: ShotMods): Preview {
    const c = requireCourse();
    const dt = P.fixedTimeStep;
    const pts = preview.points;
    const maxPoints = PREVIEW.maxPoints;
    // 预览的风 = 「预览含风」开关 × 本杆的风权重；超级击球的风权重是 0
    const windScale = previewWindScale * (mods ? mods.windScale : 1);
    const magnet = mods ? mods.magnet : 0;
    ghost.x = ball.x;
    ghost.y = ball.y;
    ghost.z = ball.z;
    launchInto(ghost, yaw, power, club, c.surfaceAt(ball.x, ball.z), mods ? mods.powerScale : 1);

    let n = 1;
    pts[0] = ghost.x;
    pts[1] = ghost.y;
    pts[2] = ghost.z;
    preview.landingIndex = -1;

    const maxSteps = Math.ceil(P.maxShotTime / dt) + 4;
    for (let i = 0; i < maxSteps && (ghost.mode === "air" || ghost.mode === "roll"); i++) {
      integrate(ghost, dt, null, windScale, magnet);
      const justLanded = ghost.landed && preview.landingIndex < 0;
      if (justLanded) preview.landingIndex = n;
      const mode = modeOf(ghost);
      if (justLanded || i % PREVIEW.sampleEvery === 0 || mode === "rest" || mode === "dead") {
        if (n < maxPoints) {
          pts[n * 3] = ghost.x;
          pts[n * 3 + 1] = ghost.y;
          pts[n * 3 + 2] = ghost.z;
          n++;
        }
      }
    }
    // 落水 / 出界时没有"落地"事件，把终点当作落点
    if (preview.landingIndex < 0 && (ghost.result === "water" || ghost.result === "ob")) {
      preview.landingIndex = n - 1;
    }
    preview.count = n;
    preview.x = ghost.x;
    preview.y = ghost.y;
    preview.z = ghost.z;
    preview.result = ghost.result;
    return preview;
  }

  /**
   * 瞄准预览是否计入风：关掉时预览按零风计算（风权重 0）。
   * 真实的击球不受这个开关影响，永远按完整风计算。
   */
  function setPreviewWind(on: boolean): void {
    previewWindScale = on ? 1 : 0;
  }

  function distanceToHole(): number {
    const h = requireCourse().hole;
    return Math.hypot(h.x - ball.x, h.z - ball.z);
  }

  /** 消费完事件后调用：事件对象留在池里等待复用 */
  function clearEvents(): void {
    eventCount = 0;
  }

  const api: Physics = {
    ball: ball,
    events: events,
    get eventCount(): number {
      return eventCount;
    },
    clearEvents: clearEvents,
    setCourse: setCourse,
    place: place,
    resetToLastSafe: resetToLastSafe,
    hit: hit,
    step: step,
    simulate: simulate,
    setPreviewWind: setPreviewWind,
    getRenderPosition: getRenderPosition,
    distanceToHole: distanceToHole,
  };
  return api;
}
