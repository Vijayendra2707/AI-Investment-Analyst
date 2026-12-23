# 📈 AI Multi-Agent Investment Analyst

An **Agentic AI-powered investment research platform** that uses specialized AI agents to analyze companies, retrieve financial data and recent news, compare multiple companies, evaluate risks, and generate structured investment insights from natural-language queries.

Built using **LangGraph, LangChain, Groq (`openai/gpt-oss-120b`), FastAPI, Next.js, XGBoost, Financial Modeling Prep, Yahoo Finance, and Tavily Search**.

> **Natural Language Query → Multi-Agent Reasoning → Financial & News Data → Structured Investment Analysis → Interactive Dashboard**

---

## 🚀 Overview

Traditional investment research often requires users to manually gather information from multiple sources, including financial statements, market news, company reports, and competitor data.

The **AI Multi-Agent Investment Analyst** automates this process using an orchestrated network of specialized AI agents.

Users can ask questions such as:

```text
Analyze NVIDIA

Compare NVIDIA, AMD and Intel

Show me Apple's latest news

Give me Microsoft's financial analysis

Show me Tesla's latest news and financials

Should I invest in NVIDIA?
```

The system automatically:

1. Detects the user's intent
2. Identifies the companies mentioned
3. Resolves company names into ticker information
4. Selects the appropriate workflow
5. Executes specialized AI agents
6. Retrieves real financial and news data
7. Generates structured analysis
8. Displays the result through a workflow-specific dashboard

---

# ✨ Key Features

### 🤖 Multi-Agent Architecture

Instead of relying on one large LLM prompt, the application uses specialized agents responsible for individual tasks.

```text
Intent Agent
     ↓
Resolver Agent
     ↓
Workflow Router
     ↓
Specialized Agents
     ↓
Structured State
     ↓
Final Analysis
```

This makes the system more **modular, maintainable, reliable, and extensible**.

### 🧠 Intelligent Intent Detection

The Intent Agent analyzes natural-language queries and determines the required workflow.

Example:

```text
User:
"Compare NVIDIA and AMD"

Detected Intent:
comparison

Companies:
["NVIDIA", "AMD"]
```

### 🏢 Company Resolution

Raw company names are converted into structured company information.

```text
"NVIDIA"

↓

Company Name: NVIDIA Corporation
Ticker: NVDA
Exchange: NASDAQ
Public: True
```

This prevents downstream agents from operating on ambiguous company names.

### 📰 Real-Time News Analysis

The News Agent uses **Tavily Search** to retrieve recent company information and uses an LLM to generate structured analysis including:

* News summary
* Important events
* Opportunities
* Risks
* Potential investor impact

### 💰 Financial Analysis

The Finance Agent uses **Financial Modeling Prep (FMP)** data to generate structured financial insights for publicly traded companies.

### ⚖️ Multi-Company Comparison

The system supports comparison queries involving multiple companies.

Example:

```text
Compare NVIDIA, AMD and Intel
```

The Comparison workflow can generate:

* Executive summary
* Financial comparison
* News comparison
* Company strengths
* Company weaknesses
* Overall winner
* Recommendation
* Confidence
* Conclusion

### 📊 Structured Investment Reports

Investment analysis can combine:

```text
Financial Analysis
        +
News Analysis
        +
Risk Analysis
        +
Recommendation
        ↓
Investment Report
```

---

# 🏗️ System Architecture

```text
                    ┌─────────────────────┐
                    │        USER         │
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │   Next.js Frontend  │
                    │   React Dashboard   │
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │      FastAPI        │
                    │     REST API        │
                    └──────────┬──────────┘
                               │
                               ▼
                ┌────────────────────────────┐
                │      LangGraph Master      │
                │           Graph            │
                └─────────────┬──────────────┘
                              │
                              ▼
                    ┌─────────────────────┐
                    │    Intent Agent     │
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │   Resolver Agent    │
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │  Workflow / Planner │
                    └──────────┬──────────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
              ▼                ▼                ▼
       ┌────────────┐   ┌────────────┐   ┌────────────┐
       │ News Agent │   │FinanceAgent│   │ Risk / Rec │
       └─────┬──────┘   └──────┬─────┘   └─────┬──────┘
             │                 │                │
             ▼                 ▼                │
       ┌───────────┐     ┌───────────┐          │
       │  Tavily   │     │    FMP    │          │
       │ Search API│     │    API    │          │
       └───────────┘     └───────────┘          │
             │                 │                │
             └─────────────────┼────────────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │  Structured State   │
                    │     + Pydantic      │
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │ Comparison / Report │
                    │        Agent        │
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │ Structured Response │
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │ Interactive Web UI  │
                    └─────────────────────┘
```

