import type { Conversation, CustomPersona, ProjectItem, ToolId } from '../shared/chatTypes.ts';

export type BreadcrumbSegmentKind =
  | 'workspace'
  | 'chat-root'
  | 'folder'
  | 'persona'
  | 'temporary'
  | 'tool'
  | 'conversation';

export interface BreadcrumbSegment {
  id: string;
  label: string;
  kind: BreadcrumbSegmentKind;
  isCurrent: boolean;
  color?: string;
}

export interface ChatBreadcrumbInput {
  activeConversation: Pick<
    Conversation,
    'id' | 'title' | 'temporary' | 'projectId' | 'toolId' | 'personaId' | 'forkedFromTitle'
  > | null;
  activeProject: Pick<ProjectItem, 'id' | 'name' | 'color'> | null;
  activePersona?: Pick<CustomPersona, 'id' | 'name' | 'accentColor'> | null;
  activeToolId: ToolId;
  activeToolLabel?: string;
  temporaryMode: boolean;
  messageCount: number;
}

export interface ChatBreadcrumbResult {
  segments: BreadcrumbSegment[];
  turnCount: number;
  messageCount: number;
  isLongSession: boolean;
}

/**
 * Resolves the active folder/project for the current chat view.
 * Saved conversations strictly reflect their own assigned projectId so switching
 * back to an unassigned chat never inherits an unrelated project breadcrumb.
 */
export function resolveChatFolderProject(
  activeConversation: Pick<Conversation, 'projectId' | 'temporary'> | null,
  activeProjectId: string | null,
  projects: ProjectItem[]
): ProjectItem | null {
  if (activeConversation?.temporary) return null;
  const targetId = activeConversation
    ? activeConversation.projectId ?? null
    : activeProjectId;
  if (!targetId) return null;
  return projects.find((p) => p.id === targetId) ?? null;
}

/**
 * Builds the hierarchical breadcrumb trail displayed at the top of the AI Chat workspace.
 */
export function buildChatBreadcrumbTrail(
  input: ChatBreadcrumbInput
): ChatBreadcrumbResult {
  const {
    activeConversation,
    activeProject,
    activePersona,
    activeToolId,
    activeToolLabel,
    temporaryMode,
    messageCount,
  } = input;

  const isTemp = Boolean(temporaryMode || activeConversation?.temporary);
  const segments: BreadcrumbSegment[] = [
    {
      id: 'workspace',
      label: 'Workspace',
      kind: 'workspace',
      isCurrent: false,
    },
    {
      id: 'chat-root',
      label: 'AI Chat',
      kind: 'chat-root',
      isCurrent: false,
    },
  ];

  if (isTemp) {
    segments.push({
      id: 'temporary',
      label: 'Temporary Chat',
      kind: 'temporary',
      isCurrent: false,
    });
  } else if (activeProject) {
    segments.push({
      id: `folder:${activeProject.id}`,
      label: activeProject.name,
      kind: 'folder',
      isCurrent: false,
      color: activeProject.color,
    });
  }

  if (activePersona) {
    segments.push({
      id: `persona:${activePersona.id}`,
      label: activePersona.name,
      kind: 'persona',
      isCurrent: false,
      color: activePersona.accentColor,
    });
  }

  const effectiveTool = activeConversation?.toolId ?? activeToolId;
  if (effectiveTool && effectiveTool !== 'chat') {
    segments.push({
      id: `tool:${effectiveTool}`,
      label: activeToolLabel || effectiveTool,
      kind: 'tool',
      isCurrent: false,
    });
  }

  segments.push({
    id: activeConversation ? `conv:${activeConversation.id}` : 'conv:new',
    label: activeConversation
      ? activeConversation.title.trim() || 'Untitled Chat'
      : isTemp
        ? 'Ephemeral Session'
        : 'New Conversation',
    kind: 'conversation',
    isCurrent: true,
  });

  const safeCount = Math.max(0, Math.floor(messageCount));
  return {
    segments,
    turnCount: Math.ceil(safeCount / 2),
    messageCount: safeCount,
    isLongSession: safeCount >= 4,
  };
}
