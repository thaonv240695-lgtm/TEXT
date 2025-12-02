import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { Visualizer } from './components/Visualizer';
import { createAudioBlob, fileToGenerativePart } from './utils/audioUtils';
import { AppState, HistoryItem, Bookmark, AppSettings } from './types';
import { 
  MicrophoneIcon, 
  StopIcon, 
  SparklesIcon, 
  DocumentTextIcon, 
  ClipboardDocumentIcon,
  TrashIcon,
  CloudArrowUpIcon,
  UserCircleIcon,
  QrCodeIcon,
  PlayCircleIcon,
  PauseCircleIcon,
  PencilSquareIcon,
  LanguageIcon,
  TagIcon,
  CheckIcon,
  XMarkIcon,
  UserGroupIcon,
  EyeIcon,
  EyeSlashIcon,
  BackwardIcon,
  ForwardIcon,
  MapPinIcon,
  LightBulbIcon,
  ClockIcon,
  BookmarkIcon,
  Cog6ToothIcon,
  QuestionMarkCircleIcon,
  SpeakerWaveIcon,
  MagnifyingGlassIcon
} from '@heroicons/react/24/solid';

const GEMINI_API_KEY = process.env.API_KEY || '';
const MODEL_NAME_LIVE = 'gemini-2.5-flash-native-audio-preview-09-2025';
const MODEL_NAME_EDIT = 'gemini-2.5-flash';

// Mock Data for Admin
const INITIAL_USERS = [
  { id: 1, name: 'PV. Nguyễn Văn Thảo', active: true },
  { id: 2, name: 'Tổng Biên Tập', active: true },
  { id: 3, name: 'Thư ký tòa soạn', active: false },
];

const FAQS = [
  { q: "Làm sao để lọc tiếng ồn?", a: "Vào Cài đặt (icon bánh răng), bật chế độ 'Lọc tiếng ồn'. Hệ thống sẽ dùng thuật toán nén dải động và cắt tần số thấp." },
  { q: "Ứng dụng có phân biệt người nói không?", a: "Có. AI sẽ cố gắng nhận diện ngữ cảnh để đánh dấu 'Người 1', 'Người 2'. Hiệu quả nhất khi giọng nói rõ ràng." },
  { q: "Dữ liệu lưu ở đâu?", a: "Toàn bộ lịch sử được lưu trên trình duyệt (LocalStorage) của thiết bị này để bảo mật." },
  { q: "Tính năng Bookmarking là gì?", a: "Khi đang ghi âm, nhấn 'Đánh dấu Note' để ghim lại mốc thời gian quan trọng cần xem lại sau này." },
];

