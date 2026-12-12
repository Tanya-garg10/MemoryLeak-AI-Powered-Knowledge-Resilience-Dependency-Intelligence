import { Binary, FileText, FolderKanban, GitBranch, Lightbulb, Scale, Server, Sparkles, User, Users, Workflow } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const TYPE_ICON: Record<string, LucideIcon> = {
  Person: User,
  Team: Users,
  KnowledgeAsset: Lightbulb,
  Project: FolderKanban,
  System: Server,
  Repository: GitBranch,
  Document: FileText,
  Skill: Sparkles,
  Process: Workflow,
  Decision: Scale,
};

export const TYPE_LABEL: Record<string, string> = {
  KnowledgeAsset: "Knowledge asset",
};
export const typeLabel = (t: string) => TYPE_LABEL[t] ?? t;

export function TypeIcon({ type, size = 14, className = "" }: { type: string; size?: number; className?: string }) {
  const Icon = TYPE_ICON[type] ?? Binary;
  return <Icon size={size} className={className} />;
}
