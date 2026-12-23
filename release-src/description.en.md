# Codie Wallpaper

**Your CODE27 character lives on your desktop.** Codie Wallpaper displays your Pod's character as an animated 3D wallpaper behind your icons. Talk to her by text or with your PC microphone, let her keep you company while you game, comment on your streams on Twitch, YouTube or Kick, stage real scenes with her, and set up your whole Pod from one window.

> **Unofficial community app**, neither created nor endorsed by CODE27. It uses only the public local API of the Pod, on your network. Official Pod animations are not included (the API does not allow downloading them): the app has its own animations, and the community can add more.
>
> Features marked **beta** could not be tried with real accounts: feedback is welcome on the Codie Discord.

## What the App Does

### 🖥️ Animated Wallpaper
- The 3D character (VRM) **behind your desktop icons**, on whichever screen you choose.
- **Idle animations** built-in: breathing, blinking, following the mouse with her gaze, looking around, stretching, waving, yawning at night…
- She **greets** you when your mouse returns near her, her mouth moves as she speaks, and her **face reacts to the emotion** of her replies (joy, surprise, shyness, sadness, anger…).
- Simple background: your Windows wallpaper, a solid color, an image, or a **looping video**.
- Adjustable position, zoom, rotation, and smoothness.
- **Automatic pause**: the animation stops during a fullscreen game or video, behind a maximized window, on battery, under heavy GPU load, or while the apps you choose are running (NVIDIA, AMD and Intel).

### 🎬 Scene Editor
- **Layers** of images, videos, colors, and gradients, **behind or in front of** the character (fog, foliage, window, vignette…), with blur, brightness, blend modes, and **parallax** that follows the mouse.
- **Multiple screen positions**, each with its own **pose** (looping animation or static), zoom, rotation, and **view angle** (high angle, low angle). The character transitions between them with a fade.
- **Gaze**: she follows the mouse, looks toward the screen, straight ahead, or at a fixed point.
- **Lighting**: ambient, main, and rim light, with ready-made atmospheres (day, sunset, night, neon, campfire, studio).
- **Live preview**: left-click to move, right-click to rotate and tilt, scroll wheel to zoom.
- **Share in a single `.codiescene` file** (images, videos, and animations included). Double-click a received scene to install it.

### 🎞️ Animation Studio
- Create and edit animations **on your own character**: IK posing (hands, feet, hips) or bone by bone, hand presets, facial expressions, and **pose capture from webcam or video**.
- Automatic breathing, seamless loops, reference audio with its waveform, reference video behind the character, lockable camera with 9 saved angles.
- Import `.vrma`, Mixamo `.fbx` and **MMD `.vmd`** files. Send to the wallpaper in one click, or export as `.vrma`.

### 💬 Chat
- A modern chat window (`Ctrl+Alt+C`): responses displayed in real time, Pod history **with your photos**.
- **PC voice** (with mouth synced on the desktop) or via the Pod, or text only.
- Send **photos** (button, `Ctrl+V`, or drag-and-drop) or a screenshot.
- **Character and outfit change** with one click: the model is automatically downloaded for the wallpaper.

### 🎙️ PC Microphone
- **Push to talk** with a global shortcut (works in games), a single click on 🎙, **toggle**, **hands-free** (voice detection) or **wake word** (beta).
- If you start talking again while she is thinking, both parts of your sentence are sent together. If you talk over her, she stops, finishes her sentence, or waits: your choice.
- The microphone only opens while listening: Windows never shows it as in use for nothing.

### 🎮 Game Companion
- **Game profiles**, detected automatically: a role for the character, goals, and apps that start (and close) with the game.
- **Comments on your game** when the picture really changes, `Ctrl+Alt+G` to make her look right away, and **break reminders**. Even games whose window cannot be captured directly are seen.
- Ask her "**look at my game**" and she answers about what she sees.
- **Pause comments** with `Ctrl+Alt+P` (even in game), from the tray menu or the dashboard: perfect for cutscenes and dialogues.
- **Conversation memory**: keep the chat in the Pod's history while you play, or use an **off-the-record conversation** that the Pod does not keep (stored encrypted on your PC, and she still follows along).

