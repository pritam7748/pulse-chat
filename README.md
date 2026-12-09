# PulseChat — Live Chat, Audio/Video Calls & 24h Status

A WhatsApp-style English messaging, calling, and 24-hour status app built on GitHub Actions for **Web (GitHub Pages)** and **Android APK** using **100% free** Supabase Free Tier + WebRTC.

## Features
- **@Username System**: Register and sign in with a unique `@username` and search contacts directly.
- **Live 1-to-1 Chat**: Real-time text messaging with read checkmarks and online presence.
- **Images & Videos**: Send and view photos and videos in chat via Supabase Storage.
- **Free HD Audio & Video Calls**: Peer-to-peer WebRTC calling with Google STUN + optional free TURN settings, mic mute, camera toggle, and front/back camera switch.
- **24-Hour Status**: Post colored text statuses, photos, or videos that automatically expire after 24 hours with viewer tracking.

## Free 1-Minute Setup (Supabase)
1. Create a free project at [supabase.com](https://supabase.com/) (no credit card required).
2. Open **SQL Editor**, paste [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
3. Open **Project Settings → API**, copy your **Project URL** and **anon public key**, and paste them into PulseChat (or share your 1-tap invite link from **Settings → Share Invite**).
