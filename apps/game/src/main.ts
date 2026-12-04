import {
  clamp,
  createRng,
  DEG,
  damp,
  dampAngle,
  distToSegment,
  formatRelative,
  hash2,
  lerp,
  smoothstep,
  wrapAngle,
  yawTo,
} from "@sunny-golf/core";
import { AimGuide } from "./aim";
import { AudioManager } from "./audio";
import { BallPhysics } from "./ball-physics";
import { CameraController } from "./camera";
import { Confetti } from "./confetti";
import { Config } from "./config";
import { CourseBuilder } from "./course/index";
import { Effects } from "./effects";
import { Game } from "./game";
import { InputController } from "./input";
import { Perf } from "./perf";
import { getProfile, loadProfile, saveProfile } from "./profile";
import { Quality } from "./quality";
import { SceneManager } from "./scene";
import { SpeedLines } from "./speed-lines";
import { GameState } from "./state";
import { Trail } from "./trail";
import { UIManager } from "./ui";
import { Wind } from "./wind";

/**
 * 1.0 版本挂在 window.SunnyGolf 上的工具集合。
 * 兼容层文件删除后，这里保留同名入口，方便控制台调参与自动化测试。
 */
const Utils = {
  DEG,
  clamp,
  createRng,
  damp,
  dampAngle,
  distToSegment,
  formatRelative,
  hash2,
  lerp,
  smoothstep,
  wrapAngle,
  yawTo,
};

/** 档案的读写入口 */
const Profile = { getProfile, loadProfile, saveProfile };

/** window.SunnyGolf 暴露的全部模块 */
export interface SunnyGolfGlobal {
  Config: typeof Config;
  Utils: typeof Utils;
  GameState: typeof GameState;
  Game: typeof Game;
  CourseBuilder: typeof CourseBuilder;
  SceneManager: typeof SceneManager;
  BallPhysics: typeof BallPhysics;
  CameraController: typeof CameraController;
  InputController: typeof InputController;
  Perf: typeof Perf;
  Quality: typeof Quality;
  UIManager: typeof UIManager;
  AudioManager: typeof AudioManager;
  Effects: typeof Effects;
  AimGuide: typeof AimGuide;
  Trail: typeof Trail;
  SpeedLines: typeof SpeedLines;
  Confetti: typeof Confetti;
  Wind: typeof Wind;
  Profile: typeof Profile;
}

declare global {
  interface Window {
    SunnyGolf: SunnyGolfGlobal;
  }
}

/** 暴露模块引用，方便在控制台里调参、调试与自动化测试 */
window.SunnyGolf = {
  Config,
  Utils,
  GameState,
  Game,
  CourseBuilder,
  SceneManager,
  BallPhysics,
  CameraController,
  InputController,
  Perf,
  Quality,
  UIManager,
  AudioManager,
  Effects,
  AimGuide,
  Trail,
  SpeedLines,
  Confetti,
  Wind,
  Profile,
};

async function boot(): Promise<void> {
  try {
    UIManager.init();
    UIManager.setBootStatus("正在生成球场…");
    // 先让浏览器把提示画出来，再做同步的初始化
    await new Promise((resolve) => requestAnimationFrame(() => window.setTimeout(resolve, 0)));
    Game.init();
    UIManager.bootDone();
  } catch (err) {
    console.error(err);
    UIManager.bootError(err instanceof Error ? err.message : String(err));
  }
}

boot();
