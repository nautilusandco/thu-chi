import { useEffect, useState } from "react";
import { ROLE_LABEL } from "../../shared/labels.ts";
import { api } from "../lib/api.ts";
import { useSession } from "../lib/session.tsx";
import type { Role } from "../lib/types.ts";
import { Card } from "../ui/index.tsx";

type DevUser = { id: string; email: string; name: string; role: Role };

/** Chỉ có khi phát triển trên máy. Bản thật đăng nhập bằng Microsoft 365. */
export function DevLogin() {
  const { refresh } = useSession();
  const [users, setUsers] = useState<DevUser[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<DevUser[]>("/dev/users").then(setUsers).catch((e: Error) => setError(e.message));
  }, []);

  const login = async (email: string) => {
    try {
      await api("/dev/login", { method: "POST", body: JSON.stringify({ email }) });
      refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="min-h-dvh bg-limestone">
      <div className="mx-auto max-w-[560px] px-6 py-24">
        <p className="text-caption text-graphite">Chế độ phát triển</p>
        <h1 className="mt-3 text-heading font-medium">Thu Chi</h1>
        <p className="mt-4 text-body text-graphite">
          Chọn người dùng để xem app theo quyền của họ. Bản chạy thật sẽ đăng nhập bằng tài khoản Microsoft 365 của công ty.
        </p>
        <div className="mt-10 flex flex-col gap-3">
          {users.map((u) => (
            <button key={u.id} onClick={() => login(u.email)} className="text-left">
              <Card elevated className="flex items-center justify-between px-6 py-5 transition-transform duration-300 hover:-translate-y-0.5">
                <span>
                  <span className="block text-body font-medium">{u.name}</span>
                  <span className="block text-caption text-graphite">{u.email}</span>
                </span>
                <span className="text-body-sm text-graphite">{ROLE_LABEL[u.role]}</span>
              </Card>
            </button>
          ))}
        </div>
        {error && <p className="mt-6 text-pitch-black">{error}</p>}
      </div>
    </div>
  );
}

export function SignedOut({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-[560px] px-6 py-24">
      <h1 className="text-heading-sm font-medium">Không vào được app</h1>
      <p className="mt-4 text-body text-graphite">{message}</p>
    </div>
  );
}
