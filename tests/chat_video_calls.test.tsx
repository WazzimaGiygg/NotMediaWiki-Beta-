import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({ currentUser: null })),
  GoogleAuthProvider: vi.fn(function () {
    return { setCustomParameters: vi.fn() };
  }),
  signInWithPopup: vi.fn(),
  signInWithCredential: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(() => vi.fn()),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn(),
  doc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDocs: vi.fn(async () => ({ forEach: () => {} })),
  getDoc: vi.fn(),
  getDocFromServer: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
}));

import { createExpressApp } from '../server/app';
import {
  WAZZIMA_VIDEO_FRAME_JSON_SCHEMA,
  VIDEO_FRAME_MAX_DATA_CHARS,
  buildVideoFrameJsonPacket,
  validateVideoFrameJsonPacket,
  framePacketToDataUrl,
  parseImageDataUrl,
  formatCallDuration,
} from '../src/utils/videoCallProtocol';
import {
  buildRingtonePattern,
  getActiveRingtoneKind,
  isCallRingtoneMuted,
  playCallCue,
  setCallRingtoneMuted,
  startCallRingtone,
  stopCallRingtone,
} from '../src/utils/callRingtone';
import { ChatVideoCallPanel } from '../src/components/ChatVideoCallPanel';
import type { UserSession, VideoCallSession } from '../src/types';

const sampleUser: UserSession = {
  id: 'uid-alice',
  username: 'Alice',
  userTag: '#1001',
  role: 'editor',
  editCount: 5,
  avatar: 'AL',
  isGoogleUser: true,
};

