(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io({ transports: ["websocket", "polling"] });

  const roomInput = $("roomCode");
  const joinBtn = $("joinBtn");
  const pulseBtn = $("pulseBtn");
  const muteBtn = $("muteBtn");
  const leaveBtn = $("leaveBtn");
  const remoteAudio = $("remoteAudio");

  let joined = false;
  let peerReady = false;
  let canInitiate = false;
  let pc = null;
  let localStream = null;
  let muted = false;
  let makingOffer = false;
  let pendingCandidates = [];

  const rtcConfig = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ]
  };

  function status(id, message, state = "") {
    $(id).textContent = message;
    const dot = $(id.replace("Status", "Dot"));
    if (dot) dot.className = `dot ${state}`;
  }

  function setPeer(message, state = "") {
    $("peerStatus").textContent = message;
    $("peerDot").className = `dot ${state}`;
  }

  function updateControls() {
    joinBtn.disabled = !socket.connected || joined;
    pulseBtn.disabled = !joined || !peerReady || !canInitiate;
    muteBtn.disabled = !localStream;
    leaveBtn.disabled = !joined;
    pulseBtn.classList.toggle("active", !!pc && pc.connectionState === "connected");
  }

  socket.on("connect", () => {
    status("serverStatus", "Server online", "good");
    updateControls();
  });

  socket.on("disconnect", () => {
    status("serverStatus", "Server connection lost", "warn");
    setPeer("Reconnecting to server…", "warn");
    updateControls();
  });

  socket.on("connect_error", () => {
    status("serverStatus", "Cannot reach server", "warn");
  });

  $("generateBtn").addEventListener("click", () => {
    roomInput.value = String(Math.floor(100000 + Math.random() * 900000));
  });

  $("copyBtn").addEventListener("click", async () => {
    if (!/^\d{6}$/.test(roomInput.value)) return alert("Generate or enter a six-digit code first.");
    try {
      await navigator.clipboard.writeText(roomInput.value);
      alert("Pairing code copied. Share it privately with the other phone.");
    } catch {
      alert("Your pairing code is " + roomInput.value);
    }
  });

  roomInput.addEventListener("input", () => {
    roomInput.value = roomInput.value.replace(/\D/g, "").slice(0, 6);
  });

  joinBtn.addEventListener("click", () => {
    const roomId = roomInput.value.trim();
    if (!/^\d{6}$/.test(roomId)) return alert("Enter a six-digit pairing code.");
    socket.emit("join-room", { roomId }, (result) => {
      if (!result || !result.success) return alert(result?.message || "Could not join room.");
      joined = true;
      peerReady = !result.waitingForPeer;
      canInitiate = !!result.waitingForPeer;
      setPeer(result.message, peerReady ? "good" : "warn");
      $("callHint").textContent = peerReady
        ? "Both phones are paired. Phone A can now tap PULSE to start the call."
        : "Waiting for the second phone to join with the same code…";
      updateControls();
    });
  });

  socket.on("peer-joined", () => {
    peerReady = true;
    canInitiate = true;
    setPeer("Second phone connected. Ready to call.", "good");
    $("callHint").textContent = "Both phones are paired. Phone A can now tap PULSE to start the call.";
    updateControls();
  });

  socket.on("peer-left", async () => {
    peerReady = false;
    canInitiate = false;
    await closePeer();
    setPeer("The other phone disconnected.", "warn");
    $("callHint").textContent = "Waiting for the other phone to reconnect.";
    updateControls();
  });

  async function getMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone access needs HTTPS and a supported browser. Open the secure https:// link in Chrome.");
    }
    if (!localStream) {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
    }
    return localStream;
  }

  async function createPeer() {
    if (pc) return pc;
    pc = new RTCPeerConnection(rtcConfig);

    const stream = await getMicrophone();
    stream.getTracks().forEach(track => pc.addTrack(track, stream));

    pc.ontrack = (event) => {
      remoteAudio.srcObject = event.streams[0];
      remoteAudio.play().catch(() => {
        $("callHint").textContent = "Tap the page once to allow audio playback.";
      });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) socket.emit("ice-candidate", event.candidate.toJSON());
    };

    pc.onconnectionstatechange = () => {
      const state = pc?.connectionState;
      if (state === "connected") {
        setPeer("Voice connected", "good");
        $("callHint").textContent = "Live two-way audio is active.";
      } else if (state === "failed") {
        setPeer("Connection failed. Try again or use a TURN-enabled server.", "warn");
        $("callHint").textContent = "Some mobile networks require a TURN relay server.";
      } else if (state === "disconnected") {
        setPeer("Voice connection interrupted…", "warn");
      }
      updateControls();
    };

    return pc;
  }

  async function flushCandidates() {
    if (!pc?.remoteDescription) return;
    for (const candidate of pendingCandidates) {
      try { await pc.addIceCandidate(candidate); } catch (error) { console.warn(error); }
    }
    pendingCandidates = [];
  }

  async function startCall() {
    if (!joined || !peerReady || makingOffer) return;
    makingOffer = true;
    try {
      const connection = await createPeer();
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      socket.emit("webrtc-offer", connection.localDescription);
      $("callHint").textContent = "Calling the other phone…";
    } catch (error) {
      alert(error.message || "Could not start the call.");
    } finally {
      makingOffer = false;
      updateControls();
    }
  }

  pulseBtn.addEventListener("click", async () => {
    if (!joined || !peerReady) return;
    if (pc?.connectionState === "connected") {
      $("callHint").textContent = "Voice is already connected. Use Mute mic or Disconnect.";
      return;
    }
    await startCall();
  });

  socket.on("webrtc-offer", async (offer) => {
    try {
      const connection = await createPeer();
      await connection.setRemoteDescription(offer);
      await flushCandidates();
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      socket.emit("webrtc-answer", connection.localDescription);
      $("callHint").textContent = "Answering the other phone…";
    } catch (error) {
      console.error(error);
      setPeer("Could not answer. Please reconnect.", "warn");
    }
  });

  socket.on("webrtc-answer", async (answer) => {
    try {
      if (!pc) return;
      await pc.setRemoteDescription(answer);
      await flushCandidates();
    } catch (error) {
      console.error(error);
    }
  });

  socket.on("ice-candidate", async (candidate) => {
    if (!pc || !pc.remoteDescription) {
      pendingCandidates.push(candidate);
      return;
    }
    try { await pc.addIceCandidate(candidate); } catch (error) { console.warn(error); }
  });

  muteBtn.addEventListener("click", () => {
    if (!localStream) return;
    muted = !muted;
    localStream.getAudioTracks().forEach(track => track.enabled = !muted);
    muteBtn.textContent = muted ? "Unmute mic" : "Mute mic";
  });

  async function closePeer() {
    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.close();
      pc = null;
    }
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      localStream = null;
    }
    remoteAudio.srcObject = null;
    pendingCandidates = [];
    muted = false;
    muteBtn.textContent = "Mute mic";
    updateControls();
  }

  leaveBtn.addEventListener("click", async () => {
    socket.emit("leave-room");
    joined = false;
    peerReady = false;
    canInitiate = false;
    await closePeer();
    setPeer("Disconnected", "");
    $("callHint").textContent = "Enter a pairing code to connect again.";
    updateControls();
  });

  window.addEventListener("beforeunload", () => {
    if (joined) socket.emit("leave-room");
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(err => console.warn("Service worker:", err));
    });
  }

  updateControls();
})();