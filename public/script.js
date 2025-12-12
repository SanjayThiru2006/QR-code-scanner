// script.js
const socket = io();
let pc = null;
let localStream = null;
let screenStream = null;
let roomId = null;

const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const joinBtn = document.getElementById('joinBtn');
const roomInput = document.getElementById('roomInput');
const nameInput = document.getElementById('nameInput');

const toggleAudioBtn = document.getElementById('toggleAudioBtn');
const toggleVideoBtn = document.getElementById('toggleVideoBtn');
const shareScreenBtn = document.getElementById('shareScreenBtn');
const stopShareBtn = document.getElementById('stopShareBtn');

const chatInput = document.getElementById('chatInput');
const sendChatBtn = document.getElementById('sendChatBtn');
const messages = document.getElementById('messages');

async function getLocalMedia() {
  if (!localStream) {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localVideo.srcObject = localStream;
  }
  return localStream;
}

function createPeerConnection() {
  pc = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
  });

  // attach remote tracks
  pc.ontrack = e => {
    remoteVideo.srcObject = e.streams[0];
  };

  // send ICE candidates to peer via server
  pc.onicecandidate = e => {
    if (e.candidate) {
      socket.emit('candidate', { roomId, candidate: e.candidate });
    }
  };
}

joinBtn.onclick = async () => {
  if (!roomInput.value) return alert('Enter room ID');
  roomId = roomInput.value;
  const name = nameInput.value || 'Guest';
  await getLocalMedia();
  createPeerConnection();

  // add local tracks to peer connection
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

  socket.emit('join', roomId);

  // create and send offer
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit('offer', { roomId, sdp: offer });
};

// Signaling handlers
socket.on('peer-joined', id => {
  logMessage('system', 'A peer joined the room.');
});

socket.on('offer', async ({ from, sdp }) => {
  // if we don't have local media yet, get it
  await getLocalMedia();
  createPeerConnection();
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

  await pc.setRemoteDescription(new RTCSessionDescription(sdp));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket.emit('answer', { roomId, sdp: answer });
});

socket.on('answer', async ({ from, sdp }) => {
  if (!pc) createPeerConnection();
  await pc.setRemoteDescription(new RTCSessionDescription(sdp));
});

socket.on('candidate', async ({ from, candidate }) => {
  try {
    await pc.addIceCandidate(new RTCIceCandidate(candidate));
  } catch (e) {
    console.warn('Error adding candidate', e);
  }
});

socket.on('peer-left', id => {
  logMessage('system', 'Peer left the room.');
  // clean remote video
  remoteVideo.srcObject = null;
  if (pc) {
    pc.close();
    pc = null;
  }
});

// ----- chat -----
sendChatBtn.onclick = () => {
  const text = chatInput.value.trim();
  if (!text || !roomId) return;
  const name = nameInput.value || 'Guest';
  socket.emit('chat', { roomId, message: text, name });
  chatInput.value = '';
};

socket.on('chat', ({ name, message, time }) => {
  logMessage(name, message);
});

function logMessage(name, message) {
  const el = document.createElement('div');
  el.innerHTML = `<strong>${escapeHtml(name)}:</strong> ${escapeHtml(message)}`;
  messages.appendChild(el);
  messages.scrollTop = messages.scrollHeight;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

// ----- mute/unmute -----
toggleAudioBtn.onclick = () => {
  if (!localStream) return;
  const audioTracks = localStream.getAudioTracks();
  if (!audioTracks.length) return;
  audioTracks.forEach(t => t.enabled = !t.enabled);
  toggleAudioBtn.textContent = audioTracks[0].enabled ? 'Mute Audio' : 'Unmute Audio';
};

toggleVideoBtn.onclick = () => {
  if (!localStream) return;
  const videoTracks = localStream.getVideoTracks();
  if (!videoTracks.length) return;
  videoTracks.forEach(t => t.enabled = !t.enabled);
  toggleVideoBtn.textContent = videoTracks[0].enabled ? 'Stop Video' : 'Start Video';
};

// ----- screen sharing -----
shareScreenBtn.onclick = async () => {
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    // replace video sender track if exists
    const screenTrack = screenStream.getVideoTracks()[0];
    const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
    if (sender) {
      sender.replaceTrack(screenTrack);
    } else {
      pc.addTrack(screenTrack, screenStream);
    }
    // show localVideo preview of screen
    localVideo.srcObject = screenStream;

    // handle stop sharing
    screenTrack.onended = () => stopScreenShare();
    shareScreenBtn.style.display = 'none';
    stopShareBtn.style.display = 'inline';
  } catch (e) {
    console.warn('Screen share failed', e);
  }
};

stopShareBtn.onclick = () => stopScreenShare();

function stopScreenShare() {
  if (!screenStream) return;
  const screenTrack = screenStream.getVideoTracks()[0];
  if (screenTrack) screenTrack.stop();
  // restore camera video
  if (localStream) {
    const cameraTrack = localStream.getVideoTracks()[0];
    const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
    if (sender && cameraTrack) sender.replaceTrack(cameraTrack);
    localVideo.srcObject = localStream;
  }
  screenStream = null;
  stopShareBtn.style.display = 'none';
  shareScreenBtn.style.display = 'inline';
}
