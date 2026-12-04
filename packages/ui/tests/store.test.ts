import { describe, expect, test } from "bun:test";
import { createStore } from "../src/store";

interface State {
  count: number;
  label: string;
  nested: { on: boolean };
}

function make() {
  return createStore<State>({ count: 0, label: "a", nested: { on: false } });
}

describe("createStore", () => {
  test("watch 注册时立即用当前值调用一次", () => {
    const store = make();
    const seen: Array<[number, number]> = [];
    store.watch(
      (s) => s.count,
      (value, previous) => seen.push([value, previous]),
    );
    expect(seen).toEqual([[0, 0]]);
  });

  test("只有切片变化时才回调", () => {
    const store = make();
    const seen: number[] = [];
    store.watch(
      (s) => s.count,
      (value) => seen.push(value),
    );
    store.setState({ label: "b" });
    store.setState({ count: 1 });
    store.setState({ count: 1 });
    store.setState((s) => ({ count: s.count + 1 }));
    expect(seen).toEqual([0, 1, 2]);
  });

  test("按值比较而不是按引用", () => {
    const store = make();
    const seen: boolean[] = [];
    store.watch(
      (s) => s.nested.on,
      (value) => seen.push(value),
    );
    store.setState({ nested: { on: true } });
    store.setState({ nested: { on: true } });
    expect(seen).toEqual([false, true]);
  });

  test("取消订阅后不再回调", () => {
    const store = make();
    const seen: number[] = [];
    const stop = store.watch(
      (s) => s.count,
      (value) => seen.push(value),
    );
    stop();
    store.setState({ count: 5 });
    expect(seen).toEqual([0]);
  });

  test("getState 与 getInitialState", () => {
    const store = make();
    store.setState({ count: 3 });
    expect(store.getState().count).toBe(3);
    expect(store.getInitialState().count).toBe(0);
  });
});
