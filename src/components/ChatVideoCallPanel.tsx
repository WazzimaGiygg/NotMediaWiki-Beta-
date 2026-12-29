import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  PhoneIncoming,
  Wifi,
  AlertCircle,
  Layers,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  UserSession,
  VideoCallSession,
  VideoCallTransportMode,
  VideoFrameJsonPacketV1,
} from '../types';
import {
  DEFAULT_RTC_CONFIGURATION,
  VIDEO_RELAY_FRAME_INTERVAL_MS,
  captureVideoFrameAsJsonPacket,
  formatCallDuration,
  framePacketToDataUrl,
} from '../utils/videoCallProtocol';
import {
  acceptCallHelperFallback,
} from './chatVideoCallHelpers';
import {
  isCallRingtoneMuted,
  playCallCue,
  setCallRingtoneMuted,
  startCallRingtone,
  stopCallRingtone,
  unlockCallAudio,
} from '../utils/callRingtone';
import {
  clearVideoFrameJsonPacket,
  endVideoCallSession,
  publishVideoFrameJsonPacket,
  sendVideoCallIceCandidate,
  subscribeToCallCandidates,
  subscribeToRemoteVideoFrames,
  subscribeToVideoCall,
  updateVideoCallSession,
} from '../services/videoCallService';

interface ChatVideoCallPanelProps {
  chatId: string;
  call: VideoCallSession;
  currentUser: UserSession;
  activeUserId: string;
  recipientName: string;
  recipientAvatar: string;
  initialMode?: VideoCallTransportMode;
  ringtoneMuted?: boolean;
  onToggleRingtoneMute?: () => void;
  onCallEnded: (reason: string, durationSec: number) => void;
}

