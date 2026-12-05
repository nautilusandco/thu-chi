import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "./api.ts";
import type { Me } from "./types.ts";

type SessionState =
  | { status: "loading" }
  | { status: "signed_out"; devLogin: boolean; message: string }
  | { status: "signed_in"; me: Me };

const Ctx = createContext<{ state: SessionState; refresh: () => void }>({
  state: { status: "loading" },
  refresh: () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const refresh = useCallback(() => {
    api<Me>("/me")
      .then((me) => setState({ status: "signed_in", me }))
      .catch((e: unknown) => {
        const devLogin = e instanceof ApiError && e.body.devLogin === true;
        setState({ status: "signed_out", devLogin, message: e instanceof Error ? e.message : "Lỗi" });
      });
  }, []);
  useEffect(refresh, [refresh]);
  return <Ctx.Provider value={{ state, refresh }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);

export function useMe(): Me {
  const { state } = useSession();
  if (state.status !== "signed_in") throw new Error("Chưa đăng nhập");
  return state.me;
}

export function useCan(cap: string): boolean {
  return useMe().capabilities.includes(cap);
}
