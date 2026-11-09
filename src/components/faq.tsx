import { JsonLd } from "@/lib/seo";

export type FaqItem = [question: string, answer: string];

/** Plain <details> list (answers stay in the HTML for crawlers and AI readers) plus matching FAQPage JSON-LD. */
export function Faq({ items }: { items: FaqItem[] }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
  };
  return (
    <section aria-labelledby="faq-title">
      <h2 id="faq-title" className="font-display text-3xl">Common questions</h2>
      <div className="mt-4 divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface">
        {items.map(([q, a]) => (
          <details key={q} className="group px-5 py-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold">
              {q}
              <span aria-hidden className="text-muted transition group-open:rotate-45">+</span>
            </summary>
            <p className="pb-4 leading-relaxed text-muted">{a}</p>
          </details>
        ))}
      </div>
      <JsonLd data={ld} />
    </section>
  );
}
