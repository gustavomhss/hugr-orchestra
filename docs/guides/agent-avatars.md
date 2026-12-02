# Agent avatars

Every agent can show a picture in its directory row in **Agents**. The native seats come with their own portraits. Any agent,
native or one you made, can take a picture from the library or one you upload.

## Pick or upload an avatar

1. Open **Agents** and click the agent to open its screen ([The agent screen](agent-screen.md)), or create a new one.
2. Open **Configuration**, then **Choose an avatar** (in Create agent, open **Choose an avatar** directly). Under **Avatar**, do one of these:
   - Click a picture in the library.
   - Choose **Upload image** and pick a PNG, JPEG or WebP file. The app crops it to a square and shrinks it to
     192 pixels before saving.
   - Choose **Use default** to go back to the seat's own portrait, or to the plain mark for an agent you made.
3. Save. On the agent screen, use **Save** in the bar at the bottom.

SVG files are refused, because an SVG can carry script.

## While an agent works

The directory and profile show activity from running sessions in the open project. An unknown activity source stays
unknown; the portrait itself remains an identity cue rather than a readiness claim.

## Where it is stored

The choice is saved in the agent's file under `.orchestra/agent/<id>.md`, as the `avatar` key in its front matter:

- `avatar: lib:set2-07` names a library picture.
- An uploaded image is stored inline as a `data:image/webp;base64,...` value of at most 200,000 characters.

You can edit the key by hand. A value that is neither of these makes the file fail to load, as any other invalid key
does.
