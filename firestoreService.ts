import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { normalizeThemeId } from '../config/models.ts';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  DEFAULT_CUSTOM_INSTRUCTIONS,
  DEFAULT_PERSONALIZATION,
} from './localStorageService.ts';
import type {
  CanvasDocument,
  ChatMessage,
  Conversation,
  CustomInstructions,
  CustomPersona,
  MemoryItem,
  PersonalizationSettings,
  ProjectItem,
  PromptSnippet,
  ProviderId,
  StudyDeck,
  StudyFlashcard,
  ThemeId,
} from '../shared/chatTypes.ts';

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string | null;
  photoURL: string | null;
  theme: ThemeId;
  defaultProvider: ProviderId;
  defaultModelId: string;
  customInstructions: CustomInstructions;
  personalization: PersonalizationSettings;
  createdAt: string;
  updatedAt: string;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function toTimestamp(iso: string): Timestamp {
  const ms = Date.parse(iso);
  return Timestamp.fromMillis(Number.isNaN(ms) ? Date.now() : ms);
}

function parseCustomInstructions(raw: unknown): CustomInstructions {
  if (!raw || typeof raw !== 'object') return DEFAULT_CUSTOM_INSTRUCTIONS;
  const r = raw as Record<string, unknown>;
  return {
    responseStyle: typeof r.responseStyle === 'string' ? r.responseStyle.slice(0, 600) : '',
    preferredLanguage:
      typeof r.preferredLanguage === 'string' ? r.preferredLanguage.slice(0, 80) : '',
    detailLevel:
      r.detailLevel === 'concise' || r.detailLevel === 'detailed' ? r.detailLevel : 'balanced',
    codingPreferences:
      typeof r.codingPreferences === 'string' ? r.codingPreferences.slice(0, 600) : '',
    additionalContext:
      typeof r.additionalContext === 'string' ? r.additionalContext.slice(0, 1200) : '',
  };
}

function parsePersonalization(raw: unknown): PersonalizationSettings {
  if (!raw || typeof raw !== 'object') return DEFAULT_PERSONALIZATION;
  const r = raw as Record<string, unknown>;
  return {
    memoryEnabled: typeof r.memoryEnabled === 'boolean' ? r.memoryEnabled : true,
    autoSuggestMemory: typeof r.autoSuggestMemory === 'boolean' ? r.autoSuggestMemory : true,
  };
}

