import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CircleDot, Download, MessageCircle, Phone, Settings } from 'lucide-react';
import { Avatar } from './components/Avatar';
import { AuthScreen } from './components/AuthScreen';
import { CallOverlay } from './components/CallOverlay';
import { CallsTab } from './components/CallsTab';
import { ChatRoom, type ContactSharePayload, type ReplyTarget } from './components/ChatRoom';
import { ChatsTab } from './components/ChatsTab';
import { ServerSetupScreen } from './components/ServerSetupScreen';
import { SettingsTab } from './components/SettingsTab';
import { StatusTab } from './components/StatusTab';
import { VerifyPhoneScreen } from './components/VerifyPhoneScreen';
import { APP_CONFIG, isAdminUsername } from './config';
import {
  startAndroidBackgroundSync,
  stopAndroidBackgroundSync,
} from './services/backgroundSync';
import {
  ensureCallNotificationPermission,
  notifyIncomingCallInBackground,
  notifyNewMessageInBackground,
} from './services/callNotifications';
import {
  approvePhoneVerification,
  createRingingCallLog,
  deleteMessageForEveryone,
  deleteMessageForMe,
  deleteStatus,
  fetchActiveStatuses,
  fetchAllProfiles,
  fetchCallLogs,
  fetchChatContactsProfiles,
  fetchMessagesForUser,
  fetchProfile,
  findExactUserForChat,
  markConversationRead,
  markStatusViewed,
  postStatus,
  registerAccount,
  rejectUserRegistration,
  sendMessage,
  signInAccount,
  touchPresence,
  updateCallLogStatus,
  updateMyProfile,
  uploadMediaFile,
  uploadProfileAvatar,
} from './services/chatApi';
import {
  clearCurrentUsername,
  getSupabaseClient,
  loadSavedUsername,
  loadServerConfig,
  saveCurrentUsername,
  saveServerConfig,
} from './services/supabaseClient';
import {
  describeMediaError,
  getIceServers,
  releaseOutboundChannel,
  requestCallMediaStream,
  sendCallSignal,
  subscribeIncomingSignals,
  type CallSignalPayload,
} from './services/webrtc';
import type {
  ActiveCallSession,
  CallLogEntry,
  CallType,
  ChatMessage,
  ServerConfig,
  StatusPost,
  UserProfile,
} from './types';
import {
  blockUsername,
  loadBlockedUsers,
  unblockUsername,
} from './utils/blockedUsers';
import { decodeChatMessage } from './utils/messageCodec';
import { playMessageSound, startRingtone, stopRingtone } from './utils/sound';

type MainTab = 'chats' | 'status' | 'calls' | 'settings';

