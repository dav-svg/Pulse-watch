# Pulse Watch — starter release

A browser-based two-phone voice communication app using:
- Express + Socket.IO for pairing and WebRTC signalling
- WebRTC for encrypted peer-to-peer audio
- A six-digit room code, maximum two phones per room
- Microphone permission, mute and disconnect controls

## Requirements
- Node.js 20 or newer
- HTTPS hosting for microphone access on phones (localhost is allowed for local testing)
- Chrome on Android is recommended

## Run on your computer
1. Install Node.js 20+.
2. Open a terminal in this folder.
3. Run `npm install`.
4. Run `npm start`.
5. Open `http://localhost:3000` on the computer.

For a phone to use the microphone, deploy behind HTTPS. Opening the computer's plain HTTP address on a phone usually will not allow microphone access.

## Deploy to Render
1. Create a GitHub repository and upload every file in this project, keeping the `public` folder.
2. In Render, create a **Web Service** and connect that repository.
3. Set Runtime to Node.
4. Build command: `npm install`
5. Start command: `npm start`
6. Deploy and wait for the service to become live.
7. Open the HTTPS URL Render gives you on both phones.

The hosting provider's free-tier availability, sleep behavior and limits can change. Check its current plan before relying on it.

## Pair the phones
1. Open the HTTPS URL on Phone A.
2. Tap Generate code, then Copy code.
3. Open the same URL on Phone B and enter that six-digit code.
4. Tap Join Phone Pair on both phones.
5. When the page says the second phone joined, tap PULSE on either phone.
6. Allow microphone access on both phones.
7. Speak. Use Mute mic or Disconnect when finished.

## Important networking limitation
This starter includes public STUN servers, but no TURN relay. Some mobile carriers, office Wi-Fi networks, CGNAT and restrictive firewalls prevent direct peer-to-peer connectivity. For reliable production use, add a TURN service and supply its credentials through server-side environment variables; do not put permanent TURN secrets in public frontend code. If calls fail on some networks, this is the likely reason.

## Security and privacy
- WebRTC encrypts media in transit, but the six-digit code is not user authentication. Share it only with the intended person.
- This starter has no user accounts, abuse reporting, call logs, emergency calling, or guaranteed uptime.
- Do not use it for emergency communications or covert monitoring.
- The app does not intentionally record or store audio.
- Use a production host with HTTPS, keep dependencies updated, and add TURN, rate limits, room expiry and stronger authentication before public commercial launch.

## Files
- `server.js`: Express and Socket.IO signalling server
- `public/index.html`: app interface
- `public/app.js`: WebRTC client
- `public/manifest.json`: installable web-app metadata
- `public/sw.js`: service worker for app-shell caching
- `public/icon.svg`: app icon
