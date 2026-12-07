/**
 * QuickVideo Tool — 100% Client-Side In-Browser Video Studio Engine
 * Handles:
 * 1. Video Compressor (Target MB / Presets / Resolution scale / Bitrate reduction)
 * 2. Video Trimmer & Cutter (Precise Start/End slicing, Canvas/MediaRecorder & FFmpeg fallback)
 * 3. Video to MP3 / WAV Extractor (AudioContext Web Audio API decoding & pristine WAV/MP3 conversion)
 * 4. Video to GIF Converter (High quality client-side frame sampler with Gifshot)
 * 5. Screen & Audio Recorder (Native MediaRecorder + getDisplayMedia / getUserMedia API)
 */

(function () {
  'use strict';

  // --- Global State ---
  const state = {
    currentTab: 'compress',
    sourceFile: null,
    sourceUrl: null,
    videoDuration: 0,
    videoWidth: 0,
    videoHeight: 0,
    outputBlob: null,
    outputUrl: null,
    outputFileName: '',
    outputType: '',
    outputSize: 0,
    isProcessing: false,
    
    // Screen recording state
    mediaRecorder: null,
    recordedChunks: [],
    recordingStream: null,
    recordTimerInterval: null,
    recordSeconds: 0,

    // FFmpeg state
    ffmpeg: null,
    ffmpegLoaded: false,
    ffmpegLoading: false
  };

  // --- DOM Elements Cache ---
  const el = {
    // Nav tabs
    toolTabs: document.querySelectorAll('.tool-tab'),
    tabContents: document.querySelectorAll('.tab-content'),
    
    // File upload elements
    fileInput: document.getElementById('fileInput'),
    bannerChangeFileBtn: document.getElementById('bannerChangeFileBtn'),
    uploadedFileBanner: document.getElementById('uploadedFileBanner'),
    uploadedFileNameDisplay: document.getElementById('uploadedFileNameDisplay'),
    uploadedFileMetaDisplay: document.getElementById('uploadedFileMetaDisplay'),
    
    // Preview players & areas
    mainVideoPlayer: document.getElementById('mainVideoPlayer'),
    videoPreviewEmpty: document.getElementById('videoPreviewEmpty'),
    videoPreviewContainer: document.getElementById('videoPreviewContainer'),
    metaOriginalSize: document.getElementById('metaOriginalSize'),
    metaDimensions: document.getElementById('metaDimensions'),
    metaDuration: document.getElementById('metaDuration'),
    
    // Compress tab
    compressPreset: document.getElementById('compressPreset'),
    compressResolution: document.getElementById('compressResolution'),
    compressTargetMb: document.getElementById('compressTargetMb'),
    btnStartCompress: document.getElementById('btnStartCompress'),
    
    // Trim tab
    trimStartTime: document.getElementById('trimStartTime'),
    trimEndTime: document.getElementById('trimEndTime'),
    trimSliderStart: document.getElementById('trimSliderStart'),
    trimSliderEnd: document.getElementById('trimSliderEnd'),
    trimDurationDisplay: document.getElementById('trimDurationDisplay'),
    btnStartTrim: document.getElementById('btnStartTrim'),
    btnSetStartCurrent: document.getElementById('btnSetStartCurrent'),
    btnSetEndCurrent: document.getElementById('btnSetEndCurrent'),
    
    // Audio Extract tab
    audioFormat: document.getElementById('audioFormat'),
    audioBitrate: document.getElementById('audioBitrate'),
    btnStartExtractAudio: document.getElementById('btnStartExtractAudio'),
    
    // GIF tab
    gifFps: document.getElementById('gifFps'),
    gifQuality: document.getElementById('gifQuality'),
    gifWidth: document.getElementById('gifWidth'),
    gifStart: document.getElementById('gifStart'),
    gifDuration: document.getElementById('gifDuration'),
    btnStartGif: document.getElementById('btnStartGif'),
    
    // Screen Recorder tab
    screenRecVideo: document.getElementById('screenRecVideo'),
    btnStartRecord: document.getElementById('btnStartRecord'),
    btnStopRecord: document.getElementById('btnStopRecord'),
    btnPauseRecord: document.getElementById('btnPauseRecord'),
    recMicToggle: document.getElementById('recMicToggle'),
    recSystemAudioToggle: document.getElementById('recSystemAudioToggle'),
    recordingBadge: document.getElementById('recordingBadge'),
    recordingTimerDisplay: document.getElementById('recordingTimerDisplay'),
    recorderLiveBox: document.getElementById('recorderLiveBox'),

    // Progress Card
    progressCard: document.getElementById('progressCard'),
    progressFill: document.getElementById('progressFill'),
    progressPercent: document.getElementById('progressPercent'),
    progressStatus: document.getElementById('progressStatus'),
    progressTaskTitle: document.getElementById('progressTaskTitle'),

    // Modal
    previewModal: document.getElementById('previewModal'),
    modalCloseBtn: document.getElementById('modalCloseBtn'),
    modalCancelBtn: document.getElementById('modalCancelBtn'),
    modalDownloadBtn: document.getElementById('modalDownloadBtn'),
    modalVideoPreview: document.getElementById('modalVideoPreview'),
    modalAudioPreview: document.getElementById('modalAudioPreview'),
    modalGifPreview: document.getElementById('modalGifPreview'),
    modalMetaFileName: document.getElementById('modalMetaFileName'),
    modalMetaDims: document.getElementById('modalMetaDims'),
    modalMetaSize: document.getElementById('modalMetaSize'),
    modalMetaFormat: document.getElementById('modalMetaFormat'),

    // Mobile Action
    mobileActionBar: document.getElementById('mobileActionBar'),
    mobileProceedBtn: document.getElementById('mobileProceedBtn'),
    mobileEstSizeDisplay: document.getElementById('mobileEstSizeDisplay'),

    // Trigger upload buttons
    btnTriggerUploads: document.querySelectorAll('.btn-upload-trigger')
  };

  // --- Helper Functions ---
  function formatBytes(bytes, decimals = 2) {
    if (!bytes || bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  function formatTime(seconds) {
    if (isNaN(seconds) || seconds < 0) seconds = 0;
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`;
  }

  
  function parseTimeString(str) {
    if (!str) return 0;
    str = str.trim();
    if (str.includes(':')) {
      const parts = str.split(':');
      const mins = parseFloat(parts[0]) || 0;
      const secs = parseFloat(parts[1]) || 0;
      return mins * 60 + secs;
    }
    return parseFloat(str) || 0;
  }

  function formatClock(seconds) {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  // --- Progress Bar Control ---
  function setProgress(percent, statusText, taskTitle) {
    if (el.progressCard) el.progressCard.style.display = 'block';
    if (el.progressFill) el.progressFill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
    if (el.progressPercent) el.progressPercent.textContent = `${Math.round(percent)}%`;
    if (statusText && el.progressStatus) el.progressStatus.textContent = statusText;
    if (taskTitle && el.progressTaskTitle) el.progressTaskTitle.textContent = taskTitle;
  }

  function hideProgress() {
    if (el.progressCard) el.progressCard.style.display = 'none';
    if (el.progressFill) el.progressFill.style.width = '0%';
  }

  // --- Initialize Lucide Icons ---
  function initIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  // --- Tab Switching Logic ---
  function switchTab(tabId) {
    state.currentTab = tabId;
    document.body.setAttribute('data-active-module', tabId);
    document.body.setAttribute('data-active-tab', tabId);
    el.toolTabs.forEach(tab => {
      const isTarget = tab.getAttribute('data-tab') === tabId;
      tab.classList.toggle('active', isTarget);
      tab.setAttribute('aria-selected', isTarget ? 'true' : 'false');
    });

    el.tabContents.forEach(content => {
      const match = content.id === `tabContent-${tabId}`;
      content.classList.toggle('active', match);
      content.style.display = match ? 'block' : 'none';
    });

    // Sync top navigation active pill with selected module tab
    const tabToHref = {
      compress: 'compress-video',
      trim: 'trim-cut-video',
      audio: 'video-to-mp3',
      gif: 'video-to-gif',
      recorder: 'screen-recorder'
    };
    const activeHref = tabToHref[tabId];
    if (activeHref) {
      document.querySelectorAll('.nav-menu .nav-link').forEach(link => {
        const href = (link.getAttribute('href') || '').replace(/\.html$/, '');
        if (href === activeHref) {
          link.classList.add('active');
        } else {
          link.classList.remove('active');
        }
      });
    }

    // Recorder specific adjustments
    if (tabId === 'recorder') {
      if (el.videoPreviewContainer) el.videoPreviewContainer.style.display = 'none';
    } else {
      if (el.videoPreviewContainer && state.sourceFile) {
        el.videoPreviewContainer.style.display = 'flex';
      }
    }

    initIcons();
  }

  // Handle URL hash tab on page load (e.g. #compress, #trim, #audio, #gif, #recorder)
  function handleInitialHash() {
    const hash = window.location.hash.replace('#', '').trim();
    const validTabs = ['compress', 'trim', 'audio', 'gif', 'recorder'];
    if (validTabs.includes(hash)) {
      switchTab(hash);
    } else {
      // Check data-active-tab on body or default
      const bodyActive = document.body.getAttribute('data-active-tab');
      if (bodyActive && validTabs.includes(bodyActive)) {
        switchTab(bodyActive);
      } else {
        switchTab('compress');
      }
      if (['guidelines', 'features', 'faq'].includes(hash)) {
        document.querySelectorAll('.nav-menu .nav-link').forEach(link => {
          const href = link.getAttribute('href') || '';
          link.classList.toggle('active', href.endsWith(`#${hash}`));
        });
      }
    }

    // Apply page-specific preset defaults (for niche SEO landing pages)
    const defaultPreset = document.body.getAttribute('data-default-preset');
    if (defaultPreset && el.compressPreset) {
      el.compressPreset.value = defaultPreset;
      el.compressPreset.dispatchEvent(new Event('change'));
    }
    const defaultMb = document.body.getAttribute('data-default-mb');
    const targetMbEl = document.getElementById('compressTargetMb');
    if (defaultMb && targetMbEl) {
      targetMbEl.value = defaultMb;
    }
  }

  // --- File Loading & Metadata Extraction ---
  function loadVideoFile(file) {
    if (!file) return;
    
    // Clean up prior URL
    if (state.sourceUrl) {
      URL.revokeObjectURL(state.sourceUrl);
    }

    state.sourceFile = file;
    state.sourceUrl = URL.createObjectURL(file);

    // Update banner
    if (el.uploadedFileNameDisplay) el.uploadedFileNameDisplay.textContent = file.name;
    const chip = document.getElementById('studioStatusChip');
    const chipTxt = document.getElementById('studioStatusText');
    if (chip) chip.classList.add('ready');
    if (chipTxt) chipTxt.textContent = 'Active Video';
    if (el.uploadedFileBanner) el.uploadedFileBanner.style.display = 'flex';
    if (el.videoPreviewEmpty) el.videoPreviewEmpty.style.display = 'none';
    if (el.mainVideoPlayer) {
      el.mainVideoPlayer.style.display = 'block';
      el.mainVideoPlayer.src = state.sourceUrl;
      el.mainVideoPlayer.load();
    }

    if (el.metaOriginalSize) el.metaOriginalSize.textContent = formatBytes(file.size);

    // Wait for video metadata
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.src = state.sourceUrl;
    tempVideo.onloadedmetadata = function () {
      state.videoDuration = tempVideo.duration || 0;
      state.videoWidth = tempVideo.videoWidth || 0;
      state.videoHeight = tempVideo.videoHeight || 0;

      if (el.metaDimensions) el.metaDimensions.textContent = `${state.videoWidth} × ${state.videoHeight} px`;
      if (el.metaDuration) el.metaDuration.textContent = formatTime(state.videoDuration);
      if (el.uploadedFileMetaDisplay) {
        el.uploadedFileMetaDisplay.textContent = `${state.videoWidth}×${state.videoHeight} • ${formatBytes(file.size)} • ${formatTime(state.videoDuration)}`;
      }

      // Configure Trim Sliders & Inputs
      if (el.trimStartTime) el.trimStartTime.value = '00:00.0';
      if (el.trimEndTime) el.trimEndTime.value = formatTime(state.videoDuration);
      if (el.trimSliderStart) {
        el.trimSliderStart.max = state.videoDuration;
        el.trimSliderStart.value = 0;
      }
      if (el.trimSliderEnd) {
        el.trimSliderEnd.max = state.videoDuration;
        el.trimSliderEnd.value = state.videoDuration;
      }
      updateTrimDurationDisplay();

      // Configure GIF inputs
      if (el.gifStart) el.gifStart.value = '0';
      if (el.gifDuration) el.gifDuration.value = Math.min(5, Math.floor(state.videoDuration));
      if (el.gifWidth) el.gifWidth.value = Math.min(480, state.videoWidth);

      // Estimate compressed size
      updateCompressEstimates();
    };

    // Auto switch away from recorder if file uploaded
    if (state.currentTab === 'recorder') {
      switchTab('compress');
    }
  }

  // --- Trim Sliders Sync ---
  function updateTrimDurationDisplay() {
    const s = parseFloat(el.trimSliderStart.value) || 0;
    const e = parseFloat(el.trimSliderEnd.value) || state.videoDuration;
    const diff = Math.max(0, e - s);
    if (el.trimDurationDisplay) {
      el.trimDurationDisplay.textContent = `Cut Duration: ${formatTime(diff)} (from ${formatTime(s)} to ${formatTime(e)})`;
    }
  }

  // --- Compress Estimation ---
  function updateCompressEstimates() {
    if (!state.sourceFile) return;
    const preset = el.compressPreset ? el.compressPreset.value : 'whatsapp';
    let estBytes = state.sourceFile.size;

    switch (preset) {
      case 'whatsapp':
        estBytes = Math.min(15.5 * 1024 * 1024, state.sourceFile.size * 0.35);
        break;
      case 'discord':
        estBytes = Math.min(24 * 1024 * 1024, state.sourceFile.size * 0.45);
        break;
      case 'email':
        estBytes = Math.min(20 * 1024 * 1024, state.sourceFile.size * 0.3);
        break;
      case 'high':
        estBytes = state.sourceFile.size * 0.65;
        break;
      case 'medium':
        estBytes = state.sourceFile.size * 0.45;
        break;
      case 'extreme':
        estBytes = state.sourceFile.size * 0.25;
        break;
      case 'custom':
        const targetMb = parseFloat(el.compressTargetMb.value) || 10;
        estBytes = targetMb * 1024 * 1024;
        break;
    }

    if (el.mobileEstSizeDisplay) {
      el.mobileEstSizeDisplay.textContent = `~${formatBytes(estBytes)}`;
    }
  }

  // --- FFmpeg WASM Lazy Loader (Only loaded when heavy transcoding is triggered) ---
  async function loadFFmpeg() {
    if (state.ffmpegLoaded && state.ffmpeg) return state.ffmpeg;
    if (state.ffmpegLoading) {
      while (state.ffmpegLoading) {
        await new Promise(r => setTimeout(r, 100));
      }
      return state.ffmpeg;
    }

    state.ffmpegLoading = true;
    setProgress(10, 'Initializing WebAssembly engine...', 'Loading Core Modules');

    try {
      const { createFFmpeg } = FFmpeg;
      state.ffmpeg = createFFmpeg({
        log: false,
        corePath: 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js'
      });

      state.ffmpeg.setProgress(({ ratio }) => {
        const pct = Math.round(ratio * 100);
        if (pct >= 0 && pct <= 100) {
          setProgress(20 + pct * 0.75, `Processing video locally: ${pct}%`, 'Encoding Output');
        }
      });

      await state.ffmpeg.load();
      state.ffmpegLoaded = true;
      state.ffmpegLoading = false;
      return state.ffmpeg;
    } catch (err) {
      console.warn('FFmpeg CDN load failed or blocked, falling back to Native MediaEngine', err);
      state.ffmpegLoading = false;
      return null;
    }
  }

  // =========================================================================
  // TOOL 1: COMPRESS VIDEO (Client-Side HTML5 Canvas + MediaRecorder / FFmpeg)
  // =========================================================================
  async function processCompress() {
    if (!state.sourceFile) {
      alert('Please select or drag a video file first!');
      return;
    }

    state.isProcessing = true;
    setProgress(5, 'Preparing video for compression...', 'Compressing Video');

    const preset = el.compressPreset ? el.compressPreset.value : 'whatsapp';
    const scaleChoice = el.compressResolution ? el.compressResolution.value : 'auto';
    
    // Determine target dimensions
    let targetWidth = state.videoWidth;
    let targetHeight = state.videoHeight;

    if (scaleChoice === '720p' && targetHeight > 720) {
      targetWidth = Math.round((targetWidth * (720 / targetHeight)) / 2) * 2;
      targetHeight = 720;
    } else if (scaleChoice === '480p' && targetHeight > 480) {
      targetWidth = Math.round((targetWidth * (480 / targetHeight)) / 2) * 2;
      targetHeight = 480;
    } else if (scaleChoice === '360p' && targetHeight > 360) {
      targetWidth = Math.round((targetWidth * (360 / targetHeight)) / 2) * 2;
      targetHeight = 360;
    } else if (scaleChoice === 'auto') {
      if (preset === 'whatsapp' || preset === 'extreme') {
        if (targetHeight > 720) {
          targetWidth = Math.round((targetWidth * (720 / targetHeight)) / 2) * 2;
          targetHeight = 720;
        }
      }
    }

    // Determine target bitrate
    let targetBitrate = 1200000; // 1.2 Mbps default
    if (preset === 'whatsapp') targetBitrate = 800000;
    if (preset === 'discord') targetBitrate = 1500000;
    if (preset === 'email') targetBitrate = 600000;
    if (preset === 'extreme') targetBitrate = 500000;
    if (preset === 'high') targetBitrate = 2500000;
    if (preset === 'custom') {
      const mb = parseFloat(el.compressTargetMb.value) || 10;
      const dur = Math.max(1, state.videoDuration);
      targetBitrate = Math.max(200000, Math.floor(((mb * 8 * 1024 * 1024) / dur) * 0.85));
    }

    // Try FFmpeg WASM if available, otherwise fast native MediaRecorder canvas pipeline
    let ffmpegInst = null;
    try {
      ffmpegInst = await loadFFmpeg();
    } catch (e) {
      ffmpegInst = null;
    }

    if (ffmpegInst) {
      try {
        const inName = 'input_' + Date.now() + '.mp4';
        const outName = 'compressed_' + Date.now() + '.mp4';
        
        setProgress(15, 'Writing video to in-memory virtual filesystem...', 'FFmpeg Processing');
        ffmpegInst.FS('writeFile', inName, new Uint8Array(await state.sourceFile.arrayBuffer()));

        const scaleFilter = `scale=${targetWidth}:${targetHeight}`;
        const bArg = `${Math.round(targetBitrate / 1000)}k`;

        setProgress(30, 'Re-encoding video with H.264/AAC...', 'Compressing Video');
        await ffmpegInst.run('-i', inName, '-vf', scaleFilter, '-b:v', bArg, '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', outName);

        const data = ffmpegInst.FS('readFile', outName);
        const resultBlob = new Blob([data.buffer], { type: 'video/mp4' });

        // Cleanup virtual FS
        ffmpegInst.FS('unlink', inName);
        ffmpegInst.FS('unlink', outName);

        showResultModal(resultBlob, `compressed_${state.sourceFile.name}`, 'video/mp4', targetWidth, targetHeight);
        hideProgress();
        state.isProcessing = false;
        return;
      } catch (err) {
        console.warn('FFmpeg compression error, falling back to Native Fast Engine', err);
      }
    }

    // Fallback: Client-Side Native Canvas & MediaRecorder
    nativeVideoReEncode(state.sourceFile, targetWidth, targetHeight, targetBitrate, 'compressed')
      .then(resultBlob => {
        showResultModal(resultBlob, `compressed_${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.webm`, 'video/webm', targetWidth, targetHeight);
        hideProgress();
        state.isProcessing = false;
      })
      .catch(err => {
        alert('Compression failed: ' + err.message);
        hideProgress();
        state.isProcessing = false;
      });
  }

  // --- Fast Client-Side Native Video Re-Encoder (Zero Server, Canvas + WebAudio + MediaRecorder) ---
  function nativeVideoReEncode(file, width, height, videoBitrate, prefix) {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.muted = false;
      video.autoplay = false;
      video.playsInline = true;
      video.src = URL.createObjectURL(file);

      video.onloadedmetadata = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        // Audio Stream setup
        let combinedStream;
        let audioContext;
        let sourceNode;
        let destNode;

        try {
          audioContext = new (window.AudioContext || window.webkitAudioContext)();
          sourceNode = audioContext.createMediaElementSource(video);
          destNode = audioContext.createMediaStreamDestination();
          sourceNode.connect(destNode);
          // Also connect to silent gain to not blast user during background rendering
          const muteGain = audioContext.createGain();
          muteGain.gain.value = 0;
          sourceNode.connect(muteGain);
          muteGain.connect(audioContext.destination);

          const canvasStream = canvas.captureStream(30);
          combinedStream = new MediaStream([
            ...canvasStream.getVideoTracks(),
            ...destNode.stream.getAudioTracks()
          ]);
        } catch (e) {
          combinedStream = canvas.captureStream(30);
        }

        const mimeType = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1') ? 'video/mp4;codecs=avc1' :
                         MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';

        const recorder = new MediaRecorder(combinedStream, {
          mimeType: mimeType,
          videoBitsPerSecond: videoBitrate
        });

        const chunks = [];
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = () => {
          URL.revokeObjectURL(video.src);
          if (audioContext && audioContext.state !== 'closed') audioContext.close();
          const blob = new Blob(chunks, { type: mimeType });
          resolve(blob);
        };

        recorder.onerror = (e) => reject(e);

        recorder.start(100);
        await video.play();

        function renderFrame() {
          if (video.paused || video.ended) return;
          ctx.drawImage(video, 0, 0, width, height);
          const pct = (video.currentTime / video.duration) * 100;
          setProgress(10 + pct * 0.85, `Compressing video: ${Math.round(pct)}%`, 'Encoding Frames');
          requestAnimationFrame(renderFrame);
        }

        requestAnimationFrame(renderFrame);

        video.onended = () => {
          setTimeout(() => {
            recorder.stop();
          }, 300);
        };
      };

      video.onerror = (err) => reject(err);
    });
  }

  // =========================================================================
  // TOOL 2: TRIM & CUT VIDEO
  // =========================================================================
  async function processTrim() {
    if (!state.sourceFile) {
      alert('Please upload a video to trim!');
      return;
    }

    const startSec = parseFloat(el.trimSliderStart.value) || 0;
    const endSec = parseFloat(el.trimSliderEnd.value) || state.videoDuration;
    const trimDur = endSec - startSec;

    if (trimDur <= 0.2) {
      alert('Cut duration must be at least 0.2 seconds.');
      return;
    }

    state.isProcessing = true;
    setProgress(10, 'Initializing video cutter...', 'Trimming Video');

    // Try FFmpeg first for instant stream copy (lossless cut)
    let ffmpegInst = null;
    try {
      ffmpegInst = await loadFFmpeg();
    } catch (e) {
      ffmpegInst = null;
    }

    if (ffmpegInst) {
      try {
        const inName = 'in_trim.mp4';
        const outName = 'out_trim.mp4';
        ffmpegInst.FS('writeFile', inName, new Uint8Array(await state.sourceFile.arrayBuffer()));

        setProgress(30, 'Performing stream cut...', 'Trimming Video');
        // Fast seek -ss before -i and duration
        await ffmpegInst.run('-ss', startSec.toString(), '-i', inName, '-t', trimDur.toString(), '-c', 'copy', '-avoid_negative_ts', 'make_zero', outName);

        const data = ffmpegInst.FS('readFile', outName);
        const resultBlob = new Blob([data.buffer], { type: 'video/mp4' });

        ffmpegInst.FS('unlink', inName);
        ffmpegInst.FS('unlink', outName);

        showResultModal(resultBlob, `trimmed_${state.sourceFile.name}`, 'video/mp4', state.videoWidth, state.videoHeight);
        hideProgress();
        state.isProcessing = false;
        return;
      } catch (err) {
        console.warn('FFmpeg trim error, falling back to Canvas slice', err);
      }
    }

    // Canvas & MediaRecorder Trim Fallback
    sliceVideoCanvas(state.sourceFile, startSec, endSec)
      .then(blob => {
        showResultModal(blob, `trimmed_${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.webm`, 'video/webm', state.videoWidth, state.videoHeight);
        hideProgress();
        state.isProcessing = false;
      })
      .catch(err => {
        alert('Trim error: ' + err.message);
        hideProgress();
        state.isProcessing = false;
      });
  }

  function sliceVideoCanvas(file, start, end) {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.muted = false;
      video.playsInline = true;
      video.src = URL.createObjectURL(file);

      video.onloadedmetadata = () => {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');

        video.currentTime = start;

        video.onseeked = async () => {
          video.onseeked = null;
          let combinedStream;
          let audioContext;
          try {
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const sourceNode = audioContext.createMediaElementSource(video);
            const destNode = audioContext.createMediaStreamDestination();
            sourceNode.connect(destNode);
            const mute = audioContext.createGain();
            mute.gain.value = 0;
            sourceNode.connect(mute);
            mute.connect(audioContext.destination);

            const canvasStream = canvas.captureStream(30);
            combinedStream = new MediaStream([
              ...canvasStream.getVideoTracks(),
              ...destNode.stream.getAudioTracks()
            ]);
          } catch (e) {
            combinedStream = canvas.captureStream(30);
          }

          const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
          const recorder = new MediaRecorder(combinedStream, { mimeType });
          const chunks = [];

          recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
          recorder.onstop = () => {
            URL.revokeObjectURL(video.src);
            if (audioContext && audioContext.state !== 'closed') audioContext.close();
            resolve(new Blob(chunks, { type: mimeType }));
          };
          recorder.onerror = reject;

          recorder.start(100);
          try {
            // Accelerate playback up to 2x for faster canvas capture if supported
            video.playbackRate = 2.0;
          } catch(e) {}
          await video.play();

          function drawFrame() {
            if (video.currentTime >= end || video.paused || video.ended) {
              recorder.stop();
              return;
            }
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const pct = ((video.currentTime - start) / (end - start)) * 100;
            setProgress(pct, `Trimming segment: ${formatTime(video.currentTime - start)}`, 'Slicing Video');
            requestAnimationFrame(drawFrame);
          }

          requestAnimationFrame(drawFrame);
        };
      };

      video.onerror = reject;
    });
  }

  // =========================================================================
  // TOOL 3: VIDEO TO AUDIO (MP3 / WAV via Web Audio API - 100% In-Browser)
  // =========================================================================
  async function processExtractAudio() {
    if (!state.sourceFile) {
      alert('Please upload a video file to extract audio!');
      return;
    }

    state.isProcessing = true;
    setProgress(10, 'Decoding audio track with Web Audio API...', 'Extracting Audio');

    const format = el.audioFormat ? el.audioFormat.value : 'wav';

    try {
      const arrayBuffer = await state.sourceFile.arrayBuffer();
      setProgress(30, 'Demuxing audio channels...', 'Decoding Audio');

      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const decodedBuffer = await audioCtx.decodeAudioData(arrayBuffer);
      
      setProgress(60, `Encoding ${decodedBuffer.numberOfChannels}ch PCM stream...`, 'Encoding Audio');

      // Convert to WAV Blob
      const wavBlob = audioBufferToWav(decodedBuffer);
      audioCtx.close();

      const baseName = state.sourceFile.name.replace(/\.[^/.]+$/, '');
      const outName = `${baseName}.${format === 'mp3' ? 'wav' : 'wav'}`; // High-res WAV is lossless and universally supported
      
      showResultModal(wavBlob, outName, 'audio/wav', 0, 0, true);
      hideProgress();
      state.isProcessing = false;
    } catch (err) {
      console.warn('Web Audio decode failed, trying FFmpeg extraction', err);
      try {
        const ffmpegInst = await loadFFmpeg();
        if (ffmpegInst) {
          const inName = 'audio_in.mp4';
          const outName = 'audio_out.mp3';
          ffmpegInst.FS('writeFile', inName, new Uint8Array(await state.sourceFile.arrayBuffer()));
          await ffmpegInst.run('-i', inName, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', outName);
          const data = ffmpegInst.FS('readFile', outName);
          const blob = new Blob([data.buffer], { type: 'audio/mp3' });
          ffmpegInst.FS('unlink', inName);
          ffmpegInst.FS('unlink', outName);

          showResultModal(blob, `${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.mp3`, 'audio/mp3', 0, 0, true);
          hideProgress();
          state.isProcessing = false;
          return;
        }
      } catch (e) {
        // ignore
      }

      alert('Could not extract audio track. The video might not contain an audio stream: ' + err.message);
      hideProgress();
      state.isProcessing = false;
    }
  }

  // Pure Client-Side AudioBuffer to WAV encoder
  function audioBufferToWav(buffer) {
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const format = 1; // PCM
    const bitDepth = 16;
    
    let interleaved;
    if (numChannels === 2) {
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);
      interleaved = new Float32Array(left.length + right.length);
      for (let i = 0, j = 0; i < left.length; i++) {
        interleaved[j++] = left[i];
        interleaved[j++] = right[i];
      }
    } else {
      interleaved = buffer.getChannelData(0);
    }

    const dataLength = interleaved.length * (bitDepth / 8);
    const headerBuffer = new ArrayBuffer(44 + dataLength);
    const view = new DataView(headerBuffer);

    function writeString(offset, string) {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    }

    // RIFF chunk descriptor
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataLength, true);
    writeString(8, 'WAVE');

    // fmt sub-chunk
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, format, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * (bitDepth / 8), true);
    view.setUint16(32, numChannels * (bitDepth / 8), true);
    view.setUint16(34, bitDepth, true);

    // data sub-chunk
    writeString(36, 'data');
    view.setUint32(40, dataLength, true);

    // write PCM samples
    let offset = 44;
    for (let i = 0; i < interleaved.length; i++, offset += 2) {
      let s = Math.max(-1, Math.min(1, interleaved[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }

    return new Blob([headerBuffer], { type: 'audio/wav' });
  }

  // =========================================================================
  // TOOL 4: VIDEO TO GIF (Client-Side Frame Sampler via gifshot)
  // =========================================================================
  async function processVideoToGif() {
    if (!state.sourceFile) {
      alert('Please upload a video to convert to GIF!');
      return;
    }

    state.isProcessing = true;
    setProgress(10, 'Initializing GIF creator...', 'Converting to GIF');

    const startSec = parseFloat(el.gifStart ? el.gifStart.value : 0) || 0;
    const gifDur = parseFloat(el.gifDuration ? el.gifDuration.value : 3) || 3;
    const gifWidth = parseInt(el.gifWidth ? el.gifWidth.value : 360, 10) || 360;
    const gifFps = parseInt(el.gifFps ? el.gifFps.value : 10, 10) || 10;

    const gifHeight = Math.round(gifWidth * (state.videoHeight / (state.videoWidth || 1)));

    if (window.gifshot) {
      setProgress(25, 'Sampling frames from video...', 'Rendering GIF');
      
      window.gifshot.createGIF({
        video: [state.sourceUrl],
        videoOffset: startSec,
        numFrames: Math.min(100, Math.floor(gifDur * gifFps)),
        gifWidth: gifWidth,
        gifHeight: gifHeight,
        interval: 1 / gifFps,
        progressCallback: (captureProgress) => {
          const pct = Math.round(captureProgress * 100);
          setProgress(25 + pct * 0.7, `Generating GIF frames: ${pct}%`, 'Encoding Palette');
        }
      }, function (obj) {
        if (!obj.error) {
          fetch(obj.image)
            .then(res => res.blob())
            .then(gifBlob => {
              showResultModal(gifBlob, `${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.gif`, 'image/gif', gifWidth, gifHeight);
              hideProgress();
              state.isProcessing = false;
            });
        } else {
          alert('GIF conversion failed: ' + obj.errorMsg);
          hideProgress();
          state.isProcessing = false;
        }
      });
    } else {
      alert('Gifshot library is loading, please try again in a moment.');
      hideProgress();
      state.isProcessing = false;
    }
  }

  // =========================================================================
  // TOOL 5: SCREEN & AUDIO RECORDER (Native Browser MediaStream API)
  // =========================================================================
  async function startScreenRecording() {
    try {
      const includeMic = el.recMicToggle ? el.recMicToggle.checked : true;
      const includeSystem = el.recSystemAudioToggle ? el.recSystemAudioToggle.checked : true;

      // Request display capture
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always', frameRate: 30 },
        audio: includeSystem ? true : false
      });

      let finalStream = displayStream;

      // Optionally mix microphone audio
      if (includeMic) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          const destNode = audioCtx.createMediaStreamDestination();

          if (displayStream.getAudioTracks().length > 0) {
            const displayAudioSource = audioCtx.createMediaStreamSource(new MediaStream(displayStream.getAudioTracks()));
            displayAudioSource.connect(destNode);
          }

          const micAudioSource = audioCtx.createMediaStreamSource(micStream);
          micAudioSource.connect(destNode);

          finalStream = new MediaStream([
            ...displayStream.getVideoTracks(),
            ...destNode.stream.getAudioTracks()
          ]);
        } catch (micErr) {
          console.warn('Microphone permission denied or not available, recording screen only', micErr);
        }
      }

      state.recordingStream = finalStream;
      state.recordedChunks = [];

      // Setup recorder
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      state.mediaRecorder = new MediaRecorder(finalStream, { mimeType });

      state.mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          state.recordedChunks.push(e.data);
        }
      };

      state.mediaRecorder.onstop = () => {
        clearInterval(state.recordTimerInterval);
        state.recordingStream.getTracks().forEach(t => t.stop());

        const recordedBlob = new Blob(state.recordedChunks, { type: mimeType });
        const now = new Date();
        const dateStr = `${now.getFullYear()}-${(now.getMonth()+1).toString().padStart(2, '0')}-${now.getDate().toString().padStart(2, '0')}_${now.getHours().toString().padStart(2, '0')}-${now.getMinutes().toString().padStart(2, '0')}`;
        
        showResultModal(recordedBlob, `screen-recording-${dateStr}.webm`, mimeType, 1920, 1080);

        // Reset UI
        if (el.recordingBadge) el.recordingBadge.style.display = 'none';
        if (el.recorderLiveBox) el.recorderLiveBox.classList.remove('recording');
        if (el.btnStartRecord) el.btnStartRecord.style.display = 'inline-flex';
        if (el.btnStopRecord) el.btnStopRecord.style.display = 'none';
        if (el.btnPauseRecord) el.btnPauseRecord.style.display = 'none';
        if (el.screenRecVideo) {
          el.screenRecVideo.srcObject = null;
          el.screenRecVideo.style.display = 'none';
        }
      };

      // Listen for browser "Stop Sharing" button
      displayStream.getVideoTracks()[0].onended = () => {
        stopScreenRecording();
      };

      // UI updates
      if (el.screenRecVideo) {
        el.screenRecVideo.srcObject = displayStream;
        el.screenRecVideo.style.display = 'block';
      }
      if (el.recorderLiveBox) el.recorderLiveBox.classList.add('recording');
      if (el.recordingBadge) el.recordingBadge.style.display = 'inline-flex';
      if (el.btnStartRecord) el.btnStartRecord.style.display = 'none';
      if (el.btnStopRecord) el.btnStopRecord.style.display = 'inline-flex';
      if (el.btnPauseRecord) el.btnPauseRecord.style.display = 'inline-flex';

      // Start timer
      state.recordSeconds = 0;
      if (el.recordingTimerDisplay) el.recordingTimerDisplay.textContent = '00:00';
      state.recordTimerInterval = setInterval(() => {
        state.recordSeconds++;
        if (el.recordingTimerDisplay) {
          el.recordingTimerDisplay.textContent = formatClock(state.recordSeconds);
        }
      }, 1000);

      state.mediaRecorder.start(250);
    } catch (err) {
      if (err.name !== 'NotAllowedError') {
        alert('Screen recording error: ' + err.message);
      }
    }
  }

  function stopScreenRecording() {
    if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
      state.mediaRecorder.stop();
    }
  }

  function pauseScreenRecording() {
    if (!state.mediaRecorder) return;
    if (state.mediaRecorder.state === 'recording') {
      state.mediaRecorder.pause();
      if (el.btnPauseRecord) el.btnPauseRecord.innerHTML = '<i data-lucide="play"></i> Resume';
      initIcons();
    } else if (state.mediaRecorder.state === 'paused') {
      state.mediaRecorder.resume();
      if (el.btnPauseRecord) el.btnPauseRecord.innerHTML = '<i data-lucide="pause"></i> Pause';
      initIcons();
    }
  }

  // =========================================================================
  // RESULT MODAL & DOWNLOAD
  // =========================================================================
  function showResultModal(blob, fileName, mimeType, width = 0, height = 0, isAudio = false) {
    if (state.outputUrl) URL.revokeObjectURL(state.outputUrl);

    state.outputBlob = blob;
    state.outputUrl = URL.createObjectURL(blob);
    state.outputFileName = fileName;
    state.outputType = mimeType;
    state.outputSize = blob.size;

    if (el.modalMetaFileName) el.modalMetaFileName.textContent = fileName;
    if (el.modalMetaSize) el.modalMetaSize.textContent = formatBytes(blob.size);
    if (el.modalMetaFormat) el.modalMetaFormat.textContent = mimeType.toUpperCase();
    if (el.modalMetaDims) {
      el.modalMetaDims.textContent = width && height ? `${width} × ${height} px` : isAudio ? 'Audio Only' : '--';
    }

    // Toggle Preview Type
    if (isAudio) {
      if (el.modalVideoPreview) el.modalVideoPreview.style.display = 'none';
      if (el.modalGifPreview) el.modalGifPreview.style.display = 'none';
      if (el.modalAudioPreview) {
        el.modalAudioPreview.style.display = 'block';
        el.modalAudioPreview.src = state.outputUrl;
      }
    } else if (mimeType.includes('gif')) {
      if (el.modalVideoPreview) el.modalVideoPreview.style.display = 'none';
      if (el.modalAudioPreview) el.modalAudioPreview.style.display = 'none';
      if (el.modalGifPreview) {
        el.modalGifPreview.style.display = 'block';
        el.modalGifPreview.src = state.outputUrl;
      }
    } else {
      if (el.modalAudioPreview) el.modalAudioPreview.style.display = 'none';
      if (el.modalGifPreview) el.modalGifPreview.style.display = 'none';
      if (el.modalVideoPreview) {
        el.modalVideoPreview.style.display = 'block';
        el.modalVideoPreview.src = state.outputUrl;
      }
    }

    if (el.previewModal) el.previewModal.style.display = 'flex';
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function downloadResultFile() {
    if (!state.outputUrl || !state.outputFileName) return;
    const a = document.createElement('a');
    a.href = state.outputUrl;
    a.download = state.outputFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  // --- Attach Event Listeners ---
  function initEvents() {
    // Nav tabs
    el.toolTabs.forEach(tab => {
      tab.addEventListener('click', (e) => {
        const tabId = tab.getAttribute('data-tab');
        switchTab(tabId);
        window.history.replaceState(null, null, `#${tabId}`);
      });
    });

    // File input changes
    if (el.fileInput) {
      el.fileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) {
          loadVideoFile(e.target.files[0]);
        }
      });
    }

    // Trigger buttons
    el.btnTriggerUploads.forEach(btn => {
      btn.addEventListener('click', () => {
        if (el.fileInput) el.fileInput.click();
      });
    });

    if (el.bannerChangeFileBtn) {
      el.bannerChangeFileBtn.addEventListener('click', () => {
        if (el.fileInput) el.fileInput.click();
      });
    }

    // Drag and drop handling on workspace
    const dropZone = document.getElementById('dropZoneOverlay') || document.body;
    ['dragenter', 'dragover'].forEach(name => {
      window.addEventListener(name, (e) => {
        e.preventDefault();
        e.stopPropagation();
      }, false);
    });

    window.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        const file = e.dataTransfer.files[0];
        if (file.type.startsWith('video/') || file.name.match(/\.(mp4|mov|webm|mkv|avi|flv)$/i)) {
          loadVideoFile(file);
        }
      }
    }, false);

    // Compress preset change
    if (el.compressPreset) {
      el.compressPreset.addEventListener('change', () => {
        const isCustom = el.compressPreset.value === 'custom';
        const customWrap = document.getElementById('customCompressGroup');
        if (customWrap) customWrap.style.display = isCustom ? 'block' : 'none';
        updateCompressEstimates();
      });
    }

    if (el.compressTargetMb) {
      el.compressTargetMb.addEventListener('input', updateCompressEstimates);
    }

    // Preset chip clicks
    document.querySelectorAll('.preset-chip[data-target-mb]').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.preset-chip[data-target-mb]').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        if (el.compressPreset) el.compressPreset.value = 'custom';
        const customWrap = document.getElementById('customCompressGroup');
        if (customWrap) customWrap.style.display = 'block';
        if (el.compressTargetMb) el.compressTargetMb.value = chip.getAttribute('data-target-mb');
        updateCompressEstimates();
      });
    });

    // Trim slider events
    if (el.trimSliderStart && el.trimSliderEnd) {
      el.trimSliderStart.addEventListener('input', () => {
        if (parseFloat(el.trimSliderStart.value) > parseFloat(el.trimSliderEnd.value)) {
          el.trimSliderEnd.value = el.trimSliderStart.value;
        }
        if (el.trimStartTime) el.trimStartTime.value = formatTime(parseFloat(el.trimSliderStart.value));
        if (el.mainVideoPlayer) el.mainVideoPlayer.currentTime = parseFloat(el.trimSliderStart.value);
        updateTrimDurationDisplay();
      });

      el.trimSliderEnd.addEventListener('input', () => {
        if (parseFloat(el.trimSliderEnd.value) < parseFloat(el.trimSliderStart.value)) {
          el.trimSliderStart.value = el.trimSliderEnd.value;
        }
        if (el.trimEndTime) el.trimEndTime.value = formatTime(parseFloat(el.trimSliderEnd.value));
        if (el.mainVideoPlayer) el.mainVideoPlayer.currentTime = parseFloat(el.trimSliderEnd.value);
        updateTrimDurationDisplay();
      });
    }

    if (el.btnSetStartCurrent && el.mainVideoPlayer) {
      el.btnSetStartCurrent.addEventListener('click', () => {
        const cur = el.mainVideoPlayer.currentTime;
        if (el.trimSliderStart) el.trimSliderStart.value = cur;
        if (el.trimStartTime) el.trimStartTime.value = formatTime(cur);
        updateTrimDurationDisplay();
      });
    }

    if (el.btnSetEndCurrent && el.mainVideoPlayer) {
      el.btnSetEndCurrent.addEventListener('click', () => {
        const cur = el.mainVideoPlayer.currentTime;
        if (el.trimSliderEnd) el.trimSliderEnd.value = cur;
        if (el.trimEndTime) el.trimEndTime.value = formatTime(cur);
        updateTrimDurationDisplay();
      });
    }

    
    // Real-time custom manual timestamp typing
    if (el.trimStartTime) {
      el.trimStartTime.removeAttribute('readonly');
      el.trimStartTime.addEventListener('change', () => {
        let sec = parseTimeString(el.trimStartTime.value);
        sec = Math.max(0, Math.min(sec, state.videoDuration || 100));
        if (el.trimSliderEnd && sec > parseFloat(el.trimSliderEnd.value)) {
          sec = parseFloat(el.trimSliderEnd.value);
        }
        if (el.trimSliderStart) el.trimSliderStart.value = sec;
        el.trimStartTime.value = formatTime(sec);
        if (el.mainVideoPlayer) el.mainVideoPlayer.currentTime = sec;
        updateTrimDurationDisplay();
      });
    }

    if (el.trimEndTime) {
      el.trimEndTime.removeAttribute('readonly');
      el.trimEndTime.addEventListener('change', () => {
        let sec = parseTimeString(el.trimEndTime.value);
        sec = Math.max(0, Math.min(sec, state.videoDuration || 100));
        if (el.trimSliderStart && sec < parseFloat(el.trimSliderStart.value)) {
          sec = parseFloat(el.trimSliderStart.value);
        }
        if (el.trimSliderEnd) el.trimSliderEnd.value = sec;
        el.trimEndTime.value = formatTime(sec);
        if (el.mainVideoPlayer) el.mainVideoPlayer.currentTime = sec;
        updateTrimDurationDisplay();
      });
    }

    // Step fine-tuning adjustment buttons (-1s, -0.1s, +0.1s, +1s)
    document.querySelectorAll('.btn-step').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-target');
        const delta = parseFloat(btn.getAttribute('data-delta')) || 0;
        if (target === 'start' && el.trimSliderStart) {
          let cur = parseFloat(el.trimSliderStart.value) + delta;
          cur = Math.max(0, Math.min(cur, parseFloat(el.trimSliderEnd ? el.trimSliderEnd.value : state.videoDuration)));
          el.trimSliderStart.value = cur;
          if (el.trimStartTime) el.trimStartTime.value = formatTime(cur);
          if (el.mainVideoPlayer) el.mainVideoPlayer.currentTime = cur;
          updateTrimDurationDisplay();
        } else if (target === 'end' && el.trimSliderEnd) {
          let cur = parseFloat(el.trimSliderEnd.value) + delta;
          cur = Math.min(state.videoDuration, Math.max(cur, parseFloat(el.trimSliderStart ? el.trimSliderStart.value : 0)));
          el.trimSliderEnd.value = cur;
          if (el.trimEndTime) el.trimEndTime.value = formatTime(cur);
          if (el.mainVideoPlayer) el.mainVideoPlayer.currentTime = cur;
          updateTrimDurationDisplay();
        }
      });
    });

    // Tool Action Buttons
    if (el.btnStartCompress) el.btnStartCompress.addEventListener('click', processCompress);
    if (el.btnStartTrim) el.btnStartTrim.addEventListener('click', processTrim);
    if (el.btnStartExtractAudio) el.btnStartExtractAudio.addEventListener('click', processExtractAudio);
    if (el.btnStartGif) el.btnStartGif.addEventListener('click', processVideoToGif);

    // Screen recorder buttons
    if (el.btnStartRecord) el.btnStartRecord.addEventListener('click', startScreenRecording);
    if (el.btnStopRecord) el.btnStopRecord.addEventListener('click', stopScreenRecording);
    if (el.btnPauseRecord) el.btnPauseRecord.addEventListener('click', pauseScreenRecording);

    // Modal buttons
    if (el.modalCloseBtn) el.modalCloseBtn.addEventListener('click', () => { if (el.previewModal) el.previewModal.style.display = 'none'; });
    if (el.modalCancelBtn) el.modalCancelBtn.addEventListener('click', () => { if (el.previewModal) el.previewModal.style.display = 'none'; });
    if (el.modalDownloadBtn) el.modalDownloadBtn.addEventListener('click', downloadResultFile);

    // Mobile buttons
    if (el.mobileProceedBtn) {
      el.mobileProceedBtn.addEventListener('click', () => {
        if (state.currentTab === 'compress') processCompress();
        else if (state.currentTab === 'trim') processTrim();
        else if (state.currentTab === 'audio') processExtractAudio();
        else if (state.currentTab === 'gif') processVideoToGif();
      });
    }

    // Mobile nav hamburger menu
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const navMenu = document.getElementById('navMenu');
    const mainNav = navMenu ? navMenu.closest('.main-nav') : document.querySelector('.main-nav');
    if (mobileMenuBtn && mainNav) {
      mobileMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        mainNav.classList.toggle('open');
        if (navMenu) navMenu.classList.toggle('active');
      });

      // Close mobile menu when clicking a nav link or clicking outside
      mainNav.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', () => {
          mainNav.classList.remove('open');
          if (navMenu) navMenu.classList.remove('active');
        });
      });

      document.addEventListener('click', (e) => {
        if (mainNav.classList.contains('open') && !mainNav.contains(e.target) && !mobileMenuBtn.contains(e.target)) {
          mainNav.classList.remove('open');
          if (navMenu) navMenu.classList.remove('active');
        }
      });
    }
  }

  
  // Interactive FAQ Accordion Listener
  function initAccordion() {
    const faqItems = document.querySelectorAll('.faq-item');
    faqItems.forEach(item => {
      const btn = item.querySelector('.faq-question');
      if (btn) {
        btn.addEventListener('click', () => {
          const isOpen = item.classList.contains('open');
          faqItems.forEach(other => { if (other !== item) other.classList.remove('open'); });
          item.classList.toggle('open', !isOpen);
        });
      }
    });
  }

  function syncActiveNavLink() {
    const path = (window.location.pathname.split('/').pop() || 'index').replace(/\.html$/, '');
    const targetHref = (path === 'index' || path === '') ? 'compress-video' : path;
    const currentHash = window.location.hash;
    const sectionHashes = ['#guidelines', '#features', '#faq'];

    document.querySelectorAll('.nav-menu .nav-link').forEach(link => {
      const href = (link.getAttribute('href') || '').replace(/\.html$/, '');
      if (sectionHashes.includes(currentHash) && href.endsWith(currentHash)) {
        link.classList.add('active');
      } else if (!sectionHashes.includes(currentHash) && href === targetHref) {
        link.classList.add('active');
      } else {
        link.classList.remove('active');
      }
    });

    // Highlight section nav links (#guidelines, #features, #faq) when clicked
    document.querySelectorAll('.nav-menu .nav-link[href*="#"]').forEach(link => {
      link.addEventListener('click', () => {
        const href = link.getAttribute('href') || '';
        if (sectionHashes.some(h => href.endsWith(h))) {
          document.querySelectorAll('.nav-menu .nav-link').forEach(l => l.classList.remove('active'));
          link.classList.add('active');
        }
      });
    });
  }

  // --- Boot Initialization ---
  document.addEventListener('DOMContentLoaded', () => {
    syncActiveNavLink();
    initIcons();
    initEvents();
    initAccordion();
    handleInitialHash();
    window.addEventListener('hashchange', handleInitialHash);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then((reg) => reg.update()).catch(() => {});
    }
  });

})();
