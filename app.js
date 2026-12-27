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
      gif: 'video-to-gif',
      mute: 'mute-video',
      speed: 'video-speed-changer',
      rotate: 'rotate-flip-video',
      resize: 'video-aspect-ratio-resizer',
      convert: 'video-format-converter'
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

  // Handle URL hash tab on page load (e.g. #compress, #trim, #gif, #mute, #speed, #rotate, #resize, #convert)
  function handleInitialHash() {
    const hash = window.location.hash.replace('#', '').trim();
    const validTabs = ['compress', 'trim', 'gif', 'mute', 'speed', 'rotate', 'resize', 'convert'];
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
  // TOOL 3: VIDEO TO GIF (Client-Side Frame Sampler via gifshot)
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
  // TOOL 4: MUTE / REMOVE AUDIO FROM VIDEO
  // =========================================================================
  async function processMuteVideo() {
    if (!state.sourceFile) {
      alert('Please select or drag a video file first!');
      return;
    }
    state.isProcessing = true;
    setProgress(10, 'Initializing audio removal...', 'Muting Video');

    let ffmpegInst = null;
    try { ffmpegInst = await loadFFmpeg(); } catch (e) { ffmpegInst = null; }

    if (ffmpegInst) {
      try {
        const inName = 'in_mute.mp4';
        const outName = 'muted_' + Date.now() + '.mp4';
        ffmpegInst.FS('writeFile', inName, new Uint8Array(await state.sourceFile.arrayBuffer()));
        setProgress(35, 'Stripping audio tracks losslessly...', 'Muting Video');
        await ffmpegInst.run('-i', inName, '-c:v', 'copy', '-an', '-movflags', '+faststart', outName);
        const data = ffmpegInst.FS('readFile', outName);
        const resultBlob = new Blob([data.buffer], { type: 'video/mp4' });
        ffmpegInst.FS('unlink', inName);
        ffmpegInst.FS('unlink', outName);
        showResultModal(resultBlob, `muted_${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.mp4`, 'video/mp4', state.videoWidth, state.videoHeight);
        hideProgress();
        state.isProcessing = false;
        return;
      } catch (err) {
        console.warn('FFmpeg mute failed, using Canvas silent fallback', err);
      }
    }

    // Canvas fallback without audio track
    try {
      const resultBlob = await renderCanvasTransform(state.sourceFile, {
        width: state.videoWidth || 1280,
        height: state.videoHeight || 720,
        includeAudio: false,
        title: 'Muting Video'
      });
      showResultModal(resultBlob, `muted_${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.webm`, 'video/webm', state.videoWidth, state.videoHeight);
    } catch (err) {
      alert('Mute failed: ' + err.message);
    } finally {
      hideProgress();
      state.isProcessing = false;
    }
  }

  // =========================================================================
  // TOOL 7: VIDEO SPEED CHANGER
  // =========================================================================
  async function processSpeedVideo() {
    if (!state.sourceFile) {
      alert('Please select or drag a video file first!');
      return;
    }
    const speed = parseFloat(document.getElementById('videoSpeedSelect')?.value || '1.5');
    const keepAudio = document.getElementById('speedKeepAudio')?.checked !== false;

    state.isProcessing = true;
    setProgress(10, `Adjusting playback speed to ${speed}x...`, 'Changing Video Speed');

    let ffmpegInst = null;
    try { ffmpegInst = await loadFFmpeg(); } catch (e) { ffmpegInst = null; }

    if (ffmpegInst) {
      try {
        const inName = 'in_speed.mp4';
        const outName = 'speed_' + Date.now() + '.mp4';
        ffmpegInst.FS('writeFile', inName, new Uint8Array(await state.sourceFile.arrayBuffer()));
        const setpts = (1 / speed).toFixed(4);
        const args = ['-i', inName, '-filter:v', `setpts=${setpts}*PTS`];

        if (!keepAudio) {
          args.push('-an');
        } else {
          // Chain atempo filters for values outside [0.5, 2.0]
          const atempos = [];
          let rem = speed;
          while (rem > 2.0) { atempos.push('atempo=2.0'); rem /= 2.0; }
          while (rem < 0.5) { atempos.push('atempo=0.5'); rem /= 0.5; }
          atempos.push(`atempo=${rem.toFixed(4)}`);
          args.push('-filter:a', atempos.join(','));
        }
        args.push('-movflags', '+faststart', outName);

        setProgress(35, `Encoding video at ${speed}x speed...`, 'Changing Video Speed');
        await ffmpegInst.run(...args);
        const data = ffmpegInst.FS('readFile', outName);
        const resultBlob = new Blob([data.buffer], { type: 'video/mp4' });
        ffmpegInst.FS('unlink', inName);
        ffmpegInst.FS('unlink', outName);
        showResultModal(resultBlob, `${speed}x_${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.mp4`, 'video/mp4', state.videoWidth, state.videoHeight);
        hideProgress();
        state.isProcessing = false;
        return;
      } catch (err) {
        console.warn('FFmpeg speed failed, using Canvas playbackRate fallback', err);
      }
    }

    try {
      const resultBlob = await renderCanvasTransform(state.sourceFile, {
        width: state.videoWidth || 1280,
        height: state.videoHeight || 720,
        playbackRate: speed,
        includeAudio: keepAudio,
        title: `Encoding ${speed}x Video`
      });
      showResultModal(resultBlob, `${speed}x_${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.webm`, 'video/webm', state.videoWidth, state.videoHeight);
    } catch (err) {
      alert('Speed change failed: ' + err.message);
    } finally {
      hideProgress();
      state.isProcessing = false;
    }
  }

  // =========================================================================
  // TOOL 8: VIDEO ROTATE / FLIP
  // =========================================================================
  function applyLiveVideoTransform(op) {
    if (!el.mainVideoPlayer) return;
    let css = '';
    if (op === 'rotate90') css = 'rotate(90deg)';
    else if (op === 'rotate270') css = 'rotate(-90deg)';
    else if (op === 'rotate180') css = 'rotate(180deg)';
    else if (op === 'flipH') css = 'scaleX(-1)';
    else if (op === 'flipV') css = 'scaleY(-1)';
    el.mainVideoPlayer.style.transform = css;
  }

  async function processRotateVideo() {
    if (!state.sourceFile) {
      alert('Please select or drag a video file first!');
      return;
    }
    const op = document.getElementById('rotateTransformSelect')?.value || 'rotate90';
    const swapDims = (op === 'rotate90' || op === 'rotate270');
    const outW = swapDims ? (state.videoHeight || 720) : (state.videoWidth || 1280);
    const outH = swapDims ? (state.videoWidth || 1280) : (state.videoHeight || 720);

    state.isProcessing = true;
    setProgress(10, 'Applying rotation/flip transform...', 'Rotating Video');

    let ffmpegInst = null;
    try { ffmpegInst = await loadFFmpeg(); } catch (e) { ffmpegInst = null; }

    if (ffmpegInst) {
      try {
        const inName = 'in_rot.mp4';
        const outName = 'rot_' + Date.now() + '.mp4';
        ffmpegInst.FS('writeFile', inName, new Uint8Array(await state.sourceFile.arrayBuffer()));
        const vfMap = {
          rotate90: 'transpose=1',
          rotate270: 'transpose=2',
          rotate180: 'transpose=1,transpose=1',
          flipH: 'hflip',
          flipV: 'vflip'
        };
        setProgress(35, 'Re-encoding rotated video...', 'Rotating Video');
        await ffmpegInst.run('-i', inName, '-vf', vfMap[op] || 'transpose=1', '-c:a', 'copy', '-movflags', '+faststart', outName);
        const data = ffmpegInst.FS('readFile', outName);
        const resultBlob = new Blob([data.buffer], { type: 'video/mp4' });
        ffmpegInst.FS('unlink', inName);
        ffmpegInst.FS('unlink', outName);
        showResultModal(resultBlob, `${op}_${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.mp4`, 'video/mp4', outW, outH);
        hideProgress();
        state.isProcessing = false;
        return;
      } catch (err) {
        console.warn('FFmpeg rotate failed, using Canvas transform fallback', err);
      }
    }

    try {
      const resultBlob = await renderCanvasTransform(state.sourceFile, {
        width: outW,
        height: outH,
        transformOp: op,
        includeAudio: true,
        title: 'Rotating Video'
      });
      showResultModal(resultBlob, `${op}_${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.webm`, 'video/webm', outW, outH);
    } catch (err) {
      alert('Rotate failed: ' + err.message);
    } finally {
      hideProgress();
      state.isProcessing = false;
    }
  }

  // =========================================================================
  // TOOL 9: ASPECT RATIO RESIZER (16:9, 9:16 Reels, 1:1, 4:5, 4:3)
  // =========================================================================
  async function processAspectResize() {
    if (!state.sourceFile) {
      alert('Please select or drag a video file first!');
      return;
    }
    const ratio = document.getElementById('aspectRatioSelect')?.value || '9:16';
    const fitMode = document.getElementById('aspectFitMode')?.value || 'pad-blur';
    const ratioDims = {
      '16:9': { w: 1280, h: 720 },
      '9:16': { w: 720, h: 1280 },
      '1:1': { w: 1080, h: 1080 },
      '4:5': { w: 864, h: 1080 },
      '4:3': { w: 960, h: 720 }
    };
    const { w: outW, h: outH } = ratioDims[ratio] || { w: 720, h: 1280 };

    state.isProcessing = true;
    setProgress(10, `Resizing canvas to ${ratio} (${outW}×${outH})...`, 'Resizing Aspect Ratio');

    try {
      const resultBlob = await renderCanvasTransform(state.sourceFile, {
        width: outW,
        height: outH,
        fitMode: fitMode,
        includeAudio: true,
        title: `Resizing to ${ratio}`
      });
      showResultModal(resultBlob, `${ratio.replace(':', 'x')}_${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.webm`, 'video/webm', outW, outH);
    } catch (err) {
      alert('Aspect ratio resize failed: ' + err.message);
    } finally {
      hideProgress();
      state.isProcessing = false;
    }
  }

  // =========================================================================
  // TOOL 10: VIDEO FORMAT CONVERTER (MP4 / WebM / MOV)
  // =========================================================================
  async function processFormatConvert() {
    if (!state.sourceFile) {
      alert('Please select or drag a video file first!');
      return;
    }
    const targetFormat = document.getElementById('convertFormatSelect')?.value || 'mp4';
    const quality = document.getElementById('convertQualitySelect')?.value || 'high';
    const bitrateMap = { high: 2500000, balanced: 1500000, compact: 800000 };
    const bitrate = bitrateMap[quality] || 1500000;

    state.isProcessing = true;
    setProgress(10, `Converting video to ${targetFormat.toUpperCase()}...`, 'Converting Format');

    let ffmpegInst = null;
    try { ffmpegInst = await loadFFmpeg(); } catch (e) { ffmpegInst = null; }

    if (ffmpegInst) {
      try {
        const inName = 'in_conv_' + Date.now();
        const outName = `converted_${Date.now()}.${targetFormat}`;
        ffmpegInst.FS('writeFile', inName, new Uint8Array(await state.sourceFile.arrayBuffer()));
        setProgress(35, `Transcoding to ${targetFormat.toUpperCase()}...`, 'Converting Format');

        if (targetFormat === 'webm') {
          await ffmpegInst.run('-i', inName, '-c:v', 'libvpx', '-b:v', `${Math.round(bitrate / 1000)}k`, '-c:a', 'libvorbis', outName);
        } else {
          await ffmpegInst.run('-i', inName, '-c:v', 'libx264', '-b:v', `${Math.round(bitrate / 1000)}k`, '-c:a', 'aac', '-movflags', '+faststart', outName);
        }

        const data = ffmpegInst.FS('readFile', outName);
        const mime = targetFormat === 'webm' ? 'video/webm' : targetFormat === 'mov' ? 'video/quicktime' : 'video/mp4';
        const resultBlob = new Blob([data.buffer], { type: mime });
        ffmpegInst.FS('unlink', inName);
        ffmpegInst.FS('unlink', outName);
        showResultModal(resultBlob, `${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.${targetFormat}`, mime, state.videoWidth, state.videoHeight);
        hideProgress();
        state.isProcessing = false;
        return;
      } catch (err) {
        console.warn('FFmpeg format convert failed, using MediaRecorder fallback', err);
      }
    }

    try {
      const mimeType = targetFormat === 'webm'
        ? (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm')
        : (MediaRecorder.isTypeSupported('video/mp4;codecs=avc1') ? 'video/mp4;codecs=avc1' : 'video/webm');
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const resultBlob = await renderCanvasTransform(state.sourceFile, {
        width: state.videoWidth || 1280,
        height: state.videoHeight || 720,
        videoBitrate: bitrate,
        mimeType: mimeType,
        includeAudio: true,
        title: `Converting to ${ext.toUpperCase()}`
      });
      showResultModal(resultBlob, `${state.sourceFile.name.replace(/\.[^/.]+$/, '')}.${ext}`, mimeType, state.videoWidth, state.videoHeight);
    } catch (err) {
      alert('Format conversion failed: ' + err.message);
    } finally {
      hideProgress();
      state.isProcessing = false;
    }
  }

  // --- Shared Canvas Video Transform Engine (Zero Server, Works Offline) ---
  function renderCanvasTransform(file, opts) {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.muted = false;
      video.autoplay = false;
      video.playsInline = true;
      video.src = URL.createObjectURL(file);

      video.onloadedmetadata = async () => {
        const outW = opts.width || video.videoWidth || 1280;
        const outH = opts.height || video.videoHeight || 720;
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');

        let combinedStream;
        let audioContext;
        if (opts.includeAudio !== false) {
          try {
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const sourceNode = audioContext.createMediaElementSource(video);
            const destNode = audioContext.createMediaStreamDestination();
            sourceNode.connect(destNode);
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
        } else {
          combinedStream = canvas.captureStream(30);
        }

        const mimeType = opts.mimeType || (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm');
        const recorderOptions = { mimeType };
        if (opts.videoBitrate) recorderOptions.videoBitsPerSecond = opts.videoBitrate;

        const recorder = new MediaRecorder(combinedStream, recorderOptions);
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
        recorder.onstop = () => {
          URL.revokeObjectURL(video.src);
          if (audioContext && audioContext.state !== 'closed') audioContext.close();
          resolve(new Blob(chunks, { type: mimeType }));
        };
        recorder.onerror = reject;

        if (opts.playbackRate) {
          try { video.playbackRate = opts.playbackRate; } catch (e) {}
        }

        recorder.start(100);
        await video.play();

        function draw() {
          if (video.paused || video.ended) return;
          ctx.save();
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, outW, outH);

          if (opts.transformOp) {
            ctx.translate(outW / 2, outH / 2);
            if (opts.transformOp === 'rotate90') ctx.rotate(Math.PI / 2);
            else if (opts.transformOp === 'rotate270') ctx.rotate(-Math.PI / 2);
            else if (opts.transformOp === 'rotate180') ctx.rotate(Math.PI);
            else if (opts.transformOp === 'flipH') ctx.scale(-1, 1);
            else if (opts.transformOp === 'flipV') ctx.scale(1, -1);
            const drawW = (opts.transformOp === 'rotate90' || opts.transformOp === 'rotate270') ? outH : outW;
            const drawH = (opts.transformOp === 'rotate90' || opts.transformOp === 'rotate270') ? outW : outH;
            ctx.drawImage(video, -drawW / 2, -drawH / 2, drawW, drawH);
          } else if (opts.fitMode) {
            const vw = video.videoWidth || 1280;
            const vh = video.videoHeight || 720;
            if (opts.fitMode === 'crop-fill') {
              const scale = Math.max(outW / vw, outH / vh);
              const dw = vw * scale, dh = vh * scale;
              ctx.drawImage(video, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
            } else {
              if (opts.fitMode === 'pad-blur') {
                ctx.save();
                ctx.filter = 'blur(24px) brightness(0.65)';
                const bgScale = Math.max(outW / vw, outH / vh);
                const bgW = vw * bgScale, bgH = vh * bgScale;
                ctx.drawImage(video, (outW - bgW) / 2, (outH - bgH) / 2, bgW, bgH);
                ctx.restore();
              }
              const scale = Math.min(outW / vw, outH / vh);
              const dw = vw * scale, dh = vh * scale;
              ctx.drawImage(video, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
            }
          } else {
            ctx.drawImage(video, 0, 0, outW, outH);
          }
          ctx.restore();

          const pct = (video.currentTime / (video.duration || 1)) * 100;
          setProgress(10 + pct * 0.85, `${opts.title || 'Processing'}: ${Math.round(pct)}%`, opts.title || 'Processing Video');
          requestAnimationFrame(draw);
        }

        requestAnimationFrame(draw);
        video.onended = () => setTimeout(() => recorder.stop(), 250);
      };
      video.onerror = reject;
    });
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

    if (el.videoPreviewEmpty) {
      el.videoPreviewEmpty.style.cursor = 'pointer';
      el.videoPreviewEmpty.addEventListener('click', (e) => {
        if (!e.target.closest('button') && el.fileInput) el.fileInput.click();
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
    if (el.btnStartGif) el.btnStartGif.addEventListener('click', processVideoToGif);

    const btnStartMute = document.getElementById('btnStartMute');
    const btnStartSpeed = document.getElementById('btnStartSpeed');
    const btnStartRotate = document.getElementById('btnStartRotate');
    const btnStartResize = document.getElementById('btnStartResize');
    const btnStartConvert = document.getElementById('btnStartConvert');

    if (btnStartMute) btnStartMute.addEventListener('click', processMuteVideo);
    if (btnStartSpeed) btnStartSpeed.addEventListener('click', processSpeedVideo);
    if (btnStartRotate) btnStartRotate.addEventListener('click', processRotateVideo);
    if (btnStartResize) btnStartResize.addEventListener('click', processAspectResize);
    if (btnStartConvert) btnStartConvert.addEventListener('click', processFormatConvert);

    // Speed chip live preview
    document.querySelectorAll('.speed-chip[data-speed]').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.speed-chip[data-speed]').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const speedVal = parseFloat(chip.getAttribute('data-speed')) || 1;
        const speedInput = document.getElementById('videoSpeedSelect');
        if (speedInput) speedInput.value = speedVal.toString();
        if (el.mainVideoPlayer) el.mainVideoPlayer.playbackRate = speedVal;
      });
    });

    const videoSpeedSelect = document.getElementById('videoSpeedSelect');
    if (videoSpeedSelect) {
      videoSpeedSelect.addEventListener('change', () => {
        const val = parseFloat(videoSpeedSelect.value) || 1;
        document.querySelectorAll('.speed-chip[data-speed]').forEach(c => {
          c.classList.toggle('active', parseFloat(c.getAttribute('data-speed')) === val);
        });
        if (el.mainVideoPlayer) el.mainVideoPlayer.playbackRate = val;
      });
    }

    // Rotate/Flip chip live preview
    document.querySelectorAll('.rotate-chip[data-transform]').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.rotate-chip[data-transform]').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const op = chip.getAttribute('data-transform');
        const rotSelect = document.getElementById('rotateTransformSelect');
        if (rotSelect) rotSelect.value = op;
        applyLiveVideoTransform(op);
      });
    });

    const rotateTransformSelect = document.getElementById('rotateTransformSelect');
    if (rotateTransformSelect) {
      rotateTransformSelect.addEventListener('change', () => {
        const op = rotateTransformSelect.value;
        document.querySelectorAll('.rotate-chip[data-transform]').forEach(c => {
          c.classList.toggle('active', c.getAttribute('data-transform') === op);
        });
        applyLiveVideoTransform(op);
      });
    }

    // Aspect ratio chip selection
    document.querySelectorAll('.ratio-chip[data-ratio]').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.ratio-chip[data-ratio]').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const ratioSelect = document.getElementById('aspectRatioSelect');
        if (ratioSelect) ratioSelect.value = chip.getAttribute('data-ratio');
      });
    });

    // Modal buttons
    if (el.modalCloseBtn) el.modalCloseBtn.addEventListener('click', () => { if (el.previewModal) el.previewModal.style.display = 'none'; });
    if (el.modalCancelBtn) el.modalCancelBtn.addEventListener('click', () => { if (el.previewModal) el.previewModal.style.display = 'none'; });
    if (el.modalDownloadBtn) el.modalDownloadBtn.addEventListener('click', downloadResultFile);

    // Mobile buttons
    if (el.mobileProceedBtn) {
      el.mobileProceedBtn.addEventListener('click', () => {
        if (state.currentTab === 'compress') processCompress();
        else if (state.currentTab === 'trim') processTrim();
        else if (state.currentTab === 'gif') processVideoToGif();
        else if (state.currentTab === 'mute') processMuteVideo();
        else if (state.currentTab === 'speed') processSpeedVideo();
        else if (state.currentTab === 'rotate') processRotateVideo();
        else if (state.currentTab === 'resize') processAspectResize();
        else if (state.currentTab === 'convert') processFormatConvert();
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
