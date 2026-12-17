export interface GoalAction {
  type: "create_goal";
  name: string;
  target_amount: number;
  target_date: string | null; // yyyy-MM-dd
}

export interface BudgetAction {
  type: "set_budget";
  category_id: string | null; // null = overall monthly budget
  category_name: string;
  amount: number;
}

export type AssistantAction = GoalAction | BudgetAction;

export interface AssistantAnswer {
  text: string;
  action?: AssistantAction;
  source?: "ai" | "rules";
  rows?: { label: string; value: string; color?: string }[];
  suggestions?: string[];
}

export const SUGGESTED_QUESTIONS = [
  "Where did I spend the most last month?",
  "How much did I spend this month?",
  "Compare this month with last month",
  "Am I over budget?",
  "When will I reach my savings goal?",
  "What are my biggest expenses this year?",
  "Any unusual spending?",
  "What bills are coming up?",
  "I want to save 50000 in 2 years",
  "How can I cut my spending?",
  "What if I cut eating out by 30%?",
  "Suggest budgets for me",
  "How fast can I clear my debts?",
];
