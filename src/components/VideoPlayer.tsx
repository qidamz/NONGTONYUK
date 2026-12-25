import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import {
  AlertTriangle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Shield,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Channel, StreamEngine } from '../types/tv';
import { ChannelLogo } from './ChannelLogo';

interface VideoPlayerProps {
  channel: Channel | null;
  onPrevChannel: () => void;
  onNextChannel: () => void;
  hasPrev: boolean;
  hasNext: boolean;
}

export function VideoPlayer({
  channel,
  onPrevChannel,
  onNextChannel,
  hasPrev,
  hasNext,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const mpegtsRef = useRef<mpegts.Player | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [engineMode, setEngineMode] = useState<StreamEngine>('auto');
  const [useProxy, setUseProxy] = useState<boolean>(false);
  const [retryCount, setRetryCount] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [activeEngineLabel, setActiveEngineLabel] = useState<'HLS' | 'TS' | 'NATIVE'>('HLS');
  const [errorState, setErrorState] = useState<{ title: string; message: string } | null>(null);

  // Automatically enable proxy for http:// streams when page is served over https://
  useEffect(() => {
    if (!channel) return;
    const isHttpsPage = window.location.protocol === 'https:';
    setUseProxy(isHttpsPage && channel.isHttpOnly);
    setEngineMode('auto');
    setErrorState(null);
  }, [channel?.id]);

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    setShowControls(true);
    if (isPlaying && !errorState) {
      hideTimerRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, 3200);
    }
  }, [isPlaying, errorState]);

  useEffect(() => {
    scheduleHideControls();
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, [scheduleHideControls]);

  const destroyEngines = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (mpegtsRef.current) {
      try {
        mpegtsRef.current.unload();
        mpegtsRef.current.detachMediaElement();
        mpegtsRef.current.destroy();
      } catch {
        // Ignore teardown errors
      }
      mpegtsRef.current = null;
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !channel) {
      destroyEngines();
      setIsLoading(false);
      setIsPlaying(false);
      return;
    }

    destroyEngines();
    setErrorState(null);

    if (channel.format === 'UDP') {
      setIsLoading(false);
      setIsPlaying(false);
      setErrorState({
        title: 'Protokol Tidak Didukung Browser',
        message: `Siaran "${channel.name}" menggunakan alamat UDP/RTMP yang hanya dapat diputar di aplikasi IPTV eksternal (seperti VLC). Silakan pilih channel lain.`,
      });
      return;
    }

    setIsLoading(true);
    const playbackUrl = useProxy
      ? `/api/stream?url=${encodeURIComponent(channel.url)}`
      : channel.url;

    const chosenEngine: 'hls' | 'mpegts' =
      engineMode === 'auto'
        ? channel.format === 'TS'
          ? 'mpegts'
          : 'hls'
        : engineMode;

    video.volume = volume;
    video.muted = isMuted;

    let cancelled = false;
    const loadingTimeout = window.setTimeout(() => {
      if (!cancelled) {
        setIsLoading(false);
        setErrorState({
          title: 'Koneksi Siaran Terlalu Lama',
          message:
            'Server siaran tidak merespons tepat waktu. Coba ganti mode Proxy Server, ganti engine (HLS / TS), atau pilih channel lain.',
        });
      }
    }, 18000);

    const clearWatchdog = () => {
      window.clearTimeout(loadingTimeout);
    };

    const startPlayback = async () => {
      try {
        await video.play();
        if (!cancelled) setIsPlaying(true);
      } catch {
        // Autoplay may be blocked without user interaction
        if (!cancelled) setIsPlaying(false);
      }
    };

    if (chosenEngine === 'mpegts' && mpegts.getFeatureList().mseLivePlayback) {
      setActiveEngineLabel('TS');
      try {
        const player = mpegts.createPlayer(
          {
            type: 'mpegts',
            isLive: true,
            url: playbackUrl,
          },
          {
            enableWorker: false,
            lazyLoad: false,
            liveBufferLatencyChasing: true,
          }
        );
        mpegtsRef.current = player;
        player.attachMediaElement(video);
        player.load();
        player.on(mpegts.Events.ERROR, () => {
          clearWatchdog();
          if (cancelled) return;
          setIsLoading(false);
          setIsPlaying(false);
          setErrorState({
            title: 'Siaran TS Tidak Dapat Diputar',
            message: useProxy
              ? 'Server siaran menolak koneksi atau sedang offline. Coba ganti engine ke HLS atau pilih channel lain.'
              : 'Koneksi langsung gagal (kemungkinan CORS atau HTTP diblokir). Coba tekan "Coba via Proxy Server".',
          });
        });
        void startPlayback();
      } catch {
        clearWatchdog();
        setIsLoading(false);
        setErrorState({
          title: 'Engine MPEG-TS Gagal Dimuat',
          message: 'Perangkat Anda tidak mendukung pemutaran MPEG-TS langsung. Coba ganti engine ke HLS.',
        });
      }
    } else if (Hls.isSupported() && channel.format !== 'MP4') {
      setActiveEngineLabel('HLS');
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        manifestLoadingTimeOut: 12000,
        fragLoadingTimeOut: 12000,
        maxBufferLength: 20,
      });
      hlsRef.current = hls;
      hls.loadSource(playbackUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        clearWatchdog();
        if (cancelled) return;
        setIsLoading(false);
        void startPlayback();
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal && !cancelled) {
          clearWatchdog();
          setIsLoading(false);
          setIsPlaying(false);
          const detail =
            data.type === Hls.ErrorTypes.NETWORK_ERROR
              ? useProxy
                ? 'Server siaran sedang offline, membatasi akses wilayah, atau link sudah kedaluwarsa.'
                : 'Stream diblokir browser (CORS/HTTP) atau server tidak merespons. Coba aktifkan Proxy Server.'
              : 'Format video stream tidak didukung atau rusak. Coba ganti engine ke MPEG-TS.';
          setErrorState({
            title: 'Siaran Tidak Dapat Diputar',
            message: detail,
          });
        }
      });
    } else {
      setActiveEngineLabel('NATIVE');
      video.src = playbackUrl;
      video.load();
      void startPlayback();
    }

    const onPlaying = () => {
      clearWatchdog();
      setIsLoading(false);
      setIsPlaying(true);
      setErrorState(null);
    };
    const onWaiting = () => {
      if (!errorState) setIsLoading(true);
    };
    const onPause = () => setIsPlaying(false);
    const onError = () => {
      if (chosenEngine === 'hls' && hlsRef.current) return;
      clearWatchdog();
      setIsLoading(false);
      setIsPlaying(false);
      setErrorState({
        title: 'Siaran Tidak Dapat Diputar',
        message: 'Browser tidak dapat memuat stream ini. Coba ganti mode Proxy atau pilih channel lain.',
      });
    };

    video.addEventListener('playing', onPlaying);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('pause', onPause);
    video.addEventListener('error', onError);

    return () => {
      cancelled = true;
      clearWatchdog();
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('error', onError);
      destroyEngines();
    };
  }, [channel, engineMode, useProxy, retryCount, destroyEngines]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = isMuted;
  }, [volume, isMuted]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
    scheduleHideControls();
  }, [scheduleHideControls]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
    scheduleHideControls();
  }, [scheduleHideControls]);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked inside restricted iframe
    }
    scheduleHideControls();
  }, [scheduleHideControls]);

  const togglePiP = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore if PiP unavailable
    }
  }, []);

  const cycleEngine = useCallback(() => {
    setEngineMode((prev) => {
      if (prev === 'auto' || prev === 'hls') return 'mpegts';
      return 'hls';
    });
  }, []);

  // Keyboard shortcuts for player (Space, M, F)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, toggleMute, toggleFullscreen]);

  return (
    <section
      aria-label="Pemutar TV Streaming"
      className="w-full lg:flex-1 lg:min-w-0 bg-black flex flex-col justify-center shrink-0 lg:shrink"
    >
      <div
        ref={containerRef}
        onMouseMove={scheduleHideControls}
        onClick={scheduleHideControls}
        className="relative w-full aspect-video lg:aspect-auto lg:h-full bg-black overflow-hidden select-none"
      >
        <video
          ref={videoRef}
          className="w-full h-full object-contain bg-black"
          playsInline
          autoPlay
          onClick={togglePlay}
        />

        {/* Overlay Atas */}
        {!errorState && (
          <div
            className={`controls-overlay absolute inset-x-0 top-0 p-3 sm:p-5 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-start justify-between gap-3 pointer-events-none ${
              showControls || !isPlaying ? 'opacity-100' : 'controls-hidden'
            }`}
          >
            {channel ? (
              <div className="flex items-center gap-3 min-w-0">
                <ChannelLogo name={channel.name} src={channel.logo} size="lg" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[11px] font-medium text-slate-300">
                    <span className="inline-flex items-center gap-1.5 text-red-400 font-bold tracking-wider uppercase shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                      Live
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-emerald-300">{activeEngineLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{channel.group}</span>
                    <span className="hidden sm:inline" aria-hidden="true">·</span>
                    <span className="hidden sm:inline truncate text-slate-400">{channel.sourceLabel}</span>
                  </div>
                  <h2
                    data-testid="now-playing-title"
                    className="text-base sm:text-xl font-bold text-white truncate mt-0.5 drop-shadow"
                  >
                    {channel.name}
                  </h2>
                </div>
              </div>
            ) : (
              <div className="text-sm text-slate-300">Pilih channel untuk mulai menonton</div>
            )}
          </div>
        )}

        {/* Loading Overlay */}
        {isLoading && !errorState && (
          <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex flex-col items-center justify-center gap-3 pointer-events-none z-10">
            <div className="w-11 h-11 rounded-full border-[3px] border-slate-700 border-t-emerald-400 animate-spin" />
            <p className="text-xs sm:text-sm font-medium text-slate-100">
              Menghubungkan ke {channel?.name || 'siaran'}…
            </p>
          </div>
        )}

        {/* Error Overlay */}
        {errorState && channel && (
          <div
            role="alert"
            className="absolute inset-0 bg-[#070b14] flex flex-col items-center justify-center px-4 py-3 sm:p-6 text-center z-30 overflow-y-auto"
          >
            <div className="hidden sm:flex w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/40 items-center justify-center mb-3 shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex items-center gap-2 sm:hidden mb-1">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-[11px] font-medium text-slate-400 truncate max-w-[240px]">
                {channel.name}
              </span>
            </div>
            <h3 className="text-sm sm:text-lg font-bold text-white leading-tight">{errorState.title}</h3>
            <p className="text-[11px] sm:text-sm text-slate-300 max-w-md mt-1 mb-3 sm:mb-5 leading-snug sm:leading-relaxed">
              {errorState.message}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={() => setUseProxy((p) => !p)}
                className="tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
                {useProxy ? 'Koneksi Langsung' : 'Via Proxy Server'}
              </button>
              <button
                type="button"
                onClick={cycleEngine}
                className="tv-focus px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Engine ({activeEngineLabel === 'HLS' ? 'TS' : 'HLS'})
              </button>
              {hasNext && (
                <button
                  type="button"
                  onClick={onNextChannel}
                  className="tv-focus px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Channel Lain
                </button>
              )}
            </div>
          </div>
        )}

        {/* Center Play Button when paused */}
        {!isPlaying && !isLoading && !errorState && channel && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Putar siaran"
            className="tv-focus absolute inset-0 m-auto w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-emerald-500/95 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-2xl transition-transform hover:scale-105 z-10 cursor-pointer"
          >
            <Play className="w-8 h-8 ml-1 fill-current" />
          </button>
        )}

        {/* Bottom Control Bar */}
        {!errorState && (
        <div
          className={`controls-overlay absolute inset-x-0 bottom-0 px-3 sm:px-5 pt-8 pb-3 sm:pb-4 bg-gradient-to-t from-black/90 via-black/55 to-transparent flex items-center justify-between gap-2 z-20 ${
            showControls || !isPlaying ? 'opacity-100' : 'controls-hidden'
          }`}
        >
          {/* Left: Playback & Volume */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={onPrevChannel}
              disabled={!hasPrev}
              aria-label="Channel sebelumnya"
              className="tv-focus p-2 rounded-lg text-slate-200 hover:bg-white/10 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <SkipBack className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Jeda siaran' : 'Putar siaran'}
              className="tv-focus p-2 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4 sm:w-5 sm:h-5" /> : <Play className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>
            <button
              type="button"
              onClick={onNextChannel}
              disabled={!hasNext}
              aria-label="Channel berikutnya"
              className="tv-focus p-2 rounded-lg text-slate-200 hover:bg-white/10 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <div className="flex items-center gap-1.5 ml-1">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Aktifkan suara' : 'Bisukan suara'}
                className="tv-focus p-2 rounded-lg text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
                ) : (
                  <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setVolume(val);
                  if (val > 0 && isMuted) setIsMuted(false);
                }}
                aria-label="Volume suara"
                className="volume-slider hidden sm:block w-20"
              />
            </div>
          </div>

          {/* Right: Engine, Proxy, Reload, PiP, Fullscreen */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setUseProxy((p) => !p)}
              title="Ubah mode koneksi Direct / Proxy Server"
              className={`tv-focus px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                useProxy
                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20 border border-transparent'
              }`}
            >
              {useProxy ? 'Proxy' : 'Direct'}
            </button>
            <button
              type="button"
              onClick={cycleEngine}
              title="Ganti engine pemutar HLS / MPEG-TS"
              className="tv-focus px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-mono font-semibold text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {engineMode === 'auto' ? `Auto (${activeEngineLabel})` : engineMode.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              aria-label="Muat ulang siaran"
              className="tv-focus p-2 rounded-lg text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={togglePiP}
              aria-label="Picture in Picture"
              className="tv-focus hidden sm:inline-flex p-2 rounded-lg text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              className="tv-focus p-2 rounded-lg text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
        )}
      </div>
    </section>
  );
}
