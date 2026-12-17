export interface AssistantAnswer {
  text: string;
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
];
