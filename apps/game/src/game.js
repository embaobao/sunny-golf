import { HOLES } from "@sunny-golf/levels";
import * as THREE from "three";
import { AimGuide } from "./aim.js";
import { AudioManager } from "./audio.js";
import { BallPhysics } from "./ball-physics.js";
import { CameraController } from "./camera.js";
import { Config } from "./config.js";
import { CourseBuilder } from "./course/index.js";
import { Effects } from "./effects.js";
import { InputController } from "./input.js";
import { SceneManager } from "./scene.js";
import { GameState } from "./state.js";
import { UIManager } from "./ui.js";
import { Utils } from "./utils.js";

/* =========================================================
 * 13. Game —— 主循环与流程调度
 *     把状态机、物理、相机、输入、UI、音效串起来：
 *       · 每帧：累加器驱动的固定步长物理 → 插值 → 相机 / 特效 / HUD
 *       · 所有流程切换都通过 GameState.go()，状态变化时同步 UI
 * ========================================================= */

export const Game = (() => {
  const S = GameState.S;
  const P = Config.PHYSICS;

  let course = null;
  let holeIndex = 0;
  let strokes = 0; // 本洞已用杆数（含罚杆）
  let scores = []; // 已完成球洞：[{ name, par, strokes, holed }]
  let clubId = "driver";
  let time = 0;
  let accumulator = 0; // 物理时间累加器
  let paused = false;
  let lastFrameTime = 0;
  let ballHidden = false;
  let holeAnim = null; // 进洞动画
  let bestTotal = null; // 个人最佳总杆数
  let previewDirty = false;
  const timers = []; // 延时动作：随暂停冻结，随切洞 / 重开清空
  let timerGeneration = 0;

  const aim = { active: false, baseYaw: 0, yaw: 0, power: 0, sx: 0, sy: 0, cx: 0, cy: 0 };
  let ballPos = null,
    holePos = null,
    rollAxis = null; // 延迟到 init() 中创建
  const cameraCtx = { state: "", ball: null, hole: null, course: null, groundY: 0, vx: 0, vz: 0 };

  /* ---------- 小工具 ---------- */
  function getClub() {
    for (let i = 0; i < Config.CLUBS.length; i++)
      if (Config.CLUBS[i].id === clubId) return Config.CLUBS[i];
    return Config.CLUBS[0];
  }

  function completedTotal() {
    let total = 0;
    for (let i = 0; i < scores.length; i++) if (scores[i]) total += scores[i].strokes;
    return total;
  }

  function totalStrokes() {
    return completedTotal() + (scores[holeIndex] ? 0 : strokes);
  }

  /** 球下方的地面高度（落水区域取水面） */
  function groundHeightAt(x, z) {
    const h = course.heightAt(x, z);
    return course.surfaceAt(x, z) === "water" ? Math.max(h, course.waterLevel) : h;
  }

  /** 延时执行；与游戏时间同步，暂停时不会流逝 */
  function after(seconds, fn) {
    timers.push({ t: seconds, fn: fn });
  }

  function runTimers(dt) {
    for (let i = 0; i < timers.length; ) {
      const timer = timers[i];
      timer.t -= dt;
      if (timer.t > 0) {
        i++;
        continue;
      }
      timers.splice(i, 1);
      const generation = timerGeneration;
      timer.fn();
      if (generation !== timerGeneration) return; // 回调里重置了流程，剩余定时器作废
    }
  }

  function clearTimers() {
    timers.length = 0;
    timerGeneration++;
  }

  function isPlaying() {
    return GameState.isAny(S.AIMING, S.CHARGING, S.BALL_FLYING, S.BALL_ROLLING, S.PENALTY, S.HOLED);
  }

  function scoreTitle(n, par, holed) {
    if (!holed) return "杆数用尽";
    if (n === 1) return "一杆进洞！";
    const diff = n - par;
    if (diff <= -3) return Config.SCORE_TITLES["-3"];
    if (diff >= 4) return "+" + diff + " 杆";
    return Config.SCORE_TITLES[String(diff)];
  }

  function scoreTag(n, par, holed) {
    if (!holed) return "未进洞";
    if (n === 1) return "一杆进洞";
    const diff = n - par;
    if (diff <= -3) return Config.SCORE_TAGS["-3"];
    if (diff >= 4) return "+" + diff;
    return Config.SCORE_TAGS[String(diff)];
  }

  function loadBest() {
    try {
      const raw = window.localStorage.getItem(Config.RULES.bestStorageKey);
      const n = parseInt(raw, 10);
      if (n > 0) bestTotal = n;
    } catch (err) {
      /* 隐私模式等场景下 localStorage 不可用，忽略 */
    }
  }

  function saveBest(total) {
    try {
      window.localStorage.setItem(Config.RULES.bestStorageKey, String(total));
    } catch (err) {
      /* 忽略 */
    }
  }

  /* =========================================================
   * 初始化
   * ========================================================= */
  function init() {
    ballPos = new THREE.Vector3();
    holePos = new THREE.Vector3();
    rollAxis = new THREE.Vector3();
    cameraCtx.ball = ballPos;
    cameraCtx.hole = holePos;

    const canvas = document.getElementById("scene");
    SceneManager.init(canvas);
    Effects.init(SceneManager.scene);
    Effects.resize(SceneManager.renderer.domElement.height, SceneManager.camera.fov);
    AimGuide.init(SceneManager.scene);
    CameraController.init(SceneManager.camera);

    UIManager.bind({
      onStart: startGame,
      onNext: nextHole,
      onRestart: restart,
      onResume: () => {
        setPaused(false);
      },
      onPause: () => {
        setPaused(true);
      },
      onHelp: () => {
        UIManager.setScreen("help", true);
      },
      onHelpClose: () => {
        UIManager.setScreen("help", false);
      },
      onClub: selectClub,
      onToggleView: toggleView,
      onToggleSound: toggleSound,
    });

    InputController.init(canvas, {
      canAim: () => !paused && GameState.is(S.AIMING),
      canLook: () => !paused && GameState.is(S.AIMING),
      onAimStart: aimStart,
      onAimMove: aimMove,
      onAimEnd: aimEnd,
      onAimCancel: aimCancel,
      onLook: (dx, dy) => {
        CameraController.rotate(dx, dy);
      },
      onKey: onKey,
    });

    GameState.onChange(onStateChange);
    loadBest();
    loadHole(0);
    GameState.go(S.MENU);
    UIManager.setScreen("start", true);

    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) setPaused(true); // 切到后台自动暂停
    });

    lastFrameTime = performance.now();
    requestAnimationFrame(frame);
  }

  function onResize() {
    InputController.cancelAll(); // 坐标基准变了，先结束进行中的手势
    SceneManager.resize();
  }

  function onStateChange(next) {
    UIManager.setClubEnabled(next === S.AIMING || next === S.CHARGING);
    if (next !== S.CHARGING) UIManager.setAimOverlay(null);
  }

  /* =========================================================
   * 主循环：requestAnimationFrame + delta time
   * ========================================================= */
  function frame(now) {
    requestAnimationFrame(frame);
    // 限制单帧时间增量：卡顿或切回前台时不会让物理"瞬移"
    const dt = Math.min(Math.max((now - lastFrameTime) / 1000, 0), P.maxFrameDelta);
    lastFrameTime = now;
    if (paused) return;
    update(dt);
    SceneManager.render();
  }

  function update(dt) {
    time += dt;
    runTimers(dt);

    // 键盘转向（仅瞄准阶段）
    const turn = InputController.getTurnAxis();
    if (turn !== 0 && GameState.is(S.AIMING)) {
      CameraController.rotateByAngle(turn * Config.INPUT.keyboardTurnSpeed * dt);
    }

    // 物理：固定步长 + 累加器，与渲染帧率解耦
    if (GameState.isAny(S.BALL_FLYING, S.BALL_ROLLING)) {
      accumulator += dt;
      let steps = 0;
      while (accumulator >= P.fixedTimeStep && steps < 12) {
        BallPhysics.step(P.fixedTimeStep);
        accumulator -= P.fixedTimeStep;
        steps++;
        handlePhysicsEvents();
        if (!GameState.isAny(S.BALL_FLYING, S.BALL_ROLLING)) {
          accumulator = 0;
          break;
        }
        syncBallState();
      }
      if (steps >= 12) accumulator = 0;
    }

    // 渲染插值：当前帧落在上一步与这一步之间
    const alpha = Utils.clamp(accumulator / P.fixedTimeStep, 0, 1);
    BallPhysics.getRenderPosition(alpha, ballPos);

    updateBallView(dt);
    updateAim();

    cameraCtx.state = GameState.current;
    cameraCtx.course = course;
    cameraCtx.groundY = groundHeightAt(ballPos.x, ballPos.z);
    cameraCtx.vx = BallPhysics.ball.vx;
    cameraCtx.vz = BallPhysics.ball.vz;
    CameraController.update(dt, cameraCtx);

    const topView = CameraController.mode === "top" && GameState.current !== S.MENU;
    AimGuide.setTopMarkers(topView, ballPos, holePos, CameraController.topHeight);
    AimGuide.update(dt, time, Utils.clamp(CameraController.heightAboveFocus / 45, 1, 5));

    Effects.update(dt);
    course.update(dt, time);
    SceneManager.update(dt);
    UIManager.setDistance(BallPhysics.distanceToHole());
  }

  /* ---------- 球的表现：位置、滚动旋转、贴地阴影 ---------- */
  function updateBallView(dt) {
    const mesh = SceneManager.ballMesh;
    const shadow = SceneManager.ballShadow;
    const R = P.ballRadius;

    if (holeAnim) {
      // 进洞：滑向洞心并下沉
      holeAnim.t += dt;
      const k = Math.min(1, holeAnim.t / 0.55);
      const eased = k * k * (3 - 2 * k);
      ballPos.set(
        Utils.lerp(holeAnim.fromX, course.hole.x, eased),
        Utils.lerp(holeAnim.fromY, course.hole.y - R * 1.7, eased),
        Utils.lerp(holeAnim.fromZ, course.hole.z, eased),
      );
      mesh.scale.setScalar(1 - 0.3 * eased);
      if (k >= 1) {
        holeAnim = null;
        ballHidden = true;
      }
    }

    if (ballHidden) {
      SceneManager.setBallVisible(false);
      return;
    }
    SceneManager.setBallVisible(true);
    mesh.position.copy(ballPos);

    // 滚动旋转：角速度 = 速度 / 半径，转轴 = 运动方向 × 竖直方向
    const vx = BallPhysics.ball.vx,
      vz = BallPhysics.ball.vz;
    const speed = Math.hypot(vx, vz);
    if (speed > 0.05) {
      rollAxis.set(vz, 0, -vx).normalize();
      mesh.rotateOnWorldAxis(rollAxis, (speed * dt) / R);
    }

    // 阴影：球越高，影子越大越淡
    const ground = groundHeightAt(ballPos.x, ballPos.z);
    const altitude = Math.max(0, ballPos.y - R - ground);
    shadow.position.set(ballPos.x, ground + 0.05, ballPos.z);
    shadow.scale.setScalar(R * (1.35 + altitude * 0.07));
    shadow.material.opacity = Utils.clamp(0.5 - altitude * 0.014, 0.12, 0.5);
  }

  /* ---------- 瞄准预览 ---------- */
  function updateAim() {
    const st = GameState.current;
    if (st === S.AIMING) {
      AimGuide.showDirection(ballPos, CameraController.baseYaw);
      return;
    }
    if (st !== S.CHARGING || !aim.active || !previewDirty) return;
    previewDirty = false;
    const club = getClub();
    const preview = BallPhysics.simulate(aim.yaw, aim.power, club);
    AimGuide.showPreview(ballPos, aim.yaw, preview, club);
  }

  /* =========================================================
   * 流程：开局 / 切洞 / 每一杆
   * ========================================================= */

  /** 生成并切换到第 index 个球洞，球放到发球台 */
  function loadHole(index) {
    holeIndex = index;
    strokes = 0;
    clearTimers();
    accumulator = 0;
    holeAnim = null;
    ballHidden = false;

    if (course) course.dispose();
    course = CourseBuilder.build(HOLES[index], index);
    SceneManager.setCourse(course);
    BallPhysics.setCourse(course);
    AimGuide.setCourse(course);
    BallPhysics.place(course.tee.x, course.tee.z);
    SceneManager.ballMesh.scale.setScalar(1);

    holePos.set(course.hole.x, course.hole.y, course.hole.z);
    CameraController.alignTo(
      Utils.yawTo(course.hole.x - course.tee.x, course.hole.z - course.tee.z),
      true,
    );
    CameraController.snap();

    UIManager.setHoleInfo(index + 1, course.def.par);
    UIManager.setStrokes(0, totalStrokes());
    UIManager.setPower(0);
  }

  function startGame() {
    AudioManager.unlock();
    scores = [];
    UIManager.setScreen("start", false);
    UIManager.setHudVisible(true);
    loadHole(0);
    beginTurn();
    UIManager.toast("第 1 洞", course.def.name + " · 标准杆 " + course.def.par, "info", 2400);
  }

  function restart() {
    InputController.cancelAll();
    paused = false;
    UIManager.setScreen("summary", false);
    UIManager.setScreen("pause", false);
    UIManager.setScreen("help", false);
    UIManager.setScreen("hole", false);
    UIManager.setScreen("start", false);
    UIManager.hideToast();
    UIManager.setHudVisible(true);
    scores = [];
    GameState.force(S.NEXT_HOLE); // 跳出当前流程
    loadHole(0); // loadHole 内部会清空定时器
    beginTurn();
    UIManager.toast("第 1 洞", course.def.name + " · 标准杆 " + course.def.par, "info", 2400);
  }

  /** 根据距离和地面推荐球杆 */
  function suggestClub(distance, surface) {
    if (surface === "green") return "putter";
    const iron = Config.CLUBS[1];
    const carry =
      ((iron.maxSpeed * iron.maxSpeed * Math.sin(2 * iron.loftDeg * Utils.DEG)) / P.gravity) * 0.92;
    return distance <= carry ? "iron" : "driver";
  }

  /** 球停稳后进入下一杆：相机回到球后方并朝向球洞 */
  function beginTurn() {
    const b = BallPhysics.ball;
    const distance = BallPhysics.distanceToHole();
    const surface = course.surfaceAt(b.x, b.z);

    clubId = suggestClub(distance, surface);
    UIManager.setClub(clubId);
    UIManager.setPower(0);
    UIManager.setHint("上半屏拖动转视角 · 下半屏按住下拉蓄力", true);

    aim.active = false;
    aim.power = 0;
    AimGuide.hide();
    SceneManager.ballMesh.scale.setScalar(1);
    ballHidden = false;

    // 球离洞很近时收起旗杆，避免挡住视线
    course.setFlagVisible(!(surface === "green" && distance < 4.5));
    CameraController.alignTo(Utils.yawTo(course.hole.x - b.x, course.hole.z - b.z), false);
    GameState.go(S.AIMING);
  }

  function selectClub(id) {
    if (paused || !GameState.isAny(S.AIMING, S.CHARGING) || id === clubId) return;
    clubId = id;
    UIManager.setClub(clubId);
    AudioManager.play("ui");
    previewDirty = true;
  }

  function toggleView() {
    UIManager.setViewMode(CameraController.toggleMode());
    AudioManager.play("ui");
  }

  function toggleSound() {
    AudioManager.unlock();
    AudioManager.setMuted(!AudioManager.muted);
    UIManager.setMuted(AudioManager.muted);
    AudioManager.play("ui");
  }

  function onKey(action, arg) {
    if (action === "pause") {
      if (paused) setPaused(false);
      else setPaused(true);
      return;
    }
    if (paused) return;
    if (action === "sound") toggleSound();
    else if (action === "view") toggleView();
    else if (action === "club") selectClub(arg);
  }

  function setPaused(flag) {
    if (paused === flag) return;
    if (flag && !isPlaying()) return; // 菜单 / 结算界面不暂停
    paused = flag;
    InputController.cancelAll();
    UIManager.setScreen("pause", flag);
    UIManager.setScreen("help", false);
    if (!flag) lastFrameTime = performance.now();
  }

  /* ---------- 击球手势 ---------- */
  function aimStart(x, y) {
    aim.active = true;
    aim.sx = aim.cx = x;
    aim.sy = aim.cy = y;
    aim.baseYaw = CameraController.baseYaw; // 蓄力期间相机不转，基准方向固定
    aim.yaw = aim.baseYaw;
    aim.power = 0;
    previewDirty = true;
    AudioManager.unlock();
    GameState.go(S.CHARGING);
    UIManager.setHint("", false);
    UIManager.setAimOverlay({ sx: x, sy: y, cx: x, cy: y, power: 0 });
  }

  function aimMove(x, y) {
    if (!aim.active) return;
    aim.cx = x;
    aim.cy = y;
    const dx = x - aim.sx,
      dy = y - aim.sy;
    const length = Math.hypot(dx, dy);
    aim.power = Utils.clamp(length / InputController.maxPullPx(), 0, 1);
    // 击球方向 = 拖动方向的反方向（弹弓手感）；拖动太短时不做方向修正
    aim.yaw = aim.baseYaw + (length > 8 ? Math.atan2(-dx, dy) : 0);
    previewDirty = true;
    UIManager.setPower(aim.power);
    UIManager.setAimOverlay({ sx: aim.sx, sy: aim.sy, cx: x, cy: y, power: aim.power });
  }

  function aimEnd() {
    if (!aim.active) return;
    aim.active = false;
    UIManager.setAimOverlay(null);
    if (aim.power < Config.INPUT.minPullRatio) {
      // 拉得太短：视为取消
      AimGuide.hide();
      UIManager.setPower(0);
      UIManager.setHint("拉得太短，已取消 · 按住下拉蓄力", true);
      GameState.go(S.AIMING);
      return;
    }
    hit();
  }

  function aimCancel() {
    if (!aim.active) return;
    aim.active = false;
    aim.power = 0; // 与 HUD 保持一致，避免残留上一杆的力度
    UIManager.setAimOverlay(null);
    UIManager.setPower(0);
    AimGuide.hide();
    if (GameState.is(S.CHARGING)) {
      GameState.go(S.AIMING);
      UIManager.setHint("已取消 · 按住下拉蓄力", true);
    }
  }

  /** 挥杆：计杆、给球初速度、进入飞行 / 滚动状态 */
  function hit() {
    const club = getClub();
    strokes++;
    UIManager.setStrokes(strokes, totalStrokes());
    UIManager.setHint("", false);

    BallPhysics.hit(aim.yaw, aim.power, club);
    accumulator = 0;
    AimGuide.hide();

    const lofted = club.loftDeg > 0;
    AudioManager.play("swing", aim.power);
    AudioManager.play(lofted ? "hit" : "putt", aim.power);
    const b = BallPhysics.ball;
    Effects.burst({
      x: b.x,
      y: b.y,
      z: b.z,
      count: 8 + Math.round(aim.power * 10),
      colors: [0xffffff, 0xdff3ff],
      speed: 1.6 + aim.power * 2.4,
      up: 1.2,
      size: 0.14,
      life: 0.45,
      gravity: 5,
    });

    GameState.go(lofted ? S.BALL_FLYING : S.BALL_ROLLING);
  }

  /* =========================================================
   * 物理事件 → 反馈与流程
   * ========================================================= */
  function handlePhysicsEvents() {
    const events = BallPhysics.events;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      switch (e.type) {
        case "land":
        case "bounce":
          onGroundHit(e);
          break;
        case "tree":
          AudioManager.play("tree");
          Effects.burst({
            x: e.x,
            y: e.y,
            z: e.z,
            count: 10,
            colors: [0x3f9c40, 0x6cc24a, 0x2f8f52],
            speed: 2.6,
            up: 1.5,
            size: 0.22,
            life: 0.8,
            gravity: 6,
          });
          break;
        case "lipOut":
          UIManager.toast("涮洞而出", "力气大了一点", "info", 1400);
          break;
        case "water":
          onPenalty("water");
          break;
        case "ob":
          onPenalty("ob");
          break;
        case "holed":
          onHoled();
          break;
        case "stopped":
          onBallStopped();
          break;
      }
    }
    events.length = 0;
  }

  /** 让游戏状态与球的物理状态保持一致（飞行 ⇄ 滚动） */
  function syncBallState() {
    const mode = BallPhysics.ball.mode;
    if (GameState.is(S.BALL_FLYING) && mode === "roll") GameState.go(S.BALL_ROLLING);
    else if (GameState.is(S.BALL_ROLLING) && mode === "air") GameState.go(S.BALL_FLYING);
  }

  function onGroundHit(e) {
    const R = P.ballRadius;
    const y = e.y - R;
    const strength = Utils.clamp(e.speed / 18, 0.15, 1);
    if (e.surface === "sand") {
      AudioManager.play("sand", strength);
      Effects.burst({
        x: e.x,
        y: y,
        z: e.z,
        count: 14 + Math.round(strength * 16),
        colors: [0xf3dfa2, 0xe6c98a, 0xfff0c4],
        speed: 2.2 + strength * 2.5,
        up: 3 + strength * 3,
        spread: 0.9,
        size: 0.2,
        life: 0.75,
        gravity: 12,
      });
    } else {
      if (e.speed > 2) AudioManager.play("bounce", e.speed);
      const colors =
        e.surface === "green"
          ? [0x8fe262, 0x6fcf55]
          : e.surface === "rough"
            ? [0x3f9c40, 0x2d7c3a]
            : [0x63c44b, 0x4aab42];
      Effects.burst({
        x: e.x,
        y: y,
        z: e.z,
        count: 6 + Math.round(strength * 10),
        colors: colors,
        speed: 1.6 + strength * 2.5,
        up: 2 + strength * 2.5,
        spread: 0.8,
        size: 0.16,
        life: 0.6,
        gravity: 11,
      });
    }
    if (e.type === "land" && e.speed > 6) {
      Effects.ring(e.x, y + 0.08, e.z, 0xffffff, 1.6 + strength * 1.6, 0.45);
    }
  }

  /** 落水 / 出界：罚杆并回到上一杆的位置 */
  function onPenalty(kind) {
    GameState.go(S.PENALTY);
    strokes += Config.RULES.penaltyStrokes;
    UIManager.setStrokes(strokes, totalStrokes());

    const water = kind === "water";
    const b = BallPhysics.ball;
    UIManager.toast(
      water ? "落水！" : "出界！",
      "罚 " + Config.RULES.penaltyStrokes + " 杆 · 回到原位",
      "bad",
      2000,
    );
    UIManager.flash(water ? "rgba(90,190,255,0.55)" : "rgba(255,95,75,0.5)");

    if (water) {
      AudioManager.play("water");
      const y = course.waterLevel + 0.1;
      Effects.burst({
        x: b.x,
        y: y,
        z: b.z,
        count: 46,
        colors: [0xffffff, 0xbfe9ff, 0x6fc8ff],
        speed: 3.4,
        up: 7.5,
        spread: 0.75,
        size: 0.26,
        life: 1.0,
        gravity: 13,
        radius: 0.5,
      });
      Effects.ring(b.x, y - 0.04, b.z, 0xffffff, 4.2, 0.9);
      Effects.ring(b.x, y - 0.04, b.z, 0xbfe9ff, 2.6, 0.6);
      ballHidden = true;
    } else {
      AudioManager.play("ob");
      Effects.burst({
        x: b.x,
        y: b.y,
        z: b.z,
        count: 18,
        colors: [0xff5a4a, 0xffffff],
        speed: 3,
        up: 3,
        size: 0.22,
        life: 0.7,
      });
    }

    after(1.9, () => {
      BallPhysics.resetToLastSafe();
      ballHidden = false;
      if (strokes >= Config.RULES.maxStrokesPerHole) finishHole(false);
      else beginTurn();
    });
  }

  function onHoled() {
    GameState.go(S.HOLED);
    const h = course.hole;
    UIManager.toast(
      scoreTitle(strokes, course.def.par, true),
      "第 " + (holeIndex + 1) + " 洞 · " + strokes + " 杆",
      "good",
      2400,
    );
    UIManager.flash("rgba(255,255,255,0.5)");
    AudioManager.play("hole");
    Effects.ring(h.x, h.y + 0.08, h.z, 0xffe45c, 5, 0.9);
    Effects.ring(h.x, h.y + 0.08, h.z, 0xffffff, 3, 0.6);
    Effects.burst({
      x: h.x,
      y: h.y + 0.3,
      z: h.z,
      count: 70,
      colors: [0xff4b4b, 0xffd23f, 0x4fc3ff, 0x8fe262, 0xffffff, 0xff8a3d],
      speed: 4.5,
      up: 8,
      spread: 0.9,
      size: 0.26,
      life: 1.5,
      gravity: 9,
      drag: 0.9,
      radius: 0.6,
    });
    holeAnim = { t: 0, fromX: ballPos.x, fromY: ballPos.y, fromZ: ballPos.z };
    after(2.2, () => {
      finishHole(true);
    });
  }

  function onBallStopped() {
    if (strokes >= Config.RULES.maxStrokesPerHole) {
      UIManager.toast("杆数用尽", "本洞按 " + strokes + " 杆计", "info", 2000);
      finishHole(false);
    } else {
      beginTurn();
    }
  }

  /** 本洞结束（进洞或达到杆数上限）：记录成绩并弹出单洞面板 */
  function finishHole(holed) {
    const def = course.def;
    scores[holeIndex] = { name: def.name, par: def.par, strokes: strokes, holed: holed };
    UIManager.setStrokes(strokes, totalStrokes());
    UIManager.setHint("", false);
    aim.power = 0; // 本洞结束，力度条归零，避免残留上一杆的力度
    UIManager.setPower(0);
    GameState.go(S.HOLE_SUMMARY);
    UIManager.showHolePanel({
      index: holeIndex + 1,
      name: def.name,
      par: def.par,
      strokes: strokes,
      title: scoreTitle(strokes, def.par, holed),
      total: totalStrokes(),
      isLast: holeIndex === HOLES.length - 1,
    });
  }

  /** 进入下一洞；最后一洞则进入总结算 */
  function nextHole() {
    if (!GameState.is(S.HOLE_SUMMARY)) return;
    GameState.go(S.NEXT_HOLE);
    UIManager.setScreen("hole", false);
    if (holeIndex >= HOLES.length - 1) {
      gameOver();
      return;
    }
    UIManager.fade(true);
    after(0.3, () => {
      loadHole(holeIndex + 1);
      beginTurn();
      UIManager.fade(false);
      UIManager.toast(
        "第 " + (holeIndex + 1) + " 洞",
        course.def.name + " · 标准杆 " + course.def.par,
        "info",
        2400,
      );
    });
  }

  function gameOver() {
    GameState.go(S.GAME_OVER);
    const rows = [];
    let total = 0,
      parTotal = 0;
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      total += s.strokes;
      parTotal += s.par;
      rows.push({
        name: s.name,
        par: s.par,
        strokes: s.strokes,
        diff: s.strokes - s.par,
        tag: scoreTag(s.strokes, s.par, s.holed),
      });
    }
    const diff = total - parTotal;
    let bestText;
    if (bestTotal === null || total < bestTotal) {
      bestTotal = total;
      saveBest(total);
      bestText = "刷新个人最佳！";
    } else {
      bestText = "个人最佳：" + bestTotal + " 杆";
    }
    UIManager.showSummary({
      rows: rows,
      total: total,
      parTotal: parTotal,
      diff: diff,
      bestText: bestText,
    });
    AudioManager.play("fanfare");
  }

  /** 供调试 / 自动化测试读取的状态快照 */
  function getSnapshot() {
    const b = BallPhysics.ball;
    return {
      state: GameState.current,
      hole: holeIndex + 1,
      par: course.def.par,
      strokes: strokes,
      total: totalStrokes(),
      club: clubId,
      power: aim.power,
      distance: BallPhysics.distanceToHole(),
      ball: { x: b.x, y: b.y, z: b.z, mode: b.mode },
      view: CameraController.mode,
      paused: paused,
    };
  }

  return {
    init: init,
    getSnapshot: getSnapshot,
    // 以下为内部函数，仅供调试 / 自动化测试使用
    _debug: {
      aim: aim,
      aimStart: aimStart,
      aimMove: aimMove,
      aimEnd: aimEnd,
      hit: hit,
      loadHole: loadHole,
      beginTurn: beginTurn,
      selectClub: selectClub,
      setPaused: setPaused,
      get course() {
        return course;
      },
    },
  };
})();
