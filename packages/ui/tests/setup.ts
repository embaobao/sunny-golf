import { GlobalRegistrator } from "@happy-dom/global-registrator";

/**
 * 组件库测试需要 DOM。
 *   必须在模块顶层注册：bun test 的多个测试文件共享模块缓存，只有第一个导入本模块的
 *   文件拿得到 beforeAll 钩子，而那个文件的 afterAll 会把全局 DOM 撤掉，
 *   后面的文件就会报 "document is not defined"。
 */
if (!GlobalRegistrator.isRegistered) {
  GlobalRegistrator.register();
}
