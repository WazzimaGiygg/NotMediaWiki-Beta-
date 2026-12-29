/**
 * Serviço Firebase Firestore para chamadas de vídeo no Chat Comunitário.
 *
 * - Sinalização WebRTC (SDP offer/answer + candidatos ICE)
 * - Relay opcional/automático de pacotes JSON de quadros de imagem (`wazzima-video-frame-json/v1`)
 *   gravando sempre em um único slot por remetente (`frames/{senderUid}`) para proteger a cota.
 */

import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  VideoCallIceCandidate,
  VideoCallSession,
  VideoCallStatus,
  VideoCallTransportMode,
  VideoFrameJsonPacketV1,
} from '../types';
import {
  sanitizeSdpText,
  validateVideoFrameJsonPacket,
  VIDEO_CANDIDATE_MAX_CHARS,
} from '../utils/videoCallProtocol';

function callsCollectionPath(chatId: string): string {
  return `direct_chats/${chatId}/calls`;
}

function candidatesCollectionPath(chatId: string, callId: string): string {
  return `direct_chats/${chatId}/calls/${callId}/candidates`;
}

function framesCollectionPath(chatId: string, callId: string): string {
  return `direct_chats/${chatId}/calls/${callId}/frames`;
}

function generateCallId(): string {
  return `call-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function generateCandidateId(): string {
  return `ice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface CreateVideoCallInput {
  chatId: string;
  callerUsername: string;
  callerAvatar?: string;
  callerTag?: string;
  calleeId: string;
  calleeUsername?: string;
  transportMode: VideoCallTransportMode;
  offerSdp?: string;
  callerAudioEnabled: boolean;
  callerVideoEnabled: boolean;
}

export async function createVideoCallSession(
  input: CreateVideoCallInput
): Promise<VideoCallSession> {
  if (!auth.currentUser) {
    throw new Error('Faça login com sua conta Google para iniciar uma chamada de vídeo.');
  }

  const callId = generateCallId();
  const nowIso = new Date().toISOString();
  const callerId = auth.currentUser.uid;
  const session: VideoCallSession = {
    id: callId,
    chatId: input.chatId,
    callerId,
    callerUsername: String(input.callerUsername || auth.currentUser.displayName || 'Usuário').slice(0, 255),
    callerAvatar: String(input.callerAvatar || 'U').slice(0, 64),
    callerTag: String(input.callerTag || '').slice(0, 32),
    calleeId: String(input.calleeId).slice(0, 128),
    calleeUsername: String(input.calleeUsername || 'Usuário').slice(0, 255),
    status: 'ringing',
    transportMode: input.transportMode,
    callerAudioEnabled: Boolean(input.callerAudioEnabled),
    callerVideoEnabled: Boolean(input.callerVideoEnabled),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const safeOffer = sanitizeSdpText(input.offerSdp);
  if (safeOffer) {
    session.offerSdp = safeOffer;
  }

  const docPath = `${callsCollectionPath(input.chatId)}/${callId}`;
  try {
    await setDoc(doc(db, callsCollectionPath(input.chatId), callId), session);
    return session;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

export async function updateVideoCallSession(
  chatId: string,
  callId: string,
  patch: Partial<{
    status: VideoCallStatus;
    transportMode: VideoCallTransportMode;
    offerSdp: string;
    answerSdp: string;
    callerAudioEnabled: boolean;
    callerVideoEnabled: boolean;
    calleeAudioEnabled: boolean;
    calleeVideoEnabled: boolean;
    endedBy: string;
    endReason: string;
    endedAt: string;
  }>
): Promise<void> {
  if (!auth.currentUser) return;
  const docPath = `${callsCollectionPath(chatId)}/${callId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: new Date().toISOString(),
  };

  if (patch.status) cleanPatch.status = patch.status;
  if (patch.transportMode) cleanPatch.transportMode = patch.transportMode;
  if (typeof patch.offerSdp === 'string') {
    const safe = sanitizeSdpText(patch.offerSdp);
    if (safe) cleanPatch.offerSdp = safe;
  }
  if (typeof patch.answerSdp === 'string') {
    const safe = sanitizeSdpText(patch.answerSdp);
    if (safe) cleanPatch.answerSdp = safe;
  }
  if (typeof patch.callerAudioEnabled === 'boolean') cleanPatch.callerAudioEnabled = patch.callerAudioEnabled;
  if (typeof patch.callerVideoEnabled === 'boolean') cleanPatch.callerVideoEnabled = patch.callerVideoEnabled;
  if (typeof patch.calleeAudioEnabled === 'boolean') cleanPatch.calleeAudioEnabled = patch.calleeAudioEnabled;
  if (typeof patch.calleeVideoEnabled === 'boolean') cleanPatch.calleeVideoEnabled = patch.calleeVideoEnabled;
  if (patch.endedBy) cleanPatch.endedBy = String(patch.endedBy).slice(0, 128);
  if (patch.endReason) cleanPatch.endReason = String(patch.endReason).slice(0, 160);
  if (patch.endedAt) cleanPatch.endedAt = String(patch.endedAt).slice(0, 64);

  try {
    await updateDoc(doc(db, callsCollectionPath(chatId), callId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function endVideoCallSession(
  chatId: string,
  callId: string,
  status: 'ended' | 'rejected' | 'missed' = 'ended',
  reason?: string
): Promise<void> {
  if (!auth.currentUser) return;
  const nowIso = new Date().toISOString();
  await updateVideoCallSession(chatId, callId, {
    status,
    endedBy: auth.currentUser.uid,
    endReason: reason || status,
    endedAt: nowIso,
  });
  // Limpa o último quadro JSON do próprio remetente para não manter imagem em repouso no Firestore.
  await clearVideoFrameJsonPacket(chatId, callId).catch(() => {});
}

export async function sendVideoCallIceCandidate(
  chatId: string,
  callId: string,
  candidateInit: RTCIceCandidateInit
): Promise<void> {
  if (!auth.currentUser || !candidateInit.candidate) return;
  const candidateText = candidateInit.candidate.slice(0, VIDEO_CANDIDATE_MAX_CHARS);
  const id = generateCandidateId();
  const payload: VideoCallIceCandidate = {
    id,
    callId,
    chatId,
    senderId: auth.currentUser.uid,
    candidate: candidateText,
    createdAt: new Date().toISOString(),
  };
  if (typeof candidateInit.sdpMid === 'string' && candidateInit.sdpMid.length <= 64) {
    payload.sdpMid = candidateInit.sdpMid;
  }
  if (
    typeof candidateInit.sdpMLineIndex === 'number' &&
    candidateInit.sdpMLineIndex >= 0 &&
    candidateInit.sdpMLineIndex <= 32
  ) {
    payload.sdpMLineIndex = candidateInit.sdpMLineIndex;
  }

  const colPath = candidatesCollectionPath(chatId, callId);
  try {
    await setDoc(doc(db, colPath, id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${colPath}/${id}`);
  }
}

export async function publishVideoFrameJsonPacket(
  packet: VideoFrameJsonPacketV1
): Promise<void> {
  if (!auth.currentUser) return;
  if (!validateVideoFrameJsonPacket(packet)) return;
  const senderUid = auth.currentUser.uid;
  if (packet.senderId !== senderUid) return;

  const colPath = framesCollectionPath(packet.chatId, packet.callId);
  try {
    await setDoc(doc(db, colPath, senderUid), packet);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${colPath}/${senderUid}`);
  }
}

export async function clearVideoFrameJsonPacket(
  chatId: string,
  callId: string
): Promise<void> {
  if (!auth.currentUser) return;
  const senderUid = auth.currentUser.uid;
  const colPath = framesCollectionPath(chatId, callId);
  try {
    await deleteDoc(doc(db, colPath, senderUid));
  } catch {
    // Frame pode nunca ter sido enviado (ex.: chamada 100% WebRTC P2P).
  }
}

export function subscribeToChatCalls(
  chatId: string,
  onUpdate: (calls: VideoCallSession[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!auth.currentUser || !chatId) {
    onUpdate([]);
    return () => {};
  }
  const colPath = callsCollectionPath(chatId);
  const q = query(collection(db, colPath), orderBy('updatedAt', 'desc'), limit(5));
  return onSnapshot(
    q,
    snap => {
      const list: VideoCallSession[] = [];
      snap.forEach(d => {
        list.push(d.data() as VideoCallSession);
      });
      onUpdate(list);
    },
    err => {
      console.warn('Video call list listener error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export function subscribeToVideoCall(
  chatId: string,
  callId: string,
  onUpdate: (call: VideoCallSession | null) => void,
  onError?: (err: Error) => void
): () => void {
  if (!auth.currentUser || !chatId || !callId) {
    onUpdate(null);
    return () => {};
  }
  const docRef = doc(db, callsCollectionPath(chatId), callId);
  return onSnapshot(
    docRef,
    snap => {
      onUpdate(snap.exists() ? (snap.data() as VideoCallSession) : null);
    },
    err => {
      console.warn('Video call doc listener error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export function subscribeToCallCandidates(
  chatId: string,
  callId: string,
  onCandidate: (candidate: VideoCallIceCandidate) => void,
  onError?: (err: Error) => void
): () => void {
  if (!auth.currentUser || !chatId || !callId) {
    return () => {};
  }
  const colPath = candidatesCollectionPath(chatId, callId);
  const q = query(collection(db, colPath), orderBy('createdAt', 'asc'), limit(80));
  return onSnapshot(
    q,
    snap => {
      snap.docChanges().forEach(change => {
        if (change.type === 'added') {
          onCandidate(change.doc.data() as VideoCallIceCandidate);
        }
      });
    },
    err => {
      console.warn('Video call ICE listener error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export function subscribeToRemoteVideoFrames(
  chatId: string,
  callId: string,
  myUid: string,
  onFrame: (packet: VideoFrameJsonPacketV1) => void,
  onError?: (err: Error) => void
): () => void {
  if (!auth.currentUser || !chatId || !callId) {
    return () => {};
  }
  const colPath = framesCollectionPath(chatId, callId);
  const q = query(collection(db, colPath), limit(4));
  return onSnapshot(
    q,
    snap => {
      snap.forEach(d => {
        const raw = d.data();
        if (validateVideoFrameJsonPacket(raw) && raw.senderId !== myUid) {
          onFrame(raw);
        }
      });
    },
    err => {
      console.warn('Video frame relay listener error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}
