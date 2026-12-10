import React, { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play } from 'lucide-react';
import { formatAudioDuration } from '../utils/messageCodec';

interface VoiceBubbleProps {
  src: string;
  durationSec?: number;
  mine: boolean;
}

export const VoiceBubble: React.FC<VoiceBubbleProps> = ({
  src,
  durationSec,
  mine,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSec ?? 0);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      void audio.play().catch(() => {});
      setPlaying(true);
    }
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[205px] py-0.5">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setTotalSec(d);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentSec(el.currentTime);
          if (el.duration > 0) {
            setProgress((el.currentTime / el.duration) * 100);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentSec(0);
        }}
      />

      <button
        type="button"
        onClick={togglePlay}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-xs transition ${
          mine
            ? 'bg-emerald-700 text-white hover:bg-emerald-800'
            : 'bg-emerald-600 text-white hover:bg-emerald-700'
        }`}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
      >
        {playing ? (
          <Pause className="w-4 h-4" />
        ) : (
          <Play className="w-4 h-4 translate-x-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div className="h-1.5 rounded-full bg-black/15 overflow-hidden">
          <div
            className="h-full bg-emerald-700 rounded-full transition-all duration-100"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] text-slate-600 font-medium">
          <span>
            {playing
              ? formatAudioDuration(currentSec)
              : formatAudioDuration(totalSec || durationSec)}
          </span>
          <span className="flex items-center gap-0.5 text-emerald-700">
            <Mic className="w-3 h-3" />
            <span>Voice</span>
          </span>
        </div>
      </div>
    </div>
  );
};