### 👁️ Streaming Mode
- **Screen commentary**: she watches your screen or a specific window and reacts when the scene changes, without interrupting you.
- **Live gaming**: mixes game and chat, with priorities and silence during intense moments.
- **Twitch chat**: she reads your channel's chat (read-only, no account needed) and responds to viewers by their username.
- **Thank-yous**: subs, gifted subs, bits, raids, Super Chats… with a threshold per type, burst grouping and a custom phrase.
- **Chat rules**: answer only when named, only to commands, freely, or only to the streamer; cooldown and spontaneous interjections.
- **More platforms (beta)**: Twitch bot account to reply in chat (with a "public replies" safety switch), YouTube live chat, Kick chat, and Streamer.bot (which also relays TikTok LIVE).
- **Safety filters**: bots and commands ignored, blocked words, removed links, role-based filtering, one response per person per minute. Messages deleted by your mods are never read.
- **For OBS**: subtitles and a **"character only" source on a transparent background** (local browser sources, no chroma key).

### 🧍 Character and Pod Settings (without the Pod web interface)
- **Character**: name, description, personality, 3 outfit slots (upload a VRM model), animations, voice and **voice cloning**, history, memory, and journal.
- **Prompt Studio**: general instruction, private and live guidance, the current game's role, and a preview of what the Pod receives.
- **Pod**: AI profiles (add, test, choose per function), "about me", language, proactive behavior, alarms and reminders, memos, screen and brightness.
- **Pod lights**: projects with thumbnails, one-click apply, light reactions during a live, and a **light editor** with live preview on the Pod.
- **Several Pods**: switch between them, rename or forget them.

### 🧩 Integrations (beta)
- **MCP servers**: plug in a local program or a web service and choose, tool by tool, what the Pod may use (allowed, ask first, hidden). **Paste the configuration** the tool gives you (Claude, Cursor, VS Code, Codex…), **test it before saving**, sign in with your account for online services, or try the suggested **web browser the Pod can control** (Playwright).
- **Code agents**: say "**ask Claude**, …", "**ask Codex**, …" or "**on the computer**, …" to hand a task to Claude Code or Codex in a folder you allow; the Pod announces the result.
- **Security rule that cannot be turned off**: a chat message, a stream event, a game or screen capture or an image can never trigger a tool. Code agents and "ask first" tools are **confirmed on your PC**, as is any action after reading an email or a web page, and during a live, MCP servers and agents are offline.

### 🌍 Languages
French, English, 日本語, 简体中文, Español.

## Installation
1. Download and launch **Codie-Wallpaper-Setup.exe** (Windows 10 or 11, 64-bit). The installer is not signed: if Windows shows "Windows protected your PC", click *More info › Run anyway*.
2. On first launch, select your Pod from the list (it will be detected on your network) and enter the **6-digit code** displayed on the Pod.
3. Choose your character: she appears on your desktop. Everything else is in **Settings** (taskbar icon).

Updating from 1.x: install over it, your settings are kept.

## Add Animations
Drag in **`.vrma`** (VRM Animation), **`.fbx`** files from Mixamo (« FBX Binary », *Without Skin*), **`.vmd`** (MikuMikuDance), or **`.zip`** packs into Settings › Animations › Community Library. Categorize them as idle, greeting, sleep, or speech.

