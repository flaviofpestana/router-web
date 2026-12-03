export type RouteFamily = "web" | "api" | "local";
export type PrivacyClass = "normal" | "sensitive" | "restricted";

export type ProviderCapabilities = {
  text: boolean;
  vision: boolean;
  tools: boolean;
  streaming: boolean;
  contextWindow: number;
  maxOutputTokens?: number;
  sensitiveAllowed?: boolean;
};

export type ProviderHealth = {
  available: boolean;
  unavailableReason?: "auth_required" | "captcha_required" | "auth_unconfirmed" | "composer_missing" | "composer_blocked" | "cdp_tab_missing" | "cdp_tab_ambiguous";
  cooldownUntil?: number;
  recentLatencyMs?: number;
  recentErrorRate?: number;
};

export type ModelDescriptor = {
  id: string;
  providerId: string;
  family: RouteFamily;
};

export type ProviderRequest = {
  model?: string;
  input: unknown;
  tools?: unknown[];
  instructions?: string;
  toolChoice?: unknown;
  parallelToolCalls?: boolean;
  metadata?: Record<string, unknown>;
};

export type ProviderExecutionContext = {
  taskId: string;
  turnId: string;
  agentId: string;
  privacyClass: PrivacyClass;
};

export type ProviderResult = {
  id?: string;
  output: unknown;
  metadata?: Record<string, unknown>;
};

export type ContextHandoff = {
  taskId: string;
  sourceTurnId: string;
  privacyClass: PrivacyClass;
  normalizedConversation: unknown;
  completedToolRequestIds: string[];
  pendingToolRequestIds: string[];
  executionReceiptRefs: string[];
  compactedState?: unknown;
  adapterMetadata?: Record<string, unknown>;
};

export type RouteRequirements = {
  privacyClass: PrivacyClass;
  requiresTools?: boolean;
  requiresVision?: boolean;
  minimumContextWindow?: number;
  preferredProviderId?: string;
};

export type RouteCandidate = {
  providerId: string;
  modelId: string;
  family: RouteFamily;
  score: number;
};
