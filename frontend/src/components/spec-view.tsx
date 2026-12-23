import { PortfolioFile } from "@/components/portfolio";
import { SiteLink } from "@/components/site-link";
import { MILITARY, PERSONAL, STEPS, type Field, type Row, type RowSection } from "@/lib/spec-fields";
import type { Spec } from "@/lib/types";

const None = () => <p className="text-muted-foreground">적지 않았어요.</p>;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-3 border-t py-6 first:border-t-0 first:pt-0 last:pb-0 md:grid-cols-[11rem_minmax(0,1fr)]">
      <h3 className="font-semibold">{title}</h3>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function Values({ fields, row }: { fields: readonly Field[]; row: Row }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map((f) => (
        <div key={f.key} className="min-w-0">
          <dt className="text-sm text-muted-foreground">{f.label}</dt>
          <dd className="mt-0.5 wrap-anywhere">{row[f.key] ?? "-"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 적은 칸만 보여 준다. 첫 칸이 제목이고 긴 글은 아래에 둔다 */
function Rows({ section, rows }: { section: RowSection; rows: Row[] }) {
  if (rows.length === 0) return <None />;
  const [head, ...fields] = section.fields;
  const short = (row: Row) => fields.filter((f) => f.type !== "long" && row[f.key] && f.key !== "start" && f.key !== "end" && f.key !== "gpa_max");
  return (
    <ul className="space-y-5">
      {rows.map((row, i) => (
        <li key={i}>
          <p className="font-medium wrap-anywhere">{row[head.key] ?? "이름 없음"}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
            {(row.start || row.end) && (
              <span className="tabular-nums">
                {row.start ?? ""} ~ {row.end ?? (section.key === "careers" ? "재직 중" : "")}
              </span>
            )}
            {short(row).map((f) => (
              <span key={f.key}>{f.key === "gpa" ? `학점 ${[row.gpa, row.gpa_max].filter(Boolean).join("/")}` : row[f.key]}</span>
            ))}
          </p>
          {fields
            .filter((f) => f.type === "long" && row[f.key])
            .map((f) => (
              <p key={f.key} className="mt-1.5 leading-relaxed break-keep whitespace-pre-line wrap-anywhere">
                {row[f.key]}
              </p>
            ))}
        </li>
      ))}
    </ul>
  );
}

const Tags = ({ items }: { items: string[] }) =>
  items.length ? (
    <ul className="flex flex-wrap gap-2">
      {items.map((x) => (
        <li key={x} className="rounded-full bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground">
          {x}
        </li>
      ))}
    </ul>
  ) : (
    <None />
  );

/** 저장한 스펙 전체. 여기서는 고칠 수 없다 */
export function SpecView({ spec }: { spec: Spec }) {
  const period = [spec.military?.start, spec.military?.end].some(Boolean);
  const blocks: Record<number, React.ReactNode> = {
    0: (
      <>
        <Section title="기본 정보">
          <Values fields={PERSONAL} row={spec as unknown as Row} />
        </Section>
        <Section title="병역사항">
          {spec.military ? <Values fields={period ? MILITARY : MILITARY.slice(0, 1)} row={spec.military} /> : <None />}
        </Section>
        <Section title="희망 직무">
          <Tags items={spec.desired_roles} />
        </Section>
      </>
    ),
    3: (
      <>
        <Section title="기술스택">
          <Tags items={spec.skills} />
        </Section>
        <Section title="링크">
          {spec.links.length ? (
            <ul className="space-y-2.5">
              {spec.links.map((url) => (
                <li key={url}>
                  <SiteLink url={url} />
                </li>
              ))}
            </ul>
          ) : (
            <None />
          )}
        </Section>
        <Section title="포트폴리오">{spec.portfolio ? <PortfolioFile file={spec.portfolio} /> : <None />}</Section>
      </>
    ),
  };
  return (
    <div className="space-y-4">
      {STEPS.map((step, i) => (
        <section key={step.title} aria-label={step.title} className="panel p-5 sm:p-8">
          <h2 className="section-title mb-6">{step.title}</h2>
          {blocks[i] ??
            step.rows.map((s) => (
              <Section key={s.key} title={s.title}>
                <Rows section={s} rows={spec[s.key]} />
              </Section>
            ))}
        </section>
      ))}
    </div>
  );
}
