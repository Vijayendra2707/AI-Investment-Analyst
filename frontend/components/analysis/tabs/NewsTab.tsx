import { ExternalLink } from "lucide-react";

import { BulletList, Note, Panel, Prose, Unavailable } from "../primitives";
import { CompanyAnalysisView } from "@/lib/analysis-adapter";
import { formatDate, hostname, safeUrl } from "@/lib/format";
import { NewsSource } from "@/types/analysis";

export function ArticleList({ sources }: { sources: NewsSource[] }) {
  const items = sources
    .map((s) => ({ ...s, href: safeUrl(s.url) }))
    .filter((s): s is NewsSource & { href: string } => s.href !== null);

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No articles were returned by the news search.</p>;
  }

  return (
    <ol className="divide-y divide-border">
      {items.map((article, index) => (
        <li key={article.href} id={`source-${index + 1}`} className="py-3 first:pt-0 last:pb-0">
          <a
            href={article.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="group block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <p className="flex items-start gap-2 text-sm font-medium text-foreground group-hover:text-primary">
              <span className="mt-px font-mono text-xs text-muted-foreground">[{index + 1}]</span>
              <span className="flex-1">{article.title || hostname(article.href)}</span>
              <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground print:hidden" />
            </p>
            <p className="mt-0.5 pl-7 text-xs text-muted-foreground">
              {hostname(article.href)}
              {article.published_date && <> · {formatDate(article.published_date)}</>}
            </p>
            {article.snippet && (
              <p className="mt-1.5 line-clamp-3 pl-7 text-xs leading-relaxed text-muted-foreground">{article.snippet}</p>
            )}
            <p className="hidden pl-7 text-[10px] text-muted-foreground print:block">{article.href}</p>
          </a>
        </li>
      ))}
    </ol>
  );
}

export default function NewsTab({ view }: { view: CompanyAnalysisView }) {
  const news = view.news.data;

  return (
    <div className="space-y-4">
      {news ? (
        <>
          <Panel title="News summary" description="NewsAgent analysis of recent web search results">
            <Prose>{news.news_summary}</Prose>
          </Panel>
          <Panel title="Investor impact">
            <Prose>{news.investor_impact}</Prose>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Key events">
              <BulletList items={news.key_events} />
            </Panel>
            <Panel title="Opportunities">
              <BulletList items={news.opportunities} tone="positive" />
            </Panel>
            <Panel title="Risks">
              <BulletList items={news.risks} tone="negative" />
            </Panel>
          </div>
        </>
      ) : (
        <Unavailable title="News analysis unavailable">{view.news.note ?? "The news agent did not return an analysis."}</Unavailable>
      )}

      <Panel title="Articles" description="Search results passed to the NewsAgent (Tavily)">
        <ArticleList sources={view.sources} />
      </Panel>

      <Note>Per-article sentiment isn&apos;t classified by the backend, so no sentiment labels are shown.</Note>
    </div>
  );
}
