import type { CSSProperties } from "react";

const itemCount: Record<string, number> = { grid: 4, showcase: 4, minimal: 3, menu: 4, list: 4, feature: 5 };

/** A small mock-up of a website template, drawn from its layout and accent colour. Used to pick a template visually. */
export function TemplatePreview({ layout, accent }: { layout: string; accent: string }) {
  const count = itemCount[layout] ?? 4;
  const style = { "--tpl-accent": accent } as CSSProperties;
  return (
    <div className="oss-tpl-preview" style={style} aria-hidden="true">
      <div className="oss-tpl-bar" />
      {layout === "showcase" && <div className="oss-tpl-hero" />}
      {layout === "feature" && <div className="oss-tpl-hero oss-tpl-hero-short" />}
      <div className={`oss-tpl-body oss-tpl-${layout}`}>
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="oss-tpl-item">
            <span className="oss-tpl-thumb" />
            <span className="oss-tpl-text">
              <span className="oss-tpl-line" />
              <span className="oss-tpl-line short" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
