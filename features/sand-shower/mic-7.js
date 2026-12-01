// Microphone → snap listener. Sound is analysed on this device and never recorded or played back.

export class SnapMic {
  constructor(onSnap) {
    this.onSnap = onSnap;
    this.state = 'off';   // 'off' | 'starting' | 'on' | 'blocked' | 'failed'
    this.level = 0;
    this.sensitivity = 0.6;
    this.node = null;
  }

  /** Call from a click, because browsers only start audio after one. */
  async start() {
    if (this.state === 'on' || this.state === 'starting') return;
    this.state = 'starting';
    let stream, audio;
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      // the usual voice clean-up filters would erase a snap, so switch them off
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false,
      });
      await audio.audioWorklet.addModule(new URL('./snap-worklet-7.js', import.meta.url));
      this.node = new AudioWorkletNode(audio, 'snap-listener');
      this.node.port.onmessage = ({ data }) => {
        if (data.snap) this.onSnap();
        else this.level = data.level;
      };
      const silent = audio.createGain();
      silent.gain.value = 0; // keeps the audio graph running without playing the microphone
      audio.createMediaStreamSource(stream).connect(this.node).connect(silent).connect(audio.destination);
      await audio.resume();
      this.audio = audio;
      this.setSensitivity(this.sensitivity);
      this.state = 'on';
      stream.getAudioTracks()[0].addEventListener('ended', () => { this.state = 'failed'; });
    } catch (err) {
      console.error('[sand] microphone failed', err);
      stream?.getTracks().forEach((t) => t.stop());
      audio?.close();
      this.state = err?.name === 'NotAllowedError' ? 'blocked' : 'failed';
    }
  }

  setSensitivity(v) {
    this.sensitivity = v;
    this.node?.port.postMessage({ sensitivity: v });
  }
}