export function App() {
  const [serverConfig, setServerConfig] = useState<ServerConfig | null>(() =>
    loadServerConfig(),
  );
  const [editingServer, setEditingServer] = useState(false);

  const [myProfile, setMyProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MainTab>('chats');
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [statuses, setStatuses] = useState<StatusPost[]>([]);
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>([]);
  const [activePeer, setActivePeer] = useState<UserProfile | null>(null);
  const [typingPeers, setTypingPeers] = useState<
    Record<string, 'typing' | 'recording'>
  >({});
  const [blockedUsers, setBlockedUsers] = useState<string[]>([]);

  // WebRTC call state
  const [callSession, setCallSession] = useState<ActiveCallSession | null>(
    null,
  );
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [callError, setCallError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const callSessionRef = useRef<ActiveCallSession | null>(null);
  const activeCallLogIdRef = useRef<string | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const disconnectGraceRef = useRef<number | null>(null);
  const connectingTimeoutRef = useRef<number | null>(null);
  const typingTimersRef = useRef<Record<string, number>>({});
  const blockedUsersRef = useRef<string[]>(blockedUsers);
  blockedUsersRef.current = blockedUsers;
  const myProfileRef = useRef<UserProfile | null>(myProfile);
  myProfileRef.current = myProfile;
  const activePeerRef = useRef<UserProfile | null>(activePeer);
  activePeerRef.current = activePeer;
  const activeTabRef = useRef<MainTab>(activeTab);
  activeTabRef.current = activeTab;
  const profilesRef = useRef<UserProfile[]>(profiles);
  profilesRef.current = profiles;
  const serverConfigRef = useRef<ServerConfig | null>(serverConfig);
  serverConfigRef.current = serverConfig;

  useEffect(() => {
    callSessionRef.current = callSession;
  }, [callSession]);

  const sb = getSupabaseClient(serverConfig);
  const myUsername = myProfile?.username ?? null;
  const isAdmin = myUsername ? isAdminUsername(myUsername) : false;

  // Restore saved username session on startup
  useEffect(() => {
    const savedUser = loadSavedUsername();
    if (!sb || !savedUser || myUsername) return;
    void fetchProfile(sb, savedUser).then((p) => {
      if (p) setMyProfile(p);
      else clearCurrentUsername();
    });
  }, [sb, myUsername]);

  useEffect(() => {
    if (myUsername) {
      void ensureCallNotificationPermission();
      setBlockedUsers(loadBlockedUsers(myUsername));
    } else {
      setBlockedUsers([]);
    }
  }, [myUsername]);

  useEffect(() => {
    if (!myUsername || !serverConfig) return;
    const isVerified =
      !APP_CONFIG.requirePhoneVerification ||
      Boolean(myProfile?.phone_verified) ||
      isAdmin;
    if (isVerified) {
      void startAndroidBackgroundSync(
        myUsername,
        serverConfig.supabaseUrl,
        serverConfig.supabaseAnonKey,
      );
    }
  }, [
    myUsername,
    myProfile?.phone_verified,
    isAdmin,
    serverConfig?.supabaseUrl,
    serverConfig?.supabaseAnonKey,
  ]);

  const loadAllData = useCallback(async () => {
    if (!sb || !myUsername) return;
    try {
      const [msgs, stats, logs] = await Promise.all([
        fetchMessagesForUser(sb, myUsername),
        fetchActiveStatuses(sb),
        fetchCallLogs(sb, myUsername),
      ]);
      setMessages(msgs);
      setStatuses(stats);
      setCallLogs(logs);

      if (isAdminUsername(myUsername)) {
        const allProfs = await fetchAllProfiles(sb, myUsername);
        setProfiles(allProfs);
      } else {
        const contactProfs = await fetchChatContactsProfiles(
          sb,
          myUsername,
          msgs,
          logs,
        );
        setProfiles(contactProfs);
      }
    } catch {
      // Ignore transient refresh errors
    }
  }, [sb, myUsername]);

  useEffect(() => {
    if (!sb || !myUsername) return;
    void loadAllData();
    void touchPresence(sb, myUsername);
    const presenceTimer = window.setInterval(() => {
      void touchPresence(sb, myUsername);
    }, 35_000);
    return () => window.clearInterval(presenceTimer);
  }, [sb, myUsername, loadAllData]);

  // Refresh data when resuming from background/minimized
  useEffect(() => {
    const onResume = () => {
      if (!document.hidden && sb && myUsername) {
        void loadAllData();
      }
    };
    document.addEventListener('visibilitychange', onResume);

    let capHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive && sb && myUsername) {
          void loadAllData();
        }
      }).then((h) => {
        capHandle = h;
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', onResume);
      if (capHandle) void capHandle.remove();
    };
  }, [sb, myUsername, loadAllData]);

  // Android back button + browser swipe-back returns smoothly from ChatRoom to Home
  useEffect(() => {
    const onPopState = () => {
      if (activePeerRef.current) {
        setActivePeer(null);
      }
    };
    window.addEventListener('popstate', onPopState);

    let backHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('backButton', () => {
        if (activePeerRef.current) {
          window.dispatchEvent(new CustomEvent('pulsechat:back'));
          return;
        }
        if (activeTabRef.current !== 'chats') {
          setActiveTab('chats');
          return;
        }
        void CapacitorApp.exitApp();
      }).then((h) => {
        backHandle = h;
      });
    }

    return () => {
      window.removeEventListener('popstate', onPopState);
      if (backHandle) void backHandle.remove();
    };
  }, []);

  const openChatRoom = useCallback(
    (peer: UserProfile) => {
      setActivePeer(peer);
      if (
        typeof window !== 'undefined' &&
        (window.history.state as { pulseChatRoom?: string } | null)
          ?.pulseChatRoom !== peer.username
      ) {
        window.history.pushState({ pulseChatRoom: peer.username }, '');
      }
      if (sb && myProfileRef.current) {
        void markConversationRead(sb, myProfileRef.current.username, peer.username);
      }
    },
    [sb],
  );

  const closeChatRoom = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      (window.history.state as { pulseChatRoom?: string } | null)
        ?.pulseChatRoom
    ) {
      window.history.back();
      return;
    }
    setActivePeer(null);
  }, []);

  // Realtime DB subscriptions (never tear down on presence heartbeats)
  useEffect(() => {
    if (!sb || !myUsername) return;

    const channel = sb
      .channel(`pulse_db_${myUsername}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const msg = decodeChatMessage(payload.new as ChatMessage);
            if (
              msg.sender_username === myUsername ||
              msg.receiver_username === myUsername
            ) {
              setMessages((prev) =>
                prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
              );
              if (msg.receiver_username === myUsername && !msg.deleted_for_everyone) {
                if (blockedUsersRef.current.includes(msg.sender_username)) {
                  return;
                }
                setTypingPeers((prev) => {
                  if (!(msg.sender_username in prev)) return prev;
                  const copy = { ...prev };
                  delete copy[msg.sender_username];
                  return copy;
                });
                playMessageSound();
                if (
                  document.hidden ||
                  activePeerRef.current?.username !== msg.sender_username
                ) {
                  void notifyNewMessageInBackground(
                    msg.sender_username,
                    msg.kind,
                    msg.body,
                    msg.file_name,
                  );
                }
                const peerName = msg.sender_username;
                setProfiles((prev) => {
                  if (prev.some((p) => p.username === peerName)) return prev;
                  void fetchProfile(sb, peerName).then((p) => {
                    if (p) {
                      setProfiles((curr) =>
                        curr.some((x) => x.username === p.username)
                          ? curr
                          : [p, ...curr],
                      );
                    }
                  });
                  return prev;
                });
                if (activePeerRef.current?.username === msg.sender_username) {
                  void markConversationRead(
                    sb,
                    myUsername,
                    msg.sender_username,
                  );
                }
              }
            }
          } else if (payload.eventType === 'UPDATE') {
            const updated = decodeChatMessage(payload.new as ChatMessage);
            if ((updated.deleted_for ?? []).includes(myUsername)) {
              setMessages((prev) => prev.filter((m) => m.id !== updated.id));
              return;
            }
            setMessages((prev) =>
              prev.map((m) => (m.id === updated.id ? updated : m)),
            );
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'statuses' },
        () => {
          void fetchActiveStatuses(sb).then(setStatuses);
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { username?: string };
            if (oldRow?.username === myUsername) {
              clearCurrentUsername();
              void stopAndroidBackgroundSync();
              setMyProfile(null);
              setActivePeer(null);
              setAuthError('Your registration was rejected by the admin.');
              return;
            }
          }
          if (isAdminUsername(myUsername)) {
            void fetchAllProfiles(sb, myUsername).then(setProfiles);
          }
          void fetchProfile(sb, myUsername).then((p) => {
            if (p) setMyProfile(p);
          });
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'call_logs' },
        () => {
          void fetchCallLogs(sb, myUsername).then(setCallLogs);
        },
      )
      .subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  }, [sb, myUsername]);

  const cleanupCall = useCallback(
    (errorMessage?: string) => {
      stopRingtone();
      if (disconnectGraceRef.current !== null) {
        window.clearTimeout(disconnectGraceRef.current);
        disconnectGraceRef.current = null;
      }
      if (connectingTimeoutRef.current !== null) {
        window.clearTimeout(connectingTimeoutRef.current);
        connectingTimeoutRef.current = null;
      }
      const current = callSessionRef.current;
      if (sb && current) {
        releaseOutboundChannel(sb, current.peerUsername);
      }
      if (pcRef.current) {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.close();
        pcRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      remoteStreamRef.current = null;
      pendingIceRef.current = [];
      activeCallLogIdRef.current = null;
      setLocalStream(null);
      setRemoteStream(null);
      setCallSession(null);
      setMicMuted(false);
      setCameraOff(false);
      if (errorMessage) {
        setCallError(errorMessage);
      }
    },
    [sb],
  );

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    while (pendingIceRef.current.length > 0) {
      const cand = pendingIceRef.current.shift();
      if (!cand) continue;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore stale candidate
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerUsername: string, callId: string, callType: CallType) => {
      const profile = myProfileRef.current;
      if (!sb || !profile) return null;
      const pc = new RTCPeerConnection({
        iceServers: getIceServers(serverConfigRef.current),
        iceCandidatePoolSize: 4,
      });

      if (connectingTimeoutRef.current !== null) {
        window.clearTimeout(connectingTimeoutRef.current);
      }
      connectingTimeoutRef.current = window.setTimeout(() => {
        if (callSessionRef.current?.phase === 'connecting') {
          cleanupCall(
            'Call connection timed out. Disable Brave Shields or add a free TURN server in Settings -> Call Relay.',
          );
        }
      }, 25_000);

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          void sendCallSignal(sb, peerUsername, {
            type: 'ice',
            callId,
            from: profile.username,
            fromDisplayName: profile.display_name,
            to: peerUsername,
            callType,
            candidate: e.candidate.toJSON(),
          }).catch(() => {});
        }
      };

      pc.ontrack = (e) => {
        const incomingStream = e.streams[0];
        if (incomingStream) {
          remoteStreamRef.current = incomingStream;
          setRemoteStream(incomingStream);
        } else {
          if (!remoteStreamRef.current) {
            remoteStreamRef.current = new MediaStream();
          }
          remoteStreamRef.current.addTrack(e.track);
          setRemoteStream(new MediaStream(remoteStreamRef.current.getTracks()));
        }
      };

      const markConnected = () => {
        if (disconnectGraceRef.current !== null) {
          window.clearTimeout(disconnectGraceRef.current);
          disconnectGraceRef.current = null;
        }
        if (connectingTimeoutRef.current !== null) {
          window.clearTimeout(connectingTimeoutRef.current);
          connectingTimeoutRef.current = null;
        }
        stopRingtone();
        setCallSession((prev) =>
          prev
            ? {
                ...prev,
                phase: 'connected',
                iceStage: undefined,
                startedAt: prev.startedAt ?? Date.now(),
              }
            : null,
        );
        if (activeCallLogIdRef.current) {
          void updateCallLogStatus(sb, activeCallLogIdRef.current, 'answered');
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          markConnected();
        } else if (state === 'disconnected' || state === 'failed') {
          setCallSession((prev) =>
            prev
              ? { ...prev, iceStage: state === 'failed' ? 'Retrying...' : 'Reconnecting...' }
              : null,
          );
          if (state === 'failed') {
            try {
              pc.restartIce();
            } catch {
              // Ignore
            }
          }
          if (disconnectGraceRef.current === null) {
            disconnectGraceRef.current = window.setTimeout(() => {
              if (
                pcRef.current?.connectionState === 'disconnected' ||
                pcRef.current?.connectionState === 'failed'
              ) {
                cleanupCall(
                  'Network blocked direct P2P call. Disable Brave Shields or add free TURN in Settings -> Call Relay.',
                );
              }
            }, 7000);
          }
        } else if (state === 'closed') {
          cleanupCall();
        }
      };

      pc.oniceconnectionstatechange = () => {
        const ice = pc.iceConnectionState;
        if (ice === 'checking') {
          setCallSession((prev) =>
            prev ? { ...prev, iceStage: 'Checking network...' } : null,
          );
        } else if (ice === 'connected' || ice === 'completed') {
          markConnected();
        } else if (ice === 'failed') {
          setCallSession((prev) =>
            prev ? { ...prev, iceStage: 'Retrying route...' } : null,
          );
          try {
            pc.restartIce();
          } catch {
            // Ignore
          }
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [sb, cleanupCall],
  );

  // Incoming WebRTC signaling listener (bound strictly to username string)
  useEffect(() => {
    if (!sb || !myUsername) return;

    const channel = subscribeIncomingSignals(
      sb,
      myUsername,
      (signal: CallSignalPayload) => {
        const profile = myProfileRef.current;
        if (!profile) return;
        const current = callSessionRef.current;

        if (signal.type === 'typing') {
          const from = signal.from;
          if (blockedUsersRef.current.includes(from)) return;
          const st = signal.typingState ?? 'idle';
          if (typingTimersRef.current[from]) {
            window.clearTimeout(typingTimersRef.current[from]);
            delete typingTimersRef.current[from];
          }
          if (st === 'idle') {
            setTypingPeers((prev) => {
              if (!(from in prev)) return prev;
              const copy = { ...prev };
              delete copy[from];
              return copy;
            });
          } else {
            setTypingPeers((prev) => ({ ...prev, [from]: st }));
            typingTimersRef.current[from] = window.setTimeout(() => {
              setTypingPeers((prev) => {
                const copy = { ...prev };
                delete copy[from];
                return copy;
              });
            }, 3500);
          }
          return;
        }

        if (signal.type === 'invite') {
          if (current || blockedUsersRef.current.includes(signal.from)) {
            void sendCallSignal(sb, signal.from, {
              type: 'reject',
              callId: signal.callId,
              from: profile.username,
              fromDisplayName: profile.display_name,
              to: signal.from,
              callType: signal.callType,
            }).catch(() => {});
            return;
          }
          setCallError(null);
          activeCallLogIdRef.current = signal.callLogId ?? null;
          startRingtone(true);
          void notifyIncomingCallInBackground(
            signal.fromDisplayName,
            signal.from,
            signal.callType,
          );
          const callerProfile = profilesRef.current.find(
            (p) => p.username === signal.from,
          );
          setCallSession({
            callId: signal.callId,
            peerUsername: signal.from,
            peerDisplayName: signal.fromDisplayName,
            peerAvatarUrl: callerProfile?.avatar_url,
            callType: signal.callType,
            phase: 'incoming',
            startedAt: null,
          });
          return;
        }

        if (!current || current.callId !== signal.callId) return;

        if (signal.type === 'accept') {
          void (async () => {
            try {
              stopRingtone();
              setCallSession((prev) =>
                prev
                  ? { ...prev, phase: 'connecting', iceStage: 'Starting media...' }
                  : null,
              );
              const stream = await requestCallMediaStream(
                current.callType,
                'user',
              );
              localStreamRef.current = stream;
              setLocalStream(stream);

              const pc = createPeerConnection(
                current.peerUsername,
                current.callId,
                current.callType,
              );
              if (!pc) return;
              stream.getTracks().forEach((track) => pc.addTrack(track, stream));

              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              await sendCallSignal(sb, current.peerUsername, {
                type: 'offer',
                callId: current.callId,
                from: profile.username,
                fromDisplayName: profile.display_name,
                to: current.peerUsername,
                callType: current.callType,
                sdp: offer,
              });
            } catch (err) {
              cleanupCall(describeMediaError(err));
            }
          })();
          return;
        }

        if (signal.type === 'offer' && signal.sdp) {
          void (async () => {
            try {
              let pc = pcRef.current;
              if (!pc) {
                pc = createPeerConnection(
                  current.peerUsername,
                  current.callId,
                  current.callType,
                );
              }
              if (!pc) return;
              await pc.setRemoteDescription(
                new RTCSessionDescription(signal.sdp!),
              );
              await flushPendingIce(pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await sendCallSignal(sb, current.peerUsername, {
                type: 'answer',
                callId: current.callId,
                from: profile.username,
                fromDisplayName: profile.display_name,
                to: current.peerUsername,
                callType: current.callType,
                sdp: answer,
              });
            } catch (err) {
              cleanupCall(describeMediaError(err));
            }
          })();
          return;
        }

        if (signal.type === 'answer' && signal.sdp && pcRef.current) {
          const answerSdp = signal.sdp;
          void (async () => {
            try {
              if (!pcRef.current) return;
              await pcRef.current.setRemoteDescription(
                new RTCSessionDescription(answerSdp),
              );
              await flushPendingIce(pcRef.current);
            } catch (err) {
              cleanupCall(describeMediaError(err));
            }
          })();
          return;
        }

        if (signal.type === 'ice' && signal.candidate) {
          if (pcRef.current?.remoteDescription) {
            void pcRef.current
              .addIceCandidate(new RTCIceCandidate(signal.candidate))
              .catch(() => {});
          } else {
            pendingIceRef.current.push(signal.candidate);
          }
          return;
        }

        if (signal.type === 'reject' || signal.type === 'end') {
          cleanupCall();
        }
      },
    );

    return () => {
      void sb.removeChannel(channel);
    };
  }, [sb, myUsername, createPeerConnection, flushPendingIce, cleanupCall]);

  const handleStartCall = async (peer: UserProfile, callType: CallType) => {
    if (!sb || !myProfile || callSession) return;
    if (peer.username === myProfile.username) return;
    setCallError(null);
    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const logId = await createRingingCallLog(sb, {
      caller: myProfile.username,
      callee: peer.username,
      callType,
    });
    activeCallLogIdRef.current = logId;
    startRingtone(false);
    setCallSession({
      callId,
      peerUsername: peer.username,
      peerDisplayName: peer.display_name,
      peerAvatarUrl: peer.avatar_url,
      callType,
      phase: 'outgoing',
      startedAt: null,
    });
    try {
      await sendCallSignal(sb, peer.username, {
        type: 'invite',
        callId,
        callLogId: logId,
        from: myProfile.username,
        fromDisplayName: myProfile.display_name,
        to: peer.username,
        callType,
      });
    } catch (err) {
      cleanupCall(
        err instanceof Error ? err.message : 'Could not reach peer to ring.',
      );
    }
  };

  const handleAcceptCall = async () => {
    if (!sb || !myProfile || !callSession) return;
    stopRingtone();
    setCallError(null);
    try {
      setCallSession((prev) =>
        prev
          ? { ...prev, phase: 'connecting', iceStage: 'Starting media...' }
          : null,
      );
      const stream = await requestCallMediaStream(callSession.callType, 'user');
      localStreamRef.current = stream;
      setLocalStream(stream);

      const pc = createPeerConnection(
        callSession.peerUsername,
        callSession.callId,
        callSession.callType,
      );
      if (!pc) return;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await sendCallSignal(sb, callSession.peerUsername, {
        type: 'accept',
        callId: callSession.callId,
        from: myProfile.username,
        fromDisplayName: myProfile.display_name,
        to: callSession.peerUsername,
        callType: callSession.callType,
      });
    } catch (err) {
      cleanupCall(describeMediaError(err));
    }
  };

  const handleRejectCall = async () => {
    if (!sb || !myProfile || !callSession) return;
    const peer = callSession.peerUsername;
    const callId = callSession.callId;
    const callType = callSession.callType;
    const logId = activeCallLogIdRef.current;
    cleanupCall();
    await sendCallSignal(sb, peer, {
      type: 'reject',
      callId,
      from: myProfile.username,
      fromDisplayName: myProfile.display_name,
      to: peer,
      callType,
    }).catch(() => {});
    await updateCallLogStatus(sb, logId, 'rejected', 0).catch(() => {});
  };

  const handleEndCall = async () => {
    if (!sb || !myProfile || !callSession) return;
    const peer = callSession.peerUsername;
    const callId = callSession.callId;
    const callType = callSession.callType;
    const logId = activeCallLogIdRef.current;
    const durationSec = callSession.startedAt
      ? Math.round((Date.now() - callSession.startedAt) / 1000)
      : 0;
    cleanupCall();
    await sendCallSignal(sb, peer, {
      type: 'end',
      callId,
      from: myProfile.username,
      fromDisplayName: myProfile.display_name,
      to: peer,
      callType,
    }).catch(() => {});
    await updateCallLogStatus(
      sb,
      logId,
      durationSec > 0 ? 'ended' : 'missed',
      durationSec,
    ).catch(() => {});
  };

  const handleToggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !micMuted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMicMuted(next);
  };

  const handleToggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !cameraOff;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCameraOff(next);
  };

  const handleFlipCamera = async () => {
    if (!callSession || callSession.callType !== 'video') return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await requestCallMediaStream('video', nextFacing);
      const newVideoTrack = newStream.getVideoTracks()[0];
      const oldStream = localStreamRef.current;
      if (newVideoTrack && pcRef.current && oldStream) {
        const sender = pcRef.current
          .getSenders()
          .find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(newVideoTrack);
        oldStream.getVideoTracks().forEach((t) => {
          t.stop();
          oldStream.removeTrack(t);
        });
        oldStream.addTrack(newVideoTrack);
        newStream.getAudioTracks().forEach((t) => t.stop());
        setFacingMode(nextFacing);
        setLocalStream(new MediaStream(oldStream.getTracks()));
      }
    } catch {
      // Ignore on single-camera devices
    }
  };

  // Screen 1: Server Config
  if (!serverConfig || editingServer) {
    return (
      <ServerSetupScreen
        initialConfig={serverConfig}
        onSaveConfig={(cfg) => {
          saveServerConfig(cfg);
          setServerConfig(cfg);
          setEditingServer(false);
        }}
        onCancel={serverConfig ? () => setEditingServer(false) : undefined}
      />
    );
  }

  // Screen 2: Username Sign In / Register
  if (!myProfile || !sb) {
    return (
      <AuthScreen
        loading={authLoading}
        error={authError}
        onOpenServerConfig={() => setEditingServer(true)}
        onRegister={async (input) => {
          if (!sb) return;
          setAuthLoading(true);
          setAuthError(null);
          try {
            const profile = await registerAccount(sb, input);
            saveCurrentUsername(profile.username);
            setMyProfile(profile);
          } catch (err) {
            setAuthError(
              err instanceof Error ? err.message : 'Registration failed.',
            );
          } finally {
            setAuthLoading(false);
          }
        }}
        onSignIn={async (input) => {
          if (!sb) return;
          setAuthLoading(true);
          setAuthError(null);
          try {
            const profile = await signInAccount(sb, input);
            saveCurrentUsername(profile.username);
            setMyProfile(profile);
          } catch (err) {
            setAuthError(
              err instanceof Error ? err.message : 'Sign in failed.',
            );
          } finally {
            setAuthLoading(false);
          }
        }}
      />
    );
  }

  // Screen 3: Reverse Phone Verification Gate
  if (
    APP_CONFIG.requirePhoneVerification &&
    !myProfile.phone_verified &&
    !isAdmin
  ) {
    return (
      <VerifyPhoneScreen
        profile={myProfile}
        onCheckStatus={async () => {
          const fresh = await fetchProfile(sb, myProfile.username);
          if (fresh) {
            setMyProfile(fresh);
          } else {
            clearCurrentUsername();
            setMyProfile(null);
            setAuthError('Your registration was rejected by the admin.');
          }
        }}
        onSignOut={() => {
          clearCurrentUsername();
          void stopAndroidBackgroundSync();
          setMyProfile(null);
          setActivePeer(null);
        }}
      />
    );
  }

  const resolvedActivePeer = activePeer
    ? (profiles.find((p) => p.username === activePeer.username) ?? activePeer)
    : null;

  const activeConversationMessages = resolvedActivePeer
    ? messages.filter(
        (m) =>
          (m.sender_username === myProfile.username &&
            m.receiver_username === resolvedActivePeer.username) ||
          (m.sender_username === resolvedActivePeer.username &&
            m.receiver_username === myProfile.username),
      )
    : [];

  // Status Privacy: owner always sees own; blocked users hidden; 'everyone' visible to all; 'contacts' visible to contacts
  const visibleStatuses = statuses.filter((s) => {
    if (s.username === myProfile.username) return true;
    if (blockedUsers.includes(s.username)) return false;
    if (s.privacy === 'everyone') return true;
    return profiles.some((p) => p.username === s.username);
  });

  return (
    <div className="min-h-full bg-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-emerald-900 text-white px-4 py-3 safe-top shadow-sm">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar
              name={myProfile.display_name}
              src={myProfile.avatar_url}
              size="sm"
            />
            <div className="min-w-0">
              <h1 className="text-base font-bold truncate">
                PulseChat {isAdmin ? '· Admin' : ''}
              </h1>
              <p className="text-[11px] text-emerald-200 truncate">
                @{myProfile.username} · {myProfile.display_name}
              </p>
            </div>
          </div>
          {!Capacitor.isNativePlatform() && (
            <a
              href={APP_CONFIG.apkDownloadUrl}
              download="PulseChat.apk"
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 shrink-0 shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Get APK</span>
            </a>
          )}
        </div>
      </header>

      {/* Main Tab Area */}
      <main className="flex-1 max-w-lg w-full mx-auto px-4 pt-4 pb-24">
        {callError && (
          <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start justify-between gap-2">
            <span>{callError}</span>
            <button
              type="button"
              onClick={() => setCallError(null)}
              className="font-bold text-rose-600 hover:text-rose-900 shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {activeTab === 'chats' && (
          <ChatsTab
            myUsername={myProfile.username}
            isAdmin={isAdmin}
            profiles={profiles}
            messages={messages}
            onOpenChat={(peer) => openChatRoom(peer)}
            onLookupExactUser={async (username) => {
              const found = await findExactUserForChat(
                sb,
                username,
                myProfile.username,
              );
              if (found) {
                setProfiles((prev) =>
                  prev.some((p) => p.username === found.username)
                    ? prev
                    : [found, ...prev],
                );
              }
              return found;
            }}
          />
        )}

        {activeTab === 'status' && (
          <StatusTab
            myProfile={myProfile}
            profiles={profiles}
            statuses={visibleStatuses}
            onPostTextStatus={async (textContent, bgColor, privacy) => {
              await postStatus(sb, {
                username: myProfile.username,
                displayName: myProfile.display_name,
                kind: 'text',
                textContent,
                bgColor,
                privacy,
              });
              void fetchActiveStatuses(sb).then(setStatuses);
            }}
            onPostMediaStatus={async (file, caption, privacy) => {
              const { url, kind } = await uploadMediaFile(
                sb,
                'status',
                myProfile.username,
                file,
              );
              await postStatus(sb, {
                username: myProfile.username,
                displayName: myProfile.display_name,
                kind,
                mediaUrl: url,
                caption,
                privacy,
              });
              void fetchActiveStatuses(sb).then(setStatuses);
            }}
            onMarkViewed={(status) => {
              void markStatusViewed(sb, status, myProfile.username);
            }}
            onDeleteStatus={(id) => {
              void deleteStatus(sb, id).then(() =>
                setStatuses((prev) => prev.filter((s) => s.id !== id)),
              );
            }}
          />
        )}

        {activeTab === 'calls' && (
          <CallsTab
            myUsername={myProfile.username}
            profiles={profiles}
            callLogs={callLogs}
            onStartCall={(peer, callType) =>
              void handleStartCall(peer, callType)
            }
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            profile={myProfile}
            serverConfig={serverConfig}
            pendingVerifications={profiles.filter((p) => !p.phone_verified)}
            blockedUsernames={blockedUsers}
            onUnblockUser={(username) =>
              setBlockedUsers(unblockUsername(myProfile.username, username))
            }
            onApproveVerification={async (username) => {
              await approvePhoneVerification(sb, username);
              setProfiles((prev) =>
                prev.map((p) =>
                  p.username === username ? { ...p, phone_verified: true } : p,
                ),
              );
            }}
            onRejectVerification={async (username) => {
              await rejectUserRegistration(sb, username);
              setProfiles((prev) =>
                prev.filter((p) => p.username !== username),
              );
            }}
            onUploadAvatar={async (file) => {
              const url = await uploadProfileAvatar(sb, myProfile.username, file);
              setMyProfile((prev) =>
                prev ? { ...prev, avatar_url: url } : prev,
              );
            }}
            onSaveProfile={async (patch) => {
              await updateMyProfile(sb, myProfile.username, patch);
              setMyProfile((prev) => (prev ? { ...prev, ...patch } : prev));
            }}
            onSaveTurn={(turn) => {
              const nextCfg = { ...serverConfig, ...turn };
              saveServerConfig(nextCfg);
              setServerConfig(nextCfg);
            }}
            onOpenServerConfig={() => setEditingServer(true)}
            onSignOut={() => {
              clearCurrentUsername();
              void stopAndroidBackgroundSync();
              setMyProfile(null);
              setActivePeer(null);
            }}
          />
        )}
      </main>

      {/* Active 1-to-1 Chat Room */}
      {resolvedActivePeer && (
        <ChatRoom
          myUsername={myProfile.username}
          peer={resolvedActivePeer}
          knownProfiles={profiles}
          messages={activeConversationMessages}
          peerActivity={typingPeers[resolvedActivePeer.username] ?? null}
          isBlocked={blockedUsers.includes(resolvedActivePeer.username)}
          onToggleBlock={() => {
            const target = resolvedActivePeer.username;
            setBlockedUsers(
              blockedUsers.includes(target)
                ? unblockUsername(myProfile.username, target)
                : blockUsername(myProfile.username, target),
            );
          }}
          onBack={closeChatRoom}
          onTypingChange={(state) => {
            void sendCallSignal(sb, resolvedActivePeer.username, {
              type: 'typing',
              callId: 'typing',
              from: myProfile.username,
              fromDisplayName: myProfile.display_name,
              to: resolvedActivePeer.username,
              callType: 'audio',
              typingState: state,
            }).catch(() => {});
          }}
          onSendText={async (body, replyTo?: ReplyTarget | null) => {
            const created = await sendMessage(sb, {
              sender: myProfile.username,
              receiver: resolvedActivePeer.username,
              kind: 'text',
              body,
              replyToId: replyTo?.id ?? null,
              replySender: replyTo?.senderUsername,
              replyPreview: replyTo?.preview,
            });
            setMessages((prev) =>
              prev.some((m) => m.id === created.id) ? prev : [...prev, created],
            );
          }}
          onSendMedia={async (file, caption, replyTo?: ReplyTarget | null) => {
            const { url, kind, fileName, fileSize } = await uploadMediaFile(
              sb,
              'chat',
              myProfile.username,
              file,
              true,
            );
            const created = await sendMessage(sb, {
              sender: myProfile.username,
              receiver: resolvedActivePeer.username,
              kind,
              body: caption,
              mediaUrl: url,
              fileName,
              fileSize,
              replyToId: replyTo?.id ?? null,
              replySender: replyTo?.senderUsername,
              replyPreview: replyTo?.preview,
            });
            setMessages((prev) =>
              prev.some((m) => m.id === created.id) ? prev : [...prev, created],
            );
          }}
          onSendVoice={async (file, durationSec, replyTo?: ReplyTarget | null) => {
            const { url, fileName, fileSize } = await uploadMediaFile(
              sb,
              'chat',
              myProfile.username,
              file,
              true,
            );
            const created = await sendMessage(sb, {
              sender: myProfile.username,
              receiver: resolvedActivePeer.username,
              kind: 'audio',
              mediaUrl: url,
              fileName,
              fileSize,
              audioDuration: durationSec,
              replyToId: replyTo?.id ?? null,
              replySender: replyTo?.senderUsername,
              replyPreview: replyTo?.preview,
            });
            setMessages((prev) =>
              prev.some((m) => m.id === created.id) ? prev : [...prev, created],
            );
          }}
          onSendContact={async (
            contact: ContactSharePayload,
            replyTo?: ReplyTarget | null,
          ) => {
            const created = await sendMessage(sb, {
              sender: myProfile.username,
              receiver: resolvedActivePeer.username,
              kind: 'contact',
              contactName: contact.name,
              contactPhone: contact.phone,
              contactUsername: contact.username,
              replyToId: replyTo?.id ?? null,
              replySender: replyTo?.senderUsername,
              replyPreview: replyTo?.preview,
            });
            setMessages((prev) =>
              prev.some((m) => m.id === created.id) ? prev : [...prev, created],
            );
          }}
          onOpenContactChat={async (username) => {
            const target =
              profiles.find((p) => p.username === username) ??
              (await findExactUserForChat(sb, username, myProfile.username));
            if (target) {
              setProfiles((prev) =>
                prev.some((p) => p.username === target.username)
                  ? prev
                  : [target, ...prev],
              );
              openChatRoom(target);
            }
          }}
          onDeleteForMe={async (messageId) => {
            await deleteMessageForMe(sb, myProfile.username, messageId);
            setMessages((prev) => prev.filter((m) => m.id !== messageId));
          }}
          onDeleteForEveryone={async (messageId) => {
            await deleteMessageForEveryone(sb, messageId);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      deleted_for_everyone: true,
                      kind: 'text',
                      body: '',
                      media_url: '',
                    }
                  : m,
              ),
            );
          }}
          onStartCall={(peer, callType) =>
            void handleStartCall(peer, callType)
          }
        />
      )}

      {/* Fullscreen Audio / Video Call Overlay */}
      {callSession && (
        <CallOverlay
          session={callSession}
          localStream={localStream}
          remoteStream={remoteStream}
          muted={micMuted}
          cameraOff={cameraOff}
          onAccept={() => void handleAcceptCall()}
          onReject={() => void handleRejectCall()}
          onEnd={() => void handleEndCall()}
          onToggleMute={handleToggleMute}
          onToggleCamera={handleToggleCamera}
          onFlipCamera={() => void handleFlipCamera()}
        />
      )}

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 safe-bottom">
        <div className="max-w-lg mx-auto grid grid-cols-4 h-16">
          {(
            [
              ['chats', 'Chats', MessageCircle],
              ['status', 'Status', CircleDot],
              ['calls', 'Calls', Phone],
              ['settings', 'Settings', Settings],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  active ? 'text-emerald-700' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : ''}`} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
