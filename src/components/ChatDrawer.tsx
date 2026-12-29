import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Search,
  Users,
  AlertCircle,
  ChevronLeft,
  ShieldCheck,
  Video,
  PhoneIncoming,
  PhoneOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { UserSession, DirectChat, ChatMessage, VideoCallSession } from '../types';
import {
  auth,
  fetchUserChatsFromFirestore,
  subscribeToUserChats,
  subscribeToChatMessages,
  sendChatMessageToFirestore,
  createOrGetDirectChat,
  fetchUsersFromFirestore,
  saveSpamIncidentToFirestore,
} from '../firebase';
import {
  createVideoCallSession,
  endVideoCallSession,
  subscribeToChatCalls,
} from '../services/videoCallService';
import { formatCallDuration } from '../utils/videoCallProtocol';
import {
  isCallRingtoneMuted,
  playCallCue,
  setCallRingtoneMuted,
  startCallRingtone,
  stopCallRingtone,
  unlockCallAudio,
} from '../utils/callRingtone';
import { ChatVideoCallPanel } from './ChatVideoCallPanel';
import { evaluateClientSpam, recordClientSpamSuccess } from '../extensions/antiSpamExtension';

interface ChatDrawerProps {
  currentUser: UserSession | null;
  isOpen: boolean;
  onClose: () => void;
  targetUserForNewChat?: UserSession | null;
  onClearTargetUser?: () => void;
}

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  currentUser,
  isOpen,
  onClose,
  targetUserForNewChat,
  onClearTargetUser,
}) => {
  const [chats, setChats] = useState<DirectChat[]>([]);
  const [activeChat, setActiveChat] = useState<DirectChat | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessageText, setNewMessageText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // User Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [allRegisteredUsers, setAllRegisteredUsers] = useState<UserSession[]>([]);

  // Mobile pane toggle ('list' | 'thread') so <640px doesn't squeeze sidebar + thread
  const [mobilePane, setMobilePane] = useState<'list' | 'thread'>('list');

  // Video call state (WebRTC P2P + Firebase JSON frame relay)
  const [activeCall, setActiveCall] = useState<VideoCallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<VideoCallSession | null>(null);
  const [isStartingCall, setIsStartingCall] = useState(false);
  const [ringtoneMuted, setRingtoneMuted] = useState<boolean>(() => isCallRingtoneMuted());

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeUserId = auth.currentUser?.uid || currentUser?.id || '';

  // Reset chat state when authenticated user changes
  useEffect(() => {
    setActiveChat(null);
    setMessages([]);
    setChats([]);
    setChatError(null);
    setMobilePane('list');
    setActiveCall(null);
    setIncomingCall(null);
  }, [currentUser?.id]);

  // 1. Load user chats from Firestore
  useEffect(() => {
    if (!currentUser || !auth.currentUser || !isOpen) return;

    let isMounted = true;
    const uid = auth.currentUser.uid;
    setChatError(null);

    fetchUserChatsFromFirestore(uid)
      .then(userChats => {
        if (!isMounted) return;
        setChats(userChats);
        if (userChats.length > 0 && !activeChat && !targetUserForNewChat) {
          setActiveChat(userChats[0]);
        }
      })
      .catch(console.warn);

    const unsubChats = subscribeToUserChats(
      uid,
      updated => {
        if (isMounted) {
          setChats(updated);
        }
      },
      () => {
        if (isMounted) {
          setChatError('Não foi possível sincronizar suas conversas agora.');
        }
      }
    );

    // Also load registered users for the search bar
    fetchUsersFromFirestore()
      .then(usersList => {
        if (!isMounted) return;
        setAllRegisteredUsers(usersList.filter(u => u.id !== uid));
      })
      .catch(console.warn);

    return () => {
      isMounted = false;
      unsubChats();
    };
  }, [currentUser?.id, isOpen]);

  // 2. If targetUserForNewChat is passed, create or select that chat
  useEffect(() => {
    if (!currentUser || !auth.currentUser || !targetUserForNewChat || !isOpen) return;

    setChatError(null);
    createOrGetDirectChat(currentUser, targetUserForNewChat)
      .then(chat => {
        setActiveChat(chat);
        setMobilePane('thread');
        onClearTargetUser?.();
      })
      .catch(err => {
        console.warn('Could not open direct chat:', err);
        setChatError('Não foi possível abrir a conversa com este usuário.');
      });
  }, [currentUser, targetUserForNewChat, isOpen]);

  // 3. Subscribe to active chat messages in real time
  useEffect(() => {
    if (!activeChat || !currentUser || !auth.currentUser || !isOpen) {
      setMessages([]);
      return;
    }

    let isMounted = true;
    const unsubMessages = subscribeToChatMessages(
      activeChat.id,
      updatedMsgs => {
        if (isMounted) {
          setMessages(updatedMsgs);
          setChatError(null);
          scrollToBottom();
        }
      },
      () => {
        if (isMounted) {
          setChatError('Permissão insuficiente ou falha ao carregar mensagens desta conversa.');
        }
      }
    );

    return () => {
      isMounted = false;
      unsubMessages();
    };
  }, [activeChat?.id, currentUser?.id, isOpen]);

  // 4. Subscribe to video calls in the active chat (incoming ringing / active session)
  useEffect(() => {
    if (!activeChat || !currentUser || !auth.currentUser || !isOpen) {
      setIncomingCall(null);
      return;
    }

    const uid = auth.currentUser.uid;
    const unsubCalls = subscribeToChatCalls(
      activeChat.id,
      calls => {
        const ringingForMe = calls.find(
          c => c.status === 'ringing' && c.calleeId === uid
        );
        const acceptedMine = calls.find(
          c => c.status === 'accepted' && (c.callerId === uid || c.calleeId === uid)
        );
        if (ringingForMe && (!activeCall || activeCall.id !== ringingForMe.id)) {
          setIncomingCall(ringingForMe);
        } else {
          setIncomingCall(null);
        }
        if (acceptedMine && !activeCall) {
          setActiveCall(acceptedMine);
        }
      },
      () => {
        // Silencioso caso não haja chamadas ainda ou permissão pendente
      }
    );

    return () => unsubCalls();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChat?.id, currentUser?.id, isOpen, activeCall?.id]);

  // 5. Tocar som de chamada recebida enquanto houver convite pendente visível no banner
  useEffect(() => {
    const shouldRingBanner = Boolean(isOpen && incomingCall && !activeCall && !ringtoneMuted);
    if (shouldRingBanner) {
      startCallRingtone('incoming');
      return () => {
        stopCallRingtone();
      };
    }
    if (!activeCall) {
      stopCallRingtone();
    }
    return undefined;
  }, [isOpen, incomingCall?.id, activeCall, ringtoneMuted]);

  const scrollToBottom = () => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat || !currentUser || !newMessageText.trim()) return;
    if (!auth.currentUser) {
      setChatError('Faça login com sua conta Google para enviar mensagens.');
      return;
    }

    const text = newMessageText.trim();
    const actorKey = auth.currentUser.uid || currentUser.id;
    const spamCheck = evaluateClientSpam({
      content: text,
      context: 'chat_message',
      actorKey,
      userRole: currentUser.role,
    });
    if (spamCheck.blocked) {
      setChatError(spamCheck.reason);
      saveSpamIncidentToFirestore({
        context: 'chat_message',
        code: spamCheck.code,
        score: spamCheck.score,
        threshold: spamCheck.threshold,
        reason: spamCheck.reason,
        matchedDomains: spamCheck.matchedDomains,
        matchedKeywords: spamCheck.matchedKeywords,
        externalLinkCount: spamCheck.externalLinkCount,
        actorName: currentUser.username,
        targetSlug: `chat:${activeChat.id}`,
        excerpt: text.slice(0, 240),
      }).catch(() => {});
      return;
    }

    setNewMessageText('');
    setIsSending(true);
    setChatError(null);

    try {
      await sendChatMessageToFirestore(activeChat.id, {
        chatId: activeChat.id,
        senderId: auth.currentUser.uid,
        senderUsername: currentUser.username,
        senderTag: currentUser.userTag || '',
        senderAvatar: currentUser.avatar,
        senderRole: currentUser.role,
        text,
        read: false,
      });
      recordClientSpamSuccess(actorKey, 'chat_message', text);
      scrollToBottom();
    } catch {
      setNewMessageText(text);
      setChatError('Não foi possível enviar a mensagem. Tente novamente em instantes.');
    } finally {
      setIsSending(false);
    }
  };

  const handleStartChatWith = async (targetUser: UserSession) => {
    if (!currentUser || !auth.currentUser) {
      setChatError('Faça login com sua conta Google para iniciar uma conversa.');
      return;
    }
    setChatError(null);
    try {
      const chat = await createOrGetDirectChat(currentUser, targetUser);
      setActiveChat(chat);
      setMobilePane('thread');
      setSearchQuery('');
    } catch {
      setChatError('Não foi possível iniciar a conversa com este usuário.');
    }
  };

  const postCallHistoryMessage = async (chatId: string, text: string) => {
    if (!currentUser || !auth.currentUser) return;
    try {
      await sendChatMessageToFirestore(chatId, {
        chatId,
        senderId: auth.currentUser.uid,
        senderUsername: currentUser.username,
        senderTag: currentUser.userTag || '',
        senderAvatar: currentUser.avatar,
        senderRole: currentUser.role,
        text,
        read: false,
      });
    } catch {
      // Registro textual no chat é auxiliar e não deve interromper a chamada
    }
  };

  const handleStartVideoCall = async () => {
    if (!activeChat || !currentUser || !auth.currentUser) {
      setChatError('Faça login com sua conta Google para iniciar uma chamada de vídeo.');
      return;
    }
    const otherId = activeChat.participants.find(id => id !== activeUserId) || '';
    if (!otherId) {
      setChatError('Selecione uma conversa com outro usuário para iniciar a chamada de vídeo.');
      return;
    }
    unlockCallAudio();
    setIsStartingCall(true);
    setChatError(null);
    try {
      const recipient = getRecipientInfo(activeChat);
      const session = await createVideoCallSession({
        chatId: activeChat.id,
        callerUsername: currentUser.username,
        callerAvatar: currentUser.avatar,
        callerTag: currentUser.userTag || '',
        calleeId: otherId,
        calleeUsername: recipient.name,
        transportMode: 'hybrid',
        callerAudioEnabled: true,
        callerVideoEnabled: true,
      });
      setActiveCall(session);
      setIncomingCall(null);
      setMobilePane('thread');
      postCallHistoryMessage(activeChat.id, 'Chamada de vídeo iniciada.');
    } catch {
      setChatError('Não foi possível iniciar a chamada de vídeo agora.');
    } finally {
      setIsStartingCall(false);
    }
  };

  const handleAcceptIncomingCall = () => {
    if (!incomingCall) return;
    unlockCallAudio();
    stopCallRingtone();
    setActiveCall(incomingCall);
    setIncomingCall(null);
    setMobilePane('thread');
  };

  const handleRejectIncomingCall = async () => {
    if (!incomingCall || !activeChat) return;
    const callToReject = incomingCall;
    stopCallRingtone();
    playCallCue('ended');
    setIncomingCall(null);
    await endVideoCallSession(activeChat.id, callToReject.id, 'rejected', 'rejected').catch(() => {});
    postCallHistoryMessage(activeChat.id, 'Chamada de vídeo recusada.');
  };

  const handleToggleRingtoneMute = () => {
    unlockCallAudio();
    const next = !ringtoneMuted;
    setRingtoneMuted(next);
    setCallRingtoneMuted(next);
  };

  const handleVideoCallEnded = (reason: string, durationSec: number) => {
    const chatId = activeCall?.chatId || activeChat?.id;
    setActiveCall(null);
    setIncomingCall(null);
    if (chatId) {
      const msg =
        reason === 'rejected'
          ? 'Chamada de vídeo recusada.'
          : durationSec > 0
            ? `Chamada de vídeo encerrada (${formatCallDuration(durationSec)}).`
            : 'Chamada de vídeo encerrada.';
      postCallHistoryMessage(chatId, msg);
    }
  };

  if (!isOpen) return null;

  // Filter users in search
  const searchResults = searchQuery.trim()
    ? allRegisteredUsers.filter(u => {
        const q = searchQuery.toLowerCase();
        return (
          u.username.toLowerCase().includes(q) ||
          (u.userTag && u.userTag.toLowerCase().includes(q)) ||
          (u.email && u.email.toLowerCase().includes(q))
        );
      })
    : [];

  const getRecipientInfo = (chat: DirectChat) => {
    if (!currentUser) return { name: 'Usuário', avatar: 'U', tag: '' };
    const otherId = chat.participants.find(id => id !== activeUserId) || chat.participants[0];
    const name = chat.participantNames?.[otherId] || 'Usuário';
    const avatar = chat.participantAvatars?.[otherId] || 'U';
    const tag = chat.participantTags?.[otherId] || '';
    return { name, avatar, tag };
  };

  return (
    <div
      className={`fixed inset-2 sm:inset-auto sm:bottom-4 sm:right-4 z-50 w-auto sm:w-[560px] h-[calc(100dvh-1rem)] ${
        activeCall ? 'sm:h-[650px]' : 'sm:h-[580px]'
      } sm:max-h-[calc(100dvh-2rem)] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden animate-slide-up`}
    >
      {/* Chat Window Header */}
      <div className="bg-slate-900 text-white p-3 sm:p-3.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center font-bold text-xs text-white shadow-xs shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold leading-tight flex items-center gap-1.5 truncate">
              <span className="truncate">Chat Comunitário em Tempo Real</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            </div>
            <div className="text-[10px] text-slate-400 leading-tight truncate flex items-center gap-1.5">
              <span className="truncate">Sincronizado no Firebase Firestore • Mensagens instantâneas</span>
              <span className="inline-flex items-center gap-0.5 text-emerald-300 font-semibold shrink-0" title="Proteção Anti-Spam ativa neste chat">
                <ShieldCheck className="w-3 h-3" />
                Anti-Spam
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar chat"
          className="p-2 sm:p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Body */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Sidebar: Conversations & User Search */}
        <div
          className={`${
            mobilePane === 'list' ? 'flex' : 'hidden sm:flex'
          } w-full sm:w-56 border-r border-slate-200 dark:border-slate-800 flex-col bg-slate-50/60 dark:bg-slate-900/60 shrink-0 min-h-0`}
        >
          {/* User Search Input */}
          <div className="p-2 border-b border-slate-200 dark:border-slate-800">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 sm:left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar usuário..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-8 sm:pl-7 pr-2 py-2 sm:py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-sm sm:text-[11px] text-slate-800 dark:text-slate-100 outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* User Search Results or Active Chats */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {searchQuery.trim() ? (
              <div className="p-1.5 space-y-1">
                <div className="text-[10px] uppercase font-bold text-slate-400 px-1 py-0.5">
                  Resultados da Busca ({searchResults.length})
                </div>
                {searchResults.length === 0 ? (
                  <div className="text-[11px] text-slate-400 p-2 text-center">Nenhum usuário encontrado</div>
                ) : (
                  searchResults.map(u => (
                    <button
                      key={u.id}
                      onClick={() => handleStartChatWith(u)}
                      className="w-full text-left p-1.5 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/60 transition-colors flex items-center gap-2 cursor-pointer"
                    >
                      <div className="w-6 h-6 rounded-full bg-indigo-500 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                        {u.avatar || u.username.substring(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1 text-xs">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 truncate flex items-center gap-1">
                          <span>{u.username}</span>
                          <span className="font-mono text-purple-600 text-[10px]">{u.userTag || ''}</span>
                        </div>
                        <div className="text-[9px] text-slate-400 truncate capitalize">{u.role}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : (
              chats.map(chat => {
                const recipient = getRecipientInfo(chat);
                const isSelected = activeChat?.id === chat.id;

                return (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => {
                      setActiveChat(chat);
                      setMobilePane('thread');
                    }}
                    className={`w-full text-left p-3 sm:p-2.5 transition-colors flex items-center gap-2.5 cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-l-2 border-indigo-600'
                        : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                      {recipient.avatar}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {recipient.name}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {chat.lastMessage || 'Conversa iniciada'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}

            {chats.length === 0 && !searchQuery.trim() && (
              <div className="p-4 text-center text-slate-400 text-xs space-y-2">
                <Users className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-700" />
                <p>Nenhuma conversa ativa.</p>
                <p className="text-[10px] text-slate-400">Busque um usuário registrado pelo campo acima para iniciar.</p>
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Active Chat Messages Thread */}
        <div
          className={`${
            mobilePane === 'thread' ? 'flex' : 'hidden sm:flex'
          } flex-1 flex-col bg-white dark:bg-slate-900 min-w-0 min-h-0`}
        >
          {chatError && (
            <div className="mx-3 mt-2 px-3 py-2 rounded-md bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-[11px] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{chatError}</span>
              </div>
              <button
                type="button"
                onClick={() => setChatError(null)}
                className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-100 shrink-0 cursor-pointer"
                aria-label="Fechar aviso"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          {activeChat ? (
            <>
              {/* Active Chat Header */}
              <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/50 dark:bg-slate-900/50 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobilePane('list')}
                    className="sm:hidden inline-flex items-center gap-0.5 px-2 py-1.5 min-h-[36px] rounded-md text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 cursor-pointer shrink-0"
                    aria-label="Voltar para lista de conversas"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Conversas</span>
                  </button>
                  <div className="w-7 h-7 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {getRecipientInfo(activeChat).avatar}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 dark:text-slate-100 text-xs truncate">
                      {getRecipientInfo(activeChat).name}
                    </div>
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      <span className="truncate">Conexão ativa no Firestore</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleStartVideoCall}
                  disabled={isStartingCall || Boolean(activeCall)}
                  aria-label="Iniciar chamada de vídeo"
                  title="Iniciar chamada de vídeo (WebRTC P2P com retransmissão em pacotes JSON pelo Firebase)"
                  className="px-2.5 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline sm:inline">Vídeo</span>
                </button>
              </div>

              {/* Aviso de chamada recebida */}
              {incomingCall && !activeCall && (
                <div className="mx-3 mt-2 p-2.5 rounded-lg bg-emerald-600 text-white flex items-center justify-between gap-2 shadow-md shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <PhoneIncoming className="w-4 h-4 shrink-0 animate-bounce" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold truncate">
                        Chamada de vídeo de {incomingCall.callerUsername}
                      </div>
                      <div className="text-[10px] text-emerald-100 truncate">
                        WebRTC P2P / Pacotes JSON Firebase
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleToggleRingtoneMute}
                      aria-label={ringtoneMuted ? 'Ativar toque de chamada' : 'Silenciar toque de chamada'}
                      title={ringtoneMuted ? 'Ativar toque de chamada' : 'Silenciar toque de chamada'}
                      className="p-1 rounded bg-emerald-700/80 hover:bg-emerald-800 text-white cursor-pointer"
                    >
                      {ringtoneMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={handleAcceptIncomingCall}
                      className="px-2.5 py-1 rounded bg-white text-emerald-700 hover:bg-emerald-50 text-[11px] font-bold cursor-pointer"
                    >
                      Atender
                    </button>
                    <button
                      type="button"
                      onClick={handleRejectIncomingCall}
                      aria-label="Recusar chamada"
                      className="p-1 rounded bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Painel ativo de chamada de vídeo */}
              {activeCall && activeCall.chatId === activeChat.id && currentUser && (
                <ChatVideoCallPanel
                  chatId={activeChat.id}
                  call={activeCall}
                  currentUser={currentUser}
                  activeUserId={activeUserId}
                  recipientName={getRecipientInfo(activeChat).name}
                  recipientAvatar={getRecipientInfo(activeChat).avatar}
                  ringtoneMuted={ringtoneMuted}
                  onToggleRingtoneMute={handleToggleRingtoneMute}
                  onCallEnded={handleVideoCallEnded}
                />
              )}

              {/* Message List */}
              <div className="flex-1 p-3 overflow-y-auto space-y-2.5 text-xs">
                {messages.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 text-xs">
                    Inicie a conversa digitando uma mensagem abaixo.
                  </div>
                ) : (
                  messages.map(msg => {
                    const isMe = msg.senderId === activeUserId;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-0.5 px-1">
                          <span>{msg.senderUsername}</span>
                          {msg.senderTag && <span className="font-mono text-purple-600">{msg.senderTag}</span>}
                          <span>•</span>
                          <span>{new Date(msg.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <div
                          className={`max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                            isMe
                              ? 'bg-indigo-600 text-white rounded-br-none shadow-xs'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-none border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input Bar */}
              <form onSubmit={handleSendMessage} className="p-2 border-t border-slate-200 dark:border-slate-800 flex gap-2 shrink-0">
                <input
                  type="text"
                  placeholder="Digite sua mensagem..."
                  value={newMessageText}
                  onChange={e => setNewMessageText(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 sm:py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-sm sm:text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={isSending || !newMessageText.trim()}
                  className="px-3.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400 text-xs space-y-2">
              <MessageSquare className="w-10 h-10 text-slate-300 dark:text-slate-700" />
              <div className="font-semibold text-slate-600 dark:text-slate-300">Nenhuma conversa selecionada</div>
              <p className="text-[11px] max-w-xs">
                Selecione uma conversa ao lado ou busque um usuário registrado na barra de pesquisa para iniciar um chat
                instantâneo.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