---

# 🤖 AI Agents

| Agent                           | Responsibility                                                    |
| ------------------------------- | ----------------------------------------------------------------- |
| **Intent Agent**                | Detects user intent and extracts company names                    |
| **Resolver Agent**              | Resolves companies into ticker/company information                |
| **Planner / Workflow Logic**    | Determines which workflow should execute                          |
| **News Agent**                  | Retrieves and summarizes recent company news                      |
| **Finance Agent**               | Retrieves and analyzes financial information                      |
| **Risk / Recommendation Logic** | Generates investment-oriented risk and recommendation information |
| **Comparison Agent**            | Compares analysis across multiple companies                       |
| **Report Agent**                | Combines results into the final structured report                 |

---

# 🔀 Supported Workflows

The system dynamically selects a workflow based on the user's query.

### 📈 Investment Analysis

```text
"Analyze NVIDIA"
"Should I invest in NVIDIA?"
```

Produces information such as:

* Executive summary
* News summary
* Financial summary
* Risk summary
* Recommendation
* Confidence
* Conclusion

### ⚔️ Company Comparison

```text
"Compare NVIDIA, AMD and Intel"
```

Performs multi-company analysis and produces structured comparisons.

### 📰 News Analysis

```text
"Show me Apple's latest news"
```

Analyzes recent company developments and their potential investor impact.

### 💵 Financial Analysis

```text
"Show me NVIDIA's financials"
```

Retrieves and analyzes relevant company financial information.

### 📰 + 💰 News & Finance

```text
"Show me Tesla's latest news and financials"
```

Combines recent developments with financial analysis.

---

# 🧠 LangGraph State Management

LangGraph maintains a shared state throughout workflow execution.

The state can contain:

```text
Original Query
      │
      ├── Detected Workflow
      ├── Confidence
      ├── User Companies
      ├── Resolved Companies
      ├── Execution Plan
      ├── News Analysis
      ├── Financial Analysis
      ├── Risk Information
      ├── Recommendations
      ├── Comparison Data
      └── Final Report
```

Agents communicate through this **shared structured state** rather than being tightly coupled to one another.

This allows the architecture to remain modular as new agents and workflows are introduced.

---

# 🛡️ Reliability Layer

LLM and external API calls can be nondeterministic. The application therefore includes several reliability mechanisms.

### Structured Outputs

LLM responses are converted into validated **Pydantic models**.

```text
LLM
 ↓
Pydantic Schema
 ↓
Validated Python Object
 ↓
LangGraph State
 ↓
FastAPI Response
```

### Retry Mechanisms

Temporary LLM/API failures can be retried instead of immediately failing the entire workflow.

### Output Validation

Multi-company responses are validated to detect missing or inconsistent fields.

### Missing-Data Fallbacks

Fallback handling prevents missing fields from crashing downstream workflows or the frontend.

### Exception Handling & Logging

External API failures and unexpected agent errors are handled and logged for debugging.

---

# 🛠️ Technology Stack

## AI & Backend

* Python
* LangGraph
* LangChain
* Groq (`openai/gpt-oss-120b`)
* scikit-learn, XGBoost and SHAP
* Pydantic
* FastAPI

## Data Sources

* Financial Modeling Prep (FMP)
* Yahoo Finance (ML price history and market-data fallback)
* Tavily Search API

## Frontend

* Next.js
* React
* TypeScript
* Tailwind CSS
* shadcn/ui
* Lucide Icons

---

# 📐 ML Ranking and Hybrid Recommendation

