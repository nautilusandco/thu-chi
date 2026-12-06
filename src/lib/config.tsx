import { createContext, useContext, type ReactNode } from "react";
import type { AppConfig } from "./types.ts";
import { useApi } from "./useApi.ts";
import { ErrorText, Loading } from "../ui/index.tsx";

const Ctx = createContext<{ config: AppConfig; reload: () => void } | null>(null);

/** Tải cấu hình (danh mục, nguồn tiền, quán...) một lần cho cả app. */
export function ConfigProvider({ children }: { children: ReactNode }) {
  const { data, error, loading, reload } = useApi<AppConfig>("/config");
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorText message={error} />;
  return <Ctx.Provider value={{ config: data!, reload }}>{children}</Ctx.Provider>;
}

export function useConfig() {
  const v = useContext(Ctx);
  if (!v) throw new Error("ConfigProvider chưa được bọc");
  return v.config;
}

/** Hàm tra tên theo ID. */
export function useLookup() {
  const c = useConfig();
  const by = <T extends { id: string; name: string }>(xs: T[]) => {
    const m = new Map(xs.map((x) => [x.id, x.name]));
    return (id: string | null | undefined) => (id ? (m.get(id) ?? "") : "");
  };
  return {
    category: by(c.categories),
    branch: by(c.branches),
    source: by(c.moneySources),
    person: by(c.persons),
    user: by(c.users),
  };
}

/** Tải lại cấu hình dùng chung sau khi sửa ở trang Cấu hình. */
export function useReloadConfig() {
  const v = useContext(Ctx);
  if (!v) throw new Error("ConfigProvider chưa được bọc");
  return v.reload;
}
