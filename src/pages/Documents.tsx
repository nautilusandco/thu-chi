import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { formatDate, formatVnd } from "../../shared/format.ts";
import { DOC_TYPE_LABEL, guessDocType, type DocTypeKey } from "../../shared/labels.ts";
import { api, uploadFile } from "../lib/api.ts";
import { compressImage } from "../lib/compress.ts";
import type { DocumentRow, ExpenseRow } from "../lib/expense-types.ts";
import { useCan } from "../lib/session.tsx";
import { useApi } from "../lib/useApi.ts";
import { Button, Card, ErrorText, Loading, Notice, PageHeader, SectionTitle, Tag } from "../ui/index.tsx";
import { Select, Switch } from "../ui/form.tsx";
import { DocumentTile } from "./ExpenseDetail.tsx";

type DocDetail = { document: DocumentRow; duplicates: { id: string; fileName: string }[]; matches: (ExpenseRow & { matchScore: number })[] };

function InboxItem({ doc, onChanged }: { doc: DocumentRow; onChanged: () => void }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<DocDetail | null>(null);
  const [recent, setRecent] = useState<ExpenseRow[]>([]);
  const [pick, setPick] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const inv = doc.parsed;

  const expand = async () => {
    setOpen(true);
    try {
      const [d, r] = await Promise.all([
        api<DocDetail>(`/documents/${doc.id}`),
        api<{ items: ExpenseRow[] }>(`/expenses?books=on`),
      ]);
      setDetail(d);
      setRecent(r.items.slice(0, 100));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const link = async (expenseId: string) => {
    try {
      await api(`/documents/${doc.id}/links`, { method: "POST", body: JSON.stringify({ expenseId }) });
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const remove = async () => {
    if (!confirm("Xóa chứng từ này khỏi hộp?")) return;
    try {
      await api(`/documents/${doc.id}`, { method: "DELETE" });
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Card className="grid gap-6 p-4 sm:grid-cols-[180px_minmax(0,1fr)]">
      <DocumentTile doc={doc} />
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {inv ? (
              <>
                <p className="text-body font-medium">{inv.seller.name ?? "Hóa đơn điện tử"}</p>
                <p className="mt-1 text-caption text-graphite">
                  {inv.symbol} số {inv.number} · {formatDate(inv.date)} · MST {inv.seller.taxCode ?? "—"}
                </p>
                <p className="num mt-2 text-subheading font-medium">{formatVnd(inv.totalPayment)}</p>
                {inv.items.length > 0 && (
                  <p className="mt-1 truncate text-caption text-graphite">{inv.items.map((i) => i.name).join(", ")}</p>
                )}
              </>
            ) : (
              <>
                <p className="text-body font-medium">{doc.fileName}</p>
                <p className="mt-1 text-caption text-graphite">{DOC_TYPE_LABEL[doc.docType]}</p>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {doc.source === "email" && <Tag>Từ email</Tag>}
            {doc.visibility === "founder_only" && <Tag tone="muted">Chỉ sáng lập</Tag>}
          </div>
        </div>

        {err && <p className="text-body-sm text-pitch-black">{err}</p>}

        {!open ? (
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => navigate(`/chi-tieu/moi?tuChungTu=${doc.id}`)}>Tạo khoản chi</Button>
            <Button variant="outline" onClick={() => void expand()}>Gắn vào khoản chi có sẵn</Button>
            <button onClick={() => void remove()} className="text-body-sm text-graphite underline hover:text-pitch-black">Xóa</button>
          </div>
        ) : !detail ? (
          <Loading />
        ) : (
          <div className="flex flex-col gap-4">
            {detail.duplicates.length > 0 && (
              <Notice>
                <span className="font-medium">Hóa đơn này đã được tải lên trước đó</span> ({detail.duplicates.map((d) => d.fileName).join(", ")}). Kiểm tra để tránh hạch toán hai lần.
              </Notice>
            )}
            {detail.matches.length > 0 && (
              <div>
                <p className="mb-2 text-caption text-graphite">Khoản chi có thể khớp</p>
                <ul className="divide-y divide-fog rounded-lg border border-fog">
                  {detail.matches.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-4 px-4 py-3 text-body-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{m.description}</span>
                        <span className="block text-caption text-graphite">
                          {formatDate(m.date)} · {m.supplierName ?? "—"} · {formatVnd(m.amountGross)}
                        </span>
                      </span>
                      <Button variant="outline" onClick={() => void link(m.id)}>Gắn</Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Chọn khoản chi">
                <option value="">Chọn khoản chi khác…</option>
                {recent.map((r) => (
                  <option key={r.id} value={r.id}>
                    {formatDate(r.date)} · {r.description} · {formatVnd(r.amountGross)}
                  </option>
                ))}
              </Select>
              <Button disabled={!pick} onClick={() => void link(pick)} className="shrink-0">Gắn</Button>
            </div>
            <button onClick={() => setOpen(false)} className="self-start text-body-sm text-graphite">Thu gọn</button>
          </div>
        )}
      </div>
    </Card>
  );
}

export function Documents() {
  const { data, loading, error, reload } = useApi<DocumentRow[]>("/documents/inbox");
  const canPrivate = useCan("view_off_book");
  const [docType, setDocType] = useState<DocTypeKey | "auto">("auto");
  const [founderOnly, setFounderOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const upload = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const list = Array.from(fileList); // sao chép trước khi ô input bị xóa giá trị
    setBusy(true);
    const msgs: string[] = [];
    for (const f of list) {
      try {
        const fd = new FormData();
        fd.set("file", await compressImage(f));
        fd.set("docType", docType === "auto" ? guessDocType(f) : docType);
        if (founderOnly) fd.set("founderOnly", "true");
        const r = await uploadFile<{ duplicates: unknown[]; parseError: string | null }>("/documents", fd);
        if (r.duplicates.length) msgs.push(`${f.name}: hóa đơn này đã được tải lên trước đó.`);
        if (r.parseError) msgs.push(`${f.name}: ${r.parseError}`);
      } catch (e) {
        msgs.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    setMessages(msgs);
    setBusy(false);
    reload();
  };

  return (
    <>
      <PageHeader
        title="Chứng từ"
        description={
          <>
            Chụp hoặc tải chứng từ lên trước, gắn vào khoản chi sau. File XML hóa đơn điện tử được đọc tự động. Hóa đơn gửi về{" "}
            <span className="text-pitch-black">invoice@nautilusco.net</span> sẽ tự vào đây (giai đoạn 2).
          </>
        }
      />

      <section className="-mx-6 mb-16 bg-limestone px-6 py-10 sm:rounded-lg">
        <SectionTitle>Tải chứng từ lên</SectionTitle>
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={busy} onClick={() => cameraRef.current?.click()}>Chụp ảnh</Button>
            <Button variant="outline" disabled={busy} onClick={() => fileRef.current?.click()} className="bg-cloud">Chọn file</Button>
            <Select value={docType} onChange={(e) => setDocType(e.target.value as DocTypeKey | "auto")} className="w-auto bg-cloud" aria-label="Loại chứng từ">
              <option value="auto">Tự nhận loại</option>
              {Object.entries(DOC_TYPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </Select>
            {busy && <span className="text-body-sm text-graphite">Đang tải lên…</span>}
          </div>
          {canPrivate && (
            <Switch
              checked={founderOnly}
              onChange={setFounderOnly}
              label="Chỉ người sáng lập xem"
              description="Dùng cho chứng từ tiền cá nhân, ngoài sổ. Kế toán không thấy."
            />
          )}
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
          <input ref={fileRef} type="file" multiple accept="image/*,application/pdf,.pdf,.xml,text/xml,application/xml" hidden onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
          {messages.length > 0 && (
            <ul className="flex flex-col gap-1 text-body-sm">
              {messages.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <SectionTitle hint={data ? `${data.length} chứng từ` : undefined}>Hộp chứng từ chưa xử lý</SectionTitle>
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorText message={error} />
      ) : data!.length === 0 ? (
        <p className="py-8 text-graphite">
          Không còn chứng từ nào chờ xử lý. Xem các khoản chi ở <Link to="/chi-tieu" className="underline">Chi tiêu</Link>.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {data!.map((d) => (
            <InboxItem key={d.id} doc={d} onChanged={reload} />
          ))}
        </div>
      )}
    </>
  );
}
