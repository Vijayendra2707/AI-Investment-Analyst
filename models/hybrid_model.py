from pydantic import BaseModel, Field


class HybridSynthesisOutput(BaseModel):
    """LLM part of the hybrid recommendation. Evidence lists and agreement are computed in code."""

    outlook: str = Field(
        description="Research-only investment outlook after weighing both views: BUY, HOLD or SELL."
    )

    thesis: str = Field(
        description="Two to four sentence hybrid investment thesis combining the fundamental research and the eligible ML evidence."
    )

    reasoning: str = Field(
        description="How the fundamental research and the ML evidence were weighed, including why the outlook was kept or changed."
    )

    disagreement_explanation: str = Field(
        description="If the ML outlook conflicts with or differs from the research view, explain the disagreement and what could explain it. Empty string if they agree."
    )

    key_risks: list[str] = Field(
        description="The most important risks to the outlook, from the supplied research and model limitations."
    )
