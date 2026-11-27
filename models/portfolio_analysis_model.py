from pydantic import BaseModel, Field


class PortfolioAnalysisOutput(BaseModel):

    overview: str = Field(
        description="Two to four sentence overview of the portfolio's composition and current state."
    )

    performance: str = Field(
        description="Assessment of unrealized gains/losses and recent daily moves, using only the supplied figures."
    )

    diversification: str = Field(
        description="Assessment of diversification across holdings, sectors and currencies."
    )

    concentration_risks: list[str] = Field(
        description="Specific concentration issues, e.g. a single holding or sector with a large weight."
    )

    strengths: list[str] = Field(
        description="Strengths of the portfolio supported by the supplied data."
    )

    risks: list[str] = Field(
        description="Portfolio-level risks supported by the supplied data (valuation, volatility, sector exposure, currency)."
    )

    considerations: list[str] = Field(
        description="Neutral points the investor may want to review. Not buy/sell instructions."
    )

    data_gaps: list[str] = Field(
        description="Missing or unavailable data that limits this analysis."
    )
