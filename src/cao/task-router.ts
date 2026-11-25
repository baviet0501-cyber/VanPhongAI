import fs from "node:fs/promises";
import path from "node:path";
import type { BrandManifest } from "../schemas/brand-context.schema.js";

export class AccessDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccessDeniedError";
  }
}

export interface GoalContract {
  objective: string;
  deadlineIso: string;
  budgetVnd: number;
  constraints: string;
  doneDefinition: string;
  approvalGates: string[];
}

export type TaskStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "NEEDS_REVISION"
  | "APPROVED"
  | "WAITING_HUMAN_APPROVAL";

export interface RoutedTask {
  taskId: string;
  title: string;
  assigneeAgentId: string;
  reviewerAgentId: string;
  status: TaskStatus;
  reviewBounceCount: number;
  lastReviewScore: number | null;
  reviewHistory: Array<{ score: number; feedback: string; reviewedAt: string }>;
}

export type GoalRoutingResult =
  | {
      status: "NEED_CLARIFICATION";
      missingFields: string[];
      clarifyingQuestion: string;
      preMortemTopRisk: null;
      tasks: [];
    }
  | {
      status: "PLANNED";
      missingFields: [];
      clarifyingQuestion: null;
      preMortemTopRisk: string;
      tasks: RoutedTask[];
    };

export async function createGoalPlan(
  brandRoot: string,
  input: Partial<GoalContract>
): Promise<GoalRoutingResult> {
  const missingFields: string[] = [];
  if (!input.objective?.trim()) missingFields.push("objective");
  if (!input.deadlineIso?.trim()) missingFields.push("deadlineIso");
  if (input.budgetVnd === undefined || input.budgetVnd < 0) missingFields.push("budgetVnd");
  if (!input.constraints?.trim()) missingFields.push("constraints");
  if (!input.doneDefinition?.trim()) missingFields.push("doneDefinition");
  if (!input.approvalGates || input.approvalGates.length === 0) missingFields.push("approvalGates");

  if (missingFields.length > 0) {
    return {
      status: "NEED_CLARIFICATION",
      missingFields,
      clarifyingQuestion: `Để khóa Hợp đồng Mục tiêu 6 dòng trước khi phân việc, vui lòng cho biết thêm: ${missingFields.join(", ")}?`,
      preMortemTopRisk: null,
      tasks: []
    };
  }

  const tasks: RoutedTask[] = [
    {
      taskId: "task-01-competitor-angles",
      title: `Trinh sát nỗi đau VoC & góc đánh cho mục tiêu: ${input.objective}`,
      assigneeAgentId: "agent_02_competitor_spy",
      reviewerAgentId: "agent_03_content_matrix",
      status: "PENDING",
      reviewBounceCount: 0,
      lastReviewScore: null,
      reviewHistory: []
    },
    {
      taskId: "task-02-content-and-hooks",
      title: `Biên tập kịch bản đa Hook & kiểm định pháp lý: ${input.objective}`,
      assigneeAgentId: "agent_03_content_matrix",
      reviewerAgentId: "cao",
      status: "PENDING",
      reviewBounceCount: 0,
      lastReviewScore: null,
      reviewHistory: []
    },
    {
      taskId: "task-03-ads-matrix-draft",
      title: `Đóng gói ma trận MA-H1..H4 & dự thảo chiến dịch PAUSED trong ngân sách ${input.budgetVnd} VND`,
      assigneeAgentId: "agent_06_ads_performance",
      reviewerAgentId: "cao",
      status: "PENDING",
      reviewBounceCount: 0,
      lastReviewScore: null,
      reviewHistory: []
    }
  ];

  const tasksPath = path.join(brandRoot, "campaigns", "tasks.json");
  await fs.mkdir(path.dirname(tasksPath), { recursive: true });
  await fs.writeFile(
    tasksPath,
    JSON.stringify(
      {
        goal: input,
        preMortemTopRisk:
          "Rủi ro lớn nhất làm trượt mục tiêu: kịch bản vướng từ cấm hoặc lặp ý 3s đầu khiến CTR thấp.",
        createdAt: new Date().toISOString(),
        tasks
      },
      null,
      2
    ),
    "utf8"
  );

  return {
    status: "PLANNED",
    missingFields: [],
    clarifyingQuestion: null,
    preMortemTopRisk:
      "Rủi ro lớn nhất làm trượt mục tiêu: kịch bản vướng từ cấm hoặc lặp ý 3s đầu khiến CTR thấp.",
    tasks
  };
}

export async function recordCrossReviewResult(
  brandRoot: string,
  taskId: string,
  score10: number,
  feedback: string
): Promise<RoutedTask> {
  const tasksPath = path.join(brandRoot, "campaigns", "tasks.json");
  const raw = JSON.parse(await fs.readFile(tasksPath, "utf8")) as {
    goal: GoalContract;
    preMortemTopRisk: string;
    createdAt: string;
    tasks: RoutedTask[];
  };

  const target = raw.tasks.find((t) => t.taskId === taskId);
  if (!target) {
    throw new Error(`Task not found: ${taskId}`);
  }

  target.lastReviewScore = score10;
  target.reviewHistory.push({
    score: score10,
    feedback,
    reviewedAt: new Date().toISOString()
  });

  if (score10 >= 8) {
    target.status = "APPROVED";
  } else {
    target.reviewBounceCount += 1;
    // Circuit breaker: max 2 revision bounces; on 3rd failure escalate to human owner
    if (target.reviewBounceCount > 2) {
      target.status = "WAITING_HUMAN_APPROVAL";
    } else {
      target.status = "NEEDS_REVISION";
    }
  }

  await fs.writeFile(tasksPath, JSON.stringify(raw, null, 2), "utf8");
  return target;
}

export function enforceAgentToolAccess(
  manifest: BrandManifest,
  agentId: string,
  skillOrToolName: string
): void {
  const perm = manifest.agentPermissions[agentId];
  if (!perm) {
    throw new AccessDeniedError(`Unknown or inactive agent "${agentId}".`);
  }

  const allowed =
    perm.allowedSkills.includes(skillOrToolName) || perm.allowedTools.includes(skillOrToolName);
  if (!allowed) {
    throw new AccessDeniedError(
      `Agent "${agentId}" is prohibited from invoking "${skillOrToolName}". Allowed skills/tools: ${[
        ...perm.allowedSkills,
        ...perm.allowedTools
      ].join(", ")}`
    );
  }
}
