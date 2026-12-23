# Codie Wallpaper 2.0.0

Version 2.0 turns Codie Wallpaper into a control center for your Pod: grouped settings, PC microphone, game companion, multi-platform streaming, tools and integrations. Features marked **beta** could not be tried with real accounts: feedback is welcome on the Codie Discord.

## Redesigned settings
- **One window, one page per topic** (Dashboard, Connection, Character, Wallpaper, Animations, Voice, Microphone, Game companion, Streaming, Prompt Studio, Performance, Integrations, Pod, General).
- **Dashboard:** recent activity and the character's memories (Pod memory cards and diary).
- **Several Pods:** switch between them, rename or forget them.

## Talk to your character with the PC microphone
- **Push to talk** (global shortcut, works in games), **toggle**, **hands-free** (voice detection) and **wake word** (beta) modes.
- **A single click works:** in push to talk, a short click on 🎙 (or the shortcut) keeps listening until you stop talking. A second click sends right away.
- **Microphone open only while listening:** in push to talk, the microphone opens when you press and closes a few seconds later, so Windows no longer shows it as in use for nothing.
- **Sentence resume:** if you start talking again while she is still thinking, both parts of your sentence are sent together instead of too early, just like on the Pod.
- What you say shows up in the chat. If you talk over her, she stops, finishes her sentence or waits, as you choose.

- **Pause comments:** Ctrl+Alt+P (even in game), the tray menu, or clicking the selected mode again on the dashboard. She stops talking on her own (the current comment is cut) but still answers you.
- **Conversation memory:** while gaming, a "Remember the conversation" option (Pod chat history, without its long-term memory). Otherwise, and always while streaming, the chat switches by itself to an "off-the-record conversation": the Pod keeps nothing, and the messages stay on the PC, encrypted, as text. She still follows along: recent exchanges are recalled to her (by voice, only your words and her replies to you; a message recalling a game or stream comment is sent without tools).

## Reactions and emotions
- The character's face reacts to the emotion of her replies (joy, surprise, shyness, sadness, anger…), with a test button on the Animations page. The animation picker now handles hundreds of animations (search, filters, multiple selection).

## Game companion
- **Game profiles:** detected from the foreground program, with a role for the character, goals, and apps to start (and close) with the game.
- **Automatic comments** on the game window when the picture really changes, **break reminder**, and Ctrl+Alt+G to make her look at the game right away.
- **"Look at the game" tool for the Pod:** ask her "look at my game" and she answers about what she sees.

## Streaming
- **Live gaming:** mixes game and chat, with priorities, a maximum wait and silence during intense moments. Interrupt her too often and she will let you know.
- **Don’t cut off a thank-you:** optionally, what you say into the mic waits for the end of a thank-you or a burst announcement instead of interrupting it.
- **Thank-yous:** subs, gifted subs, bits, raids, Super Chats… with a threshold per type (ignore a single gifted sub, react from 5), burst grouping and a custom phrase.
- **Chat rules:** answer only when named, only to commands, freely, only to the streamer, or listen without answering; cooldown, streamer first, spontaneous interjections.
- **Platforms (beta):** Twitch bot account to reply in chat (with a "public replies" safety switch), YouTube live chat, Kick chat, and Streamer.bot (which also relays TikTok LIVE).
- **"Character only" OBS source** with a transparent background, and **automatic wallpaper pause** (fullscreen, covering window, battery, GPU load, chosen apps), for every graphics card.

## Prompt Studio and Pod settings
- **Prompt Studio:** general instruction, private and live guidance, current game role, and a preview of what the Pod receives.
- **Pod page:** AI profiles (add, test, choose per function), "about me", language, full proactive behavior, alarms and reminders, memos, screen and brightness.
- **Pod lights:** projects with thumbnails, one-click apply, light reactions during a live, and a **light editor** (segments, layers, live preview on the Pod). A `codie-lights` MCP server also lets you create them with Claude.

## Integrations (tools for the Pod)
- **MCP servers (beta):** plug in a local program or a web service; choose tool by tool what the Pod may use (allowed, ask first, hidden). **Paste a configuration** as the tool gives it (Claude, Cursor or VS Code JSON, Codex TOML, a `claude mcp add` line, or an address), **test before saving**, **sign in with an account** for online services (the browser opens, nothing to install: for example Atlassian's Jira and Confluence), a warning when Node.js or uv is missing, import from Claude Desktop, and a suggested **controllable web browser (Playwright)** when Chrome, Edge or Brave is installed. Keys, variables and tokens stay encrypted on this PC.
- **Code agents (beta):** say “ask Claude, …”, “ask Codex, …” or “on the computer, …” to hand a task to Claude Code or Codex in an allowed folder; each task is confirmed on the PC and the Pod announces the result. If the official plugin is online, it keeps the job.
- **Security rule that cannot be turned off:** a chat message, a stream event, a game or screen capture or an image can never trigger a tool. After such content, tools stay blocked for at least 10 minutes; during a live, MCP servers and agents are offline; after reading an email or a page, any action is confirmed on the PC.

## Misc
- Updated translations (English, Japanese, Chinese, Spanish).
