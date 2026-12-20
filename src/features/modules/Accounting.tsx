import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, rupees } from "../../api/api-client";
import { BusinessPicker, Feedback, Field, ModulePage, NoBusinessNotice, formatDateTime, rupeesToMinor, useAction, useOwnedBusinesses } from "./moduleKit";

type Account = { id: string; code: string; name: string; account_type: string; active: boolean };
type Supplier = { id: string; name: string; business_name: string | null; phone: string | null; status: string; opening_balance_minor: string | number };
type JournalEntry = { id: string; entry_number: string; entry_date: string; description: string; status: string; total_minor: string | number };
type TrialRow = { id: string; code: string; name: string; account_type: string; debit_minor: string | number; credit_minor: string | number };

const accountTypes = ["asset", "liability", "equity", "income", "expense"];

/** Books for the owner's business: chart of accounts, suppliers, journal entries and the trial balance. */
export function AccountingPage() {
  const owned = useOwnedBusinesses();
  return (
    <ModulePage title="Accounting" lead="Keep your books: accounts, suppliers, journal entries and the trial balance.">
      {owned.loading && <p role="status">Loading…</p>}
      {!owned.loading && !owned.businessId && <NoBusinessNotice error="Set up a business to keep books." />}
      {owned.businessId && (
        <>
          <BusinessPicker businesses={owned.businesses} value={owned.businessId} onChange={owned.setBusinessId} />
          <Books businessId={owned.businessId} />
        </>
      )}
    </ModulePage>
  );
}

