import { useEffect, useRef, useState, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { P2PRoomClient } from '../services/p2pRoomClient';

export interface VoiceParticipant {
  id: string;
  name: string;
  role: 'player' | 'spectator';
  canSpeak: boolean;
  muted: boolean;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function useVoiceChat(
  socket: Socket | P2PRoomClient | null,
  role: 'player' | 'spectator' | null,
  participants: VoiceParticipant[]
) {
  const [inVoice, setInVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(role === 'spectator');
  const [micError, setMicError] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  const cleanupPeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.close();
      peersRef.current.delete(peerId);
    }
    const audio = audioElsRef.current.get(peerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      audioElsRef.current.delete(peerId);
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string, initiator: boolean) => {
      if (!socket) return null;
      if (peersRef.current.has(peerId)) {
        return peersRef.current.get(peerId)!;
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peersRef.current.set(peerId, pc);

      if (localStreamRef.current && role === 'player') {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      } else {
        // Listen-only transceiver for spectators or mic-less listeners
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          socket.emit('webrtc_ice', { toPeerId: peerId, candidate: e.candidate });
        }
      };

      pc.ontrack = (e) => {
        const [stream] = e.streams;
        if (!stream) return;
        let audio = audioElsRef.current.get(peerId);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          document.body.appendChild(audio);
          audioElsRef.current.set(peerId, audio);
        }
        audio.srcObject = stream;
        audio.play().catch(() => {});
      };

      if (initiator) {
        pc.createOffer({ offerToReceiveAudio: true })
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (pc.localDescription) {
              socket.emit('webrtc_offer', { toPeerId: peerId, sdp: pc.localDescription });
            }
          })
          .catch(() => {});
      }

      return pc;
    },
    [socket, role]
  );

  const joinVoice = useCallback(async () => {
    if (!socket || inVoice) return;
    setMicError(null);

    if (socket instanceof P2PRoomClient) {
      const res = await socket.joinVoiceP2P(role || 'spectator');
      setIsMuted(res.muted);
      if (res.error) setMicError(res.error);
      setInVoice(true);
      return;
    }

    if (role === 'player') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        localStreamRef.current = stream;
        setIsMuted(false);
      } catch {
        setMicError('Microphone permission denied. Joined in listen-only mode.');
        setIsMuted(true);
      }
    } else {
      // Spectators are strictly listen-only
      setIsMuted(true);
    }

    setInVoice(true);
    socket.emit('voice_join');

    // Initiate connections to existing voice participants
    participants.forEach((p) => {
      if (p.id !== socket.id) {
        createPeerConnection(p.id, true);
      }
    });
  }, [socket, inVoice, role, participants, createPeerConnection]);

  const leaveVoice = useCallback(() => {
    if (!socket) return;
    if (socket instanceof P2PRoomClient) {
      socket.leaveVoiceP2P();
      setInVoice(false);
      return;
    }
    socket.emit('voice_leave');
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    Array.from(peersRef.current.keys()).forEach(cleanupPeer);
    setInVoice(false);
  }, [socket, cleanupPeer]);

  const toggleMute = useCallback(() => {
    if (role !== 'player' || !socket) return;
    if (socket instanceof P2PRoomClient) {
      const nextMuted = !isMuted;
      socket.toggleMuteP2P(nextMuted);
      setIsMuted(nextMuted);
      return;
    }
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
    socket.emit('voice_mute_toggle', { muted: nextMuted });
  }, [role, isMuted, socket]);

  useEffect(() => {
    if (!socket) return;

    const onOffer = async ({ fromPeerId, sdp }: { fromPeerId: string; sdp: RTCSessionDescriptionInit }) => {
      if (!inVoice) return;
      const pc = createPeerConnection(fromPeerId, false);
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('webrtc_answer', { toPeerId: fromPeerId, sdp: pc.localDescription });
    };

    const onAnswer = async ({ fromPeerId, sdp }: { fromPeerId: string; sdp: RTCSessionDescriptionInit }) => {
      const pc = peersRef.current.get(fromPeerId);
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    };

    const onIce = async ({ fromPeerId, candidate }: { fromPeerId: string; candidate: RTCIceCandidateInit }) => {
      const pc = peersRef.current.get(fromPeerId);
      if (!pc) return;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE
      }
    };

    const onPeerLeft = ({ id }: { id: string }) => {
      cleanupPeer(id);
    };

    socket.on('webrtc_offer', onOffer);
    socket.on('webrtc_answer', onAnswer);
    socket.on('webrtc_ice', onIce);
    socket.on('voice_peer_left', onPeerLeft);

    return () => {
      socket.off('webrtc_offer', onOffer);
      socket.off('webrtc_answer', onAnswer);
      socket.off('webrtc_ice', onIce);
      socket.off('voice_peer_left', onPeerLeft);
    };
  }, [socket, inVoice, createPeerConnection, cleanupPeer]);

  useEffect(() => {
    return () => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      Array.from(peersRef.current.keys()).forEach(cleanupPeer);
    };
  }, [cleanupPeer]);

  return {
    inVoice,
    isMuted,
    micError,
    canSpeak: role === 'player' && Boolean(localStreamRef.current || !inVoice),
    joinVoice,
    leaveVoice,
    toggleMute,
  };
}
