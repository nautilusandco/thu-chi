import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { calcExpense, effectiveAccount, type ExpenseStatus, type InvoiceStatus } from "../../shared/calc.ts";
import { formatVnd, todayVn } from "../../shared/format.ts";
import { DOC_TYPE_LABEL, EXPENSE_STATUS_LABEL, guessDocType, INVOICE_STATUS_HINT, INVOICE_STATUS_LABEL, type DocTypeKey } from "../../shared/labels.ts";
import { api, uploadFile } from "../lib/api.ts";
import { compressImage } from "../lib/compress.ts";
import { useConfig } from "../lib/config.tsx";
import type { DocumentRow, ExpenseDetail } from "../lib/expense-types.ts";
import type { LedgerSummary } from "../lib/ledger-types.ts";
import { useCan, useMe } from "../lib/session.tsx";
import { Button, Card, cx, ErrorText, Loading, PageHeader } from "../ui/index.tsx";
import { AmountInput, Choice, Field, Select, Switch, TextArea, TextInput } from "../ui/form.tsx";
import { IssueList } from "../ui/issues.tsx";

type Form = {
  date: string;
  description: string;
  categoryId: string;
  amountGross: number | null;
  vatRate: number | null;
  status: ExpenseStatus;
  supplierName: string;
  supplierTaxCode: string;
  buyerPersonId: string;
  moneySourceId: string;
  branchId: string;
  onCompanyBooks: boolean;
  invoiceStatus: InvoiceStatus;
  invoiceSymbol: string;
  invoiceNo: string;
  invoiceDate: string;
  noInvoiceReason: string;
  note: string;
  debitAccountOverride: string;
  creditAccountOverride: string;
};

type PendingFile = { key: string; file: File; docType: DocTypeKey };

const VAT_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "Không HĐ GTGT" },
  { value: 10, label: "10%" },
  { value: 8, label: "8%" },
  { value: 5, label: "5%" },
  { value: 0, label: "0%" },
];

