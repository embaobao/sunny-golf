import { HOLES, LEVEL_PACKS } from "../index";
import { solveHole } from "../solver";
import { validateLandmarks, validateLevelPacks } from "../validate";

// 先用 schema 校验关卡数据：字段缺失或类型不对会直接抛错
validateLevelPacks(LEVEL_PACKS);
// 再核对地标：全部落在界外，有违反直接抛错
const landmarks = validateLandmarks(LEVEL_PACKS);

let failed = 0;
HOLES.forEach((def, index) => {
  // 用展开结果里的元数据拿包名：与运行时看到的洞完全一致
  const label = def.packName + " · " + def.name;
  const res = solveHole(def, index);
  if (res.ok) {
    console.log(
      "通过  " +
        label +
        "  标准杆 " +
        def.par +
        "  可 " +
        res.strokes +
        " 杆通关  建议标准杆 " +
        res.suggestedPar +
        "  难度 " +
        res.difficulty +
        "/5" +
        "  搜索节点 " +
        res.nodes,
    );
  } else {
    failed++;
    console.error("失败  " + label + "  " + res.reason);
  }
  // 这一洞的地标：类型与落点（界外判定）
  const mine = landmarks.filter((l) => l.packId === def.packId && l.holeName === def.name);
  for (const l of mine) {
    console.log(
      "地标  " +
        label +
        "  " +
        l.type +
        "  (" +
        l.x.toFixed(1) +
        ", " +
        l.z.toFixed(1) +
        ")  " +
        l.surface +
        (l.outOfBounds ? " 界外" : " 界内"),
    );
  }
});

if (failed) {
  console.error(failed + " 洞未通过校验");
  process.exit(1);
}
console.log("全部 " + HOLES.length + " 洞通过校验");
