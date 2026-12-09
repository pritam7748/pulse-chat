import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CircleDot, MessageCircle, Phone, Settings } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CallOverlay } from './components/CallOverlay';
import { CallsTab } from './components/CallsTab';
import { ChatRoom } from './components/ChatRoom';
import { ChatsTab } from './components/ChatsTab';
import { ServerSetupScreen } from './components/ServerSetupScreen';
import { SettingsTab } from './components/SettingsTab';
import { StatusTab } from './components/StatusTab';
import { VerifyPhoneScreen } from './components/VerifyPhoneScreen';
import { APP_CONFIG, isAdminUsername } from './config';
import {
  ensureCallNotificationPermission,
  notifyIncomingCallInBackground,
} from './services/callNotifications';
import {
  approvePhoneVerification,
  createRingingCallLog,
  deleteMessageForEveryone,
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

  // WebRTC call state
  const [callSession, setCallSession] = useState<ActiveCallSession | null>(
    null,
  );
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const callSessionRef = useRef<ActiveCallSession | null>(null);
  const activeCallLogIdRef = useRef<string | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const disconnectGraceRef = useRef<number | null>(null);

  useEffect(() => {
    callSessionRef.current = callSession;
  }, [callSession]);

  const sb = getSupabaseClient(serverConfig);
  const isAdmin = myProfile ? isAdminUsername(myProfile.username) : false;

  // Restore saved username session on startup
  useEffect(() => {
    const savedUser = loadSavedUsername();
    if (!sb || !savedUser || myProfile) return;
    void fetchProfile(sb, savedUser).then((p) => {
      if (p) setMyProfile(p);
      else clearCurrentUsername();
    });
  }, [sb, myProfile]);

  useEffect(() => {
    if (myProfile) {
      void ensureCallNotificationPermission();
    }
  }, [myProfile]);

  const loadAllData = useCallback(async () => {
    if (!sb || !myProfile) return;
    try {
      const [msgs, stats, logs] = await Promise.all([
        fetchMessagesForUser(sb, myProfile.username),
        fetchActiveStatuses(sb),
        fetchCallLogs(sb, myProfile.username),
      ]);
      setMessages(msgs);
      setStatuses(stats);
      setCallLogs(logs);

      if (isAdminUsername(myProfile.username)) {
        const allProfs = await fetchAllProfiles(sb, myProfile.username);
        setProfiles(allProfs);
      } else {
        const contactProfs = await fetchChatContactsProfiles(
          sb,
          myProfile.username,
          msgs,
          logs,
        );
        setProfiles(contactProfs);
      }
    } catch {
      // Ignore transient refresh errors
    }
  }, [sb, myProfile]);

  useEffect(() => {
    if (!sb || !myProfile) return;
    void loadAllData();
    void touchPresence(sb, myProfile.username);
    const presenceTimer = window.setInterval(() => {
      void touchPresence(sb, myProfile.username);
    }, 35_000);
    return () => window.clearInterval(presenceTimer);
  }, [sb, myProfile, loadAllData]);

  // Refresh data when resuming from background/minimized
  useEffect(() => {
    const onResume = () => {
      if (!document.hidden && sb && myProfile) {
        void loadAllData();
      }
    };
    document.addEventListener('visibilitychange', onResume);

    let capHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive && sb && myProfile) {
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
  }, [sb, myProfile, loadAllData]);

  // Realtime DB subscriptions
  useEffect(() => {
    if (!sb || !myProfile) return;

    const channel = sb
      .channel(`pulse_db_${myProfile.username}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const msg = payload.new as ChatMessage;
            if (
              msg.sender_username === myProfile.username ||
              msg.receiver_username === myProfile.username
            ) {
              setMessages((prev) =>
                prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
              );
              if (msg.receiver_username === myProfile.username) {
                playMessageSound();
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
                if (activePeer?.username === msg.sender_username) {
                  void markConversationRead(
                    sb,
                    myProfile.username,
                    msg.sender_username,
                  );
                }
              }
            }
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as ChatMessage;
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
            if (oldRow?.username === myProfile.username) {
              clearCurrentUsername();
              setMyProfile(null);
              setActivePeer(null);
              setAuthError('Your registration was rejected by the admin.');
              return;
            }
          }
          if (isAdminUsername(myProfile.username)) {
            void fetchAllProfiles(sb, myProfile.username).then(setProfiles);
          }
          void fetchProfile(sb, myProfile.username).then((p) => {
            if (p) setMyProfile(p);
          });
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'call_logs' },
        () => {
          void fetchCallLogs(sb, myProfile.username).then(setCallLogs);
        },
      )
      .subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  }, [sb, myProfile, activePeer?.username]);

  const cleanupCall = useCallback(() => {
    stopRingtone();
    if (disconnectGraceRef.current !== null) {
      window.clearTimeout(disconnectGraceRef.current);
      disconnectGraceRef.current = null;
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
  }, [sb]);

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
      if (!sb || !myProfile) return null;
      const pc = new RTCPeerConnection({
        iceServers: getIceServers(serverConfig),
        iceCandidatePoolSize: 4,
      });

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          void sendCallSignal(sb, peerUsername, {
            type: 'ice',
            callId,
            from: myProfile.username,
            fromDisplayName: myProfile.display_name,
            to: peerUsername,
            callType,
            candidate: e.candidate.toJSON(),
          });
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
        stopRingtone();
        setCallSession((prev) =>
          prev
            ? {
                ...prev,
                phase: 'connected',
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
        } else if (state === 'disconnected') {
          if (disconnectGraceRef.current === null) {
            disconnectGraceRef.current = window.setTimeout(() => {
              if (
                pcRef.current?.connectionState === 'disconnected' ||
                pcRef.current?.connectionState === 'failed'
              ) {
                cleanupCall();
              }
            }, 7000);
          }
        } else if (state === 'failed' || state === 'closed') {
          cleanupCall();
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (
          pc.iceConnectionState === 'connected' ||
          pc.iceConnectionState === 'completed'
        ) {
          markConnected();
        } else if (pc.iceConnectionState === 'failed') {
          pc.restartIce();
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [sb, myProfile, serverConfig, cleanupCall],
  );

  // Incoming WebRTC signaling listener
  useEffect(() => {
    if (!sb || !myProfile) return;

    const channel = subscribeIncomingSignals(
      sb,
      myProfile.username,
      (signal: CallSignalPayload) => {
        const current = callSessionRef.current;

        if (signal.type === 'invite') {
          if (current) {
            void sendCallSignal(sb, signal.from, {
              type: 'reject',
              callId: signal.callId,
              from: myProfile.username,
              fromDisplayName: myProfile.display_name,
              to: signal.from,
              callType: signal.callType,
            });
            return;
          }
          activeCallLogIdRef.current = signal.callLogId ?? null;
          startRingtone(true);
          void notifyIncomingCallInBackground(
            signal.fromDisplayName,
            signal.from,
            signal.callType,
          );
          setCallSession({
            callId: signal.callId,
            peerUsername: signal.from,
            peerDisplayName: signal.fromDisplayName,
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
                prev ? { ...prev, phase: 'connecting' } : null,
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
                from: myProfile.username,
                fromDisplayName: myProfile.display_name,
                to: current.peerUsername,
                callType: current.callType,
                sdp: offer,
              });
            } catch {
              cleanupCall();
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
                from: myProfile.username,
                fromDisplayName: myProfile.display_name,
                to: current.peerUsername,
                callType: current.callType,
                sdp: answer,
              });
            } catch {
              cleanupCall();
            }
          })();
          return;
        }

        if (signal.type === 'answer' && signal.sdp && pcRef.current) {
          const answerSdp = signal.sdp;
          void (async () => {
            if (!pcRef.current) return;
            await pcRef.current.setRemoteDescription(
              new RTCSessionDescription(answerSdp),
            );
            await flushPendingIce(pcRef.current);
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
  }, [sb, myProfile, createPeerConnection, flushPendingIce, cleanupCall]);

  const handleStartCall = async (peer: UserProfile, callType: CallType) => {
    if (!sb || !myProfile || callSession) return;
    if (peer.username === myProfile.username) return;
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
      callType,
      phase: 'outgoing',
      startedAt: null,
    });
    await sendCallSignal(sb, peer.username, {
      type: 'invite',
      callId,
      callLogId: logId,
      from: myProfile.username,
      fromDisplayName: myProfile.display_name,
      to: peer.username,
      callType,
    });
  };

  const handleAcceptCall = async () => {
    if (!sb || !myProfile || !callSession) return;
    stopRingtone();
    try {
      setCallSession((prev) =>
        prev ? { ...prev, phase: 'connecting' } : null,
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
    } catch {
      cleanupCall();
    }
  };

  const handleRejectCall = async () => {
    if (!sb || !myProfile || !callSession) return;
    await sendCallSignal(sb, callSession.peerUsername, {
      type: 'reject',
      callId: callSession.callId,
      from: myProfile.username,
      fromDisplayName: myProfile.display_name,
      to: callSession.peerUsername,
      callType: callSession.callType,
    });
    await updateCallLogStatus(sb, activeCallLogIdRef.current, 'rejected', 0);
    cleanupCall();
  };

  const handleEndCall = async () => {
    if (!sb || !myProfile || !callSession) return;
    const durationSec = callSession.startedAt
      ? Math.round((Date.now() - callSession.startedAt) / 1000)
      : 0;
    await sendCallSignal(sb, callSession.peerUsername, {
      type: 'end',
      callId: callSession.callId,
      from: myProfile.username,
      fromDisplayName: myProfile.display_name,
      to: callSession.peerUsername,
      callType: callSession.callType,
    });
    await updateCallLogStatus(
      sb,
      activeCallLogIdRef.current,
      durationSec > 0 ? 'ended' : 'missed',
      durationSec,
    );
    cleanupCall();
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
          setMyProfile(null);
          setActivePeer(null);
        }}
      />
    );
  }

  const activeConversationMessages = activePeer
    ? messages.filter(
        (m) =>
          (m.sender_username === myProfile.username &&
            m.receiver_username === activePeer.username) ||
          (m.sender_username === activePeer.username &&
            m.receiver_username === myProfile.username),
      )
    : [];

  // Privacy: non-admins only see statuses from themselves, their chat contacts, or admin
  const visibleStatuses = isAdmin
    ? statuses
    : statuses.filter(
        (s) =>
          s.username === myProfile.username ||
          isAdminUsername(s.username) ||
          profiles.some((p) => p.username === s.username),
      );

  return (
    <div className="min-h-full bg-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-emerald-900 text-white px-4 py-3 safe-top shadow-sm">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="./logo.jpg"
              alt="PulseChat"
              className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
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
        </div>
      </header>

      {/* Main Tab Area */}
      <main className="flex-1 max-w-lg w-full mx-auto px-4 pt-4 pb-24">
        {activeTab === 'chats' && (
          <ChatsTab
            myUsername={myProfile.username}
            isAdmin={isAdmin}
            profiles={profiles}
            messages={messages}
            onOpenChat={(peer) => {
              setActivePeer(peer);
              void markConversationRead(sb, myProfile.username, peer.username);
            }}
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
            statuses={visibleStatuses}
            onPostTextStatus={async (textContent, bgColor) => {
              await postStatus(sb, {
                username: myProfile.username,
                displayName: myProfile.display_name,
                kind: 'text',
                textContent,
                bgColor,
              });
              void fetchActiveStatuses(sb).then(setStatuses);
            }}
            onPostMediaStatus={async (file, caption) => {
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
              setMyProfile(null);
              setActivePeer(null);
            }}
          />
        )}
      </main>

      {/* Active 1-to-1 Chat Room */}
      {activePeer && (
        <ChatRoom
          myUsername={myProfile.username}
          peer={activePeer}
          messages={activeConversationMessages}
          onBack={() => setActivePeer(null)}
          onSendText={async (body) => {
            const created = await sendMessage(sb, {
              sender: myProfile.username,
              receiver: activePeer.username,
              kind: 'text',
              body,
            });
            setMessages((prev) =>
              prev.some((m) => m.id === created.id) ? prev : [...prev, created],
            );
          }}
          onSendMedia={async (file, caption) => {
            const { url, kind } = await uploadMediaFile(
              sb,
              'chat',
              myProfile.username,
              file,
            );
            const created = await sendMessage(sb, {
              sender: myProfile.username,
              receiver: activePeer.username,
              kind,
              body: caption,
              mediaUrl: url,
            });
            setMessages((prev) =>
              prev.some((m) => m.id === created.id) ? prev : [...prev, created],
            );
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
