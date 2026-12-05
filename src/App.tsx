import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./Layout.tsx";
import { useSession } from "./lib/session.tsx";
import { Books } from "./pages/Books.tsx";
import { DevLogin, SignedOut } from "./pages/DevLogin.tsx";
import { Overview } from "./pages/Overview.tsx";
import { Placeholder } from "./pages/Placeholder.tsx";
import { Settings } from "./pages/Settings.tsx";
import { Loading } from "./ui/index.tsx";

export function App() {
  const { state } = useSession();
  if (state.status === "loading") return <div className="px-6"><Loading /></div>;
  if (state.status === "signed_out") return state.devLogin ? <DevLogin /> : <SignedOut message={state.message} />;

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Overview />} />
          <Route
            path="chi-tieu"
            element={
              <Placeholder
                title="Chi tiêu"
                step="Bước 1b"
                description="Nhật ký chi tiêu: mọi hồ sơ chi, kèm chứng từ, tự tính VAT và tài khoản."
              />
            }
          />
          <Route path="so-tien" element={<Books />} />
          <Route
            path="chung-tu"
            element={
              <Placeholder
                title="Chứng từ"
                step="Bước 1b"
                description="Hộp chứng từ chưa xử lý, hàng đợi duyệt của kế toán, hóa đơn từ invoice@nautilusco.net."
              />
            }
          />
          <Route path="cau-hinh" element={<Settings />} />
          <Route path="*" element={<Placeholder title="Không tìm thấy trang" step="Lỗi" description="" />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