export const ChatVideoCallPanel: React.FC<ChatVideoCallPanelProps> = ({
  chatId,
  call: initialCall,
  currentUser,
  activeUserId,
  recipientName,
  recipientAvatar,
  initialMode,
  ringtoneMuted: externalRingtoneMuted,
  onToggleRingtoneMute,
  onCallEnded,
}) => {
  const isCaller = initialCall.callerId === activeUserId;
  const [callDoc, setCallDoc] = useState<VideoCallSession>(initialCall);
  const [transportMode, setTransportMode] = useState<VideoCallTransportMode>(
    initialMode || initialCall.transportMode || 'hybrid'
  );
  const [isRelayActive, setIsRelayActive] = useState<boolean>(
    (initialMode || initialCall.transportMode) === 'json-relay'
  );
  const [mediaStatus, setMediaStatus] = useState<
    'ringing' | 'connecting' | 'connected' | 'relay' | 'error'
  >(initialCall.status === 'ringing' ? 'ringing' : 'connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [internalRingtoneMuted, setInternalRingtoneMuted] = useState<boolean>(() =>
    isCallRingtoneMuted()
  );
  const [remoteFrameUrl, setRemoteFrameUrl] = useState<string | null>(null);
  const [remoteFrameVideoOn, setRemoteFrameVideoOn] = useState<boolean>(true);
  const [remoteStreamActive, setRemoteStreamActive] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [frameSeqSent, setFrameSeqSent] = useState(0);
  const [lastPacketBytes, setLastPacketBytes] = useState(0);
  const ringtoneMuted = externalRingtoneMuted ?? internalRingtoneMuted;

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const seenCandidateIdsRef = useRef<Set<string>>(new Set());
  const relayTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameSeqRef = useRef(0);
  const closedRef = useRef(false);
  const durationRef = useRef(0);
  const connectedAtRef = useRef<number | null>(null);
  const offeredRef = useRef(false);
  const answeredRef = useRef(false);
  const remoteDescSetRef = useRef(false);
  const camEnabledRef = useRef(true);
  const isRelayRef = useRef(isRelayActive);
  const prevCallStatusRef = useRef(initialCall.status);
  const connectedCuePlayedRef = useRef(false);
  const endedCuePlayedRef = useRef(false);

  useEffect(() => {
    camEnabledRef.current = camEnabled;
  }, [camEnabled]);

  useEffect(() => {
    isRelayRef.current = isRelayActive;
  }, [isRelayActive]);

  // Controle do toque de chamada (recebida para destinatário, chamando para quem ligou)
  useEffect(() => {
    if (callDoc.status === 'ringing' && !ringtoneMuted && !closedRef.current) {
      startCallRingtone(isCaller ? 'outgoing' : 'incoming');
      return () => {
        stopCallRingtone();
      };
    }
    stopCallRingtone();
    return undefined;
  }, [callDoc.status, isCaller, ringtoneMuted]);

  // Avisos sonoros sutis quando a chamada é atendida
  useEffect(() => {
    if (
      prevCallStatusRef.current === 'ringing' &&
      callDoc.status === 'accepted' &&
      !connectedCuePlayedRef.current
    ) {
      connectedCuePlayedRef.current = true;
      stopCallRingtone();
      playCallCue('connected');
    }
    prevCallStatusRef.current = callDoc.status;
  }, [callDoc.status]);

  const stopRelayLoop = useCallback(() => {
    if (relayTimerRef.current) {
      clearInterval(relayTimerRef.current);
      relayTimerRef.current = null;
    }
  }, []);

  const cleanupMediaAndConnections = useCallback(() => {
    stopCallRingtone();
    stopRelayLoop();
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // Ignora erro ao fechar conexão já encerrada
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {
          // Ignora erro ao liberar dispositivo
        }
      });
      localStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  }, [stopRelayLoop]);

  const startLocalMedia = useCallback(async (): Promise<MediaStream | null> => {
    if (localStreamRef.current) return localStreamRef.current;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Este navegador não oferece suporte à captura de câmera e microfone.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: true,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }
      setErrorMsg(null);
      return stream;
    } catch {
      try {
        // Fallback: tenta apenas vídeo ou apenas áudio se um dispositivo faltar
        const videoOnly = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        localStreamRef.current = videoOnly;
        setMicEnabled(false);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = videoOnly;
          localVideoRef.current.play().catch(() => {});
        }
        setErrorMsg('Microfone indisponível. Chamada iniciada apenas com câmera.');
        return videoOnly;
      } catch {
        setErrorMsg('Permissão de câmera/microfone negada ou dispositivo não encontrado.');
        setCamEnabled(false);
        return null;
      }
    }
  }, []);

  const startRelayLoop = useCallback(() => {
    stopRelayLoop();
    setIsRelayActive(true);
    setTransportMode('json-relay');
    setMediaStatus('relay');
    if (!connectedAtRef.current) connectedAtRef.current = Date.now();

    const sendFrame = () => {
      if (closedRef.current) return;
      const videoEl = localVideoRef.current;
      const canvasEl = captureCanvasRef.current;
      if (!videoEl || !canvasEl) return;

      const nextSeq = frameSeqRef.current + 1;
      const packet = captureVideoFrameAsJsonPacket(videoEl, canvasEl, {
        callId: initialCall.id,
        chatId,
        senderId: activeUserId,
        seq: nextSeq,
        videoEnabled: camEnabledRef.current,
      });
      if (!packet) return;

      frameSeqRef.current = nextSeq;
      setFrameSeqSent(nextSeq);
      setLastPacketBytes(packet.sizeBytes);
      publishVideoFrameJsonPacket(packet).catch(() => {});
    };

    sendFrame();
    relayTimerRef.current = setInterval(sendFrame, VIDEO_RELAY_FRAME_INTERVAL_MS);
  }, [activeUserId, chatId, initialCall.id, stopRelayLoop]);

  const flushPendingCandidates = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !remoteDescSetRef.current) return;
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const c of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // Ignora candidato obsoleto
      }
    }
  }, []);

  const ensurePeerConnection = useCallback(
    async (stream: MediaStream | null): Promise<RTCPeerConnection | null> => {
      if (pcRef.current) return pcRef.current;
      if (typeof RTCPeerConnection === 'undefined') {
        startRelayLoop();
        return null;
      }

      const pc = new RTCPeerConnection(DEFAULT_RTC_CONFIGURATION);
      pcRef.current = pc;

      if (stream) {
        stream.getTracks().forEach(track => pc.addTrack(track, stream));
      }

      pc.ontrack = event => {
        const remoteStream = event.streams[0];
        if (remoteStream && remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          remoteVideoRef.current.play().catch(() => {});
          setRemoteStreamActive(true);
          setMediaStatus('connected');
          if (!connectedAtRef.current) connectedAtRef.current = Date.now();
          if (fallbackTimerRef.current) {
            clearTimeout(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
        }
      };

      pc.onicecandidate = event => {
        if (event.candidate) {
          sendVideoCallIceCandidate(chatId, initialCall.id, event.candidate.toJSON()).catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          setMediaStatus('connected');
          if (!connectedAtRef.current) connectedAtRef.current = Date.now();
          if (fallbackTimerRef.current) {
            clearTimeout(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
        } else if (state === 'failed' || state === 'disconnected') {
          if (!closedRef.current && !isRelayRef.current) {
            startRelayLoop();
            updateVideoCallSession(chatId, initialCall.id, { transportMode: 'json-relay' }).catch(() => {});
          }
        }
      };

      return pc;
    },
    [chatId, initialCall.id, startRelayLoop]
  );

  // Duração da chamada
  useEffect(() => {
    const timer = setInterval(() => {
      if (connectedAtRef.current && !closedRef.current) {
        const secs = Math.floor((Date.now() - connectedAtRef.current) / 1000);
        durationRef.current = secs;
        setDurationSec(secs);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fluxo inicial de captura + oferta WebRTC (para quem liga)
  useEffect(() => {
    let active = true;
    (async () => {
      if (!isCaller && initialCall.status === 'ringing') {
        return;
      }
      const stream = await startLocalMedia();
      if (!active || closedRef.current) return;

      if (transportMode === 'json-relay' || initialCall.transportMode === 'json-relay') {
        startRelayLoop();
        return;
      }

      if (isCaller && !offeredRef.current) {
        offeredRef.current = true;
        const pc = await ensurePeerConnection(stream);
        if (!pc || !active) return;
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await updateVideoCallSession(chatId, initialCall.id, {
            offerSdp: offer.sdp,
            transportMode: 'hybrid',
          });
        } catch {
          startRelayLoop();
        }
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Assina mudanças no documento da chamada (sinalização SDP, aceite, encerramento, troca de transporte)
  useEffect(() => {
    const unsub = subscribeToVideoCall(chatId, initialCall.id, async updated => {
      if (!updated || closedRef.current) return;
      setCallDoc(updated);

      if (updated.status === 'rejected' || updated.status === 'ended' || updated.status === 'missed') {
        closedRef.current = true;
        cleanupMediaAndConnections();
        if (!endedCuePlayedRef.current) {
          endedCuePlayedRef.current = true;
          playCallCue('ended');
        }
        onCallEnded(updated.status, durationRef.current);
        return;
      }

      if (updated.transportMode === 'json-relay' && !isRelayRef.current) {
        startRelayLoop();
      }

      if (updated.status === 'accepted') {
        setMediaStatus(prev => (prev === 'connected' ? prev : isRelayRef.current ? 'relay' : 'connecting'));
        if (!fallbackTimerRef.current && !isRelayRef.current) {
          // Se P2P WebRTC não fechar conexão em 6s, alterna automaticamente para pacotes JSON via Firebase
          fallbackTimerRef.current = setTimeout(() => {
            if (!closedRef.current && !remoteStreamActive && !isRelayRef.current) {
              startRelayLoop();
              updateVideoCallSession(chatId, initialCall.id, { transportMode: 'json-relay' }).catch(() => {});
            }
          }, 6000);
        }

        // Caller aplica answerSdp
        if (isCaller && updated.answerSdp && pcRef.current && !remoteDescSetRef.current) {
          try {
            await pcRef.current.setRemoteDescription(
              new RTCSessionDescription({ type: 'answer', sdp: updated.answerSdp })
            );
            remoteDescSetRef.current = true;
            await flushPendingCandidates();
          } catch {
            startRelayLoop();
          }
        }
      }
    });

    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId, initialCall.id, isCaller]);

  // Assina candidatos ICE
  useEffect(() => {
    const unsub = subscribeToCallCandidates(chatId, initialCall.id, async candidate => {
      if (closedRef.current || candidate.senderId === activeUserId) return;
      if (seenCandidateIdsRef.current.has(candidate.id)) return;
      seenCandidateIdsRef.current.add(candidate.id);

      const init: RTCIceCandidateInit = {
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid,
        sdpMLineIndex: candidate.sdpMLineIndex,
      };
      if (pcRef.current && remoteDescSetRef.current) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(init));
        } catch {
          // Ignora candidato incompatível
        }
      } else {
        pendingIceRef.current.push(init);
      }
    });
    return () => unsub();
  }, [activeUserId, chatId, initialCall.id]);

  // Assina quadros JSON do outro usuário (relay Firebase)
  useEffect(() => {
    const unsub = subscribeToRemoteVideoFrames(
      chatId,
      initialCall.id,
      activeUserId,
      (packet: VideoFrameJsonPacketV1) => {
        if (closedRef.current) return;
        setRemoteFrameVideoOn(packet.videoEnabled);
        const url = framePacketToDataUrl(packet);
        if (url) {
          setRemoteFrameUrl(url);
          if (!connectedAtRef.current) connectedAtRef.current = Date.now();
          if (!remoteStreamActive) {
            setMediaStatus('relay');
          }
        } else {
          setRemoteFrameUrl(null);
        }
      }
    );
    return () => unsub();
  }, [activeUserId, chatId, initialCall.id, remoteStreamActive]);

  // Cleanup geral ao desmontar
  useEffect(() => {
    return () => {
      closedRef.current = true;
      cleanupMediaAndConnections();
      clearVideoFrameJsonPacket(chatId, initialCall.id).catch(() => {});
    };
  }, [chatId, cleanupMediaAndConnections, initialCall.id]);

  const handleAcceptCall = async () => {
    if (answeredRef.current) return;
    answeredRef.current = true;
    unlockCallAudio();
    stopCallRingtone();
    if (!connectedCuePlayedRef.current) {
      connectedCuePlayedRef.current = true;
      playCallCue('connected');
    }
    setMediaStatus('connecting');

    const stream = await startLocalMedia();
    if (callDoc.transportMode === 'json-relay' || typeof RTCPeerConnection === 'undefined') {
      await updateVideoCallSession(chatId, callDoc.id, {
        status: 'accepted',
        transportMode: 'json-relay',
        calleeAudioEnabled: Boolean(stream?.getAudioTracks().some(t => t.enabled)),
        calleeVideoEnabled: Boolean(stream?.getVideoTracks().some(t => t.enabled)),
      });
      startRelayLoop();
      return;
    }

    const pc = await ensurePeerConnection(stream);
    const answerSdp = await acceptCallHelperFallback(pc, callDoc.offerSdp);
    if (answerSdp) {
      remoteDescSetRef.current = true;
      await flushPendingCandidates();
      await updateVideoCallSession(chatId, callDoc.id, {
        status: 'accepted',
        answerSdp,
        calleeAudioEnabled: Boolean(stream?.getAudioTracks().some(t => t.enabled)),
        calleeVideoEnabled: Boolean(stream?.getVideoTracks().some(t => t.enabled)),
      });
    } else {
      await updateVideoCallSession(chatId, callDoc.id, {
        status: 'accepted',
        transportMode: 'json-relay',
        calleeAudioEnabled: Boolean(stream?.getAudioTracks().some(t => t.enabled)),
        calleeVideoEnabled: Boolean(stream?.getVideoTracks().some(t => t.enabled)),
      });
      startRelayLoop();
    }
  };

  const handleRejectOrHangup = async () => {
    if (closedRef.current) return;
    closedRef.current = true;
    const isIncomingRinging = !isCaller && callDoc.status === 'ringing';
    const nextStatus = isIncomingRinging ? 'rejected' : 'ended';
    cleanupMediaAndConnections();
    if (!endedCuePlayedRef.current) {
      endedCuePlayedRef.current = true;
      playCallCue('ended');
    }
    await endVideoCallSession(chatId, callDoc.id, nextStatus, nextStatus).catch(() => {});
    onCallEnded(nextStatus, durationRef.current);
  };

  const handleToggleRingtone = () => {
    unlockCallAudio();
    if (onToggleRingtoneMute) {
      onToggleRingtoneMute();
      return;
    }
    const next = !internalRingtoneMuted;
    setInternalRingtoneMuted(next);
    setCallRingtoneMuted(next);
  };

  const handleToggleMic = () => {
    const next = !micEnabled;
    setMicEnabled(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = next;
      });
    }
    updateVideoCallSession(
      chatId,
      callDoc.id,
      isCaller ? { callerAudioEnabled: next } : { calleeAudioEnabled: next }
    ).catch(() => {});
  };

  const handleToggleCam = () => {
    const next = !camEnabled;
    setCamEnabled(next);
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach(track => {
        track.enabled = next;
      });
    }
    updateVideoCallSession(
      chatId,
      callDoc.id,
      isCaller ? { callerVideoEnabled: next } : { calleeVideoEnabled: next }
    ).catch(() => {});
  };

  const handleSwitchToJsonRelay = async () => {
    startRelayLoop();
    await updateVideoCallSession(chatId, callDoc.id, { transportMode: 'json-relay' }).catch(() => {});
  };

  const statusLabel =
    mediaStatus === 'connected'
      ? `Conectado (WebRTC P2P) • ${formatCallDuration(durationSec)}`
      : mediaStatus === 'relay'
        ? `Pacotes JSON Firebase • ${formatCallDuration(durationSec)}`
        : callDoc.status === 'ringing'
          ? isCaller
            ? 'Chamando...'
            : 'Chamada de vídeo recebida'
          : 'Conectando chamada...';

  return (
    <div
      className="relative flex flex-col bg-slate-950 text-white border-b border-slate-800 shrink-0"
      data-testid="chat-video-call-panel"
    >
      {/* Barra superior da chamada */}
      <div className="px-3 py-2 flex items-center justify-between gap-2 bg-slate-900/95 border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              mediaStatus === 'connected' || mediaStatus === 'relay'
                ? 'bg-emerald-400 animate-pulse'
                : 'bg-amber-400 animate-pulse'
            }`}
          />
          <div className="min-w-0">
            <div className="text-[11px] font-bold truncate">{recipientName}</div>
            <div className="text-[10px] text-slate-300 truncate">{statusLabel}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {callDoc.status === 'ringing' && (
            <button
              type="button"
              onClick={handleToggleRingtone}
              aria-label={ringtoneMuted ? 'Ativar toque de chamada' : 'Silenciar toque de chamada'}
              title={ringtoneMuted ? 'Ativar toque de chamada' : 'Silenciar toque de chamada'}
              className={`p-1 rounded border transition-colors cursor-pointer ${
                ringtoneMuted
                  ? 'bg-rose-950/70 text-rose-200 border-rose-700/60 hover:bg-rose-900/70'
                  : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {ringtoneMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            </button>
          )}
          {isRelayActive ? (
            <span
              className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/30"
              title="Quadros enviados em pacotes JSON compactos via Firebase"
            >
              JSON #{frameSeqSent} {lastPacketBytes > 0 ? `• ${Math.round(lastPacketBytes / 1024)}KB` : ''}
            </span>
          ) : (
            <button
              type="button"
              onClick={handleSwitchToJsonRelay}
              className="text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-indigo-600 text-slate-200 border border-slate-700 flex items-center gap-1 cursor-pointer transition-colors"
              title="Ativar retransmissão em pacotes JSON de imagem pelo Firebase"
            >
              <Layers className="w-3 h-3" />
              <span>Usar JSON Firebase</span>
            </button>
          )}
        </div>
      </div>

      {/* Palco de vídeo */}
      <div className="relative h-52 sm:h-56 bg-slate-950 overflow-hidden flex items-center justify-center">
        {/* Vídeo remoto WebRTC */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`w-full h-full object-cover ${remoteStreamActive ? 'block' : 'hidden'}`}
        />

        {/* Quadro remoto via pacotes JSON Firebase */}
        {!remoteStreamActive && remoteFrameUrl && remoteFrameVideoOn && (
          <img
            src={remoteFrameUrl}
            alt={`Vídeo de ${recipientName}`}
            className="w-full h-full object-cover"
          />
        )}

        {/* Fallback quando ainda não há vídeo remoto */}
        {!remoteStreamActive && (!remoteFrameUrl || !remoteFrameVideoOn) && (
          <div className="flex flex-col items-center justify-center gap-2 p-4 text-center">
            <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center text-xl font-bold shadow-lg">
              {recipientAvatar}
            </div>
            <div className="text-xs font-semibold text-slate-200">{recipientName}</div>
            <div className="text-[10px] text-slate-400 flex items-center gap-1">
              <Wifi className="w-3 h-3" />
              <span>
                {callDoc.status === 'ringing' && !isCaller
                  ? 'Clique em Atender para entrar na chamada'
                  : callDoc.status === 'ringing' && isCaller
                    ? 'Aguardando resposta do participante...'
                    : remoteFrameVideoOn
                      ? 'Aguardando sinal de vídeo...'
                      : 'Câmera do participante desligada'}
              </span>
            </div>
          </div>
        )}

        {/* Pré-visualização local (PiP) */}
        <div className="absolute bottom-2 right-2 w-24 h-18 rounded-md overflow-hidden border border-slate-600 bg-slate-900 shadow-lg">
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`w-full h-full object-cover -scale-x-100 ${camEnabled ? 'block' : 'hidden'}`}
          />
          {!camEnabled && (
            <div className="w-full h-full flex flex-col items-center justify-center text-[9px] text-slate-300 bg-slate-800">
              <VideoOff className="w-4 h-4 mb-0.5" />
              <span>{currentUser.avatar || 'EU'}</span>
            </div>
          )}
        </div>

        {/* Canvas oculto para codificação de pacotes JSON de imagem */}
        <canvas ref={captureCanvasRef} className="hidden" aria-hidden="true" />
      </div>

      {/* Aviso de permissão/dispositivo */}
      {errorMsg && (
        <div className="px-3 py-1.5 bg-amber-950/80 border-t border-amber-700/60 text-amber-200 text-[10px] flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{errorMsg}</span>
        </div>
      )}

      {/* Barra de controles */}
      <div className="px-3 py-2.5 bg-slate-900 flex items-center justify-center gap-2.5">
        {!isCaller && callDoc.status === 'ringing' ? (
          <>
            <button
              type="button"
              onClick={handleAcceptCall}
              className="px-3.5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              aria-label="Atender chamada de vídeo"
            >
              <PhoneIncoming className="w-4 h-4" />
              <span>Atender</span>
            </button>
            <button
              type="button"
              onClick={handleRejectOrHangup}
              className="px-3.5 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              aria-label="Recusar chamada de vídeo"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Recusar</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={handleToggleMic}
              className={`p-2 rounded-full transition-colors cursor-pointer ${
                micEnabled
                  ? 'bg-slate-700 hover:bg-slate-600 text-white'
                  : 'bg-rose-600 hover:bg-rose-500 text-white'
              }`}
              aria-label={micEnabled ? 'Silenciar microfone' : 'Ativar microfone'}
              title={micEnabled ? 'Silenciar microfone' : 'Ativar microfone'}
            >
              {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleToggleCam}
              className={`p-2 rounded-full transition-colors cursor-pointer ${
                camEnabled
                  ? 'bg-slate-700 hover:bg-slate-600 text-white'
                  : 'bg-rose-600 hover:bg-rose-500 text-white'
              }`}
              aria-label={camEnabled ? 'Desligar câmera' : 'Ligar câmera'}
              title={camEnabled ? 'Desligar câmera' : 'Ligar câmera'}
            >
              {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleRejectOrHangup}
              className="px-3.5 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              aria-label="Encerrar chamada de vídeo"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Encerrar</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
