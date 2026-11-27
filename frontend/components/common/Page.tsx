import { LucideIcon } from "lucide-react";
import Link from "next/link";
import { ReactNode } from "react";

import { Badge } from "@/components/analysis/primitives";

export function PageContainer({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">{children}</div>;
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function ComingSoon({
  title,
  description,
  icon: Icon,
  planned,
  needs,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  planned: string[];
  needs: string;
}) {
  return (
    <PageContainer>
      <PageHeader title={title} description={description} action={<Badge tone="warning">Coming soon</Badge>} />
      <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
          <Icon className="h-5 w-5" />
        </span>
        <p className="mt-4 text-sm font-medium text-foreground">Not available yet</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{needs}</p>
        <ul className="mx-auto mt-6 flex max-w-lg flex-wrap justify-center gap-2">
          {planned.map((item) => (
            <li key={item} className="rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground">
              {item}
            </li>
          ))}
        </ul>
        <Link
          href="/chat"
          className="mt-8 inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Run an analysis instead
        </Link>
      </div>
    </PageContainer>
  );
}
