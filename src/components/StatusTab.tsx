import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Globe,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
  Type,
  Users,
  X,
} from 'lucide-react';
import type { StatusPost, StatusPrivacy, UserProfile } from '../types';
import { formatRelativeTime } from '../utils/username';
import { Avatar } from './Avatar';

interface StatusTabProps {
  myProfile: UserProfile;
  profiles?: UserProfile[];
  statuses: StatusPost[];
  onPostTextStatus: (
    text: string,
    bgColor: string,
    privacy: StatusPrivacy,
  ) => Promise<void>;
  onPostMediaStatus: (
    file: File,
    caption: string,
    privacy: StatusPrivacy,
  ) => Promise<void>;
  onMarkViewed: (status: StatusPost) => void;
  onDeleteStatus: (id: string) => void;
}

const STATUS_COLORS = [
  '#065f46',
  '#1e3a8a',
  '#7c2d12',
  '#581c87',
  '#881337',
  '#0f172a',
];

export const StatusTab: React.FC<StatusTabProps> = ({
  myProfile,
  profiles = [],
  statuses,
  onPostTextStatus,
  onPostMediaStatus,
  onMarkViewed,
  onDeleteStatus,
}) => {
  const [textModalOpen, setTextModalOpen] = useState(false);
  const [textBody, setTextBody] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [posting, setPosting] = useState(false);
  const [privacy, setPrivacy] = useState<StatusPrivacy>(() => {
    try {
      const saved = localStorage.getItem('pulsechat_status_privacy');
      return saved === 'everyone' ? 'everyone' : 'contacts';
    } catch {
      return 'contacts';
    }
  });

  const updatePrivacy = (next: StatusPrivacy) => {
    setPrivacy(next);
    try {
      localStorage.setItem('pulsechat_status_privacy', next);
    } catch {
      // ignore
    }
  };

  const [mediaModalFile, setMediaModalFile] = useState<{
    file: File;
    previewUrl: string;
    isVideo: boolean;
  } | null>(null);
  const [mediaCaption, setMediaCaption] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [viewerGroup, setViewerGroup] = useState<{
    username: string;
    items: StatusPost[];
    index: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { myStatuses, othersGrouped } = useMemo(() => {
    const mine: StatusPost[] = [];
    const byUser = new Map<string, StatusPost[]>();

    for (const s of statuses) {
      if (s.username === myProfile.username) {
        mine.push(s);
      } else {
        const list = byUser.get(s.username) ?? [];
        list.push(s);
        byUser.set(s.username, list);
      }
    }

    const grouped = Array.from(byUser.entries()).map(([username, items]) => ({
      username,
      displayName: items[0].display_name,
      items: [...items].sort((a, b) => a.created_at.localeCompare(b.created_at)),
      latestAt: items[0].created_at,
      hasUnseen: items.some((i) => !i.viewers.includes(myProfile.username)),
    }));

    return {
      myStatuses: [...mine].sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      ),
      othersGrouped: grouped,
    };
  }, [statuses, myProfile.username]);

  const openViewer = (username: string, items: StatusPost[]) => {
    if (items.length === 0) return;
    setViewerGroup({ username, items, index: 0 });
    onMarkViewed(items[0]);
  };

  const stepViewer = (delta: number) => {
    if (!viewerGroup) return;
    const nextIdx = viewerGroup.index + delta;
    if (nextIdx < 0 || nextIdx >= viewerGroup.items.length) {
      setViewerGroup(null);
      return;
    }
    const nextItem = viewerGroup.items[nextIdx];
    setViewerGroup({ ...viewerGroup, index: nextIdx });
    onMarkViewed(nextItem);
  };

  const handleSaveTextStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textBody.trim() || posting) return;
    setPosting(true);
    setError(null);
    try {
      await onPostTextStatus(textBody.trim(), bgColor, privacy);
      setTextBody('');
      setTextModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post status.');
    } finally {
      setPosting(false);
    }
  };

  const handleSaveMediaStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaModalFile || posting) return;
    setPosting(true);
    setError(null);
    try {
      await onPostMediaStatus(mediaModalFile.file, mediaCaption.trim(), privacy);
      URL.revokeObjectURL(mediaModalFile.previewUrl);
      setMediaModalFile(null);
      setMediaCaption('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload status.');
    } finally {
      setPosting(false);
    }
  };

  const currentViewed = viewerGroup
    ? viewerGroup.items[viewerGroup.index]
    : null;

  return (
    <div className="space-y-4 pb-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            setMediaModalFile({
              file,
              previewUrl: URL.createObjectURL(file),
              isVideo: file.type.startsWith('video/'),
            });
            setMediaCaption('');
            setError(null);
          }
          e.target.value = '';
        }}
      />

      {/* My Status Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              myStatuses.length > 0
                ? openViewer(myProfile.username, myStatuses)
                : fileInputRef.current?.click()
            }
            className="flex items-center gap-3 text-left min-w-0 flex-1"
          >
            <div
              className={`relative w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg shrink-0 ${
                myStatuses.length > 0
                  ? 'ring-2 ring-emerald-500 ring-offset-2 bg-emerald-700 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {myProfile.display_name.slice(0, 1).toUpperCase()}
              {myStatuses.length === 0 && (
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center border-2 border-white">
                  <Plus className="w-3 h-3" />
                </span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900">My Status</p>
              <p className="text-xs text-slate-500 truncate">
                {myStatuses.length > 0
                  ? `${myStatuses.length} active update(s) · Tap to view`
                  : 'Share a photo, video, or text for 24 hours'}
              </p>
            </div>
          </button>
        </div>

        {/* Status Visibility Setting */}
        <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
          <span className="text-[11px] font-semibold text-slate-600">
            Status Visible To:
          </span>
          <div className="flex gap-1 bg-white p-0.5 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => updatePrivacy('contacts')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition ${
                privacy === 'contacts'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Users className="w-3 h-3" />
              <span>My Contacts</span>
            </button>
            <button
              type="button"
              onClick={() => updatePrivacy('everyone')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition ${
                privacy === 'everyone'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Globe className="w-3 h-3" />
              <span>Everyone</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setTextModalOpen(true);
            }}
            className="py-2.5 px-3 rounded-xl bg-emerald-50 text-emerald-800 font-bold text-xs flex items-center justify-center gap-1.5 border border-emerald-200"
          >
            <Type className="w-4 h-4" />
            <span>Text Status</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="py-2.5 px-3 rounded-xl bg-slate-900 text-white font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <ImagePlus className="w-4 h-4" />
            <span>Photo / Video</span>
          </button>
        </div>
      </div>

      {/* Recent Updates */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-slate-500 px-1">
          Recent Updates (24h)
        </p>

        {othersGrouped.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center text-xs text-slate-500">
            No status updates from contacts right now.
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs">
            {othersGrouped.map((group) => {
              const prof = profiles.find((p) => p.username === group.username);
              return (
                <button
                  key={group.username}
                  type="button"
                  onClick={() => openViewer(group.username, group.items)}
                  className="w-full px-4 py-3 flex items-center gap-3 hover:bg-slate-50 text-left"
                >
                  <div
                    className={`rounded-full ring-2 ring-offset-2 shrink-0 ${
                      group.hasUnseen ? 'ring-emerald-500' : 'ring-slate-300'
                    }`}
                  >
                    <Avatar
                      name={group.displayName}
                      src={prof?.avatar_url}
                      size="lg"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {group.displayName}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        @{group.username}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span>
                        {group.items.length} update(s) ·{' '}
                        {formatRelativeTime(group.latestAt)}
                      </span>
                      {group.items[0]?.privacy === 'everyone' && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                          <Globe className="w-2.5 h-2.5" /> Public
                        </span>
                      )}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Text Status Modal */}
      {textModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-between p-5 safe-top safe-bottom"
          style={{ backgroundColor: bgColor }}
        >
          <div className="flex items-center justify-between text-white">
            <button
              type="button"
              onClick={() => setTextModalOpen(false)}
              className="p-2 rounded-full bg-black/25"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex gap-2">
              {STATUS_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setBgColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${
                    bgColor === c ? 'border-white scale-110' : 'border-white/40'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => void handleSaveTextStatus(e)}
            className="space-y-4 max-w-md w-full mx-auto"
          >
            <textarea
              rows={4}
              required
              autoFocus
              value={textBody}
              onChange={(e) => setTextBody(e.target.value)}
              placeholder="Type a status update..."
              className="w-full bg-transparent text-white placeholder:text-white/50 text-center text-2xl font-bold focus:outline-none resize-none"
            />
            {error && (
              <p className="text-xs text-rose-200 text-center">{error}</p>
            )}
            <button
              type="submit"
              disabled={posting || !textBody.trim()}
              className="w-full py-3.5 rounded-2xl bg-white text-slate-950 font-bold text-sm shadow-lg disabled:opacity-60"
            >
              {posting ? 'Posting...' : 'Post Status'}
            </button>
          </form>

          <div />
        </div>
      )}

      {/* Photo/Video Status Modal */}
      {mediaModalFile && (
        <div className="fixed inset-0 z-50 bg-black text-white flex flex-col justify-between p-4 safe-top safe-bottom">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(mediaModalFile.previewUrl);
                setMediaModalFile(null);
              }}
              className="p-2 rounded-full bg-white/15"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-xs font-bold">New Media Status</span>
            <div className="w-9" />
          </div>

          <div className="flex-1 flex items-center justify-center overflow-hidden py-4">
            {mediaModalFile.isVideo ? (
              <video
                src={mediaModalFile.previewUrl}
                controls
                playsInline
                className="max-h-full max-w-full rounded-2xl"
              />
            ) : (
              <img
                src={mediaModalFile.previewUrl}
                alt="Status preview"
                className="max-h-full max-w-full rounded-2xl object-contain"
              />
            )}
          </div>

          <form
            onSubmit={(e) => void handleSaveMediaStatus(e)}
            className="space-y-2 max-w-md w-full mx-auto"
          >
            {error && <p className="text-xs text-rose-300">{error}</p>}
            <div className="flex gap-2">
              <input
                type="text"
                value={mediaCaption}
                onChange={(e) => setMediaCaption(e.target.value)}
                placeholder="Add a caption..."
                className="flex-1 px-4 py-3 rounded-full bg-white/15 text-sm text-white placeholder:text-white/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={posting}
                className="px-5 py-3 rounded-full bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                {posting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{posting ? 'Uploading' : 'Post'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Status Viewer */}
      {viewerGroup && currentViewed && (
        <div
          className="fixed inset-0 z-50 text-white flex flex-col justify-between p-4 safe-top safe-bottom"
          style={{
            backgroundColor:
              currentViewed.kind === 'text' ? currentViewed.bg_color : '#000',
          }}
        >
          {/* Progress Segments + Header */}
          <div className="space-y-3">
            <div className="flex gap-1">
              {viewerGroup.items.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className={`h-full bg-white ${
                      idx <= viewerGroup.index ? 'w-full' : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold">
                  {currentViewed.display_name}{' '}
                  <span className="text-xs font-normal text-white/75">
                    @{currentViewed.username}
                  </span>
                </p>
                <p className="text-[11px] text-white/75 flex items-center gap-1.5">
                  <span>{formatRelativeTime(currentViewed.created_at)}</span>
                  {currentViewed.username === myProfile.username && (
                    <span className="px-1.5 py-0.5 rounded bg-white/15 text-[10px]">
                      {currentViewed.privacy === 'everyone'
                        ? 'Everyone'
                        : 'Contacts only'}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {currentViewed.username === myProfile.username && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteStatus(currentViewed.id);
                      setViewerGroup(null);
                    }}
                    className="p-2 rounded-full bg-black/30 text-rose-300"
                    aria-label="Delete status"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewerGroup(null)}
                  className="p-2 rounded-full bg-black/30"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="relative flex-1 flex items-center justify-center my-4">
            <button
              type="button"
              onClick={() => stepViewer(-1)}
              className="absolute left-0 inset-y-0 w-1/4 flex items-center justify-start opacity-60"
              aria-label="Previous status"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            {currentViewed.kind === 'text' && (
              <p className="text-2xl font-bold text-center px-8 leading-snug">
                {currentViewed.text_content}
              </p>
            )}
            {currentViewed.kind === 'image' && (
              <img
                src={currentViewed.media_url}
                alt={currentViewed.caption || 'Status'}
                className="max-h-full max-w-full rounded-2xl object-contain"
              />
            )}
            {currentViewed.kind === 'video' && (
              <video
                src={currentViewed.media_url}
                controls
                autoPlay
                playsInline
                className="max-h-full max-w-full rounded-2xl"
              />
            )}

            <button
              type="button"
              onClick={() => stepViewer(1)}
              className="absolute right-0 inset-y-0 w-1/4 flex items-center justify-end opacity-60"
              aria-label="Next status"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>

          {/* Caption & Viewer Count */}
          <div className="space-y-2 text-center">
            {currentViewed.caption && (
              <p className="text-sm bg-black/45 rounded-xl px-4 py-2 inline-block">
                {currentViewed.caption}
              </p>
            )}
            {currentViewed.username === myProfile.username && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-white/80">
                <Eye className="w-4 h-4" />
                <span>
                  Viewed by {currentViewed.viewers.length} person(s)
                  {currentViewed.viewers.length > 0
                    ? `: ${currentViewed.viewers.map((v) => `@${v}`).join(', ')}`
                    : ''}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
