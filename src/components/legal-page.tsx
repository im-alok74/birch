import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/data/site";

export const h2 = "mt-8 font-display text-xl";

type Settings = Awaited<ReturnType<typeof getSettings>>;

async function Body({ children }: { children: (s: Settings) => React.ReactNode }) {
  const s = await getSettings();
  return <div className="space-y-3 leading-relaxed">{children(s)}</div>;
}

/** Shell for the policy pages: the heading, then the body once the saved settings (owner name, contacts) are read. */
export function LegalPage({ eyebrow, title, children }: { eyebrow: string; title: string; children: (s: Settings) => React.ReactNode }) {
  return (
    <main>
      <PageHeader narrow eyebrow={eyebrow} title={title} />
      <div className="mx-auto w-full max-w-2xl px-4 py-8">
        <Suspense fallback={<div className="mt-4 h-64 animate-pulse rounded bg-border" />}>
          <Body>{children}</Body>
        </Suspense>
      </div>
    </main>
  );
}