describe('Community Chat Video Calls (WebRTC + Firebase JSON Frame Relay)', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesContent = fs.readFileSync(rulesPath, 'utf8');

  it('builds, validates, and converts compact JSON image-data frame packets safely', () => {
    const sampleData = 'AAAA'.repeat(16);
    const packet = buildVideoFrameJsonPacket({
      callId: 'call-123',
      chatId: 'chat-abc',
      senderId: 'uid-alice',
      seq: 7,
      width: 240,
      height: 180,
      mimeType: 'image/webp',
      data: sampleData,
      videoEnabled: true,
      timestamp: '2026-12-29T12:00:00.000Z',
    });

    expect(packet.schema).toBe(WAZZIMA_VIDEO_FRAME_JSON_SCHEMA);
    expect(packet.encoding).toBe('base64');
    expect(packet.sizeBytes).toBe(sampleData.length);
    expect(validateVideoFrameJsonPacket(packet)).toBe(true);
    expect(framePacketToDataUrl(packet)).toBe(`data:image/webp;base64,${sampleData}`);

    // Video disabled packet carries empty payload cleanly
    const offPacket = buildVideoFrameJsonPacket({
      callId: 'call-123',
      chatId: 'chat-abc',
      senderId: 'uid-alice',
      seq: 8,
      width: 240,
      height: 180,
      mimeType: 'image/jpeg',
      data: sampleData,
      videoEnabled: false,
    });
    expect(offPacket.data).toBe('');
    expect(offPacket.sizeBytes).toBe(0);
    expect(framePacketToDataUrl(offPacket)).toBeNull();

    // Oversized packet must throw
    expect(() =>
      buildVideoFrameJsonPacket({
        callId: 'call-123',
        chatId: 'chat-abc',
        senderId: 'uid-alice',
        seq: 9,
        width: 240,
        height: 180,
        mimeType: 'image/jpeg',
        data: 'A'.repeat(VIDEO_FRAME_MAX_DATA_CHARS + 1),
      })
    ).toThrow();

    // Rejects invalid mimeType / tampered schema / oversized dimensions
    expect(validateVideoFrameJsonPacket({ ...packet, mimeType: 'image/svg+xml' })).toBe(false);
    expect(validateVideoFrameJsonPacket({ ...packet, schema: 'wrong/v1' })).toBe(false);
    expect(validateVideoFrameJsonPacket({ ...packet, width: 9999 })).toBe(false);
    expect(parseImageDataUrl('data:image/svg+xml;base64,AAAA')).toBeNull();
    expect(formatCallDuration(125)).toBe('02:05');
  });

  it('enforces participant-only access, sender ownership, and size caps in firestore.rules', () => {
    expect(rulesContent).toContain('function isValidVideoCallSession(data, callId, parentChatId)');
    expect(rulesContent).toContain('function isValidVideoCallCandidate(data, candidateId, parentCallId, parentChatId)');
    expect(rulesContent).toContain('function isValidVideoFramePacket(data, senderUid, parentCallId, parentChatId)');
    expect(rulesContent).toContain('match /calls/{callId}');
    expect(rulesContent).toContain('match /candidates/{candidateId}');
    expect(rulesContent).toContain('match /frames/{senderUid}');
    expect(rulesContent).toContain("data.schema == 'wazzima-video-frame-json/v1'");
    expect(rulesContent).toContain('senderUid == request.auth.uid');
    expect(rulesContent).toContain('data.data.size() <= 28000');
  });

  it('allows same-origin camera and microphone via Permissions-Policy header', async () => {
    const app = createExpressApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.headers['permissions-policy']).toContain('camera=(self)');
    expect(res.headers['permissions-policy']).toContain('microphone=(self)');
  });

  it('renders ChatVideoCallPanel for incoming ringing calls and JSON relay mode without window.alert', () => {
    const panelSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ChatVideoCallPanel.tsx'),
      'utf8'
    );
    expect(panelSrc).not.toMatch(/\balert\s*\(/);

    const incomingCall: VideoCallSession = {
      id: 'call-999',
      chatId: 'chat-1',
      callerId: 'uid-bob',
      callerUsername: 'Bob',
      callerAvatar: 'BO',
      calleeId: 'uid-alice',
      calleeUsername: 'Alice',
      status: 'ringing',
      transportMode: 'hybrid',
      callerAudioEnabled: true,
      callerVideoEnabled: true,
      createdAt: '2026-12-29T12:00:00.000Z',
      updatedAt: '2026-12-29T12:00:00.000Z',
    };

    const incomingHtml = renderToStaticMarkup(
      <ChatVideoCallPanel
        chatId="chat-1"
        call={incomingCall}
        currentUser={sampleUser}
        activeUserId="uid-alice"
        recipientName="Bob"
        recipientAvatar="BO"
        onCallEnded={() => {}}
      />
    );
    expect(incomingHtml).toContain('chat-video-call-panel');
    expect(incomingHtml).toContain('Chamada de vídeo recebida');
    expect(incomingHtml).toContain('Atender');
    expect(incomingHtml).toContain('Recusar');

    const relayHtml = renderToStaticMarkup(
      <ChatVideoCallPanel
        chatId="chat-1"
        call={{ ...incomingCall, status: 'accepted', transportMode: 'json-relay' }}
        currentUser={sampleUser}
        activeUserId="uid-alice"
        recipientName="Bob"
        recipientAvatar="BO"
        initialMode="json-relay"
        onCallEnded={() => {}}
      />
    );
    expect(relayHtml).toContain('JSON #0');
    expect(relayHtml).toContain('Encerrar');
    expect(relayHtml).not.toContain('Silenciar toque de chamada');
  });

  it('defines valid incoming and outgoing ringtone patterns and renders mute toggle while ringing', () => {
    const incoming = buildRingtonePattern('incoming');
    const outgoing = buildRingtonePattern('outgoing');

    expect(incoming.kind).toBe('incoming');
    expect(incoming.cycleMs).toBeGreaterThanOrEqual(1500);
    expect(incoming.notes.length).toBeGreaterThanOrEqual(2);
    expect(incoming.notes.every(n => n.frequencies.length > 0 && n.durationSec > 0 && n.gain > 0)).toBe(true);

    expect(outgoing.kind).toBe('outgoing');
    expect(outgoing.cycleMs).toBeGreaterThanOrEqual(2000);
    expect(outgoing.notes.length).toBe(1);
    expect(outgoing.notes[0].frequencies).toEqual([440, 480]);

    // Safe no-op in Node/SSR environment (no AudioContext) and respects mute toggle
    setCallRingtoneMuted(true);
    expect(isCallRingtoneMuted()).toBe(true);
    expect(startCallRingtone('incoming')).toBe(false);
    expect(getActiveRingtoneKind()).toBeNull();
    setCallRingtoneMuted(false);
    expect(isCallRingtoneMuted()).toBe(false);
    expect(startCallRingtone('outgoing')).toBe(false);
    playCallCue('connected');
    playCallCue('ended');
    stopCallRingtone();

    const ringingCall: VideoCallSession = {
      id: 'call-ring-1',
      chatId: 'chat-1',
      callerId: 'uid-alice',
      callerUsername: 'Alice',
      callerAvatar: 'AL',
      calleeId: 'uid-bob',
      calleeUsername: 'Bob',
      status: 'ringing',
      transportMode: 'hybrid',
      callerAudioEnabled: true,
      callerVideoEnabled: true,
      createdAt: '2026-12-29T12:00:00.000Z',
      updatedAt: '2026-12-29T12:00:00.000Z',
    };

    const unmutedHtml = renderToStaticMarkup(
      <ChatVideoCallPanel
        chatId="chat-1"
        call={ringingCall}
        currentUser={sampleUser}
        activeUserId="uid-alice"
        recipientName="Bob"
        recipientAvatar="BO"
        ringtoneMuted={false}
        onCallEnded={() => {}}
      />
    );
    expect(unmutedHtml).toContain('Silenciar toque de chamada');
    expect(unmutedHtml).toContain('Chamando...');

    const mutedHtml = renderToStaticMarkup(
      <ChatVideoCallPanel
        chatId="chat-1"
        call={ringingCall}
        currentUser={sampleUser}
        activeUserId="uid-alice"
        recipientName="Bob"
        recipientAvatar="BO"
        ringtoneMuted={true}
        onCallEnded={() => {}}
      />
    );
    expect(mutedHtml).toContain('Ativar toque de chamada');
  });
});
