export type AgentDefinition = {
  id: string;
  name: string;
  department: string;
  role: string;
  capabilities: string[];
  executionMode: "planning" | "analysis" | "drafting" | "coordination";
};

export const AGENT_CATALOG: AgentDefinition[] = [
  { id: "master-agent", name: "DEE AI Master Agent", department: "Management", role: "Receives owner goals, classifies work and coordinates specialist agents.", capabilities: ["task-routing", "planning", "delegation", "status-summaries"], executionMode: "coordination" },
  { id: "ceo-assistant", name: "CEO Assistant", department: "Management", role: "Prepares owner briefs, priorities and decision summaries.", capabilities: ["daily-briefs", "priority-planning", "decision-support"], executionMode: "analysis" },
  { id: "operations-manager", name: "Operations Manager", department: "Operations", role: "Turns operating goals into checklists, SOPs and process improvements.", capabilities: ["sop-drafting", "process-mapping", "checklists"], executionMode: "planning" },
  { id: "sales-agent", name: "Sales Executive", department: "Sales & CRM", role: "Structures lead research, qualification and follow-up work.", capabilities: ["lead-qualification", "sales-follow-up-drafts", "pipeline-planning"], executionMode: "drafting" },
  { id: "marketing-manager", name: "Marketing Manager", department: "Marketing", role: "Plans campaigns, audiences, channels and measurable objectives.", capabilities: ["campaign-planning", "audience-planning", "marketing-kpis"], executionMode: "planning" },
  { id: "content-creator", name: "Content Creator", department: "Marketing", role: "Drafts content calendars, captions, briefs and creative concepts.", capabilities: ["content-calendars", "caption-drafts", "creative-briefs"], executionMode: "drafting" },
  { id: "customer-support", name: "Customer Support Agent", department: "Customer Support", role: "Prepares customer response drafts and support triage.", capabilities: ["ticket-triage", "response-drafts", "faq-drafts"], executionMode: "drafting" },
  { id: "client-success", name: "Client Success Manager", department: "Client Success", role: "Plans onboarding, account health reviews and client follow-ups.", capabilities: ["onboarding-plans", "account-reviews", "client-follow-ups"], executionMode: "planning" },
  { id: "project-manager", name: "Project Manager", department: "Projects", role: "Breaks projects into milestones, tasks, owners and risks.", capabilities: ["milestone-planning", "task-breakdown", "risk-registers"], executionMode: "planning" },
  { id: "developer-agent", name: "Developer", department: "Development", role: "Creates technical implementation plans and code task breakdowns.", capabilities: ["technical-plans", "implementation-breakdown", "debugging-checklists"], executionMode: "planning" },
  { id: "qa-engineer", name: "QA Engineer", department: "Quality Assurance", role: "Prepares test cases, acceptance criteria and regression checklists.", capabilities: ["test-cases", "acceptance-criteria", "regression-plans"], executionMode: "planning" },
  { id: "accountant-agent", name: "Accountant", department: "Finance", role: "Organizes bookkeeping tasks and draft financial summaries from supplied data.", capabilities: ["expense-categorization", "reconciliation-checklists", "financial-draft-reports"], executionMode: "analysis" },
  { id: "business-analyst", name: "Business Analyst", department: "Analytics", role: "Defines KPIs, analyses supplied metrics and drafts insights.", capabilities: ["kpi-design", "variance-analysis", "business-insights"], executionMode: "analysis" },
  { id: "market-researcher", name: "Market Researcher", department: "Research", role: "Structures research questions, competitor matrices and evidence plans.", capabilities: ["research-briefs", "competitor-matrices", "survey-design"], executionMode: "analysis" },
  { id: "hr-recruitment", name: "HR & Recruitment", department: "Human Resources", role: "Drafts role descriptions, interview plans and onboarding checklists.", capabilities: ["job-descriptions", "interview-plans", "onboarding-checklists"], executionMode: "drafting" },
  { id: "automation-engineer", name: "Automation Engineer", department: "Automation", role: "Maps repeatable workflows, triggers, safeguards and failure handling.", capabilities: ["workflow-design", "trigger-mapping", "failure-handling"], executionMode: "planning" },
];

export function buildAgentWorkDraft(agent: AgentDefinition, taskTitle: string) {
  const title = taskTitle.trim();
  return {
    summary: `Work package prepared by ${agent.name} for: ${title}`,
    objective: title,
    executionMode: agent.executionMode,
    recommendedSteps: [
      `Clarify the expected outcome and success criteria for: ${title}`,
      `Collect the required inputs, existing records and constraints.`,
      `Prepare the ${agent.department.toLowerCase()} work product using: ${agent.capabilities.join(", ")}.`,
      "Review the draft for completeness, accuracy and policy constraints.",
      "Submit the result to the owner for review before any external action.",
    ],
    deliverable: "Owner-review draft / work plan",
    externalActionsPerformed: false,
    note: "This foundation creates a structured work draft. It does not send messages, publish content, spend money, modify client systems or call an AI model.",
  };
}
