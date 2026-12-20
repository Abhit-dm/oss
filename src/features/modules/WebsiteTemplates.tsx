import { useEffect, useState, type FormEvent } from "react";
import { businessApi, type WebsiteTemplate } from "../../api/portal-api";
import { BusinessPicker, Feedback, Field, ModulePage, NoBusinessNotice, formatDateTime, useAction, useOwnedBusinesses } from "./moduleKit";

type SiteRecord = {
  template_id: string;
  status: string;
  draft_configuration: Record<string, string> | null;
  draft_version: number;
  published_version: number | null;
  last_published_at: string | null;
} | null;

const draftFields: { key: string; label: string; multiline?: boolean; type?: string }[] = [
  { key: "headline", label: "Headline" },
  { key: "tagline", label: "Tagline" },
  { key: "about", label: "About your business", multiline: true },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "email", label: "Email", type: "email" },
  { key: "address", label: "Address", multiline: true },
  { key: "hours", label: "Opening hours", multiline: true },
];

export function WebsiteBuilderPage() {
  const owned = useOwnedBusinesses();
  return (
    <ModulePage title="Website" lead="Choose a template, fill in your details, then publish your business page.">
      {owned.loading && <p role="status">Loading…</p>}
      {!owned.loading && !owned.businessId && <NoBusinessNotice error="Set up your business first. Your website is built from it." />}
      {owned.businessId && (
        <>
          <BusinessPicker businesses={owned.businesses} value={owned.businessId} onChange={owned.setBusinessId} />
          <SiteEditor businessId={owned.businessId} subdomain={owned.businesses.find((business) => business.id === owned.businessId)?.requestedSubdomain ?? null} />
        </>
      )}
    </ModulePage>
  );
}

function SiteEditor({ businessId, subdomain }: { businessId: string; subdomain: string | null }) {
  const [templates, setTemplates] = useState<WebsiteTemplate[]>([]);
  const [site, setSite] = useState<SiteRecord>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState("");
  const templateAction = useAction();
  const draftAction = useAction();
  const publishAction = useAction();

  async function load() {
    try {
      const [list, current] = await Promise.all([businessApi.templates(), businessApi.website(businessId) as Promise<SiteRecord>]);
      setTemplates(list.items);
      setSite(current);
      setDraft(current?.draft_configuration ?? {});
      setLoadError("");
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load your website.");
    }
  }

  useEffect(() => {
    void load();
  }, [businessId]);

  const currentTemplate = templates.find((template) => template.id === site?.template_id) ?? null;

  function chooseTemplate(templateId: string) {
    void templateAction.run(async () => {
      await businessApi.setTemplate(businessId, templateId);
      await load();
      return "Template selected. Fill in your details below, then publish.";
    }, "The template could not be selected.");
  }

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void draftAction.run(async () => {
      await businessApi.saveDraft(businessId, draft);
      await load();
      return "Draft saved. Your live page has not changed yet.";
    }, "The draft could not be saved.");
  }

  function publish() {
    void publishAction.run(async () => {
      await businessApi.publish(businessId);
      await load();
      return subdomain ? `Published. Your page address is ${subdomain}.` : "Published.";
    }, "The page could not be published.");
  }

  return (
    <>
      <Feedback error={loadError} />
      <section className="oss-kpis" aria-label="Website status" style={{ marginBottom: "var(--space-6)" }}>
        <div className="oss-kpi"><span>Template</span><strong>{currentTemplate?.name ?? "None yet"}</strong></div>
        <div className="oss-kpi"><span>Status</span><strong style={{ textTransform: "capitalize" }}>{site?.status ?? "Not started"}</strong></div>
        <div className="oss-kpi"><span>Last published</span><strong style={{ fontSize: "var(--text-body)" }}>{formatDateTime(site?.last_published_at)}</strong></div>
      </section>
      <section className="oss-card" style={{ padding: "var(--space-6)", marginBottom: "var(--space-6)" }}>
        <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Templates</h2>
        <Feedback error={templateAction.error} notice={templateAction.notice} />
        {!templates.length && !loadError && <p className="oss-muted">No templates are available yet.</p>}
        <div className="oss-admin-two" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
          {templates.map((template) => {
            const chosen = template.id === site?.template_id;
            return (
              <article key={template.id} className="oss-card" style={{ padding: "var(--space-4)", borderColor: chosen ? "var(--color-primary)" : undefined }}>
                <strong>{template.name}</strong>
                <p className="oss-muted" style={{ margin: "var(--space-2) 0" }}>{template.description ?? template.category}</p>
                <button className={chosen ? "oss-btn oss-btn-ghost" : "oss-btn oss-btn-outline"} type="button" disabled={chosen || templateAction.busy} onClick={() => chooseTemplate(template.id)}>
                  {chosen ? "Selected" : "Use this template"}
                </button>
              </article>
            );
          })}
        </div>
      </section>
      <section className="oss-card" style={{ padding: "var(--space-6)" }}>
        <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Your page</h2>
        {!site && <p className="oss-muted">Choose a template to start your page.</p>}
        {site && (
          <form className="oss-form-grid" onSubmit={saveDraft}>
            {draftFields.map((field) => (
              <Field key={field.key} label={field.label}>
                {field.multiline ? (
                  <textarea className="oss-textarea" rows={3} value={draft[field.key] ?? ""} onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))} />
                ) : (
                  <input className="oss-input" type={field.type ?? "text"} value={draft[field.key] ?? ""} onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))} />
                )}
              </Field>
            ))}
            <Feedback error={draftAction.error} notice={draftAction.notice} />
            <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
              <button className="oss-btn oss-btn-outline" type="submit" disabled={draftAction.busy}>{draftAction.busy ? "Saving…" : "Save draft"}</button>
              <button className="oss-btn oss-btn-primary" type="button" disabled={publishAction.busy} onClick={publish}>{publishAction.busy ? "Publishing…" : "Publish"}</button>
            </div>
            <Feedback error={publishAction.error} notice={publishAction.notice} />
          </form>
        )}
      </section>
    </>
  );
}
