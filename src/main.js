import { Config } from "./config.js";
import { Utils } from "./utils.js";
import { GameState } from "./state.js";
import { CourseBuilder } from "./course/index.js";
import { SceneManager } from "./scene.js";
import { Effects } from "./effects.js";
import { AimGuide } from "./aim.js";
import { BallPhysics } from "./physics/index.js";

window.SunnyGolf = { Config, Utils, GameState, CourseBuilder, SceneManager, Effects, AimGuide, BallPhysics };
