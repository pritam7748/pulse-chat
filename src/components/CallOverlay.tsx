import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
} from 'lucide-react';
import type { ActiveCallSession } from '../types';

interface CallOverlayProps {
  session: ActiveCallSession;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
  onAccept: () => void;
  onReject: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
}

function formatCallTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const sec = String(totalSec % 60).padStart(2, '0');
  return `${min}:${sec}`;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  session,
  localStream,
  remoteStream,
  muted,
  cameraOff,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onToggleCamera,
  onFlipCamera,
}) => {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [fillScreen, setFillScreen] = useState(false);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      void remoteVideoRef.current.play().catch(() => {});
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      void remoteAudioRef.current.play().catch(() => {});
    }
  }, [remoteStream]);

  useEffect(() => {
    if (session.phase !== 'connected' || !session.startedAt) {
      setElapsedMs(0);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - (session.startedAt ?? Date.now()));
    }, 500);
    return () => window.clearInterval(id);
  }, [session.phase, session.startedAt]);

  const statusText =
    session.phase === 'incoming'
      ? `Incoming ${session.callType === 'video' ? 'Video' : 'Audio'} Call...`
      : session.phase === 'outgoing'
        ? 'Ringing...'
        : session.phase === 'connecting'
          ? session.iceStage
            ? `Connecting (${session.iceStage})`
            : 'Connecting...'
          : session.iceStage
            ? `${formatCallTimer(elapsedMs)} · ${session.iceStage}`
            : formatCallTimer(elapsedMs);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col justify-between safe-top safe-bottom">
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* Remote Video Background (when Video Call connected) */}
      {session.callType === 'video' && remoteStream && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`absolute inset-0 w-full h-full bg-black ${
            fillScreen ? 'object-cover' : 'object-contain'
          }`}
        />
      )}

      {/* Local PiP Video */}
      {session.callType === 'video' && localStream && !cameraOff && (
        <video
          ref={localVideoRef}
          autoPlay
          muted
          playsInline
          className="absolute top-16 right-4 z-20 w-24 h-32 rounded-2xl object-contain border-2 border-white/30 shadow-xl bg-slate-900"
        />
      )}

      {/* Top Info */}
      <div className="relative z-10 text-center pt-12 px-6 space-y-2 bg-gradient-to-b from-black/60 to-transparent pb-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">
          {session.callType === 'video' ? 'PulseChat Video' : 'PulseChat Voice'}
        </p>
        <h2 className="text-2xl font-extrabold">{session.peerDisplayName}</h2>
        <p className="text-xs text-slate-300">@{session.peerUsername}</p>
        <p className="text-sm font-semibold text-emerald-300 pt-1">
          {statusText}
        </p>
      </div>

      {/* Center Avatar for Audio Calls or Ringing */}
      {(session.callType === 'audio' || !remoteStream) && (
        <div className="relative z-10 flex items-center justify-center">
          {session.peerAvatarUrl ? (
            <img
              src={session.peerAvatarUrl}
              alt={session.peerDisplayName}
              className="w-32 h-32 rounded-full object-cover border-4 border-emerald-400/50 shadow-[0_0_50px_rgba(16,185,129,0.35)]"
            />
          ) : (
            <div className="w-32 h-32 rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center text-5xl font-extrabold shadow-[0_0_50px_rgba(16,185,129,0.35)]">
              {session.peerDisplayName.slice(0, 1).toUpperCase()}
            </div>
          )}
        </div>
      )}

      {/* Bottom Call Controls */}
      <div className="relative z-10 pb-10 px-6 bg-gradient-to-t from-black/75 to-transparent pt-8">
        {session.phase === 'incoming' ? (
          <div className="flex items-center justify-around max-w-xs mx-auto">
            <button
              type="button"
              onClick={onReject}
              className="flex flex-col items-center gap-2"
            >
              <span className="w-16 h-16 rounded-full bg-rose-600 flex items-center justify-center shadow-lg active:scale-95 transition">
                <PhoneOff className="w-7 h-7" />
              </span>
              <span className="text-xs font-semibold">Decline</span>
            </button>

            <button
              type="button"
              onClick={onAccept}
              className="flex flex-col items-center gap-2"
            >
              <span className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center shadow-lg active:scale-95 transition">
                <Phone className="w-7 h-7" />
              </span>
              <span className="text-xs font-semibold">Accept</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-4 max-w-sm mx-auto">
            <button
              type="button"
              onClick={onToggleMute}
              className={`w-13 h-13 rounded-full flex items-center justify-center transition ${
                muted ? 'bg-white text-slate-950' : 'bg-white/20 text-white'
              }`}
              aria-label={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {session.callType === 'video' && (
              <>
                <button
                  type="button"
                  onClick={onToggleCamera}
                  className={`w-13 h-13 rounded-full flex items-center justify-center transition ${
                    cameraOff ? 'bg-white text-slate-950' : 'bg-white/20 text-white'
                  }`}
                  aria-label="Toggle camera"
                >
                  {cameraOff ? (
                    <VideoOff className="w-5 h-5" />
                  ) : (
                    <Video className="w-5 h-5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onFlipCamera}
                  className="w-13 h-13 rounded-full bg-white/20 text-white flex items-center justify-center"
                  aria-label="Flip camera"
                >
                  <RefreshCw className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setFillScreen((prev) => !prev)}
                  className="w-13 h-13 rounded-full bg-white/20 text-white flex items-center justify-center"
                  aria-label={fillScreen ? 'Fit video' : 'Fill screen'}
                  title={fillScreen ? 'Fit full frame' : 'Fill screen'}
                >
                  {fillScreen ? (
                    <Minimize2 className="w-5 h-5" />
                  ) : (
                    <Maximize2 className="w-5 h-5" />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onEnd}
              className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg active:scale-95 transition"
              aria-label="End call"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
