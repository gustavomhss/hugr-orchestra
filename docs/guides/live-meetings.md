# Live meetings

The live seat is a meeting copilot. It hears your call, answers your questions in a small overlay, and turns the
meeting into a card of decisions, commitments and questions. In the app it is the "Flight Engineer" page in the
sidebar. Everything it records stays in the local database on this Mac.

## Before the first meeting

You need:

- **macOS.** Hearing the call (system audio) needs macOS 14.2 or later. On older versions only your microphone is
  heard.
- **A speech-to-text key.** Transcription uses Deepgram. Paste a Deepgram API key in Settings > General ("Speech-to-text
  key") or on the Flight Engineer page's settings. It is stored in the system keychain and never shown again. Without it
  a meeting does not start ("Add a speech-to-text key in Settings first").
- **An answer model.** Answers and the meeting card come from a model. With the field empty the seat uses your default
  model, so any connected provider works. To pick one, enter its id as `provider/model`.

The Flight Engineer page shows a readiness list (microphone, system audio, speech-to-text key, answer model) so you can
see what is missing before you start.

## The first start

1. Start a meeting from the Flight Engineer page, the menu bar item, the command palette ("Start meeting") or
   Settings > General > Meeting.
2. Answer the consent question: whether the other people know the meeting is transcribed, and what to keep afterwards.
   "Keep the transcript" keeps quotes you can search later; "Keep notes only" drops the transcript once the card is
   written.
3. Grant the two macOS permissions when asked: **Microphone** (your voice) and **Screen Recording** (the call's audio,
   and a screen frame when you ask the seat to look). macOS has no prompt for Screen Recording, so the app opens the
   Privacy pane; turn the app on there. A denied permission turns that sense off; the rest keeps working.

The recording indicator stays visible while a meeting runs.

Stop also cancels a meeting that is still starting. If a system permission prompt is already open, answering it does
not restart the cancelled meeting. Any capture acquired by that attempt is closed instead of becoming a running meeting.

## During the meeting

| Action | Overlay name | Default hotkey |
|---|---|---|
| Ask about the call (focuses the "Ask about this call…" field) | Ask | `⌘⏎` |
| Look at the screen (sends one frame) | Look | `⌘⇧⏎` |
| Show or hide the overlay | Show and hide | `⌘\` |
| Stop the meeting | Stop | `⌘⇧.` |
| Previous or next answer | Paging | `⌘[` / `⌘]` |

The hotkeys exist only while a meeting runs and can be changed in the page's settings. If another app already holds a
shortcut, the overlay says the shortcut "is taken by another app" and offers **Change shortcut**; the other shortcuts
keep working. Resetting the hotkeys and removing the transcription key both ask you to confirm first.
You can also click the overlay's "Ask about this call…" field and type a question; focus goes back to
your call app when you send it. The overlay also has **Move**, **Captions**, **Suggestions** and **Copy** controls and a
**Stop meeting** button. Quick actions ("What should I say?", "Follow-up questions", "Fact-check", "Recap so far") are
one click each.

The seat can also recall your earlier meetings and open commitments. Answers say where each fact comes from: "Heard in
the meeting", "On screen", or "From memory".

Suggestions (the seat speaking without being asked) are off by default.

Long answers, error details, and follow-up text wrap within the overlay; long meeting titles truncate before the fixed header controls. Keyboard focus remains visible and interaction transitions respect reduced-motion preferences.

## Hiding the overlay from screen sharing

"Hide from screen sharing" (on by default) keeps the overlay out of screen shares and recordings. It was checked with
Google Meet in Chrome sharing the full screen. Zoom and Teams have not been checked yet. If it matters, test it once
before a real meeting by watching your own share from a second device.

## After the meeting

Stop ends capture and the hotkeys at once. Transcription may deliver its last words for up to three seconds, then
its connection closes and later replies are ignored. Concurrent screen captures keep the overlay transparent until
every capture finishes, then restore its original opacity.

The card arrives when the model finishes. On it you confirm, dispute or
dismiss items, track commitments, and confirm new people. A dismiss or handoff that fails comes back with an error
instead of staying hidden, and its buttons wait until the request ends. **Hand to Maestro** on an item sends that item
to Maestro; **Send open items to Maestro** sends all the open ones as one message. Maestro does not act on them until
you ask. Follow-up drafts are for you to copy: nothing is sent outside
Orchestra.

A card that fails shows its reason and is not retried.

## Saved segments awaiting delivery

Home and Flight Engineer show local recovery records separately from active recording. Final transcript segments are
saved on this desktop before they are queued for delivery. Stopping capture joins final transcription and saves close
intent; it does not wait for the network. The foreground meeting requests its summary only after local capture has
closed and the server has confirmed delivery and the end of that meeting.

If delivery is interrupted, **Retry** sends the saved segments to the same meeting. **Finish saved segments** saves
the intention to finish using those segments; success is not a delivery receipt. A paused or blocked record may still
need **Retry**. Recovery does not create another session or automatically request a new summary.

**Export** writes a JSON recovery record, including available transcript text, to a file you choose. **Discard** asks
for confirmation and removes local recovery data; it does not erase already delivered segments or close the remote
meeting. Stop an active recording before finishing or discarding its recovery record.

If storage is unavailable, new recording is disabled. A storage or quota error can leave recent audio missing even
when one failed segment remains available to export. Only admitted saved segments have the durable guarantee. Quit
and connection changes close capture and join owned work; pending saved segments remain available for recovery.
Recovery belongs to this desktop's app data and is shared across its Dock profiles.

## Deleting

Delete a meeting from its card or the meetings list. Its transcript, items and proposals go; people stay in your
address book. Deleting the chat session keeps its meetings.

## Privacy

Meeting data stays in Orchestra's local database. Orchestra does not automatically sync it or send it to telemetry;
an explicit recovery export writes transcript data to your chosen file. Only the audio
goes to Deepgram for transcription, and the text you ask about goes to your answer model's provider.