## Contribute on GitHub
Codie Wallpaper is **free and open source** (MIT license), and everyone is welcome to help: **[github.com/vincentchevalier711/CodieWallpaper](https://github.com/vincentchevalier711/CodieWallpaper)**
- **Report a bug or suggest an idea**: open an [issue](https://github.com/vincentchevalier711/CodieWallpaper/issues).
- **Improve the app**: fork the project and open a pull request. The rules are in [`CONTRIBUTING.md`](https://github.com/vincentchevalier711/CodieWallpaper/blob/main/CONTRIBUTING.md).
- **Linux version**: not available yet, and we are looking for contributors. Start with the [porting guide](https://github.com/vincentchevalier711/CodieWallpaper/blob/main/docs/LINUX.md).
- **Translations**: they were made automatically, so corrections are very welcome.

## Privacy
- The app communicates only with your Pod on your local network, unless you enable a streaming platform (anonymous Twitch reading, or the accounts and keys you add), an online MCP server, or voice cloning (Pod service).
- Keys, tokens and the pairing identifier are encrypted by Windows and never sent to the Pod.
- The microphone sound is sent to your Pod only while you speak.
- Photos and captures are sent to your Pod for commentary and are not kept in its history by default. Off-the-record conversations stay on your PC, encrypted.
- OBS pages are only served on your own PC (`127.0.0.1`).

**Only share models, images, videos, and animations that you have the right to distribute.**

## Version History

### V 2.0.0
Codie Wallpaper becomes a control center for your Pod:
- **Redesigned settings**: one window with a page per topic, a dashboard with recent activity and memories, several Pods.
- **PC microphone**: push to talk (also with a single click), toggle, hands-free, wake word (beta), sentence resume; the microphone only opens while listening.
- **Facial emotions** and an animation picker that handles hundreds of animations.
- **Game companion**: game profiles, automatic comments (games that hide from capture included), break reminders, "look at my game", comment pause (`Ctrl+Alt+P`), and conversation memory or off-the-record conversation.
- **Streaming**: live gaming, thank-yous with thresholds, chat rules, Twitch bot, YouTube, Kick and Streamer.bot/TikTok (beta), OBS character source, automatic pause.
- **Prompt Studio** and full **Pod settings**: AI profiles, about me, proactive behavior, alarms, memos, lights and light editor.
- **Integrations (beta)**: MCP servers (paste config, test, account sign-in, controllable browser) and code agents ("ask Claude…"), with confirmation on the PC and a security rule that cannot be turned off.
- Chat: photos in the history are now displayed, and game comments are labeled with the game's name.

### V 1.1.1
**Animation Studio**
- **Background reference video**: a video or image imported in the "Capture" tab can be displayed behind the character, with adjustable opacity. A video follows the timeline, showing the frame at the playhead, paused or playing. "Capture Sequence" aligns the start of the video with frame 0. The webcam feed is displayed live, and "Mirror" also flips the background.
- **Lockable camera**: the padlock at the top of the viewport (or the `L` key) locks rotation, position, and zoom, to work from a fixed angle.
- **9 savable camera angles**: click a number (or keys 1–9) to return to an angle; Ctrl+click or right-click (Ctrl + number) to save the current one. Angles and the background are saved in the project.

**Scene Editor**
- **Character gaze**: when "Follow mouse with gaze" is off, choose whether she looks toward the screen, straight ahead, or at a fixed point, set by clicking in the preview (pink cross) and fine-tuned with two sliders.

**Fixes**
- Animations that close the eyes ("Eyes Closed" key in the studio, or a `.vrma` that animates the eyelids) now keep them closed; automatic blinking no longer reopens them.

### V 1.1.0
**New: built-in Animation Studio**
- Create and edit animations on your own character, right inside the app: tray icon › "Animation Studio…", or Settings › Animations.
- IK posing (hands, feet, hips) or bone by bone, hand presets (fist, peace, heart, point…), facial expressions, and pose capture from webcam or video.
- Send to the wallpaper in one click, or export as `.vrma`.
- **MMD import**: `.vmd` motion files (MikuMikuDance) are converted to the VRM skeleton automatically, including leg IK and expressions. `.vrma` and `.fbx` (Mixamo) import still works.
- **Auto-breathing**: the chest rises with each breath, with adjustable intensity and rate. Breaths are spread evenly so the animation ends on its starting pose, without adding keyframes.
- **Loop**: a ghost key on the last frame mirrors the first; editing it edits the start.
- **Reference audio**: import an mp3, wav, ogg… to sync your animation to music. It plays during preview with its waveform behind the timeline, and isn't exported.
- Zoomable, scrollable timeline, and a simpler toolbar (Breathing, Audio and Tools menus).

**New: easier first launch**
- A default wallpaper is included, and a "Choose your character" window opens once your Pod is connected.

**Fixes**
- Windows 10: the background and character didn't show, and an "Object has been destroyed" error appeared on close.
- Dark mode: dropdown lists were unreadable (white background, light text).

### V 1.0.1
- The wallpaper now fills the screen edge to edge: the top corners are no longer slightly rounded.