export function ExpenseForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const fromDocId = params.get("tuChungTu");
  const navigate = useNavigate();
  const cfg = useConfig();
  const me = useMe();
  const canOffBook = useCan("set_off_book");
  const canBook = useCan("book_entries");

  const incorporated = Boolean(cfg.settings.incorporation_date);
  const myPersonalBank = cfg.moneySources.find((m) => m.active && m.owner === "personal" && m.kind === "personal_bank" && m.personId === me.user.personId);
  const generalBranch = cfg.branches.find((b) => b.isGeneral && b.active);

  const [form, setForm] = useState<Form>({
    date: todayVn(),
    description: "",
    categoryId: "",
    amountGross: null,
    vatRate: null,
    status: "paid",
    supplierName: "",
    supplierTaxCode: "",
    buyerPersonId: me.user.personId ?? "",
    moneySourceId: !incorporated && myPersonalBank ? myPersonalBank.id : "",
    branchId: generalBranch?.id ?? "",
    onCompanyBooks: true,
    invoiceStatus: "has",
    invoiceSymbol: "",
    invoiceNo: "",
    invoiceDate: "",
    noInvoiceReason: "",
    note: "",
    debitAccountOverride: "",
    creditAccountOverride: "",
  });
  const [version, setVersion] = useState<number | undefined>();
  const [isDraft, setIsDraft] = useState(!id);
  const [existingDocs, setExistingDocs] = useState<DocumentRow[]>([]);
  const [attachDocIds, setAttachDocIds] = useState<string[]>([]);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [loading, setLoading] = useState(Boolean(id || fromDocId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string; taxCode: string | null }[]>([]);
  /** Số dư quỹ ngoài sổ (đã gồm khoản chi này nếu đang sửa) và phần khoản chi này đã trừ vào quỹ. */
  const [fund, setFund] = useState<{ sourceId: string; balance: number } | null>(null);
  const [original, setOriginal] = useState<{ sourceId: string | null; deducted: number }>({ sourceId: null, deducted: 0 });
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Sửa: tải khoản chi. Tạo từ chứng từ: điền sẵn từ hóa đơn.
  useEffect(() => {
    if (id) {
      api<ExpenseDetail>(`/expenses/${id}`)
        .then((d) => {
          const e = d.expense;
          setForm({
            date: e.date,
            description: e.description,
            categoryId: e.categoryId ?? "",
            amountGross: e.amountGross,
            vatRate: e.vatRate,
            status: e.status,
            supplierName: e.supplierName ?? "",
            supplierTaxCode: "",
            buyerPersonId: e.buyerPersonId ?? "",
            moneySourceId: e.moneySourceId ?? "",
            branchId: e.branchId ?? "",
            onCompanyBooks: e.onCompanyBooks,
            invoiceStatus: e.invoiceStatus,
            invoiceSymbol: e.invoiceSymbol ?? "",
            invoiceNo: e.invoiceNo ?? "",
            invoiceDate: e.invoiceDate ?? "",
            noInvoiceReason: e.noInvoiceReason ?? "",
            note: e.note ?? "",
            debitAccountOverride: e.debitAccountOverride ?? "",
            creditAccountOverride: e.creditAccountOverride ?? "",
          });
          setVersion(e.version);
          setIsDraft(e.submissionStatus === "draft");
          setOriginal({
            sourceId: e.moneySourceId,
            deducted: e.status === "paid" && e.submissionStatus !== "draft" ? e.amountGross : 0,
          });
          setExistingDocs(d.documents);
        })
        .catch((e: Error) => setLoadError(e.message))
        .finally(() => setLoading(false));
    } else if (fromDocId) {
      api<{ document: DocumentRow }>(`/documents/${fromDocId}`)
        .then(({ document: doc }) => {
          setExistingDocs([doc]);
          setAttachDocIds([doc.id]);
          const inv = doc.parsed;
          if (inv) {
            const rate = inv.vatRates.length === 1 ? inv.vatRates[0]! : null;
            setForm((f) => ({
              ...f,
              description: inv.items.slice(0, 3).map((i) => i.name).join(", ") || f.description,
              amountGross: inv.totalPayment ?? f.amountGross,
              vatRate: [10, 8, 5, 0].includes(rate ?? -1) ? rate : null,
              supplierName: inv.seller.name ?? "",
              supplierTaxCode: inv.seller.taxCode ?? "",
              date: inv.date ?? f.date,
              invoiceStatus: "has",
              invoiceSymbol: inv.symbol ?? "",
              invoiceNo: inv.number ?? "",
              invoiceDate: inv.date ?? "",
            }));
          }
        })
        .catch((e: Error) => setLoadError(e.message))
        .finally(() => setLoading(false));
    }
  }, [id, fromDocId]);

  // Gợi ý nhà cung cấp.
  useEffect(() => {
    const t = setTimeout(() => {
      api<typeof suppliers>(`/suppliers?q=${encodeURIComponent(form.supplierName)}`).then(setSuppliers).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [form.supplierName]);

  // Ngoài sổ chỉ dùng tiền cá nhân hoặc quỹ ngoài sổ. Quỹ ngoài sổ luôn hiện (chỉ sáng lập có trong danh sách):
  // chọn nó thì khoản chi tự chuyển sang ngoài sổ.
  const sources = cfg.moneySources.filter(
    (m) => (m.active || m.id === form.moneySourceId) && (form.onCompanyBooks || m.owner !== "company"),
  );
  const chosenSource = cfg.moneySources.find((m) => m.id === form.moneySourceId);
  const offBookFund = chosenSource?.owner === "off_book" ? chosenSource : null;
  const chooseSource = (sourceId: string) => {
    const m = cfg.moneySources.find((x) => x.id === sourceId);
    setForm((f) => ({ ...f, moneySourceId: sourceId, ...(m?.owner === "off_book" ? { onCompanyBooks: false } : {}) }));
  };
  useEffect(() => {
    if (!offBookFund) return;
    api<LedgerSummary[]>("/ledgers")
      .then((ls) => {
        const l = ls.find((x) => x.source.id === offBookFund.id);
        if (l) setFund({ sourceId: l.source.id, balance: l.balance });
      })
      .catch(() => {});
  }, [offBookFund?.id]);
  /** Số dư quỹ ngoài sổ sau khi lưu khoản này (âm thì báo đỏ, vẫn cho lưu). */
  const fundAfter =
    offBookFund && fund?.sourceId === offBookFund.id
      ? fund.balance +
        (original.sourceId === offBookFund.id ? original.deducted : 0) -
        (form.status === "paid" ? (form.amountGross ?? 0) : 0)
      : null;
  useEffect(() => {
    if (!form.onCompanyBooks && form.moneySourceId && !sources.some((s) => s.id === form.moneySourceId)) set("moneySourceId", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.onCompanyBooks]);

  const calc = useMemo(() => {
    const cat = cfg.categories.find((c) => c.id === form.categoryId);
    const src = cfg.moneySources.find((m) => m.id === form.moneySourceId);
    return calcExpense({
      date: form.date,
      amountGross: form.amountGross ?? 0,
      vatRate: form.vatRate,
      status: form.status,
      onCompanyBooks: form.onCompanyBooks,
      category: cat ? { defaultDebitAccount: cat.defaultDebitAccount, fixedAssetEligible: cat.fixedAssetEligible } : null,
      source: src ? { owner: src.owner, kind: src.kind, accountCode: src.accountCode } : null,
      branchId: form.branchId || null,
      invoiceStatus: form.invoiceStatus,
      noInvoiceReason: form.noInvoiceReason || null,
      documentCount: existingDocs.length + files.length,
      today: todayVn(),
      fixedAssetThreshold: Number(cfg.settings.fixed_asset_threshold) || 30_000_000,
      cashPaymentThreshold: Number(cfg.settings.cash_payment_threshold) || 5_000_000,
    });
  }, [form, cfg, existingDocs.length, files.length]);

  const issues = calc.issues.filter((i) => !(i.code === "AMOUNT_INVALID" && form.amountGross === null));

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    // Sao chép ngay: ô input bị xóa giá trị sau onChange, FileList sẽ rỗng khi updater chạy.
    const added = Array.from(list).map((file) => ({ key: `${file.name}-${file.size}-${Math.random()}`, file, docType: guessDocType(file) }));
    setFiles((fs) => [...fs, ...added]);
  };

  async function save(submit: boolean) {
    setSaveError(null);
    if (!form.amountGross) return setSaveError("Cần nhập số tiền.");
    if (!form.description.trim()) return setSaveError("Cần ghi nội dung.");
    setSaving(true);
    try {
      const body = {
        ...form,
        amountGross: form.amountGross,
        categoryId: form.categoryId || null,
        moneySourceId: form.moneySourceId || null,
        branchId: form.branchId || null,
        buyerPersonId: form.buyerPersonId || null,
        invoiceDate: form.invoiceDate || null,
        debitAccountOverride: form.debitAccountOverride || null,
        creditAccountOverride: form.creditAccountOverride || null,
        documentIds: attachDocIds,
        submit,
        version,
      };
      const res = id
        ? await api<{ id: string }>(`/expenses/${id}`, { method: "PUT", body: JSON.stringify(body) })
        : await api<{ id: string }>("/expenses", { method: "POST", body: JSON.stringify(body) });
      const failed: string[] = [];
      for (const pf of files) {
        try {
          const fd = new FormData();
          fd.set("file", await compressImage(pf.file));
          fd.set("docType", pf.docType);
          fd.set("expenseId", res.id);
          await uploadFile("/documents", fd);
        } catch (e) {
          failed.push(`${pf.file.name}: ${(e as Error).message}`);
        }
      }
      navigate(`/chi-tieu/${res.id}`, { replace: true, state: failed.length ? { uploadErrors: failed } : undefined });
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading />;
  if (loadError) return <ErrorText message={loadError} />;

  const debitAccounts = cfg.accounts.filter((a) => a.active && (a.side === "debit" || a.side === "both"));
  const creditAccounts = cfg.accounts.filter((a) => a.active && (a.side === "credit" || a.side === "both"));
  const groups = [...new Set(cfg.categories.filter((c) => c.active).map((c) => c.groupName))];

  return (
    <>
      <PageHeader
        title={id ? "Sửa khoản chi" : "Khoản chi mới"}
        description={
          !incorporated && !id
            ? "Giai đoạn chưa có pháp nhân: mặc định trả bằng tiền cá nhân, công ty nợ lại người trả (3388)."
            : undefined
        }
      />
      <form
        className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_360px]"
        onSubmit={(e) => {
          e.preventDefault();
          void save(true);
        }}
      >
        <div className="flex flex-col gap-10">
          {/* Số tiền và nội dung: nhập trước, to, dễ bấm trên điện thoại */}
          <section className="flex flex-col gap-5">
            <Field label="Số tiền (gồm VAT)">
              <AmountInput large value={form.amountGross} onChange={(v) => set("amountGross", v)} placeholder="0" autoFocus={!id} />
            </Field>
            <Field label="Nội dung">
              <TextInput value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Mua gì, cho việc gì" maxLength={500} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Ngày">
                <TextInput type="date" value={form.date} onChange={(e) => set("date", e.target.value)} required />
              </Field>
              <Field label="Danh mục">
                <Select value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
                  <option value="">Chọn danh mục</option>
                  {groups.map((g) => (
                    <optgroup key={g} label={g}>
                      {cfg.categories
                        .filter((c) => c.groupName === g && (c.active || c.id === form.categoryId))
                        .map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                    </optgroup>
                  ))}
                </Select>
              </Field>
            </div>
          </section>

          {/* Chứng từ */}
          <section className="flex flex-col gap-4">
            <h2 className="text-subheading font-medium">Chứng từ</h2>
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" onClick={() => cameraRef.current?.click()}>
                Chụp ảnh
              </Button>
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
                Chọn file
              </Button>
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
              <input ref={fileRef} type="file" accept="image/*,application/pdf,.pdf,.xml,text/xml,application/xml" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            </div>
            {(existingDocs.length > 0 || files.length > 0) && (
              <ul className="flex flex-col divide-y divide-fog rounded-lg border border-fog">
                {existingDocs.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3 text-body-sm">
                    <span className="min-w-0 truncate">{d.fileName}</span>
                    <span className="shrink-0 text-caption text-graphite">{DOC_TYPE_LABEL[d.docType]} · đã tải lên</span>
                  </li>
                ))}
                {files.map((pf) => (
                  <li key={pf.key} className="flex flex-col gap-2 px-4 py-3 text-body-sm sm:flex-row sm:items-center sm:justify-between">
                    <span className="min-w-0 truncate">{pf.file.name}</span>
                    <span className="flex shrink-0 items-center gap-3">
                      <Select
                        value={pf.docType}
                        onChange={(e) => setFiles((fs) => fs.map((x) => (x.key === pf.key ? { ...x, docType: e.target.value as DocTypeKey } : x)))}
                        className="py-1.5 text-body-sm"
                        aria-label="Loại chứng từ"
                      >
                        {Object.entries(DOC_TYPE_LABEL).map(([v, l]) => (
                          <option key={v} value={v}>{l}</option>
                        ))}
                      </Select>
                      <button type="button" className="text-caption text-graphite underline" onClick={() => setFiles((fs) => fs.filter((x) => x.key !== pf.key))}>
                        Bỏ
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Thanh toán */}
          <section className="flex flex-col gap-5">
            <h2 className="text-subheading font-medium">Thanh toán</h2>
            <Field label="Trạng thái">
              <Choice
                value={form.status}
                onChange={(v) => set("status", v)}
                options={(Object.keys(EXPENSE_STATUS_LABEL) as ExpenseStatus[]).map((v) => ({ value: v, label: EXPENSE_STATUS_LABEL[v] }))}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nguồn tiền" hint={form.status === "ordered" ? "Sẽ trả từ nguồn nào (tùy chọn)" : undefined}>
                <Select value={form.moneySourceId} onChange={(e) => chooseSource(e.target.value)}>
                  <option value="">Chọn nguồn tiền</option>
                  {sources.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </Select>
                {fundAfter !== null && (
                  <p className={cx("mt-2 text-caption", fundAfter < 0 ? "font-medium text-negative" : "text-graphite")}>
                    {fundAfter < 0
                      ? `Quỹ ngoài sổ sẽ âm ${formatVnd(-fundAfter)} sau khoản này. Nhớ nạp thêm tiền vào quỹ.`
                      : `Quỹ ngoài sổ còn ${formatVnd(fundAfter)} sau khoản này.`}
                  </p>
                )}
              </Field>
              <Field label="Người mua / người chi">
                <Select value={form.buyerPersonId} onChange={(e) => set("buyerPersonId", e.target.value)}>
                  <option value="">Chọn người</option>
                  {cfg.persons.filter((p) => p.active).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Nhà cung cấp">
                <TextInput list="supplier-list" value={form.supplierName} onChange={(e) => set("supplierName", e.target.value)} placeholder="Tên cửa hàng, công ty" maxLength={200} />
                <datalist id="supplier-list">
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>{s.taxCode ?? ""}</option>
                  ))}
                </datalist>
              </Field>
              <Field label="Quán">
                <Select value={form.branchId} onChange={(e) => set("branchId", e.target.value)}>
                  <option value="">Chọn quán</option>
                  {cfg.branches.filter((b) => b.active || b.id === form.branchId).map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </Select>
              </Field>
            </div>
            {canOffBook && (
              <Switch
                checked={form.onCompanyBooks}
                onChange={(v) => set("onCompanyBooks", v)}
                label="Ghi sổ công ty"
                description={
                  form.onCompanyBooks
                    ? "Khoản này vào sổ công ty và được kế toán hạch toán."
                    : "Ngoài sổ: chỉ người sáng lập thấy. Chỉ dùng cho tiền cá nhân không đòi lại hoặc quỹ ngoài sổ; tiền của công ty bắt buộc ghi sổ."
                }
              />
            )}
          </section>

          {/* Hóa đơn */}
          <section className="flex flex-col gap-5">
            <h2 className="text-subheading font-medium">Hóa đơn</h2>
            <Field label="Tình trạng hóa đơn" hint={INVOICE_STATUS_HINT[form.invoiceStatus]}>
              <Choice
                value={form.invoiceStatus}
                onChange={(v) => {
                  set("invoiceStatus", v);
                  if (v === "none" || v === "substitute") set("vatRate", null);
                }}
                options={(Object.keys(INVOICE_STATUS_LABEL) as InvoiceStatus[]).map((v) => ({ value: v, label: INVOICE_STATUS_LABEL[v] }))}
              />
            </Field>
            {(form.invoiceStatus === "has" || form.invoiceStatus === "pending") && (
              <Field label="Thuế suất GTGT" hint="Chỉ chọn thuế suất khi có hóa đơn GTGT thật.">
                <Choice value={form.vatRate} onChange={(v) => set("vatRate", v)} options={VAT_OPTIONS} />
              </Field>
            )}
            {form.invoiceStatus === "has" && (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Field label="Ký hiệu">
                  <TextInput value={form.invoiceSymbol} onChange={(e) => set("invoiceSymbol", e.target.value)} placeholder="1C26TAA" maxLength={20} />
                </Field>
                <Field label="Số hóa đơn">
                  <TextInput value={form.invoiceNo} onChange={(e) => set("invoiceNo", e.target.value)} inputMode="numeric" maxLength={20} />
                </Field>
                <Field label="Ngày hóa đơn" className="col-span-2 sm:col-span-1">
                  <TextInput type="date" value={form.invoiceDate} onChange={(e) => set("invoiceDate", e.target.value)} />
                </Field>
              </div>
            )}
            {(form.invoiceStatus === "none" || form.invoiceStatus === "substitute") && (
              <Field label={form.invoiceStatus === "none" ? "Lý do không có hóa đơn" : "Người bán (tên, địa chỉ) và ghi chú"}>
                <TextArea value={form.noInvoiceReason} onChange={(e) => set("noInvoiceReason", e.target.value)} maxLength={300} rows={2} />
              </Field>
            )}
            <Field label="Ghi chú">
              <TextArea value={form.note} onChange={(e) => set("note", e.target.value)} maxLength={1000} rows={2} />
            </Field>
          </section>

          {canBook && form.onCompanyBooks && (
            <section className="flex flex-col gap-5">
              <h2 className="text-subheading font-medium">Hạch toán</h2>
              <div className="grid grid-cols-2 gap-4">
                <Field label={`TK Nợ (gợi ý: ${calc.debitAccountSuggested ?? "—"})`}>
                  <Select value={form.debitAccountOverride} onChange={(e) => set("debitAccountOverride", e.target.value)}>
                    <option value="">Theo gợi ý</option>
                    {debitAccounts.map((a) => (
                      <option key={a.code} value={a.code}>{a.code} – {a.name}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={`TK Có (gợi ý: ${calc.creditAccountSuggested ?? "—"})`}>
                  <Select value={form.creditAccountOverride} onChange={(e) => set("creditAccountOverride", e.target.value)}>
                    <option value="">Theo gợi ý</option>
                    {creditAccounts.map((a) => (
                      <option key={a.code} value={a.code}>{a.code} – {a.name}</option>
                    ))}
                  </Select>
                </Field>
              </div>
            </section>
          )}
        </div>

        {/* Tóm tắt: dính bên phải trên máy tính, ở cuối trên điện thoại */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card elevated className="flex flex-col gap-6 p-6">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-body-sm">
              <dt className="text-graphite">Tiền hàng</dt>
              <dd className="num text-right">{formatVnd(form.amountGross ? calc.amountNet : 0)}</dd>
              <dt className="text-graphite">Thuế GTGT</dt>
              <dd className="num text-right">{formatVnd(form.amountGross ? calc.vatAmount : 0)}</dd>
              <dt className="border-t border-fog pt-3 font-medium">Tổng</dt>
              <dd className="num border-t border-fog pt-3 text-right font-medium">{formatVnd(form.amountGross ?? 0)}</dd>
              {form.onCompanyBooks && (
                <>
                  <dt className="text-graphite">TK Nợ</dt>
                  <dd className="num text-right">{effectiveAccount(calc.debitAccountSuggested, form.debitAccountOverride || null) ?? "—"}</dd>
                  <dt className="text-graphite">TK Có</dt>
                  <dd className="num text-right">{effectiveAccount(calc.creditAccountSuggested, form.creditAccountOverride || null) ?? "—"}</dd>
                </>
              )}
            </dl>
            <IssueList issues={issues} />
            {saveError && (
              <p role="alert" className="rounded-md bg-pitch-black px-3 py-2 text-body-sm text-cloud">
                {saveError}
              </p>
            )}
            <div className="flex flex-col gap-3">
              <Button type="submit" disabled={saving} className="w-full">
                {saving ? "Đang lưu…" : isDraft ? "Nộp" : "Lưu"}
              </Button>
              {isDraft && (
                <Button type="button" variant="outline" disabled={saving} onClick={() => void save(false)} className="w-full">
                  Lưu nháp
                </Button>
              )}
              <button type="button" onClick={() => navigate(-1)} className={cx("py-1 text-body-sm text-graphite hover:text-pitch-black")}>
                Hủy
              </button>
            </div>
          </Card>
        </aside>
      </form>
    </>
  );
}