const App: React.FC = () => {
  // --- STATE ---
  const [appState, setAppState] = useState<AppState>(AppState.IDLE);
  const [mode, setMode] = useState<'live' | 'upload'>('live');
  const [transcription, setTranscription] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('Sẵn sàng');
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Modals
  const [showQR, setShowQR] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showFAQ, setShowFAQ] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Data & Config
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [settings, setSettings] = useState<AppSettings>({ noiseReduction: true, language: 'vi-VN' });
  const [recordingTimer, setRecordingTimer] = useState(0);

  // Audio Playback
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);

  // Admin
  const [isAdminLogin, setIsAdminLogin] = useState(false);
  const [users, setUsers] = useState(INITIAL_USERS);

  // File Upload
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // AI Logic
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [isDiffMode, setIsDiffMode] = useState(false);
  const [diffType, setDiffType] = useState<string>('');
  const [highlightedHtml, setHighlightedHtml] = useState<string | null>(null);
  const [showHighlight, setShowHighlight] = useState(false);

  // --- REFS ---
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const sessionRef = useRef<any>(null);
  const accumulatedTranscriptRef = useRef<string>('');
  const currentTurnTranscriptRef = useRef<string>('');
  const timerIntervalRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const originalTextRef = useRef<HTMLTextAreaElement>(null);
  const diffTextRef = useRef<HTMLTextAreaElement>(null);

  // --- INITIALIZATION ---
  useEffect(() => {
    const savedHistory = localStorage.getItem('press_history');
    if (savedHistory) {
      setHistory(JSON.parse(savedHistory));
    }
  }, []);

  const saveToHistory = (text: string, duration: number, type: 'live' | 'file') => {
    if (!text.trim()) return;
    const newItem: HistoryItem = {
      id: Date.now().toString(),
      date: new Date().toLocaleString('vi-VN'),
      title: type === 'live' ? `Ghi âm ${new Date().toLocaleTimeString()}` : (selectedFile?.name || 'File tải lên'),
      text: text,
      duration: duration,
      bookmarks: [...bookmarks],
      type: type
    };
    const updatedHistory = [newItem, ...history];
    setHistory(updatedHistory);
    localStorage.setItem('press_history', JSON.stringify(updatedHistory));
  };

  const deleteHistoryItem = (id: string) => {
    if(confirm("Xóa bản ghi này khỏi bộ nhớ?")) {
        const updated = history.filter(h => h.id !== id);
        setHistory(updated);
        localStorage.setItem('press_history', JSON.stringify(updated));
    }
  };
  
  const toggleUserStatus = (id: number) => {
    setUsers(prevUsers => prevUsers.map(user => 
      user.id === id ? { ...user, active: !user.active } : user
    ));
  };

  // --- LOGIC: SCROLL SYNC ---
  const handleScroll = (source: 'original' | 'diff') => {
    if (!originalTextRef.current || !diffTextRef.current || !isDiffMode) return;
    const original = originalTextRef.current;
    const diff = diffTextRef.current;
    if (source === 'original') {
        const percentage = original.scrollTop / (original.scrollHeight - original.clientHeight);
        diff.scrollTop = percentage * (diff.scrollHeight - diff.clientHeight);
    } else {
        const percentage = diff.scrollTop / (diff.scrollHeight - diff.clientHeight);
        original.scrollTop = percentage * (original.scrollHeight - original.clientHeight);
    }
  };

  // --- LOGIC: TIMER ---
  useEffect(() => {
    if (appState === AppState.RECORDING) {
      timerIntervalRef.current = window.setInterval(() => {
        setRecordingTimer(t => t + 1);
      }, 1000);
    } else {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    }
    return () => { if (timerIntervalRef.current) clearInterval(timerIntervalRef.current); };
  }, [appState]);

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds)) return "00:00";
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return `${h > 0 ? h + ':' : ''}${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // --- LOGIC: BOOKMARKING ---
  const addBookmark = () => {
    const time = mode === 'live' ? recordingTimer : audioCurrentTime;
    const newBookmark: Bookmark = {
        id: Date.now().toString(),
        time: time,
        note: `Ghi chú tại ${formatTime(time)}`
    };
    setBookmarks(prev => [...prev, newBookmark]);
    setStatusMessage(`Đã đánh dấu tại ${formatTime(time)}`);
    setTimeout(() => setStatusMessage(appState === AppState.RECORDING ? "Đang ghi âm..." : "Sẵn sàng"), 2000);
  };

  // --- LOGIC: AUDIO PLAYER ---
  useEffect(() => {
    if (audioPlayerRef.current) {
      const audio = audioPlayerRef.current;
      const updateTime = () => setAudioCurrentTime(audio.currentTime);
      const updateDuration = () => { if(isFinite(audio.duration)) setAudioDuration(audio.duration); };
      const onEnded = () => setIsPlaying(false);
      audio.addEventListener('timeupdate', updateTime);
      audio.addEventListener('loadedmetadata', updateDuration);
      audio.addEventListener('ended', onEnded);
      return () => {
        audio.removeEventListener('timeupdate', updateTime);
        audio.removeEventListener('loadedmetadata', updateDuration);
        audio.removeEventListener('ended', onEnded);
      };
    }
  }, [audioUrl]);

  const togglePlay = () => {
    if (audioPlayerRef.current) {
      if (isPlaying) audioPlayerRef.current.pause();
      else audioPlayerRef.current.play();
      setIsPlaying(!isPlaying);
    }
  };

  const skipTime = (seconds: number) => {
    if (audioPlayerRef.current) audioPlayerRef.current.currentTime += seconds;
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    if (audioPlayerRef.current) {
      audioPlayerRef.current.currentTime = time;
      setAudioCurrentTime(time);
    }
  };

  // --- LOGIC: RECORDING & NOISE REDUCTION ---
  const startRecording = async () => {
    if (!GEMINI_API_KEY) { alert("Thiếu API Key."); return; }
    try {
      setRecordingTimer(0);
      setBookmarks([]);
      setAppState(AppState.RECORDING);
      setStatusMessage("Đang kết nối...");
      setAudioUrl(null);
      audioChunksRef.current = [];
      
      const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      audioContextRef.current = audioContext;

      // Stream Setup
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: { 
          channelCount: 1, sampleRate: 16000,
          echoCancellation: true, noiseSuppression: true, autoGainControl: true
        } 
      });
      streamRef.current = stream;

      // MediaRecorder for Playback/Save
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      mediaRecorder.start();
      mediaRecorderRef.current = mediaRecorder;

      // Audio Graph
      const source = audioContext.createMediaStreamSource(stream);
      sourceRef.current = source;
      const analyserNode = audioContext.createAnalyser();
      analyserNode.fftSize = 2048;
      setAnalyser(analyserNode);
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      // Noise Reduction Chain (High-pass + Compressor)
      let inputNode: AudioNode = source;
      if (settings.noiseReduction) {
         // High-pass filter to remove low-freq rumble/wind
         const filter = audioContext.createBiquadFilter();
         filter.type = 'highpass';
         filter.frequency.value = 150; 
         
         // Compressor to even out levels and suppress background
         const compressor = audioContext.createDynamicsCompressor();
         compressor.threshold.value = -50;
         compressor.knee.value = 40;
         compressor.ratio.value = 12;
         compressor.attack.value = 0;
         compressor.release.value = 0.25;

         source.connect(filter);
         filter.connect(compressor);
         inputNode = compressor;
      }

      inputNode.connect(analyserNode);
      analyserNode.connect(processor);
      processor.connect(audioContext.destination);

      // Gemini Connection
      const sessionPromise = ai.live.connect({
        model: MODEL_NAME_LIVE,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          systemInstruction: `
            Bạn là thư ký báo chí chuyên nghiệp. 
            Ngôn ngữ chính: ${settings.language === 'vi-VN' ? 'Tiếng Việt' : 'Tiếng Anh'}.
            Nhiệm vụ:
            1. Nghe và chép lại chính xác lời nói.
            2. Multi-speaker: Nếu có nhiều người, hãy đánh dấu (Người 1, Người 2) nếu giọng điệu khác biệt rõ ràng.
            3. Context: Tự động suy luận từ lóng, từ viết tắt, sửa lỗi phát âm sai dựa trên ngữ cảnh câu.
            4. Bỏ qua các từ đệm vô nghĩa (à, ừ...) trừ khi nó mang sắc thái cảm xúc quan trọng.
          `,
        },
        callbacks: {
          onopen: () => {
            console.log("Connected");
            setStatusMessage(settings.noiseReduction ? "Đang ghi âm (Đã bật Lọc ồn)..." : "Đang ghi âm (Âm thanh gốc)...");
            processor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const pcmBlob = createAudioBlob(inputData);
              sessionPromise.then(s => s.sendRealtimeInput({ media: pcmBlob }));
            };
          },
          onmessage: (msg: LiveServerMessage) => {
             const inputTx = msg.serverContent?.inputTranscription;
             if (inputTx?.text) {
                 currentTurnTranscriptRef.current += inputTx.text;
                 setTranscription(accumulatedTranscriptRef.current + currentTurnTranscriptRef.current);
             }
             if (msg.serverContent?.turnComplete) {
               accumulatedTranscriptRef.current += currentTurnTranscriptRef.current + " ";
               currentTurnTranscriptRef.current = "";
               setTranscription(accumulatedTranscriptRef.current);
             }
          },
          onclose: () => stopRecordingInternal(),
          onerror: () => { setAppState(AppState.ERROR); stopRecordingInternal(); }
        }
      });
      sessionRef.current = sessionPromise;

    } catch (error) {
      setAppState(AppState.ERROR);
      setStatusMessage("Lỗi kết nối Mic.");
    }
  };

  const stopRecordingInternal = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(audioBlob);
        setAudioUrl(url);
      };
    }
    if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
    if (audioContextRef.current) audioContextRef.current.close();
    if (sessionRef.current) sessionRef.current.then((s: any) => { try{s.close()}catch(e){} });

    accumulatedTranscriptRef.current += currentTurnTranscriptRef.current;
    currentTurnTranscriptRef.current = "";
    const finalText = accumulatedTranscriptRef.current;
    setTranscription(finalText);
    
    // Auto Save to History
    if (finalText.trim().length > 0) {
        saveToHistory(finalText, recordingTimer, 'live');
    }

    setAppState(AppState.IDLE);
    setStatusMessage("Đã lưu vào Lịch sử.");
  };

  const stopRecording = useCallback(() => stopRecordingInternal(), [appState, recordingTimer, bookmarks]);

  // --- LOGIC: FILE UPLOAD ---
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setSelectedFile(file);
      const url = URL.createObjectURL(file);
      setAudioUrl(url);
      const audio = new Audio(url);
      audio.onloadedmetadata = () => { if (isFinite(audio.duration)) setAudioDuration(audio.duration); };
      setTranscription('');
      accumulatedTranscriptRef.current = '';
    }
  };

  const processFile = async () => {
    if (!selectedFile) return;
    setIsProcessing(true);
    setStatusMessage("Đang tải & Phân tích...");
    try {
      const ai = new GoogleGenAI({ apiKey