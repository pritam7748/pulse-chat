import React, { useState } from 'react';
import { Clock, Flame, Heart, Smile, Sparkles, ThumbsUp } from 'lucide-react';

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
}

const EMOJI_CATEGORIES = [
  {
    id: 'smileys',
    label: 'Smileys',
    Icon: Smile,
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂',
      '🙂', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘',
      '😋', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥳',
      '😏', '😔', '😢', '😭', '😤', '😠', '🤯', '😴',
    ],
  },
  {
    id: 'gestures',
    label: 'Gestures',
    Icon: ThumbsUp,
    emojis: [
      '👍', '👎', '👌', '✌️', '🤞', '🤟', '🤘', '🤙',
      '👏', '🙌', '🙏', '🤝', '💪', '👋', '🤚', '✋',
      '☝️', '👆', '👇', '👈', '👉', '🫶', '🫡', '✍️',
    ],
  },
  {
    id: 'hearts',
    label: 'Hearts',
    Icon: Heart,
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍',
      '🩷', '💖', '💗', '💓', '💞', '💕', '💘', '💝',
      '💔', '❤️‍🔥', '💋', '💌', '💐', '🌹', '🌸', '✨',
    ],
  },
  {
    id: 'fun',
    label: 'Fun',
    Icon: Sparkles,
    emojis: [
      '🔥', '💯', '🎉', '🎊', '🎈', '🎁', '🏆', '🥇',
      '⭐', '🌟', '⚡', '💥', '🎵', '🎶', '🎧', '📸',
      '🎬', '🎮', '⚽', '🏏', '🚀', '💎', '👑', '🍀',
    ],
  },
  {
    id: 'daily',
    label: 'Daily',
    Icon: Flame,
    emojis: [
      '☕', '🍵', '🍕', '🍔', '🍟', '🍰', '🎂', '🍫',
      '🏠', '🏫', '📚', '💻', '📱', '🛵', '🚗', '✈️',
      '☀️', '🌙', '🌈', '☔', '⏰', '✅', '❌', '❓',
    ],
  },
] as const;

function loadRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem('pulsechat_recent_emojis');
    if (!raw) return ['❤️', '😂', '👍', '🔥', '😊', '🙏', '😭', '🎉'];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed.filter((x): x is string => typeof x === 'string')
      : ['❤️', '😂', '👍', '🔥', '😊', '🙏', '😭', '🎉'];
  } catch {
    return ['❤️', '😂', '👍', '🔥', '😊', '🙏', '😭', '🎉'];
  }
}

export const EmojiPicker: React.FC<EmojiPickerProps> = ({ onSelect }) => {
  const [activeTab, setActiveTab] = useState<string>('smileys');
  const [recent, setRecent] = useState<string[]>(() => loadRecentEmojis());

  const handlePick = (emoji: string) => {
    const next = [emoji, ...recent.filter((e) => e !== emoji)].slice(0, 24);
    setRecent(next);
    try {
      localStorage.setItem('pulsechat_recent_emojis', JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
    onSelect(emoji);
  };

  const currentList =
    activeTab === 'recent'
      ? recent
      : EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.emojis ?? [];

  return (
    <div className="bg-white border-t border-slate-200 px-3 pt-2 pb-3 space-y-2 shadow-inner">
      <div className="flex items-center justify-between gap-1 border-b border-slate-100 pb-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('recent')}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center transition ${
            activeTab === 'recent'
              ? 'bg-emerald-100 text-emerald-700'
              : 'text-slate-500 hover:bg-slate-100'
          }`}
          aria-label="Recent emojis"
          title="Recent"
        >
          <Clock className="w-4 h-4" />
        </button>
        {EMOJI_CATEGORIES.map((cat) => {
          const Icon = cat.Icon;
          const active = activeTab === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveTab(cat.id)}
              className={`flex-1 py-1.5 rounded-lg flex items-center justify-center transition ${
                active
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'text-slate-500 hover:bg-slate-100'
              }`}
              aria-label={cat.label}
              title={cat.label}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-8 gap-1 max-h-44 overflow-y-auto py-0.5">
        {currentList.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => handlePick(emoji)}
            className="h-9 rounded-lg hover:bg-slate-100 active:scale-90 text-xl flex items-center justify-center transition"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
};