The `ML/` pipeline ranks 103 large-cap stocks (70 US, 33 Indian) within their own market. It predicts relative performance against the market benchmark, not prices or probabilities.

* **Horizons:** 1, 3, 6 and 12 months (21, 63, 126 and 252 trading days)
* **Inputs:** 24 price and volume features, converted to within-market ranks
* **Candidates:** 12-1 momentum baseline, ridge regression, XGBoost, and a ridge/XGBoost blend
* **Evaluation:** purged expanding walk-forward folds, then a 2025 holdout

Holdout results for the selected models:

| Horizon | Model | Market | Mean IC | 95% CI | Independent periods | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 1M | Ridge | IN | -0.014 | -0.107 to 0.169 | 12 | No edge |
| 1M | Ridge | US | -0.020 | -0.112 to 0.075 | 12 | No edge |
| 3M | XGBoost | IN | 0.053 | -0.020 to 0.203 | 4 | Validated |
| 3M | XGBoost | US | 0.016 | -0.136 to 0.119 | 4 | Weak evidence |
| 6M | Ridge | IN | 0.143 | -0.361 to 0.518 | 2 | Promising |
| 6M | Ridge | US | -0.023 | -0.055 to -0.003 | 2 | No edge |
| 12M | XGBoost | IN | 0.265 | n/a | 1 | Promising |
| 12M | XGBoost | US | 0.087 | n/a | 1 | Promising |

IC is the Spearman rank correlation between model score and realised excess return. Mean IC averages all dates; the interval is centred on non-overlapping dates only, so the two can differ. "Validated" means the project's own acceptance gates passed. It does not mean statistical significance: that interval includes zero.

**How ML reaches a recommendation.** The recommendation agent first forms a research view. ML evidence is added only if its status is Validated or Promising, the prediction is at most 7 days old, and its horizon matches the recommendation's. Code, not the LLM, labels the two views as aligned, mixed or conflicting. Without eligible evidence, the research view stands alone.

**Reproduce the pipeline:**

```bash
python -m ML.src.data_collection
python -m ML.src.data_validation
python -m ML.src.build_dataset
python -m ML.src.train
python -m ML.src.predict
```

Price data comes from Yahoo Finance and is not stored in this repository. Because prices can be revised and new dates are added, a fresh download may not reproduce the table exactly. Full results are in `ML/reports/v1/evaluation.json`.

---

# 📡 API Architecture

The LangGraph workflow is exposed through a **FastAPI REST API**.

Analysis endpoints require a signed-in user (`POST /auth/signup` or `POST /auth/login`). Interactive docs are at `/docs`.

Example request:

```http
POST /chat
```

Example body:

```json
{
    "thread_id": "<your-user-id>:demo",
    "query": "Analyze NVIDIA"
}
```

Conceptual response:

```json
{
    "workflow": "investment",
    "companies": [
        {
            "company_name": "NVIDIA Corporation",
            "ticker": "NVDA"
        }
    ],
    "response": {
        "executive_summary": "...",
        "news": "...",
        "financials": "...",
        "risk": "...",
        "recommendation": "...",
        "confidence": 0.0,
        "conclusion": "..."
    }
}
```

> Response fields may differ depending on the selected workflow.

---

# 💻 Frontend

The Next.js app covers sign-up and login, research chat with live agent progress, company comparison, portfolio, watchlist, stock screener, saved reports, history and settings. Investment results include tabs for financials, news, risk, technical analysis, ML insights and sources.

---

# 🧵 Conversations and Storage

Each query carries a `thread_id`, which must belong to the signed-in user. LangGraph checkpoints are kept in memory, so they end when the API restarts. Users, conversations, analysis jobs, reports, watchlists and portfolio holdings are stored in SQLite.

---

# 📂 Project Structure

