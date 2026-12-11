<div align="center">

# 🎲 Ludo Arena

**A modern Semi-3D (2.5D) multiplayer Ludo web game for 2 to 8 players - with dynamic polygon boards, smart AI, real-time online rooms, WebRTC voice chat, spectator mode, and superhero themes.**

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-2.5D-000000?style=for-the-badge&logo=threedotjs&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![WebRTC](https://img.shields.io/badge/WebRTC-P2P%20Voice-333333?style=for-the-badge&logo=webrtc&logoColor=white)

</div>

---

## ✨ Highlights

- **Dynamic 2–8 Player Boards**: Classic **4-arm** cross board for 2–4 players, and adaptive **5-, 6-, 7-, and 8-arm polygon boards** for 5–8 players-each maintaining universal **13 track tiles** and **5 home-column tiles** per arm.
- **Semi-3D (2.5D) Tabletop Experience**: Full-screen auto-scaled board with high-DPI supersampling, `4096x4096` shadows, smooth tile-by-tile pawn gliding, click-to-roll 3D dice, outward-facing player-colored nameplates, and `360° / players` board rotation.
- **Optical Liquid Glass UI & Board**: Clearcoated `MeshPhysicalMaterial` tiles, beveled yard sockets, and pawns paired with a layered Optical Liquid Glass HUD, slide-out menu, and responsive mobile/tablet/desktop controls.

---

## 🎮 Game Modes

| Mode | Players | Key Features |
| :--- | :--- | :--- |
| **With AI** | 2–8 | **Easy (Casual)** & **Hard (Tactical)** bots, add multiple human players, optional Team-Up |
| **Offline** | 2–8 | Local pass-and-play with custom player names, colors, and auto-saved match progress |
| **Online** | 2–8 | Instant **6-char Room ID** & invite link, **5s** quick reactions, **WebRTC Voice Chat**, auto-reconnect |
| **Spectate** | Unlimited | Watch live online matches, cheer favorite players, **10s** quick reactions, listen-only voice chat |

### 🤝 Team-Up Rules
- Available for **4, 6, or 8 total players** (minimum 2 human players in *With AI* mode; max 1 bot per team).
- Strictly **2 members per team** (no solo players when Team-Up is active).
- Teammates sit **cross-adjacent** across the board center and never capture each other.

---

## 🎨 Themes & Pawn Models

- **Game Themes**: **Normal** *(Classic Gold)*, **Spider-Man** *(Web Arena)*, **Batman** *(Dark Knight)*, and **Iron Man** *(Stark Tech)* - each styling the board deck, center emblem, and every player's pawn armor/mask in their own player color.
- **Pawn Models** *(Normal theme)*: **Classic**, **Royal Crown**, **Gem Obelisk**, and **Stone Totem**.

---

## 🚀 Run Locally

```bash
npm install
npm run dev:client
```

Open `http://localhost:5173` in your browser.

---

## 🛠️ Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Three.js, Lucide Icons
- **Multiplayer & Voice**: PeerJS (WebRTC DataChannels & MediaConnections) + optional Node.js / Express / Socket.IO server

---

## 📄 License

Licensed under the [MIT License](./LICENSE).
