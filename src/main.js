import { Config } from "./config.js";
import { Utils } from "./utils.js";
import { GameState } from "./state.js";
import { CourseBuilder } from "./course/index.js";
import { SceneManager } from "./scene.js";
import { BallPhysics } from "./physics/index.js";
import { Effects } from "./effects.js";
import { AimGuide } from "./aim.js";
import { CameraController } from "./camera.js";
import { InputController } from "./input.js";
import { UIManager } from "./ui.js";
import { AudioManager } from "./audio.js";
import { Game } from "./game.js";

/** 暴露模块引用，方便在控制台里调参、调试与自动化测试 */
window.SunnyGolf = {
  Config, Utils, GameState, Game,
  CourseBuilder, SceneManager, BallPhysics,
  CameraController, InputController, UIManager, AudioManager, Effects, AimGuide
};

async function boot() {
  UIManager.init();
  try {
    UIManager.setBootStatus("正在生成球场…");
    // 先让浏览器把提示画出来，再做同步的初始化
    await new Promise((resolve) => requestAnimationFrame(() => window.setTimeout(resolve, 0)));
    Game.init();
    UIManager.bootDone();
  } catch (err) {
    console.error(err);
    UIManager.bootError(err && err.message ? err.message : String(err));
  }
}

boot();
