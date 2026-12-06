import { NavLink, Outlet } from "react-router";
import { ROLE_LABEL } from "../shared/labels.ts";
import { api } from "./lib/api.ts";
import { useMe, useSession } from "./lib/session.tsx";
import { cx } from "./ui/index.tsx";

const NAV = [
  { to: "/", label: "Tổng quan", end: true },
  { to: "/chi-tieu", label: "Chi tiêu" },
  { to: "/so-tien", label: "Sổ tiền" },
  { to: "/chung-tu", label: "Chứng từ" },
  { to: "/cau-hinh", label: "Cấu hình" },
];

function Logo() {
  return (
    <span className="flex items-center gap-2 text-body-sm font-medium">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <rect x="1" y="1" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M1 7h12M7 1v12" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      Thu Chi
    </span>
  );
}

export function Layout() {
  const me = useMe();
  const { refresh } = useSession();

  const logout = async () => {
    await api("/dev/logout", { method: "POST" });
    refresh();
  };

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-fog bg-cloud/95 backdrop-blur">
        <div className="mx-auto flex h-[54px] max-w-[1212px] items-center justify-between gap-6 px-6">
          <Logo />
          <nav className="hidden items-center gap-6 md:flex">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  cx(
                    "text-body-sm transition-colors duration-200",
                    isActive ? "text-pitch-black underline underline-offset-[18px]" : "text-charcoal/60 hover:text-charcoal",
                  )
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-4 text-body-sm">
            <span className="hidden text-right sm:block">
              <span className="block leading-tight text-charcoal">{me.user.name}</span>
              <span className="block text-caption text-graphite">{ROLE_LABEL[me.user.role]}</span>
            </span>
            {me.devMode && (
              <button onClick={logout} className="border-b border-midnight/55 py-1 text-midnight/55 hover:text-pitch-black">
                Đổi người
              </button>
            )}
          </div>
        </div>
        {/* Điện thoại: thanh tab cuộn ngang */}
        <nav className="no-scrollbar flex gap-6 overflow-x-auto overflow-y-hidden border-t border-fog px-6 md:hidden">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cx(
                  "-mb-px shrink-0 border-b py-2.5 text-body-sm",
                  isActive ? "border-pitch-black text-pitch-black" : "border-transparent text-midnight/55 hover:border-silver hover:text-pitch-black",
                )
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-[1212px] px-6 py-12">
        <Outlet />
      </main>
    </div>
  );
}
