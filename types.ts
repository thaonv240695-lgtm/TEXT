export interface TranscriptSegment {
  id: string;
  text: string;
  isFinal: boolean;
  timestamp: number;
}

export enum AppState {
  IDLE = 'IDLE',
  RECORDING = 'RECORDING',
  PROCESSING = 'PROCESSING',
  ERROR = 'ERROR'
}

export interface Bookmark {
  id: string;
  time: number; // seconds
  note: string;
}

export interface HistoryItem {
  id: string;
  date: string;
  title: string;
  text: string;
  duration: number;
  bookmarks: Bookmark[];
  type: 'live' | 'file';
}

export interface AppSettings {
  noiseReduction: boolean;
  language: string; // 'vi-VN' | 'en-US'
}
