import { subscribeWithSelector } from "zustand/middleware";
import { createStore as createZustandStore, type StoreApi } from "zustand/vanilla";

export interface Store<T extends object> extends StoreApi<T> {
  /**
   * 订阅某个切片：只有切片值变化（Object.is 比较）时才回调。
   * 注册时立即用当前值调用一次，这样组件构建完就显示正确状态。
   */
  watch<S>(selector: (state: T) => S, listener: (value: S, previous: S) => void): () => void;
}

/** 极简状态容器：zustand 的 vanilla store 加一个按切片订阅的 watch。 */
export function createStore<T extends object>(initialState: T): Store<T> {
  const store = createZustandStore(subscribeWithSelector(() => initialState));

  function watch<S>(
    selector: (state: T) => S,
    listener: (value: S, previous: S) => void,
  ): () => void {
    const unsubscribe = store.subscribe(selector, listener, { equalityFn: Object.is });
    const current = selector(store.getState());
    listener(current, current);
    return unsubscribe;
  }

  return Object.assign(store, { watch });
}
