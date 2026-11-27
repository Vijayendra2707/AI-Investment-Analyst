import { ArticleList } from "./NewsTab";
import { Panel } from "../primitives";
import { CompanyAnalysisView } from "@/lib/analysis-adapter";
import { MarketSnapshot } from "@/types/analysis";

export default function SourcesTab({ view, snapshot }: { view: CompanyAnalysisView; snapshot: MarketSnapshot | null }) {
  return (
    <div className="space-y-4">
      <Panel title="News sources" description="Web search results used by the NewsAgent. Numbering matches the order passed to the agent.">
        <ArticleList sources={view.sources} />
      </Panel>
      <Panel title="Data providers">
        <ul className="space-y-2 text-sm">
          <li className="flex flex-col sm:flex-row sm:justify-between">
            <span className="text-foreground">Financial Modeling Prep</span>
            <span className="text-muted-foreground">Company profile, income statement and ratios (FinanceAgent)</span>
          </li>
          <li className="flex flex-col sm:flex-row sm:justify-between">
            <span className="text-foreground">Market data on this page</span>
            <span className="text-muted-foreground">
              {snapshot ? `${snapshot.source}, retrieved ${snapshot.as_of}` : "Not loaded"}
            </span>
          </li>
          <li className="flex flex-col sm:flex-row sm:justify-between">
            <span className="text-foreground">Tavily news search</span>
            <span className="text-muted-foreground">Recent articles (NewsAgent)</span>
          </li>
          <li className="flex flex-col sm:flex-row sm:justify-between">
            <span className="text-foreground">LLM agents</span>
            <span className="text-muted-foreground">Risk, recommendation and report synthesis</span>
          </li>
        </ul>
      </Panel>
    </div>
  );
}
