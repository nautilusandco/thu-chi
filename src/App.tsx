import { BrowserRouter, Outlet, Route, Routes } from "react-router";
import { Layout } from "./Layout.tsx";
import { ConfigProvider } from "./lib/config.tsx";
import { useSession } from "./lib/session.tsx";
import { Books } from "./pages/Books.tsx";
import { Ledger } from "./pages/Ledger.tsx";
import { DevLogin, SignedOut } from "./pages/DevLogin.tsx";
import { Documents } from "./pages/Documents.tsx";
import { ExpenseDetail } from "./pages/ExpenseDetail.tsx";
import { ExpenseForm } from "./pages/ExpenseForm.tsx";
import { ExpenseList } from "./pages/ExpenseList.tsx";
import { Overview } from "./pages/Overview.tsx";
import { Placeholder } from "./pages/Placeholder.tsx";
import { Settings } from "./pages/Settings.tsx";
import { Loading } from "./ui/index.tsx";

function WithConfig() {
  return (
    <ConfigProvider>
      <Outlet />
    </ConfigProvider>
  );
}

export function App() {
  const { state } = useSession();
  if (state.status === "loading") return <div className="px-6"><Loading /></div>;
  if (state.status === "signed_out") return state.devLogin ? <DevLogin /> : <SignedOut message={state.message} />;

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route element={<WithConfig />}>
            <Route index element={<Overview />} />
            <Route path="chi-tieu" element={<ExpenseList />} />
            <Route path="chi-tieu/moi" element={<ExpenseForm key="new" />} />
            <Route path="chi-tieu/:id" element={<ExpenseDetail />} />
            <Route path="chi-tieu/:id/sua" element={<ExpenseForm key="edit" />} />
            <Route path="chung-tu" element={<Documents />} />
            <Route path="so-tien" element={<Books />} />
            <Route path="so-tien/:id" element={<Ledger />} />
            <Route path="cau-hinh" element={<Settings />} />
          </Route>
          <Route path="*" element={<Placeholder title="Không tìm thấy trang" step="Lỗi" description="" />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
