import { Config } from "../config.js";
import { Utils } from "../utils.js";

/** 创建一个独立的物理实例：球、预览、事件队列都属于这个实例 */
export function createPhysics() {
  const P = Config.PHYSICS;
  const R = P.ballRadius;
  let course = null;

  /** 球状态。mode: 'rest' 静止 | 'air' 飞行 | 'roll' 滚动 | 'dead' 已终止（进洞 / 落水 / 出界） */
  function createBody() {
    return {
      x: 0, y: 0, z: 0,          // 当前位置
      px: 0, py: 0, pz: 0,       // 上一步位置（渲染插值用）
      vx: 0, vy: 0, vz: 0,       // 速度
      mode: 'rest',
      time: 0,                   // 本次击球已模拟的时间
      restTimer: 0,              // 低速持续时间
      bounces: 0,                // 已弹跳次数
      landed: false,             // 是否已经落地过
      cupPass: false,            // 本次经过洞口是否已"涮洞"
      inCanopy: false,
      rollKeep: 1,               // 球杆的落地保留系数
      result: ''                 // 结束原因：stopped / holed / water / ob
    };
  }

  const ball = createBody();
  const ghost = createBody();
  const lastSafe = { x: 0, y: 0, z: 0 };     // 上一杆的位置（罚杆后回到这里）
  const events = [];                          // 本步产生的事件，由 Game 消费后清空
  const NO_EVENTS = { push: function () {} };

  /** 瞄准预览的结果（复用的缓冲区，避免每帧分配） */
  const preview = {
    count: 0,
    points: new Float32Array(Config.PREVIEW.maxPoints * 3),
    landingIndex: -1,            // 首次落地点在 points 中的索引（推杆为 -1）
    x: 0, y: 0, z: 0,            // 预测的最终位置
    result: ''
  };

  function setCourse(c) { course = c; }

  function emit(out, type, s, surface, speed) {
    out.push({ type: type, x: s.x, y: s.y, z: s.z, surface: surface || '', speed: speed || 0 });
  }

  /** 按球杆、方向、力度给球赋初速度 */
  function launchInto(s, yaw, power, club, surfaceKey) {
    const surface = Config.SURFACES[surfaceKey] || Config.SURFACES.fairway;
    const speed = club.maxSpeed * Utils.clamp(power, 0, 1) * surface.powerFactor;
    const loft = club.loftDeg * Utils.DEG;
    const horiz = Math.cos(loft) * speed;
    s.vx = Math.sin(yaw) * horiz;
    s.vz = -Math.cos(yaw) * horiz;
    s.vy = Math.sin(loft) * speed;
    s.mode = club.loftDeg > 0 ? 'air' : 'roll';
    s.time = 0;
    s.restTimer = 0;
    s.bounces = 0;
    s.cupPass = false;
    s.inCanopy = false;
    s.landed = s.mode === 'roll';
    s.rollKeep = club.rollKeep;
    s.result = '';
  }

  /** 树木碰撞：树干是竖直圆柱（反弹），树冠是球体（减速并向外推） */
  function collideTrees(s, dt, out) {
    const trees = course.trees;
    if (!trees || !trees.length) return;
    let inAny = false;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const dx = s.x - t.x, dz = s.z - t.z;
      const d2 = dx * dx + dz * dz;
      const reach = Math.max(t.canopyR, t.trunkR + R);
      if (d2 > reach * reach) continue;

      if (s.y - R < t.trunkH) {
        const rr = t.trunkR + R;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 1e-4;
          const nx = dx / d, nz = dz / d;
          s.x = t.x + nx * rr;                       // 推出树干
          s.z = t.z + nz * rr;
          const vn = s.vx * nx + s.vz * nz;
          if (vn < 0) {
            s.vx -= (1 + P.treeRestitution) * vn * nx;
            s.vz -= (1 + P.treeRestitution) * vn * nz;
            emit(out, 'tree', s, '', -vn);
          }
          continue;
        }
      }

      const dy = s.y - t.canopyY;
      const d3sq = d2 + dy * dy;
      if (d3sq < t.canopyR * t.canopyR) {
        const f = Math.exp(-P.canopyDrag * dt);
        s.vx *= f; s.vy *= f; s.vz *= f;
        const d3 = Math.sqrt(d3sq) || 1e-4;
        const push = (P.canopyPush * dt) / d3;
        s.vx += dx * push; s.vz += dz * push;
        if (!s.inCanopy) emit(out, 'tree', s, '', 1);
        inAny = true;
      }
    }
    s.inCanopy = inAny;
  }

  /** 进洞判定：球心在洞杯半径内且速度足够低 */
  function tryHole(s, out, fromAir) {
    const h = course.hole;
    const dx = s.x - h.x, dz = s.z - h.z;
    const r = P.holeRadius;
    if (dx * dx + dz * dz > r * r) { s.cupPass = false; return false; }
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    if (speed <= P.holeCaptureSpeed * (fromAir ? 1.6 : 1)) {
      s.mode = 'dead';
      s.result = 'holed';
      s.vx = s.vy = s.vz = 0;
      emit(out, 'holed', s);
      return true;
    }
    if (!s.cupPass) {                                // 太快：涮洞而出，损失一点速度
      s.cupPass = true;
      s.vx *= 0.82; s.vz *= 0.82;
      if (!fromAir) emit(out, 'lipOut', s);
    }
    return false;
  }

  /**
   * 推进一步。这是整个物理的核心：飞行 / 弹跳 / 滚动 / 落水 / 出界 / 进洞都在这里。
   * s: 球状态；out: 事件收集器
   */
  function integrate(s, dt, out) {
    const c = course;
    s.px = s.x; s.py = s.y; s.pz = s.z;
    s.time += dt;

    if (s.mode === 'air') {
      /* ----- 飞行：重力 + 空气阻力 ----- */
      const speed = Math.hypot(s.vx, s.vy, s.vz);
      const k = P.airDrag * speed * dt;
      s.vx -= s.vx * k;
      s.vy -= P.gravity * dt + s.vy * k;
      s.vz -= s.vz * k;

      collideTrees(s, dt, out);

      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;

      const surf = c.surfaceAt(s.x, s.z);
      if (surf === 'water' && s.y - R <= c.waterLevel) {
        s.y = c.waterLevel + R;
        s.mode = 'dead';
        s.result = 'water';
        emit(out, 'water', s);
        return;
      }

      const ground = c.heightAt(s.x, s.z) + R;
      if (s.y <= ground) {
        s.y = ground;
        if (surf === 'ob') {
          s.mode = 'dead';
          s.result = 'ob';
          emit(out, 'ob', s);
          return;
        }
        if (tryHole(s, out, true)) return;

        // 用地面法线把速度分解为法向 / 切向
        const g = c.gradientAt(s.x, s.z);
        const inv = 1 / Math.hypot(g.x, 1, g.z);
        const nx = -g.x * inv, ny = inv, nz = -g.z * inv;
        const vn = s.vx * nx + s.vy * ny + s.vz * nz;
        const tx = s.vx - vn * nx, ty = s.vy - vn * ny, tz = s.vz - vn * nz;

        const S = Config.SURFACES[surf] || Config.SURFACES.rough;
        const keep = S.landingKeep * s.rollKeep;      // 落地时损失的切向速度

        if (vn < -P.bounceMinNormalSpeed && s.bounces < P.maxBounces) {
          /* ----- 弹跳 ----- */
          const e = S.restitution;
          s.vx = tx * keep - vn * e * nx;
          s.vy = ty * keep - vn * e * ny;
          s.vz = tz * keep - vn * e * nz;
          s.bounces++;
          if (!s.landed) { s.landed = true; emit(out, 'land', s, surf, -vn); }
          else emit(out, 'bounce', s, surf, -vn);
        } else {
          /* ----- 不再弹起，转为滚动 ----- */
          s.vx = tx * keep; s.vy = ty * keep; s.vz = tz * keep;
          if (!s.landed) { s.landed = true; emit(out, 'land', s, surf, -vn); }
          s.mode = 'roll';
        }
      }
      return;
    }

    if (s.mode === 'roll') {
      /* ----- 滚动：坡度加速 + 滚动阻力 ----- */
      const surf = c.surfaceAt(s.x, s.z);
      if (surf === 'water') { s.mode = 'dead'; s.result = 'water'; emit(out, 'water', s); return; }
      if (surf === 'ob') { s.mode = 'dead'; s.result = 'ob'; emit(out, 'ob', s); return; }
      const S = Config.SURFACES[surf] || Config.SURFACES.rough;

      const g = c.gradientAt(s.x, s.z);
      const acc = P.gravity * P.slopeFactor;
      s.vx -= acc * g.x * dt;
      s.vz -= acc * g.z * dt;

      // 洞口对慢球有"吸入"作用（让擦边球更容易进洞）
      const h = c.hole;
      const hx = h.x - s.x, hz = h.z - s.z;
      const hd = Math.hypot(hx, hz);
      if (hd < P.holeRadius * 1.35 && hd > 1e-4 && Math.hypot(s.vx, s.vz) < P.holeCaptureSpeed * 0.6) {
        const pull = (P.holeRimPull * dt) / hd;
        s.vx += hx * pull; s.vz += hz * pull;
      }

      let speed = Math.hypot(s.vx, s.vz);
      if (speed > 0) {
        const dec = (S.rollingDecel + S.rollingDrag * speed) * dt;
        const next = speed > dec ? speed - dec : 0;
        s.vx *= next / speed; s.vz *= next / speed;
        speed = next;
      }

      collideTrees(s, dt, out);

      s.x += s.vx * dt; s.z += s.vz * dt;
      s.y = c.heightAt(s.x, s.z) + R;

      if (tryHole(s, out, false)) return;

      if (speed < P.stopSpeed) {
        s.restTimer += dt;
        if (s.restTimer >= P.stopDelay) {
          s.vx = s.vy = s.vz = 0;
          s.mode = 'rest';
          s.result = 'stopped';
          emit(out, 'stopped', s, surf);
          return;
        }
      } else {
        s.restTimer = 0;
      }

      if (s.time > P.maxShotTime) {                  // 兜底：极端情况下强制停下
        s.vx = s.vy = s.vz = 0;
        s.mode = 'rest';
        s.result = 'stopped';
        emit(out, 'stopped', s, surf);
      }
    }
  }

  /* ---------- 对外接口 ---------- */

  /** 把球静止地放在 (x, z) 上（发球台 / 罚杆复位） */
  function place(x, z) {
    ball.x = ball.px = lastSafe.x = x;
    ball.z = ball.pz = lastSafe.z = z;
    ball.y = ball.py = lastSafe.y = course.heightAt(x, z) + R;
    ball.vx = ball.vy = ball.vz = 0;
    ball.mode = 'rest';
    ball.result = '';
    events.length = 0;
  }

  /** 罚杆后回到上一杆的位置 */
  function resetToLastSafe() {
    ball.x = ball.px = lastSafe.x;
    ball.y = ball.py = lastSafe.y;
    ball.z = ball.pz = lastSafe.z;
    ball.vx = ball.vy = ball.vz = 0;
    ball.mode = 'rest';
    ball.result = '';
    events.length = 0;
  }

  /** 击球：记录安全位置并给球赋初速度 */
  function hit(yaw, power, club) {
    lastSafe.x = ball.x; lastSafe.y = ball.y; lastSafe.z = ball.z;
    launchInto(ball, yaw, power, club, course.surfaceAt(ball.x, ball.z));
    ball.px = ball.x; ball.py = ball.y; ball.pz = ball.z;
    events.length = 0;
  }

  /** 推进一个固定步长 */
  function step(dt) {
    if (ball.mode !== 'air' && ball.mode !== 'roll') return;
    integrate(ball, dt, events);
  }

  /** 渲染插值位置：alpha ∈ [0,1) 表示当前帧落在上一步与这一步之间的位置 */
  function getRenderPosition(alpha, target) {
    target.set(
      ball.px + (ball.x - ball.px) * alpha,
      ball.py + (ball.y - ball.py) * alpha,
      ball.pz + (ball.z - ball.pz) * alpha
    );
    return target;
  }

  /**
   * 瞄准预览：从当前球位出发，用同一套积分器把这一杆完整模拟一遍，
   * 返回轨迹采样点、首次落点、最终停球点。不会影响真实的球。
   */
  function simulate(yaw, power, club) {
    const dt = P.fixedTimeStep;
    const pts = preview.points;
    const maxPoints = Config.PREVIEW.maxPoints;
    ghost.x = ball.x; ghost.y = ball.y; ghost.z = ball.z;
    launchInto(ghost, yaw, power, club, course.surfaceAt(ball.x, ball.z));

    let n = 1;
    pts[0] = ghost.x; pts[1] = ghost.y; pts[2] = ghost.z;
    preview.landingIndex = -1;

    const maxSteps = Math.ceil(P.maxShotTime / dt) + 4;
    for (let i = 0; i < maxSteps && (ghost.mode === 'air' || ghost.mode === 'roll'); i++) {
      integrate(ghost, dt, NO_EVENTS);
      const justLanded = ghost.landed && preview.landingIndex < 0;
      if (justLanded) preview.landingIndex = n;
      if (justLanded || i % Config.PREVIEW.sampleEvery === 0 || ghost.mode === 'rest' || ghost.mode === 'dead') {
        if (n < maxPoints) {
          pts[n * 3] = ghost.x; pts[n * 3 + 1] = ghost.y; pts[n * 3 + 2] = ghost.z;
          n++;
        }
      }
    }
    // 落水 / 出界时没有"落地"事件，把终点当作落点
    if (preview.landingIndex < 0 && (ghost.result === 'water' || ghost.result === 'ob')) {
      preview.landingIndex = n - 1;
    }
    preview.count = n;
    preview.x = ghost.x; preview.y = ghost.y; preview.z = ghost.z;
    preview.result = ghost.result;
    return preview;
  }

  function distanceToHole() {
    return Math.hypot(course.hole.x - ball.x, course.hole.z - ball.z);
  }

  return {
    ball: ball,
    events: events,
    setCourse: setCourse,
    place: place,
    resetToLastSafe: resetToLastSafe,
    hit: hit,
    step: step,
    simulate: simulate,
    getRenderPosition: getRenderPosition,
    distanceToHole: distanceToHole
  };
}
