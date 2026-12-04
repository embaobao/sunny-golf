import morningBay from "./morning-bay.json";
import pineBend from "./pine-bend.json";
import mirrorLake from "./mirror-lake.json";

/** 球场包，按巡回赛顺序 */
export const LEVEL_PACKS = [morningBay, pineBend, mirrorLake];

/** 全部球洞，按顺序展开 */
export const HOLES = LEVEL_PACKS.flatMap((pack) => pack.holes);
