from llms.llm import llm

from models.comparison_model import ComparisonOutput
from prompts.comparison_prompt import comparison_prompt

from utils.retry import invoke_with_retry

structured_llm = llm.with_structured_output(
    ComparisonOutput
)

comparison_chain = comparison_prompt | structured_llm


def comparison_agent(state):

    comparison_data = []

    # --------------------------------------------------
    # Need at least two companies
    # --------------------------------------------------

    if len(state["companies"]) < 2:

        return {

            "comparison": {}

        }

    # --------------------------------------------------
    # Build comparison context
    # --------------------------------------------------

    expected_companies = []

    for company in state["companies"]:

        expected_companies.append(company.company_name)

        key = company.key

        analysis = state["analysis_context"].get(key)

        # --------------------------------------------------
        # If analysis is missing, still include the company
        # --------------------------------------------------

        if analysis is None:

            comparison_data.append(

                {

                    "company": company.company_name,

                    "ticker": company.ticker,

                    "exchange": company.exchange,

                    "news": {},

                    "finance": {},

                }

            )

            continue

        comparison_data.append(

            {

                "company": company.company_name,

                "ticker": company.ticker,

                "exchange": company.exchange,

                "news": analysis.get("news", {}),

                "finance": analysis.get("finance", {}),

            }

        )

    # --------------------------------------------------
    # Need at least two companies
    # --------------------------------------------------

    if len(comparison_data) < 2:

        return {

            "comparison": {}

        }

    # --------------------------------------------------
    # LLM Comparison
    # --------------------------------------------------

    try:

        response = invoke_with_retry(

            comparison_chain,

            {

                "company_names": expected_companies,

                "companies": comparison_data,

            }

        )

        comparison = response.model_dump()

        # --------------------------------------------------
        # Validation
        # --------------------------------------------------

        comparison.setdefault("strengths", {})

        comparison.setdefault("weaknesses", {})

        for company in expected_companies:

            if company not in comparison["strengths"]:

                comparison["strengths"][company] = [

                    "Analysis unavailable."

                ]

            if company not in comparison["weaknesses"]:

                comparison["weaknesses"][company] = [

                    "Analysis unavailable."

                ]

        return {

            "comparison": comparison

        }

    except Exception as e:

        return {

            "comparison": {

                "error": str(e)

            }

        }