```text
AI-Investment-Analyst/
├── agents/       LangGraph agents
├── graphs/       Master graph and per-workflow subgraphs
├── routes/       Workflow routing
├── prompts/      Prompt templates
├── models/       Pydantic schemas
├── llms/         LLM client
├── tools/        Market data, news search, resolver, technical analysis, screener
├── services/     Graph runner, jobs, auth, library, ML signals, hybrid recommendation
├── utils/        Cache, retry, rate limiting, logging
├── config/       Settings
├── api/          FastAPI application and routers
├── ML/
│   ├── configs/    Data, model and universe configuration
│   ├── src/        Data collection, features, training, evaluation, prediction
│   ├── artifacts/  Trained models and latest predictions
│   ├── reports/    Evaluation results
│   └── tests/      Leakage, label, split and feature tests
├── tests/        Backend tests
├── frontend/     Next.js application
└── app.py        Command-line interface
```

---

# ⚙️ Installation

## 1. Clone the Repository

```bash
git clone https://github.com/Vijayendra2707/AI-Investment-Analyst.git
cd AI-Investment-Analyst
```

## 2. Create a Virtual Environment

```bash
python -m venv venv   # Python 3.12
```

Activate it:

### Windows

```bash
venv\Scripts\activate
```

### macOS / Linux

```bash
source venv/bin/activate
```

## 3. Install Backend Dependencies

```bash
pip install -r requirements.txt
```

## 4. Configure Environment Variables

Copy `.env.example` to `.env` and add the required API credentials. The other settings are optional.

```env
GROQ_API_KEY=your_groq_api_key
TAVILY_API_KEY=your_tavily_api_key
FMP_API_KEY=your_fmp_api_key
```

**Never commit API keys to GitHub.**

## 5. Start the FastAPI Backend

Example:

```bash
uvicorn api.main:app --reload
```

## 6. Install Frontend Dependencies

```bash
cd frontend
npm install
```

## 7. Start the Frontend

```bash
npm run dev
```

Open the local URL provided by Next.js in your browser.

---

# 🔐 Environment Variables

| Variable         | Purpose                               |
| ---------------- | ------------------------------------- |
| `GROQ_API_KEY`   | LLM access through Groq               |
| `TAVILY_API_KEY` | Current news/web retrieval            |
| `FMP_API_KEY`    | Company resolution and financial data |
| `AUTH_SECRET_KEY` | Signs login tokens; if unset, sessions end on restart |

---

# 🧪 Tests

```bash
pip install -r requirements-dev.txt
python -m pytest

cd frontend
npm run lint
npm run typecheck
npm test
```

The backend tests use dummy API keys and block network access. They check code behaviour; they do not measure the quality of the LLM-generated analysis.

---

# 🔮 Future Improvements

* Evaluation and benchmarking of agent output
* Point-in-time stock universe to reduce survivorship bias
* A fresh holdout period for the ML models
* Persistent LangGraph checkpoints
* Dockerization and deployment
* Monitoring and observability

---

# ⚠️ Current Limitations

* The ML universe is made of current large caps, so historical results carry survivorship bias.
* The 2025 holdout was viewed once before for an earlier model, and long horizons have very few independent periods.
* The quality of agent-generated analysis has not been benchmarked.

Multi-company analysis can occasionally produce inconsistent fields because LLM outputs are nondeterministic.

External financial or search APIs may also experience failures or rate limits.

The system addresses these problems through:

```text
Prompt Constraints
        +
Structured Pydantic Outputs
        +
Backend Validation
        +
Retry Mechanisms
        +
Fallback Handling
```

Further reliability improvements are planned as the project evolves.

---

# 🎯 Project Goals

This project demonstrates practical implementation of:

* Agentic AI architecture
* Multi-agent systems
* LangGraph orchestration
* LLM tool/API integration
* Structured LLM generation
* Full-stack AI development
* REST API design
* Shared state management
* Multi-company analysis
* Reliability engineering
* Modern frontend development

The goal is to move beyond a traditional chatbot and build a **modular, stateful, production-oriented AI research application**.

---

# 📌 Disclaimer

This project is intended for **educational and investment research purposes only**.

The generated analysis should **not be considered professional financial advice**. Investment decisions should not be made solely based on outputs generated by this system.

---

## ⭐ Support

If you find this project useful or interesting, consider giving the repository a ⭐.

Contributions, suggestions, and feedback are welcome.
