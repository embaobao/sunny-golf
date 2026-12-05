import { HOLES, LEVEL_PACKS } from "../index";
import { solveHole } from "../solver";
import { validateLevelPacks } from "../validate";

// 先用 schema 校验关卡数据：字段缺失或类型不对会直接抛错
validateLevelPacks(LEVEL_PACKS);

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
});

if (failed) {
  console.error(failed + " 洞未通过校验");
  process.exit(1);
}
console.log("全部 " + HOLES.length + " 洞通过校验");
