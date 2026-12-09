import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, PhoneOff, UserRound, Video, VideoOff } from 'lucide-react';
import { wsUrl } from '../lib/api';
import { cn, formatDuration } from '../lib/utils';

const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

function describeMediaError(err) {
  switch (err && err.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera or microphone permission was denied.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera or microphone was found on this device.';
    case 'NotReadableError':
      return 'Your camera or microphone is being used by another app.';
    default:
      return 'Camera and microphone are unavailable.';
  }
}

/**
 * Peer-to-peer video call. Signalling goes through /ws/signal/{roomId}:
 * the peer that joins SECOND creates the offer, the one already waiting answers.
 * If media access fails, a friendly simulated call screen is shown instead.
 */
export default function VideoCall({ roomId, role, peerLabel = 'Other participant', onClose }) {
  const [phase, setPhase] = useState('starting'); // starting | waiting | connecting | connected | mock | error
  const [errorText, setErrorText] = useState('');
  const [mockReason, setMockReason] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [seconds, setSeconds] = useState(0);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const streamRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
  }, [localStream, phase]);
  useEffect(() => {
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
  }, [remoteStream, phase]);

  useEffect(() => {
    if (phase !== 'connected' && phase !== 'mock') return undefined;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let joined = false;
    let ws = null;
    let pc = null;
    let stream = null;
    let pendingCandidates = [];
    let remoteDescriptionSet = false;

    const send = (payload) => {
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
    };

    const closePeer = () => {
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
        pc = null;
      }
      pendingCandidates = [];
      remoteDescriptionSet = false;
      setRemoteStream(null);
    };

    const createPeer = () => {
      closePeer();
      pc = new RTCPeerConnection(RTC_CONFIG);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.onicecandidate = (event) => {
        if (event.candidate) send({ type: 'candidate', candidate: event.candidate });
      };
      pc.ontrack = (event) => setRemoteStream(event.streams[0] || null);
      pc.onconnectionstatechange = () => {
        if (!pc) return;
        if (pc.connectionState === 'connected') setPhase('connected');
        if (pc.connectionState === 'failed') {
          setPhase('error');
          setErrorText('The peer-to-peer connection failed. A strict firewall or network may be blocking video.');
        }
      };
    };

    const flushCandidates = async () => {
      const queued = pendingCandidates;
      pendingCandidates = [];
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(candidate);
        } catch {
          /* a stale candidate is harmless */
        }
      }
    };

    const handleMessage = async (msg) => {
      try {
        switch (msg.type) {
          case 'room-info':
            if (msg.peers > 0) {
              setPhase('connecting');
              createPeer();
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              send({ type: 'offer', sdp: pc.localDescription });
            } else {
              setPhase('waiting');
            }
            break;
          case 'peer-joined':
            setPhase('connecting');
            createPeer();
            break;
          case 'offer': {
            if (!pc) createPeer();
            await pc.setRemoteDescription(msg.sdp);
            remoteDescriptionSet = true;
            await flushCandidates();
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            send({ type: 'answer', sdp: pc.localDescription });
            break;
          }
          case 'answer':
            if (pc) {
              await pc.setRemoteDescription(msg.sdp);
              remoteDescriptionSet = true;
              await flushCandidates();
            }
            break;
          case 'candidate':
            if (pc && remoteDescriptionSet) await pc.addIceCandidate(msg.candidate);
            else pendingCandidates.push(msg.candidate);
            break;
          case 'peer-left':
            closePeer();
            setPhase('waiting');
            break;
          default:
            break;
        }
      } catch (err) {
        setPhase('error');
        setErrorText(`Call setup failed: ${(err && err.message) || 'unknown error'}`);
      }
    };

    const start = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMockReason('This browser does not support camera access.');
        setPhase('mock');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch (err) {
        if (cancelled) return;
        setMockReason(describeMediaError(err));
        setPhase('mock');
        return;
      }
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setLocalStream(stream);

      ws = new WebSocket(wsUrl(`/ws/signal/${encodeURIComponent(roomId)}`, role));
      ws.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        joined = true;
        handleMessage(msg);
      };
      ws.onclose = (event) => {
        if (cancelled) return;
        if (event.code === 4409) {
          setPhase('error');
          setErrorText('This call already has two participants.');
        } else if (!joined) {
          setPhase('error');
          setErrorText('Could not reach the call server. It may be waking up, so close this window and try again in a minute.');
        }
      };
    };

    start();

    return () => {
      cancelled = true;
      if (ws) {
        ws.onclose = null;
        ws.onmessage = null;
        ws.close();
      }
      closePeer();
      if (stream) stream.getTracks().forEach((track) => track.stop());
    };
  }, [roomId, role]);

  const toggleMic = () => {
    const next = !micOn;
    if (streamRef.current) streamRef.current.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
  };
  const toggleCam = () => {
    const next = !camOn;
    if (streamRef.current) streamRef.current.getVideoTracks().forEach((t) => (t.enabled = next));
    setCamOn(next);
  };

  const statusText = {
    starting: 'Starting camera…',
    waiting: `Waiting for ${peerLabel} to join…`,
    connecting: 'Connecting…',
    connected: 'Connected',
    mock: 'Demo call (simulated)',
    error: 'Call problem',
  }[phase];

  const controlClass = (off) =>
    cn(
      'flex h-12 w-12 items-center justify-center rounded-full text-white transition-colors',
      off ? 'bg-red-600 hover:bg-red-700' : 'bg-slate-700 hover:bg-slate-600',
    );

  return (
    <div role="dialog" aria-modal="true" aria-label="Video call" className="fixed inset-0 z-50 flex flex-col bg-slate-900 text-white">
      <div className="flex items-center justify-between px-4 py-3 text-sm">
        <div>
          <p className="font-semibold">Video call</p>
          <p className="text-slate-300" role="status">
            {statusText}
          </p>
        </div>
        {(phase === 'connected' || phase === 'mock') && (
          <span className="rounded-full bg-slate-800 px-3 py-1 font-mono">{formatDuration(seconds)}</span>
        )}
      </div>

      {phase === 'mock' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
          <div className="flex items-center gap-8">
            <span className="call-pulse flex h-24 w-24 items-center justify-center rounded-full bg-teal-600">
              <UserRound className="h-12 w-12" aria-hidden="true" />
            </span>
            <span className="call-pulse flex h-24 w-24 items-center justify-center rounded-full bg-indigo-600" style={{ animationDelay: '0.6s' }}>
              <UserRound className="h-12 w-12" aria-hidden="true" />
            </span>
          </div>
          <div className="max-w-md space-y-2">
            <p className="text-lg font-semibold">This is a demo call screen</p>
            <p className="text-sm text-slate-300">
              {mockReason} Real video needs camera and microphone access, so this simulated call lets you explore the flow
              without it. Allow access in your browser and start the call again to try live video.
            </p>
          </div>
        </div>
      ) : (
        <div className="relative flex-1 overflow-hidden bg-slate-950">
          <video ref={remoteVideoRef} autoPlay playsInline className="h-full w-full object-cover" />
          {!remoteStream && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <span className="call-pulse flex h-24 w-24 items-center justify-center rounded-full bg-slate-700">
                <UserRound className="h-12 w-12" aria-hidden="true" />
              </span>
              {phase === 'error' ? (
                <>
                  <p className="max-w-md text-sm text-red-200" role="alert">
                    {errorText}
                  </p>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setMockReason('Live video is unavailable right now.');
                      setPhase('mock');
                    }}
                  >
                    Use demo call screen
                  </button>
                </>
              ) : (
                <p className="flex items-center gap-2 text-sm text-slate-300">
                  {phase !== 'waiting' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {statusText}
                </p>
              )}
            </div>
          )}
          <div className="absolute bottom-4 right-4 h-32 w-24 overflow-hidden rounded-xl border border-slate-600 bg-slate-800 shadow-lg sm:h-40 sm:w-32">
            <video ref={localVideoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />
            {!camOn && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-800">
                <VideoOff className="h-6 w-6 text-slate-300" aria-hidden="true" />
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-center gap-4 px-4 py-4">
        <button
          type="button"
          onClick={toggleMic}
          aria-pressed={!micOn}
          aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
          className={controlClass(!micOn)}
        >
          {micOn ? <Mic className="h-5 w-5" aria-hidden="true" /> : <MicOff className="h-5 w-5" aria-hidden="true" />}
        </button>
        <button
          type="button"
          onClick={toggleCam}
          aria-pressed={!camOn}
          aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
          className={controlClass(!camOn)}
        >
          {camOn ? <Video className="h-5 w-5" aria-hidden="true" /> : <VideoOff className="h-5 w-5" aria-hidden="true" />}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="End call"
          className="flex h-12 w-16 items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-700"
        >
          <PhoneOff className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}