export async function getCloudUserProfile(uid: string): Promise<CloudUserProfile | null> {
  if (!db) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || uid),
      displayName: String(data.displayName || 'User'),
      email: typeof data.email === 'string' ? data.email : null,
      photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
      theme: normalizeThemeId(typeof data.theme === 'string' ? data.theme : undefined),
      defaultProvider: (data.defaultProvider as ProviderId) || 'gemini',
      defaultModelId: String(data.defaultModelId || 'gemini-4-hydrogen'),
      customInstructions: parseCustomInstructions(data.customInstructions),
      personalization: parsePersonalization(data.personalization),
      createdAt: toIsoString(data.createdAt),
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function upsertCloudUserProfile(
  user: User,
  prefs: {
    theme: ThemeId;
    defaultProvider: ProviderId;
    defaultModelId: string;
    customInstructions?: CustomInstructions;
    personalization?: PersonalizationSettings;
  }
): Promise<void> {
  if (!db) return;
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const existing = await getDoc(ref);
    const now = Timestamp.now();

    const safeInstructions = prefs.customInstructions
      ? {
          responseStyle: prefs.customInstructions.responseStyle.slice(0, 600),
          preferredLanguage: prefs.customInstructions.preferredLanguage.slice(0, 80),
          detailLevel: prefs.customInstructions.detailLevel,
          codingPreferences: prefs.customInstructions.codingPreferences.slice(0, 600),
          additionalContext: prefs.customInstructions.additionalContext.slice(0, 1200),
        }
      : undefined;

    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: (user.displayName || 'NEXTGEN User').slice(0, 120),
        email: user.email || null,
        photoURL: user.photoURL || null,
        theme: prefs.theme,
        defaultProvider: prefs.defaultProvider,
        defaultModelId: prefs.defaultModelId,
        ...(safeInstructions ? { customInstructions: safeInstructions } : {}),
        ...(prefs.personalization ? { personalization: prefs.personalization } : {}),
        createdAt: now,
        updatedAt: now,
      });
    } else {
      await updateDoc(ref, {
        displayName: (user.displayName || 'NEXTGEN User').slice(0, 120),
        email: user.email || null,
        photoURL: user.photoURL || null,
        theme: prefs.theme,
        defaultProvider: prefs.defaultProvider,
        defaultModelId: prefs.defaultModelId,
        ...(safeInstructions ? { customInstructions: safeInstructions } : {}),
        ...(prefs.personalization ? { personalization: prefs.personalization } : {}),
        updatedAt: now,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeUserConversations(
  uid: string,
  onData: (conversations: Conversation[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db) {
    return () => {};
  }
  const path = `users/${uid}/conversations`;
  const q = query(collection(db, 'users', uid, 'conversations'), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Conversation[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            title: String(data.title || 'New Conversation'),
            provider: (data.provider as ProviderId) || 'gemini',
            modelId: String(data.modelId || 'gemini-4-hydrogen'),
            toolId: typeof data.toolId === 'string' ? (data.toolId as Conversation['toolId']) : undefined,
            rolePreset:
              typeof data.rolePreset === 'string'
                ? (data.rolePreset as Conversation['rolePreset'])
                : undefined,
            personaId: typeof data.personaId === 'string' ? data.personaId : undefined,
            forkedFromId: typeof data.forkedFromId === 'string' ? data.forkedFromId : undefined,
            forkedFromTitle:
              typeof data.forkedFromTitle === 'string' ? data.forkedFromTitle : undefined,
            pinned: typeof data.pinned === 'boolean' ? data.pinned : false,
            projectId: typeof data.projectId === 'string' ? data.projectId : undefined,
            autoTitled: typeof data.autoTitled === 'boolean' ? data.autoTitled : undefined,
            messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
            lastMessagePreview:
              typeof data.lastMessagePreview === 'string' ? data.lastMessagePreview : undefined,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        })
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function loadCloudMessages(
  uid: string,
  conversationId: string
): Promise<ChatMessage[]> {
  if (!db) return [];
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
      where('ownerId', '==', uid)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        conversationId: String(data.conversationId || conversationId),
        role: (data.role as ChatMessage['role']) || 'user',
        content: String(data.content || ''),
        provider: (data.provider as ProviderId | undefined) || undefined,
        modelId: typeof data.modelId === 'string' ? data.modelId : undefined,
        resolvedModelId: typeof data.resolvedModelId === 'string' ? data.resolvedModelId : undefined,
        toolId: typeof data.toolId === 'string' ? (data.toolId as ChatMessage['toolId']) : undefined,
        rolePreset:
          typeof data.rolePreset === 'string'
            ? (data.rolePreset as ChatMessage['rolePreset'])
            : undefined,
        memoryUsed: typeof data.memoryUsed === 'boolean' ? data.memoryUsed : undefined,
        memoryCount: typeof data.memoryCount === 'number' ? data.memoryCount : undefined,
        feedback: data.feedback === 'up' || data.feedback === 'down' ? data.feedback : null,
        pinned: typeof data.pinned === 'boolean' ? data.pinned : false,
        attachments: Array.isArray(data.attachments) ? data.attachments : undefined,
        groundingSources: Array.isArray(data.groundingSources)
          ? data.groundingSources
          : undefined,
        searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : undefined,
        error: typeof data.error === 'string' ? data.error : undefined,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    })
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudConversation(
  uid: string,
  conversation: Conversation
): Promise<void> {
  if (!db || conversation.temporary) return;
  const path = `users/${uid}/conversations/${conversation.id}`;
  try {
    const ref = doc(db, 'users', uid, 'conversations', conversation.id);
    const existing = await getDoc(ref);
    const payload = {
      id: conversation.id,
      ownerId: uid,
      title: (conversation.title.trim() || 'New Conversation').slice(0, 160),
      provider: conversation.provider,
      modelId: (conversation.modelId || 'gemini-4-hydrogen').slice(0, 160),
      toolId: conversation.toolId ?? null,
      rolePreset: conversation.rolePreset ?? null,
      personaId: conversation.personaId ? conversation.personaId.slice(0, 128) : null,
      forkedFromId: conversation.forkedFromId ? conversation.forkedFromId.slice(0, 128) : null,
      forkedFromTitle: conversation.forkedFromTitle
        ? conversation.forkedFromTitle.slice(0, 160)
        : null,
      pinned: Boolean(conversation.pinned),
      projectId: conversation.projectId ?? null,
      autoTitled: Boolean(conversation.autoTitled),
      messageCount: Math.max(0, Math.min(5000, Math.floor(conversation.messageCount || 0))),
      lastMessagePreview: (conversation.lastMessagePreview ?? '').slice(0, 400),
      createdAt: existing.exists()
        ? existing.data().createdAt
        : toTimestamp(conversation.createdAt),
      updatedAt: toTimestamp(conversation.updatedAt),
    };
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveCloudMessage(
  uid: string,
  message: ChatMessage
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/conversations/${message.conversationId}/messages/${message.id}`;
  try {
    const ref = doc(
      db,
      'users',
      uid,
      'conversations',
      message.conversationId,
      'messages',
      message.id
    );
    const existing = await getDoc(ref);
    const safeAttachments = message.attachments?.map((att) => ({
      id: att.id,
      name: att.name.slice(0, 200),
      kind: att.kind,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      excerpt: att.excerpt ? att.excerpt.slice(0, 200) : '',
    }));

    await setDoc(ref, {
      id: message.id,
      ownerId: uid,
      conversationId: message.conversationId,
      role: message.role,
      content: message.content.slice(0, 100000),
      provider: message.provider ?? null,
      modelId: message.modelId ? message.modelId.slice(0, 160) : null,
      resolvedModelId: message.resolvedModelId ? message.resolvedModelId.slice(0, 180) : null,
      toolId: message.toolId ?? null,
      rolePreset: message.rolePreset ?? null,
      memoryUsed: Boolean(message.memoryUsed),
      memoryCount: typeof message.memoryCount === 'number' ? Math.floor(message.memoryCount) : 0,
      feedback: message.feedback ?? null,
      pinned: Boolean(message.pinned),
      attachments: safeAttachments ?? null,
      groundingSources: message.groundingSources ? message.groundingSources.slice(0, 30) : null,
      searchQueries: message.searchQueries ? message.searchQueries.slice(0, 10) : null,
      error: message.error ? message.error.slice(0, 1000) : null,
      createdAt: existing.exists()
        ? existing.data().createdAt
        : toTimestamp(message.createdAt),
      updatedAt: toTimestamp(message.updatedAt),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudMessageIds(
  uid: string,
  conversationId: string,
  messageIds: string[]
): Promise<void> {
  if (!db || messageIds.length === 0) return;
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  try {
    const batch = writeBatch(db);
    for (const mid of messageIds) {
      batch.delete(
        doc(db, 'users', uid, 'conversations', conversationId, 'messages', mid)
      );
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteCloudConversation(
  uid: string,
  conversationId: string
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    const msgsSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
        where('ownerId', '==', uid)
      )
    );
    const batch = writeBatch(db);
    for (const msgDoc of msgsSnap.docs) {
      batch.delete(msgDoc.ref);
    }
    batch.delete(doc(db, 'users', uid, 'conversations', conversationId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function clearAllCloudConversations(uid: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/conversations`;
  try {
    const convsSnap = await getDocs(
      query(collection(db, 'users', uid, 'conversations'), where('ownerId', '==', uid))
    );
    for (const convDoc of convsSnap.docs) {
      await deleteCloudConversation(uid, convDoc.id);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCloudMemories(uid: string): Promise<MemoryItem[]> {
  if (!db) return [];
  const path = `users/${uid}/memories`;
  try {
    const q = query(collection(db, 'users', uid, 'memories'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          content: String(data.content || ''),
          category: (data.category as MemoryItem['category']) || 'note',
          active: typeof data.active === 'boolean' ? data.active : true,
          source: (data.source as MemoryItem['source']) || 'manual',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudMemory(uid: string, item: MemoryItem): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/memories/${item.id}`;
  try {
    const ref = doc(db, 'users', uid, 'memories', item.id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: item.id,
      ownerId: uid,
      content: (item.content.trim() || 'Note').slice(0, 500),
      category: item.category,
      active: item.active,
      source: item.source || 'manual',
      createdAt: existing.exists() ? existing.data().createdAt : toTimestamp(item.createdAt),
      updatedAt: toTimestamp(item.updatedAt),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudMemory(uid: string, memoryId: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', memoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCloudProjects(uid: string): Promise<ProjectItem[]> {
  if (!db) return [];
  const path = `users/${uid}/projects`;
  try {
    const q = query(collection(db, 'users', uid, 'projects'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          name: String(data.name || 'Untitled Project'),
          description: String(data.description || ''),
          instructions: String(data.instructions || ''),
          color: String(data.color || '#7c3aed'),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudProject(uid: string, project: ProjectItem): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/projects/${project.id}`;
  try {
    const ref = doc(db, 'users', uid, 'projects', project.id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: project.id,
      ownerId: uid,
      name: (project.name.trim() || 'Untitled Project').slice(0, 120),
      description: project.description.slice(0, 400),
      instructions: project.instructions.slice(0, 2000),
      color: project.color.slice(0, 32),
      createdAt: existing.exists() ? existing.data().createdAt : toTimestamp(project.createdAt),
      updatedAt: toTimestamp(project.updatedAt),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudProject(uid: string, projectId: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCloudCanvasDocuments(uid: string): Promise<CanvasDocument[]> {
  if (!db) return [];
  const path = `users/${uid}/documents`;
  try {
    const q = query(collection(db, 'users', uid, 'documents'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          title: String(data.title || 'Untitled Document'),
          content: String(data.content || ''),
          language: typeof data.language === 'string' ? data.language : undefined,
          sourceMessageId: typeof data.sourceMessageId === 'string' ? data.sourceMessageId : undefined,
          conversationId: typeof data.conversationId === 'string' ? data.conversationId : undefined,
          projectId: typeof data.projectId === 'string' ? data.projectId : undefined,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudCanvasDocument(uid: string, docItem: CanvasDocument): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/documents/${docItem.id}`;
  try {
    const ref = doc(db, 'users', uid, 'documents', docItem.id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: docItem.id,
      ownerId: uid,
      title: (docItem.title.trim() || 'Untitled Document').slice(0, 160),
      content: docItem.content.slice(0, 150000),
      language: docItem.language ? docItem.language.slice(0, 40) : null,
      sourceMessageId: docItem.sourceMessageId ?? null,
      conversationId: docItem.conversationId ?? null,
      projectId: docItem.projectId ?? null,
      createdAt: existing.exists() ? existing.data().createdAt : toTimestamp(docItem.createdAt),
      updatedAt: toTimestamp(docItem.updatedAt),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudCanvasDocument(uid: string, docId: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/documents/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'documents', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteCloudUserProfile(uid: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCloudPersonas(uid: string): Promise<CustomPersona[]> {
  if (!db) return [];
  const path = `users/${uid}/personas`;
  try {
    const q = query(collection(db, 'users', uid, 'personas'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          name: String(data.name || 'Custom Persona'),
          tagline: String(data.tagline || ''),
          instructions: String(data.instructions || ''),
          preferredProvider:
            data.preferredProvider === 'gemini' || data.preferredProvider === 'openrouter'
              ? data.preferredProvider
              : undefined,
          preferredModelId:
            typeof data.preferredModelId === 'string' ? data.preferredModelId : undefined,
          accentColor: String(data.accentColor || '#06b6d4'),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudPersona(uid: string, persona: CustomPersona): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/personas/${persona.id}`;
  try {
    const ref = doc(db, 'users', uid, 'personas', persona.id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: persona.id,
      ownerId: uid,
      name: (persona.name.trim() || 'Custom Persona').slice(0, 120),
      tagline: persona.tagline.slice(0, 240),
      instructions: persona.instructions.slice(0, 4000),
      preferredProvider: persona.preferredProvider ?? null,
      preferredModelId: persona.preferredModelId ? persona.preferredModelId.slice(0, 160) : null,
      accentColor: (persona.accentColor || '#06b6d4').slice(0, 32),
      createdAt: existing.exists() ? existing.data().createdAt : toTimestamp(persona.createdAt),
      updatedAt: toTimestamp(persona.updatedAt),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudPersona(uid: string, personaId: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/personas/${personaId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'personas', personaId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCloudPromptSnippets(uid: string): Promise<PromptSnippet[]> {
  if (!db) return [];
  const path = `users/${uid}/snippets`;
  try {
    const q = query(collection(db, 'users', uid, 'snippets'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          slug: String(data.slug || 'prompt').slice(0, 40),
          title: String(data.title || 'Prompt Snippet').slice(0, 120),
          category: String(data.category || 'General').slice(0, 64),
          content: String(data.content || '').slice(0, 8000),
          usageCount: typeof data.usageCount === 'number' ? Math.max(0, Math.floor(data.usageCount)) : 0,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => b.usageCount - a.usageCount || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudPromptSnippet(uid: string, snippet: PromptSnippet): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/snippets/${snippet.id}`;
  try {
    const ref = doc(db, 'users', uid, 'snippets', snippet.id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: snippet.id,
      ownerId: uid,
      slug: (snippet.slug.trim() || 'prompt').slice(0, 40),
      title: (snippet.title.trim() || 'Prompt Snippet').slice(0, 120),
      category: (snippet.category || 'General').slice(0, 64),
      content: snippet.content.slice(0, 8000),
      usageCount: Math.max(0, Math.min(100000, Math.floor(snippet.usageCount || 0))),
      createdAt: existing.exists() ? existing.data().createdAt : toTimestamp(snippet.createdAt),
      updatedAt: toTimestamp(snippet.updatedAt),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudPromptSnippet(uid: string, snippetId: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/snippets/${snippetId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'snippets', snippetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function sanitizeStudyCardForCloud(card: StudyFlashcard): Record<string, unknown> {
  const ease = Math.min(5, Math.max(1, Number.isFinite(card.ease) ? card.ease : 2.5));
  return {
    id: String(card.id).slice(0, 128),
    front: (String(card.front).trim() || 'Question').slice(0, 1000),
    back: (String(card.back).trim() || 'Answer').slice(0, 2000),
    hint: card.hint ? String(card.hint).slice(0, 400) : null,
    choices: Array.isArray(card.choices)
      ? card.choices.slice(0, 6).map((c) => String(c).slice(0, 240))
      : null,
    ease: Math.round(ease * 100) / 100,
    intervalDays: Math.max(0, Math.min(3650, Math.floor(card.intervalDays || 0))),
    repetitions: Math.max(0, Math.min(1000, Math.floor(card.repetitions || 0))),
    nextReviewAt: String(card.nextReviewAt || new Date().toISOString()).slice(0, 64),
    lastRating:
      card.lastRating === 'again' || card.lastRating === 'good' || card.lastRating === 'easy'
        ? card.lastRating
        : null,
  };
}

export async function loadCloudStudyDecks(uid: string): Promise<StudyDeck[]> {
  if (!db) return [];
  const path = `users/${uid}/decks`;
  try {
    const q = query(collection(db, 'users', uid, 'decks'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const rawCards = Array.isArray(data.cards) ? data.cards : [];
        const cards: StudyFlashcard[] = rawCards.slice(0, 80).map((c: Record<string, unknown>, idx: number) => ({
          id: String(c.id || `card_${idx}`),
          front: String(c.front || ''),
          back: String(c.back || ''),
          hint: typeof c.hint === 'string' ? c.hint : undefined,
          choices: Array.isArray(c.choices) ? c.choices.map((x) => String(x)) : undefined,
          ease: typeof c.ease === 'number' ? c.ease : 2.5,
          intervalDays: typeof c.intervalDays === 'number' ? Math.floor(c.intervalDays) : 0,
          repetitions: typeof c.repetitions === 'number' ? Math.floor(c.repetitions) : 0,
          nextReviewAt: typeof c.nextReviewAt === 'string' ? c.nextReviewAt : new Date().toISOString(),
          lastRating:
            c.lastRating === 'again' || c.lastRating === 'good' || c.lastRating === 'easy'
              ? c.lastRating
              : undefined,
        }));
        return {
          id: String(data.id || d.id),
          title: String(data.title || 'Untitled Study Deck'),
          topic: String(data.topic || 'General'),
          sourceConversationId:
            typeof data.sourceConversationId === 'string' ? data.sourceConversationId : undefined,
          cards,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudStudyDeck(uid: string, deck: StudyDeck): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/decks/${deck.id}`;
  try {
    const ref = doc(db, 'users', uid, 'decks', deck.id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: deck.id,
      ownerId: uid,
      title: (deck.title.trim() || 'Untitled Study Deck').slice(0, 160),
      topic: (deck.topic || 'General').slice(0, 160),
      sourceConversationId: deck.sourceConversationId
        ? deck.sourceConversationId.slice(0, 128)
        : null,
      cards: deck.cards.slice(0, 80).map(sanitizeStudyCardForCloud),
      createdAt: existing.exists() ? existing.data().createdAt : toTimestamp(deck.createdAt),
      updatedAt: toTimestamp(deck.updatedAt),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudStudyDeck(uid: string, deckId: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/decks/${deckId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'decks', deckId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function migrateGuestHistoryToCloud(
  uid: string,
  conversations: Conversation[],
  messagesMap: Record<string, ChatMessage[]>
): Promise<number> {
  let migratedCount = 0;
  for (const conv of conversations.filter((c) => !c.temporary)) {
    await saveCloudConversation(uid, conv);
    const msgs = messagesMap[conv.id] ?? [];
    for (const msg of msgs) {
      await saveCloudMessage(uid, msg);
    }
    migratedCount += 1;
  }
  return migratedCount;
}