function Books({ businessId }: { businessId: string }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [trial, setTrial] = useState<TrialRow[]>([]);
  const [loadError, setLoadError] = useState("");

  async function load() {
    try {
      const [accountList, supplierList, entryList, trialList] = await Promise.all([
        apiRequest<{ items: Account[] }>(`/accounting/accounts?businessId=${businessId}`),
        apiRequest<{ items: Supplier[] }>(`/accounting/suppliers?businessId=${businessId}`),
        apiRequest<{ items: JournalEntry[] }>(`/accounting/journal-entries?businessId=${businessId}`),
        apiRequest<{ items: TrialRow[] }>(`/accounting/trial-balance?businessId=${businessId}`),
      ]);
      setAccounts(accountList.items);
      setSuppliers(supplierList.items);
      setEntries(entryList.items);
      setTrial(trialList.items);
      setLoadError("");
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load your books.");
    }
  }

  useEffect(() => {
    void load();
  }, [businessId]);

  const trialDebit = trial.reduce((sum, row) => sum + Number(row.debit_minor), 0);
  const trialCredit = trial.reduce((sum, row) => sum + Number(row.credit_minor), 0);

  return (
    <>
      <Feedback error={loadError} />
      <section className="oss-kpis" aria-label="Books summary" style={{ marginBottom: "var(--space-6)" }}>
        <div className="oss-kpi"><span>Accounts</span><strong>{accounts.length}</strong></div>
        <div className="oss-kpi"><span>Suppliers</span><strong>{suppliers.length}</strong></div>
        <div className="oss-kpi"><span>Journal entries</span><strong>{entries.length}</strong></div>
        <div className="oss-kpi"><span>Trial balance</span><strong>{trialDebit === trialCredit ? "Balanced" : "Check entries"}</strong><span className="oss-kpi-hint">Posted entries only</span></div>
      </section>
      <div className="oss-admin-two">
        <AccountSection businessId={businessId} accounts={accounts} onChanged={load} />
        <SupplierSection businessId={businessId} suppliers={suppliers} onChanged={load} />
      </div>
      <div className="oss-admin-two" style={{ marginTop: "var(--space-5)" }}>
        <JournalSection businessId={businessId} accounts={accounts} entries={entries} onChanged={load} />
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Trial balance</h3>
          {!trial.length && <p className="oss-muted">No accounts yet.</p>}
          {trial.length > 0 && (
            <div className="oss-table-wrap">
              <table className="oss-table">
                <thead><tr><th>Code</th><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
                <tbody>
                  {trial.map((row) => (
                    <tr key={row.id}><td>{row.code}</td><td>{row.name}</td><td>{rupees(row.debit_minor)}</td><td>{rupees(row.credit_minor)}</td></tr>
                  ))}
                  <tr><th colSpan={2}>Total</th><th>{rupees(trialDebit)}</th><th>{rupees(trialCredit)}</th></tr>
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function AccountSection({ businessId, accounts, onChanged }: { businessId: string; accounts: Account[]; onChanged: () => Promise<void> }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState("asset");
  const [parentId, setParentId] = useState("");
  const [opening, setOpening] = useState("0");
  const action = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/accounting/accounts", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          code: code.trim(),
          name: name.trim(),
          accountType,
          parentId: parentId || null,
          openingBalanceMinor: rupeesToMinor(opening) ?? 0,
        }),
      });
      setCode("");
      setName("");
      await onChanged();
      return `Account ${name.trim()} added.`;
    }, "The account could not be added.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Chart of accounts</h3>
      {accounts.length > 0 && (
        <div className="oss-table-wrap" style={{ marginBottom: "var(--space-5)" }}>
          <table className="oss-table">
            <thead><tr><th>Code</th><th>Name</th><th>Type</th></tr></thead>
            <tbody>{accounts.map((account) => <tr key={account.id}><td>{account.code}</td><td>{account.name}</td><td style={{ textTransform: "capitalize" }}>{account.account_type}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={add}>
        <Field label="Code"><input className="oss-input" required value={code} onChange={(event) => setCode(event.target.value)} /></Field>
        <Field label="Name"><input className="oss-input" required value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Type">
          <select className="oss-input" value={accountType} onChange={(event) => setAccountType(event.target.value)}>
            {accountTypes.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </Field>
        <Field label="Group under (optional)">
          <select className="oss-input" value={parentId} onChange={(event) => setParentId(event.target.value)}>
            <option value="">None</option>
            {accounts.map((account) => <option key={account.id} value={account.id}>{account.code} {account.name}</option>)}
          </select>
        </Field>
        <Field label="Opening balance (₹)"><input className="oss-input" inputMode="decimal" value={opening} onChange={(event) => setOpening(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>Add account</button>
      </form>
    </section>
  );
}

function SupplierSection({ businessId, suppliers, onChanged }: { businessId: string; suppliers: Supplier[]; onChanged: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");
  const [terms, setTerms] = useState("");
  const action = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/accounting/suppliers", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          name: name.trim(),
          businessName: businessName.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          gstin: gstin.trim().toUpperCase() || null,
          pan: pan.trim().toUpperCase() || null,
          paymentTerms: terms.trim() || null,
        }),
      });
      setName("");
      setGstin("");
      await onChanged();
      return `Supplier ${name.trim()} added.`;
    }, "The supplier could not be added.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Suppliers</h3>
      {suppliers.length > 0 && (
        <div className="oss-table-wrap" style={{ marginBottom: "var(--space-5)" }}>
          <table className="oss-table">
            <thead><tr><th>Name</th><th>Phone</th><th>Status</th></tr></thead>
            <tbody>{suppliers.map((supplier) => <tr key={supplier.id}><td>{supplier.name}</td><td>{supplier.phone ?? "—"}</td><td style={{ textTransform: "capitalize" }}>{supplier.status}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={add}>
        <Field label="Contact name"><input className="oss-input" required value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Firm name"><input className="oss-input" value={businessName} onChange={(event) => setBusinessName(event.target.value)} /></Field>
        <Field label="Phone"><input className="oss-input" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>
        <Field label="Email"><input className="oss-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
        <Field label="GSTIN"><input className="oss-input" value={gstin} onChange={(event) => setGstin(event.target.value)} /></Field>
        <Field label="PAN"><input className="oss-input" value={pan} onChange={(event) => setPan(event.target.value)} /></Field>
        <Field label="Payment terms"><input className="oss-input" value={terms} onChange={(event) => setTerms(event.target.value)} placeholder="e.g. 15 days" /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>Add supplier</button>
      </form>
    </section>
  );
}

type LineDraft = { accountId: string; debit: string; credit: string; memo: string };
const blankLine = (): LineDraft => ({ accountId: "", debit: "", credit: "", memo: "" });

function JournalSection({ businessId, accounts, entries, onChanged }: { businessId: string; accounts: Account[]; entries: JournalEntry[]; onChanged: () => Promise<void> }) {
  const [entryNumber, setEntryNumber] = useState(() => `JE-${Date.now().toString().slice(-6)}`);
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([blankLine(), blankLine()]);
  const action = useAction();
  const post = useAction();

  const debitTotal = lines.reduce((sum, line) => sum + (rupeesToMinor(line.debit) ?? 0), 0);
  const creditTotal = lines.reduce((sum, line) => sum + (rupeesToMinor(line.credit) ?? 0), 0);
  const balanced = debitTotal > 0 && debitTotal === creditTotal;

  function update(index: number, patch: Partial<LineDraft>) {
    setLines((current) => current.map((line, position) => (position === index ? { ...line, ...patch } : line)));
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      if (!balanced) throw new Error("Debits and credits must be equal and above zero.");
      const payload = lines.map((line) => {
        const debitMinor = rupeesToMinor(line.debit) ?? 0;
        const creditMinor = rupeesToMinor(line.credit) ?? 0;
        if ((debitMinor > 0) === (creditMinor > 0)) throw new Error("Each line needs either a debit or a credit, not both or neither.");
        return { accountId: line.accountId, debitMinor, creditMinor, memo: line.memo.trim() || null };
      });
      await apiRequest<{ id: string }>("/accounting/journal-entries", {
        method: "POST",
        body: JSON.stringify({ businessId, entryNumber: entryNumber.trim(), entryDate, description: description.trim(), lines: payload }),
      });
      setDescription("");
      setLines([blankLine(), blankLine()]);
      setEntryNumber(`JE-${Date.now().toString().slice(-6)}`);
      await onChanged();
      return `Entry ${entryNumber} saved as a draft. Post it to include it in the trial balance.`;
    }, "The entry could not be saved.");
  }

  function postEntry(entry: JournalEntry) {
    void post.run(async () => {
      await apiRequest<void>(`/accounting/journal-entries/${entry.id}/post`, { method: "POST", body: JSON.stringify({ businessId }) });
      await onChanged();
      return `Entry ${entry.entry_number} posted.`;
    }, "The entry could not be posted.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Journal entries</h3>
      {entries.length > 0 && (
        <div className="oss-table-wrap" style={{ marginBottom: "var(--space-5)" }}>
          <table className="oss-table">
            <thead><tr><th>No.</th><th>Date</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.entry_number}</td>
                  <td>{formatDateTime(entry.entry_date)}</td>
                  <td>{entry.description}</td>
                  <td>{rupees(entry.total_minor)}</td>
                  <td>
                    {entry.status === "draft"
                      ? <button className="oss-btn oss-btn-ghost" type="button" disabled={post.busy} onClick={() => postEntry(entry)}>Post</button>
                      : <span style={{ textTransform: "capitalize" }}>{entry.status}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Feedback error={post.error} notice={post.notice} />
      <form className="oss-form-grid" onSubmit={create}>
        <Field label="Entry number"><input className="oss-input" required value={entryNumber} onChange={(event) => setEntryNumber(event.target.value)} /></Field>
        <Field label="Date"><input className="oss-input" type="date" required value={entryDate} onChange={(event) => setEntryDate(event.target.value)} /></Field>
        <Field label="Description"><input className="oss-input" required value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
        {lines.map((line, index) => (
          <fieldset key={index} className="oss-card" style={{ padding: "var(--space-3)", border: "1px solid var(--color-border)" }}>
            <legend>Line {index + 1}</legend>
            <div className="oss-form-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
              <Field label="Account">
                <select className="oss-input" required value={line.accountId} onChange={(event) => update(index, { accountId: event.target.value })}>
                  <option value="">Choose</option>
                  {accounts.map((account) => <option key={account.id} value={account.id}>{account.code} {account.name}</option>)}
                </select>
              </Field>
              <Field label="Debit (₹)"><input className="oss-input" inputMode="decimal" value={line.debit} onChange={(event) => update(index, { debit: event.target.value, credit: event.target.value ? "" : line.credit })} /></Field>
              <Field label="Credit (₹)"><input className="oss-input" inputMode="decimal" value={line.credit} onChange={(event) => update(index, { credit: event.target.value, debit: event.target.value ? "" : line.debit })} /></Field>
              <Field label="Note"><input className="oss-input" value={line.memo} onChange={(event) => update(index, { memo: event.target.value })} /></Field>
            </div>
          </fieldset>
        ))}
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", alignItems: "center" }}>
          <button className="oss-btn oss-btn-ghost" type="button" onClick={() => setLines((current) => [...current, blankLine()])}>Add line</button>
          <span className={balanced ? "oss-pill oss-pill-cod" : "oss-pill oss-pill-danger"}>Debit {rupees(debitTotal)} · Credit {rupees(creditTotal)}</span>
        </div>
        <Feedback error={action.error} notice={action.notice} />
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy || !balanced} style={{ justifySelf: "start" }}>{action.busy ? "Saving…" : "Save entry as draft"}</button>
      </form>
    </section>
  );
}
