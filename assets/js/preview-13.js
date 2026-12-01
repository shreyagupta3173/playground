// For experiences still being made: shows your mirrored camera in the window.
const $ = (id) => document.getElementById(id);
const video = $('video'), canvas = $('stage'), ctx = canvas.getContext('2d');

function frame() {
  const W = Math.max(1, canvas.clientWidth), H = Math.max(1, canvas.clientHeight);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  if (video.videoWidth) {
    const s = Math.max(W / video.videoWidth, H / video.videoHeight);
    const w = video.videoWidth * s, h = video.videoHeight * s;
    ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1);
    ctx.drawImage(video, (W - w) / 2, H - h, w, h); // anchored to the bottom, like the other experiences
    ctx.restore();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function showError(message) {
  $('overlay').hidden = false;
  $('overlay-msg').textContent = message;
  $('overlay-msg').classList.add('error');
  $('btn-start').disabled = false; $('btn-start').textContent = 'Try again';
}

$('btn-start').onclick = async () => {
  $('btn-start').disabled = true; $('btn-start').textContent = 'Starting…';
  try {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('open the site through a local server');
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    await video.play();
    $('overlay').hidden = true;
    $('chip-camera').textContent = 'Camera: on';
    video.srcObject.getVideoTracks()[0].addEventListener('ended', () => showError('The camera was disconnected.'));
  } catch (err) {
    showError(err?.name === 'NotAllowedError' ? 'Camera permission was blocked. Allow it in your browser’s address bar, then try again.'
      : `Could not start the camera (${err?.message || err}).`);
  }
};
